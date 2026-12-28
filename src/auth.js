import { createHash, randomBytes } from 'node:crypto';
import express from 'express';
import { accessReader, isRemote } from './access.js';
import { ApiError, audit, ok } from './http.js';
import { hashPassword, passwordProblem, verifyPassword } from './password.js';
import { withRights, permsOf } from './perm.js';

const COOKIE = 'stik_session';
const MAX_FAILS = 5, LOCK_MINUTES = 15;
const REFUSED = 'Wrong user name or password, or locked for 15 minutes after 5 wrong tries · ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกล็อก 15 นาทีหลังใส่ผิด 5 ครั้ง';
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const readCookie = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

export const publicUser = (u) => ({ id: u.id, username: u.username, fullName: u.full_name, isAdmin: Boolean(u.is_admin), teams: u.teams, manages: u.manages, approverGroups: u.approverGroups, mustChangePassword: Boolean(u.must_change_password), perms: permsOf(u), viaAccess: Boolean(u.via_access) });

export function authModule(pool, config, log) {
  const emailOf = accessReader(config.access, log);
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/' };
  const dummyHash = hashPassword(randomBytes(12).toString('hex'));

  async function loadUser(req, _res, next) {
    if (isRemote(req)) {
      // From outside there is no second sign-in: the invited e-mail decides the account. Checked on every request, so taking a right away works at once.
      const email = await emailOf(req);
      req.remote = { email };
      if (email) {
        const [[user]] = await pool.query("SELECT * FROM app_user WHERE email = ? AND remote_access = 1 AND is_active = 1 AND is_admin = 0", [email]);
        if (user) req.user = await withRights(pool, { ...user, via_access: true, must_change_password: 0 });
      }
      return next();
    }
    const token = readCookie(req);
    if (token) {
      const [[user]] = await pool.query(
        `SELECT u.* FROM user_session s JOIN app_user u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.is_active = 1`, [sha256(token)]);
      if (user) { req.user = await withRights(pool, user); req.sessionHash = sha256(token); }
    }
    next();
  }

  function requireUser(req, _res, next) {
    if (!req.user) throw new ApiError(401, 'Please sign in · กรุณาเข้าสู่ระบบ', 'SIGN_IN');
    if (req.user.must_change_password) throw new ApiError(403, 'Change your password first · กรุณาเปลี่ยนรหัสผ่านก่อน', 'CHANGE_PASSWORD');
    next();
  }

  const router = express.Router();

  router.post('/login', async (req, res) => {
    if (req.remote) throw new ApiError(403, 'From outside STI, sign in with your invited e-mail only · จากภายนอก ใช้อีเมลที่ได้รับเชิญเท่านั้น', 'REMOTE');
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) throw new ApiError(400, REFUSED, 'REFUSED');
    const [[user]] = await pool.query(
      'SELECT *, (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked FROM app_user WHERE username = ?', [username.trim()]);
    // Always do the same amount of work, so the answer time doesn't reveal which user names exist.
    const matches = await verifyPassword(password, user?.password_hash ?? await dummyHash);
    if (!user || !matches || !user.password_hash || !user.is_active || user.is_locked) {
      if (user && !user.is_locked && !matches) {
        await pool.query(
          `UPDATE app_user SET locked_until = IF(failed_count + 1 >= ?, NOW() + INTERVAL ? MINUTE, locked_until),
             failed_count = IF(failed_count + 1 >= ?, 0, failed_count + 1) WHERE id = ?`, [MAX_FAILS, LOCK_MINUTES, MAX_FAILS, user.id]);
      }
      await audit(pool, req, 'SIGN_IN_REFUSED', 'user', user?.id);
      throw new ApiError(401, REFUSED, 'REFUSED');
    }
    const token = randomBytes(32).toString('base64url');
    await pool.query('DELETE FROM user_session WHERE expires_at < NOW()');
    await pool.query('INSERT INTO user_session (token_hash, user_id, expires_at, ip, user_agent) VALUES (?,?,NOW() + INTERVAL ? HOUR,?,?)',
      [sha256(token), user.id, config.sessionHours, req.ip, (req.get('user-agent') || '').slice(0, 255)]);
    await pool.query('UPDATE app_user SET failed_count = 0, locked_until = NULL, last_sign_in_at = NOW() WHERE id = ?', [user.id]);
    req.user = await withRights(pool, user);
    await audit(pool, req, 'SIGN_IN', 'user', user.id);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: config.sessionHours * 3600_000 });
    ok(res, publicUser(req.user));
  });

  router.post('/logout', async (req, res) => {
    if (req.sessionHash) {
      await pool.query('DELETE FROM user_session WHERE token_hash = ?', [req.sessionHash]);
      await audit(pool, req, 'SIGN_OUT', 'user', req.user.id);
    }
    res.clearCookie(COOKIE, cookieOptions);
    ok(res);
  });

  router.get('/me', async (req, res) => {
    if (req.remote && !req.user) {
      const who = req.remote.email;
      throw new ApiError(403, who ? `${who} has no STI K account for use outside STI. Ask your administrator · อีเมลนี้ยังไม่มีบัญชีสำหรับใช้งานจากภายนอก กรุณาติดต่อผู้ดูแลระบบ` : 'Your invitation could not be checked. Please try again later · ตรวจสอบคำเชิญไม่ได้ กรุณาลองใหม่ภายหลัง', 'NO_ACCOUNT');
    }
    if (req.remote) {
      // The first page of a visit counts as the sign-in.
      const [r] = await pool.query('UPDATE app_user SET last_sign_in_at = NOW() WHERE id = ? AND (last_sign_in_at IS NULL OR last_sign_in_at < NOW() - INTERVAL ? HOUR)', [req.user.id, config.sessionHours]);
      if (r.affectedRows) await audit(pool, req, 'SIGN_IN', 'user', req.user.id, { via: 'invitation' });
    }
    if (!req.user) throw new ApiError(401, 'Please sign in · กรุณาเข้าสู่ระบบ', 'SIGN_IN');
    ok(res, publicUser(req.user));
  });

  router.post('/change-password', async (req, res) => {
    if (!req.user) throw new ApiError(401, 'Please sign in · กรุณาเข้าสู่ระบบ', 'SIGN_IN');
    if (req.remote) throw new ApiError(403, 'Change your password inside STI · กรุณาเปลี่ยนรหัสผ่านภายใน STI', 'REMOTE');
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || currentPassword.length > 200 || !req.user.password_hash
      || !(await verifyPassword(currentPassword, req.user.password_hash))) {
      throw new ApiError(400, 'Current password is wrong · รหัสผ่านปัจจุบันไม่ถูกต้อง', 'CURRENT_PASSWORD');
    }
    const problem = passwordProblem(newPassword, req.user.username);
    if (problem) throw new ApiError(400, problem, 'NEW_PASSWORD');
    if (newPassword === currentPassword) throw new ApiError(400, 'Choose a different password · กรุณาใช้รหัสผ่านใหม่ที่ไม่ซ้ำเดิม', 'NEW_PASSWORD');
    await pool.query('UPDATE app_user SET password_hash = ?, must_change_password = 0, updated_by = ? WHERE id = ?',
      [await hashPassword(newPassword), req.user.id, req.user.id]);
    await pool.query('DELETE FROM user_session WHERE user_id = ? AND token_hash <> ?', [req.user.id, req.sessionHash]);
    await audit(pool, req, 'CHANGE_PASSWORD', 'user', req.user.id);
    ok(res, null, 'Password changed · เปลี่ยนรหัสผ่านแล้ว');
  });

  return { router, loadUser, requireUser };
}
