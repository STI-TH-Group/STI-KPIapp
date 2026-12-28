import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { hashPassword, temporaryPassword } from '../password.js';

function readUser(body) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const user = { fullName: text(body?.fullName), email: text(body?.email).toLowerCase() || null, isAdmin: body?.isAdmin === true, remoteAccess: body?.remoteAccess === true, goalKpi: body?.goalKpi === true, baseKpi: body?.baseKpi === true };
  if (!user.fullName || user.fullName.length > 120) throw new ApiError(400, 'Enter the full name · กรุณาระบุชื่อ-นามสกุล', 'FULL_NAME');
  if (user.email && (user.email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email))) throw new ApiError(400, 'E-mail isn’t valid · อีเมลไม่ถูกต้อง', 'EMAIL');
  if (user.remoteAccess && !user.email) throw new ApiError(400, 'Remote access needs an e-mail · การใช้งานจากภายนอกต้องมีอีเมล', 'EMAIL');
  if (user.remoteAccess && user.isAdmin) throw new ApiError(400, 'Administrators can’t have remote access · ผู้ดูแลระบบใช้งานจากภายนอกไม่ได้', 'REMOTE');
  return user;
}

const duplicate = (error) => {
  if (error.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'User name or e-mail is already used · ชื่อผู้ใช้หรืออีเมลนี้มีอยู่แล้ว', 'DUPLICATE');
  throw error;
};
export function usersRouter(pool) {
  const router = express.Router();

  async function find(id, db = pool, lock = '') {
    const [[user]] = await db.query(`SELECT * FROM app_user WHERE id = ? ${lock}`, [Number(id) || 0]);
    if (!user) throw new ApiError(404, 'User not found · ไม่พบผู้ใช้', 'NOT_FOUND');
    return user;
  }

  router.get('/', async (_req, res) => {
    const [rows] = await pool.query(
      `SELECT id, username, full_name AS fullName, email, is_admin AS isAdmin, edit_goal_kpi AS goalKpi, edit_base_kpi AS baseKpi, is_active AS isActive, remote_access AS remoteAccess,
         must_change_password AS mustChangePassword, (locked_until IS NOT NULL AND locked_until > NOW()) AS isLocked, last_sign_in_at AS lastSignInAt
       FROM app_user ORDER BY is_active DESC, full_name`);
    const [members] = await pool.query(
      `SELECT m.user_id AS userId, u.name_en AS nameEn, u.name_th AS nameTh FROM team_member m JOIN org_unit u ON u.id = m.unit_id
       WHERE m.removed_at IS NULL AND u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY u.name_en`);
    const [approvers] = await pool.query('SELECT m.user_id AS userId, g.name_en AS nameEn, g.name_th AS nameTh FROM approver_member m JOIN approver_group g ON g.id = m.group_id WHERE m.removed_at IS NULL AND g.archived_at IS NULL ORDER BY g.is_management DESC, g.name_en');
    const byApprover = Map.groupBy(approvers, (m) => m.userId);
    const byUser = Map.groupBy(members, (m) => m.userId), flags = ['isAdmin', 'goalKpi', 'baseKpi', 'isActive', 'remoteAccess', 'mustChangePassword', 'isLocked'];
    ok(res, rows.map((r) => ({ ...r, ...Object.fromEntries(flags.map((f) => [f, Boolean(r[f])])), teams: (byUser.get(r.id) ?? []).map(({ userId, ...team }) => team), approverGroups: (byApprover.get(r.id) ?? []).map(({ userId, ...g }) => g) })));
  });

  router.post('/', async (req, res) => {
    const username = String(req.body?.username ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(username)) throw new ApiError(400, 'User name: 3 or more of a–z, 0–9, dot, dash · ชื่อผู้ใช้ใช้ a–z, 0–9 จุด ขีด อย่างน้อย 3 ตัว', 'USERNAME');
    const user = readUser(req.body), password = temporaryPassword(), hash = await hashPassword(password);
    const id = await tx(pool, async (db) => {
      const [r] = await db.query('INSERT INTO app_user SET ?', [{ username, full_name: user.fullName, email: user.email, is_admin: user.isAdmin, edit_goal_kpi: user.goalKpi, edit_base_kpi: user.baseKpi, remote_access: user.remoteAccess, password_hash: hash, created_by: req.user.id, updated_by: req.user.id }]).catch(duplicate);
      await audit(db, req, 'CREATE', 'user', r.insertId, { username, ...user });
      return r.insertId;
    });
    ok(res, { id, temporaryPassword: password }, 'User created · สร้างผู้ใช้แล้ว');
  });

  router.put('/:id', async (req, res) => {
    const user = readUser(req.body), isActive = req.body.isActive !== false;
    await tx(pool, async (db) => {
      const before = await find(req.params.id, db, 'FOR UPDATE');
      // An administrator can't lock themselves out, so there is always one left.
      if (before.id === req.user.id && (!isActive || !user.isAdmin)) throw new ApiError(400, 'You can’t disable yourself or give up your own administrator right · ไม่สามารถปิดบัญชีหรือถอนสิทธิ์ผู้ดูแลระบบของตนเองได้', 'SELF');
      await db.query('UPDATE app_user SET full_name=?, email=?, is_admin=?, edit_goal_kpi=?, edit_base_kpi=?, remote_access=?, is_active=?, updated_by=? WHERE id=?',
        [user.fullName, user.email, user.isAdmin, user.goalKpi, user.baseKpi, user.remoteAccess, isActive, req.user.id, before.id]).catch(duplicate);
      if (!isActive) await db.query('DELETE FROM user_session WHERE user_id = ?', [before.id]);
      await audit(db, req, 'UPDATE', 'user', before.id, {
        before: { fullName: before.full_name, email: before.email, isAdmin: Boolean(before.is_admin), goalKpi: Boolean(before.edit_goal_kpi), baseKpi: Boolean(before.edit_base_kpi), remoteAccess: Boolean(before.remote_access), isActive: Boolean(before.is_active) },
        after: { ...user, isActive },
      });
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });

  router.post('/:id/reset-password', async (req, res) => {
    const user = await find(req.params.id), password = temporaryPassword();
    await pool.query('UPDATE app_user SET password_hash=?, must_change_password=1, failed_count=0, locked_until=NULL, updated_by=? WHERE id=?', [await hashPassword(password), req.user.id, user.id]);
    await pool.query('DELETE FROM user_session WHERE user_id = ?', [user.id]);
    await audit(pool, req, 'RESET_PASSWORD', 'user', user.id);
    ok(res, { temporaryPassword: password }, 'New temporary password · ออกรหัสผ่านชั่วคราวใหม่แล้ว');
  });
  return router;
}
