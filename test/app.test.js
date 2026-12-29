import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { appConfig, dbConfig } from '../src/config.js';
import { toHttps } from '../src/http.js';
import { dictionary } from '../src/dictionary.js';
import { createPool, tx } from '../src/db.js';
import { migrate, reset } from '../src/migrate.js';
import { listMissing, yearsOpen } from '../src/lists.js';
import { isDue, levelOf, scoreOf } from '../src/scoring.js';
import { canApproveList, canEditBaseKpi, canEditList } from '../src/perm.js';
import { hashPassword, passwordProblem, verifyPassword } from '../src/password.js';

const env = process.env;
const database = dbConfig(env, { user: env.TEST_DB_USER, password: env.TEST_DB_PASSWORD, database: env.TEST_DB_NAME });
const PASSWORD = 'correct horse 42';
let pool, server, base, clock = '2026-12-28';
// Stands in for Cloudflare Access: signs invitations the way it does.
const TEAM = 'test.cloudflareaccess.com', AUD = 'aud-1', keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), strangers = generateKeyPairSync('rsa', { modulusLength: 2048 });
const access = { team: TEAM, aud: AUD, load: async () => [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1' }] };
function invitation(email, claims = {}, key = keys.privateKey) {
  const part = (v) => Buffer.from(JSON.stringify(v)).toString('base64url'), text = `${part({ alg: 'RS256', kid: 'k1' })}.${part({ email, aud: [AUD], iss: `https://${TEAM}`, exp: Math.floor(Date.now() / 1000) + 600, ...claims })}`;
  return `${text}.${sign('RSA-SHA256', Buffer.from(text), key).toString('base64url')}`;
}

async function call(path, { method = 'GET', body, cookie, headers = { 'X-Requested-With': 'sti-k' } } = {}) {
  const r = await fetch(base + path, { method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, headers: r.headers, cookie: r.headers.get('set-cookie')?.split(';')[0], setCookie: r.headers.get('set-cookie'), ...(await r.json().catch(() => ({}))) };
}
const post = (path, body, cookie) => call(path, { method: 'POST', body: body ?? {}, cookie });
const signIn = (username, password = PASSWORD) => post('/api/auth/login', { username, password });
async function addUser(username, extra = {}) {
  const row = { username, full_name: `Test ${username}`, password_hash: await hashPassword(PASSWORD), must_change_password: 0, ...extra };
  return (await pool.query('INSERT INTO app_user SET ?', [row]))[0].insertId;
}

before(async () => {
  await reset(database);
  assert.ok(await migrate(database, () => {}) > 0);
  assert.equal(await migrate(database, () => {}), 0, 'running again changes nothing');
  pool = createPool(database);
  const quiet = { error() {} };
  server = createApp({ pool, config: { ...appConfig({ ENVIRONMENT_NAME: 'Test' }), access, today: () => clock }, log: quiet }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await Promise.all([addUser('boss', { is_admin: 1 }), addUser('somchai')]);
});
after(async () => { server?.close(); server?.closeAllConnections(); await pool?.end(); });

test('passwords: hash, verify and rules', async () => {
  const hash = await hashPassword('รหัสผ่านไทย 123');
  assert.ok(await verifyPassword('รหัสผ่านไทย 123', hash)); assert.ok(!(await verifyPassword('other', hash)));
  assert.ok(passwordProblem('short', 'x')); assert.ok(passwordProblem('my-somchai-pass', 'somchai')); assert.equal(passwordProblem(PASSWORD, 'somchai'), null);
});

test('database connection is encrypted', async () => {
  const [[row]] = await pool.query("SHOW STATUS LIKE 'Ssl_cipher'");
  assert.ok(row.Value);
});

test('clearing is refused outside a test database', async () => {
  await assert.rejects(reset(dbConfig(env)), /Refusing to clear/);
});

test('a failed transaction leaves nothing behind', async () => {
  await assert.rejects(tx(pool, async (c) => { await c.query("INSERT INTO app_setting (setting_key, setting_value, description) VALUES ('x','1','x')"); throw new Error('stop'); }), /stop/);
  const [[row]] = await pool.query("SELECT COUNT(*) AS n FROM app_setting WHERE setting_key = 'x'");
  assert.equal(row.n, 0);
});

test('health and security headers', async () => {
  const r = await call('/api/health');
  assert.equal(r.status, 200); assert.equal(r.data.database, 'up');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
});

test('nothing is readable without signing in', async () => {
  for (const path of ['/api/users', '/api/auth/me', '/api/anything']) assert.equal((await call(path)).status, 401, path);
  assert.equal((await call('/api/users', { cookie: 'stik_session=made-up' })).status, 401);
});

test('sign in, session cookie, sign out', async () => {
  const r = await signIn('SomChai');
  assert.equal(r.status, 200); assert.equal(r.data.isAdmin, false); assert.equal(r.data.password_hash, undefined);
  assert.match(r.setCookie, /HttpOnly/); assert.match(r.setCookie, /SameSite=Strict/);
  assert.equal((await call('/api/auth/me', { cookie: r.cookie })).status, 200);
  const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM user_session WHERE token_hash = ?', [r.cookie.split('=')[1]]);
  assert.equal(row.n, 0, 'the cookie itself is not stored');
  await post('/api/auth/logout', {}, r.cookie);
  assert.equal((await call('/api/auth/me', { cookie: r.cookie })).status, 401);
});

test('an expired session is refused', async () => {
  const { cookie } = await signIn('somchai');
  await pool.query('UPDATE user_session SET expires_at = NOW() - INTERVAL 1 MINUTE');
  assert.equal((await call('/api/auth/me', { cookie })).status, 401);
});

test('five wrong passwords lock the account; the answer is the same as for an unknown user', async () => {
  await addUser('locky');
  for (let i = 0; i < 5; i += 1) assert.equal((await signIn('locky', 'wrong')).status, 401);
  const locked = await signIn('locky'), unknown = await signIn('nobody');
  assert.equal(locked.status, 401); assert.equal(locked.message, unknown.message);
  await pool.query("UPDATE app_user SET locked_until = NOW() - INTERVAL 1 MINUTE WHERE username = 'locky'");
  assert.equal((await signIn('locky')).status, 200);
});

test('STI Main only and disabled users can’t use a password', async () => {
  await addUser('ssoonly', { password_hash: null }); await addUser('gone', { is_active: 0 });
  assert.equal((await signIn('ssoonly')).status, 401); assert.equal((await signIn('gone')).status, 401);
});

test('writes without the page header are refused', async () => {
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'boss', password: PASSWORD }, headers: {} })).status, 403);
});

test('only administrators reach users', async () => {
  const { cookie } = await signIn('somchai');
  assert.equal((await call('/api/users', { cookie })).status, 403);
  assert.equal((await post('/api/users', { username: 'evil', fullName: 'E', isAdmin: true }, cookie)).status, 403);
});

test('new user: temporary password, forced change, then normal use', async () => {
  const { cookie: admin } = await signIn('boss');
  const made = await post('/api/users', { username: 'malee', fullName: 'มาลี ทดสอบ', email: 'malee@example.com', remoteAccess: true }, admin);
  assert.equal(made.status, 200);
  assert.equal((await post('/api/users', { username: 'malee', fullName: 'Again' }, admin)).status, 409);
  const first = await signIn('malee', made.data.temporaryPassword);
  assert.equal(first.data.mustChangePassword, true); assert.equal(first.data.fullName, 'มาลี ทดสอบ');
  assert.equal((await call('/api/users', { cookie: first.cookie })).code, 'CHANGE_PASSWORD');
  assert.equal((await post('/api/auth/change-password', { currentPassword: 'wrong', newPassword: PASSWORD }, first.cookie)).status, 400);
  assert.equal((await post('/api/auth/change-password', { currentPassword: made.data.temporaryPassword, newPassword: PASSWORD }, first.cookie)).status, 200);
  assert.equal((await call('/api/users', { cookie: first.cookie })).code, 'ROLE');
  assert.equal((await signIn('malee')).data.mustChangePassword, false);
});

test('user rules: remote access, own account, disabling ends sessions, reset', async () => {
  const boss = await signIn('boss'); const id = await addUser('nok'); const nok = await signIn('nok');
  const put = (userId, body) => call(`/api/users/${userId}`, { method: 'PUT', body, cookie: boss.cookie });
  assert.equal((await put(id, { fullName: 'Nok', remoteAccess: true })).code, 'EMAIL');
  assert.equal((await put(id, { fullName: 'Nok', isAdmin: true, email: 'nok@example.com', remoteAccess: true })).code, 'REMOTE');
  assert.equal((await put(boss.data.id, { fullName: 'Boss' })).code, 'SELF');
  assert.equal((await put(boss.data.id, { fullName: 'Boss', isAdmin: true, isActive: false })).code, 'SELF');
  assert.equal((await put(id, { fullName: 'Nok', isActive: false })).status, 200);
  assert.equal((await call('/api/auth/me', { cookie: nok.cookie })).status, 401);
  await put(id, { fullName: 'Nok' });
  const reset = await post(`/api/users/${id}/reset-password`, {}, boss.cookie);
  assert.equal((await signIn('nok')).status, 401); assert.equal((await signIn('nok', reset.data.temporaryPassword)).status, 200);
});


const boss = async () => (await signIn('boss')).cookie;
const tree = async (cookie) => (await call('/api/teams', { cookie })).data.units;
const unitOf = async (cookie, code) => (await tree(cookie)).find((u) => u.code === code);
const groupOf = async (cookie, nameEn) => (await call('/api/approvers', { cookie })).data.find((g) => g.nameEn === nameEn);
const put = (path, body, cookie) => call(path, { method: 'PUT', body, cookie });
const formOf = (u, changes = {}) => ({ nameEn: u.nameEn, nameTh: u.nameTh, kind: u.kind, parentId: u.parentId, headTitle: u.headTitle ?? '', headcount: u.headcount ?? '', note: u.note ?? '', isStaff: u.isStaff, hasRegister: u.hasRegister, approverGroupId: u.approverGroupId, version: u.version, ...changes });
const me = async (cookie) => (await call('/api/auth/me', { cookie })).data;

test('first teams: 30 keep a list, departments go to Management and the rest to their own management group', async () => {
  const units = await tree((await signIn('somchai')).cookie), cookie = await boss(), lists = units.filter((u) => u.hasRegister), groups = (await call('/api/approvers', { cookie })).data;
  const name = (u) => groups.find((g) => g.id === u.approverGroupId)?.nameEn;
  assert.equal(lists.length, 30); assert.ok(units.every((u) => u.hasRegister === (u.approverGroupId !== null)));
  assert.ok(lists.filter((u) => u.kind === 'DEPARTMENT').every((u) => name(u) === 'Management'));
  assert.deepEqual(['NP-TAPC', 'WH-FG', 'EN-MOLD', 'PD'].map((c) => name(units.find((u) => u.code === c))), ['Production management', 'Warehouse management', 'Engineering management', 'Management']);
  assert.ok(lists.every((u) => u.kind === 'DEPARTMENT' || name(u) !== 'Management'), 'a section never goes to Management by itself');
  assert.equal(groups.filter((g) => g.isManagement).length, 1); assert.equal(groups.flatMap((g) => g.units).length, 30);
});

test('rights: profile ticks, team and approver group each give only their own right, at once', async () => {
  const cookie = await boss(), id = await addUser('kanya'), kanya = (await signIn('kanya')).cookie, team = await unitOf(cookie, 'NP-TAPC'), group = await groupOf(cookie, 'Production management'), management = await groupOf(cookie, 'Management');
  const is = async (expected, why) => assert.deepEqual((await me(kanya)).perms, { administer: false, approveRevisions: false, editGoalKpi: false, editBaseKpi: false, revisions: Object.keys(expected).length > 0, ...expected }, why);
  await is({}, 'nothing at first');
  await put(`/api/users/${id}`, { fullName: 'Kanya', baseKpi: true }, cookie); await is({}, 'Base KPIs need a team');
  await put(`/api/teams/${team.id}/members`, { add: [id] }, cookie); await is({ editBaseKpi: true });
  await put(`/api/approvers/${group.id}/members`, { add: [id] }, cookie); await is({ editBaseKpi: true }, 'the management of a department approves no version');
  const user = await me(kanya), all = await tree(cookie), idsOf = (codes) => codes.map((c) => all.find((u) => u.code === c).id).sort(); assert.equal(user.manages.length, 12, 'all sections of Production and the department itself'); assert.ok(idsOf(['PD', 'INJ-MAT', 'NP-TAPC']).every((x) => user.manages.some((t) => t.id === x)));
  assert.ok(canEditBaseKpi(user, team.id)); assert.ok(canEditList(user, team.id), 'management may prepare the lists of its teams'); assert.ok(!canEditList(user, (await unitOf(cookie, 'HR')).id)); assert.ok(canApproveList(user, team)); assert.ok(!canApproveList(user, await unitOf(cookie, 'PD')), 'the department itself goes to Management');
  await put(`/api/approvers/${management.id}/members`, { add: [id] }, cookie); await is({ editBaseKpi: true, approveRevisions: true });
  await put(`/api/users/${id}`, { fullName: 'Kanya', goalKpi: true }, cookie); await is({ approveRevisions: true, editGoalKpi: true, editBaseKpi: true }, 'the group is enough, without the tick');
  const row = (await call('/api/users', { cookie })).data.find((u) => u.id === id); assert.equal(row.teams[0].nameEn, team.nameEn); assert.deepEqual(row.approverGroups.map((g) => g.nameEn), ['Management', 'Production management']);
  await put(`/api/teams/${team.id}/members`, { remove: [id] }, cookie); await put(`/api/approvers/${management.id}/members`, { remove: [id] }, cookie); await is({ editGoalKpi: true, editBaseKpi: true }); await put(`/api/approvers/${group.id}/members`, { remove: [id] }, cookie); await is({ editGoalKpi: true }, 'removing works at once');
  await put(`/api/teams/${team.id}/members`, { add: [id] }, cookie);
  const [rows] = await pool.query('SELECT removed_at IS NULL AS now FROM team_member WHERE unit_id = ? AND user_id = ? ORDER BY id', [team.id, id]); assert.deepEqual(rows.map((r) => r.now), [0, 1], 'history is kept');
  await put(`/api/teams/${team.id}/members`, { remove: [id] }, cookie);
});

test('members: only active users, valid requests, and units that keep a list', async () => {
  const cookie = await boss(), id = await addUser('off', { is_active: 0 }), team = await unitOf(cookie, 'HR'), none = (await tree(cookie)).find((u) => !u.hasRegister), group = await groupOf(cookie, 'Management');
  const some = (await signIn('somchai')).data.id;
  assert.equal((await put(`/api/teams/${team.id}/members`, { add: [id] }, cookie)).code, 'MEMBERS'); assert.equal((await put(`/api/approvers/${group.id}/members`, { add: [id] }, cookie)).code, 'MEMBERS');
  assert.equal((await put(`/api/teams/${none.id}/members`, { add: [some] }, cookie)).code, 'MEMBERS');
  for (const body of [{ add: 'x' }, { add: ['1'] }, { add: [some], remove: [some] }]) assert.equal((await put(`/api/teams/${team.id}/members`, body, cookie)).code, 'MEMBERS');
  await Promise.all([1, 2, 3].map(() => put(`/api/teams/${team.id}/members`, { add: [some, some] }, cookie))); assert.equal((await unitOf(cookie, 'HR')).members, 1, 'added once');
  assert.equal((await put('/api/teams/999999/members', { add: [some] }, cookie)).status, 404); await put(`/api/teams/${team.id}/members`, { remove: [some] }, cookie);
});

test('only administrators change teams, approver groups and members', async () => {
  const { cookie } = await signIn('somchai'), team = await unitOf(cookie, 'HR'), group = await groupOf(cookie, 'Management');
  for (const [method, path] of [['POST', '/api/teams'], ['PUT', `/api/teams/${team.id}`], ['POST', `/api/teams/${team.id}/move`], ['POST', `/api/teams/${team.id}/close`], ['GET', `/api/teams/${team.id}/members`], ['PUT', `/api/teams/${team.id}/members`], ['POST', '/api/approvers'], ['PUT', `/api/approvers/${group.id}`], ['POST', `/api/approvers/${group.id}/archive`], ['PUT', `/api/approvers/${group.id}/members`]]) assert.equal((await call(path, { method, cookie, ...(method === 'GET' ? {} : { body: {} }) })).code, 'ROLE', `${method} ${path}`);
});

test('team profile: add, edit, no loops, an approver is required, and no silent overwrite', async () => {
  const cookie = await boss(), pd = await unitOf(cookie, 'PD'), group = await groupOf(cookie, 'Production management');
  const fresh = { code: 'pd-new', nameEn: 'New section', nameTh: 'ส่วนงานใหม่', kind: 'SECTION', parentId: pd.id, hasRegister: true, approverGroupId: group.id };
  assert.equal((await post('/api/teams', { ...fresh, approverGroupId: '' }, cookie)).code, 'approverGroupId'); assert.equal((await post('/api/teams', { ...fresh, kind: 'COMPANY' }, cookie)).code, 'kind'); assert.equal((await post('/api/teams', { ...fresh, code: 'ก' }, cookie)).code, 'code');
  assert.equal((await post('/api/teams', fresh, cookie)).status, 200); assert.equal((await post('/api/teams', fresh, cookie)).status, 409);
  const unit = await unitOf(cookie, 'PD-NEW'), path = `/api/teams/${unit.id}`;
  assert.equal((await post('/api/teams', { ...fresh, code: 'PD-SUB', kind: 'SUB_SECTION', parentId: unit.id }, cookie)).status, 200); const sub = await unitOf(cookie, 'PD-SUB');
  assert.equal((await put(path, formOf(unit, { parentId: unit.id }), cookie)).code, 'parentId'); assert.equal((await put(path, formOf(unit, { parentId: sub.id }), cookie)).code, 'parentId', 'not under a unit below it');
  assert.equal((await put(path, formOf(unit, { nameEn: 'Renamed' }), cookie)).status, 200); assert.equal((await put(path, formOf(unit, { nameEn: 'Older screen' }), cookie)).code, 'CHANGED');
  const id = (await signIn('somchai')).data.id; await put(`${path}/members`, { add: [id] }, cookie);
  assert.equal((await put(path, formOf(await unitOf(cookie, 'PD-NEW'), { hasRegister: false }), cookie)).code, 'hasRegister', 'members first');
  await put(`${path}/members`, { remove: [id] }, cookie); assert.equal((await put(path, formOf(await unitOf(cookie, 'PD-NEW'), { hasRegister: false }), cookie)).status, 200); assert.equal((await unitOf(cookie, 'PD-NEW')).approverGroupId, null);
  const company = (await tree(cookie)).find((u) => u.parentId === null); assert.equal((await put(`/api/teams/${company.id}`, formOf(company, { kind: 'SECTION', parentId: pd.id }), cookie)).code, 'kind');
});

test('org chart names: everyone signed in reads them, only administrators see what is to confirm, and they give no rights', async () => {
  await pool.query("INSERT INTO unit_person (unit_id, full_name, source_doc, check_note) SELECT id, 'Test somchai', 'Chart', 'spelling' FROM org_unit WHERE code = 'QC'");
  assert.equal((await call('/api/org-people')).status, 401);
  const boss = (await signIn('boss')).cookie, somchai = (await signIn('somchai')).cookie;
  assert.equal((await call('/api/org-people', { cookie: boss })).data[0].checkNote, 'spelling');
  const [seen] = (await call('/api/org-people', { cookie: somchai })).data;
  assert.equal(seen.fullName, 'Test somchai'); assert.ok(!('checkNote' in seen));
  assert.ok(!(await call('/api/auth/me', { cookie: somchai })).data.teams.some((t) => t.nameEn === 'Quality (QC)'));
});

test('two moves at once can’t make a loop', async () => {
  const cookie = await boss(), pd = await unitOf(cookie, 'PD'), make = async (code) => { await post('/api/teams', { code, nameEn: code, nameTh: code, kind: 'SECTION', parentId: pd.id }, cookie); return unitOf(cookie, code); };
  const a = await make('LOOP-A'), b = await make('LOOP-B');
  const both = await Promise.all([put(`/api/teams/${a.id}`, formOf(a, { parentId: b.id }), cookie), put(`/api/teams/${b.id}`, formOf(b, { parentId: a.id }), cookie)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
});

test('order, closing and opening a unit; a closed unit gives no rights', async () => {
  const cookie = await boss(), codes = async () => { const all = await tree(cookie), wh = all.find((u) => u.code === 'WH'); return all.filter((u) => u.parentId === wh.id).map((u) => u.code); }, [first, second] = await codes();
  await post(`/api/teams/${(await unitOf(cookie, second)).id}/move`, { direction: 'up', version: (await unitOf(cookie, second)).version }, cookie); assert.deepEqual((await codes()).slice(0, 2), [second, first]);
  const wh = await unitOf(cookie, 'WH'), close = async (code, closedOn) => { const u = await unitOf(cookie, code); return post(`/api/teams/${u.id}/close`, { closedOn, version: u.version }, cookie); };
  assert.equal((await close('WH', '2026-01-01')).code, 'closedOn', 'units below first'); assert.equal((await close('STI', '2026-01-01')).code, 'closedOn'); assert.equal((await close(first, 'soon')).status, 400);
  const id = await addUser('store', { edit_base_kpi: 1 }), store = (await signIn('store')).cookie, unit = await unitOf(cookie, first); await put(`/api/teams/${unit.id}/members`, { add: [id] }, cookie);
  assert.equal((await me(store)).teams.length, 1); await close(first, '2026-01-01'); assert.equal((await me(store)).teams.length, 0); assert.equal((await me(store)).perms.editBaseKpi, false);
  await close(first, ''); assert.equal((await me(store)).teams.length, 1, 'opened again'); assert.equal((await unitOf(cookie, 'WH')).version, wh.version);
});

test('approver groups: one primary, who must be a member; the rest are delegates', async () => {
  const cookie = await boss(), group = await groupOf(cookie, 'Quality management'), path = `/api/approvers/${group.id}/members`, [a, b] = [await addUser('prim-a'), await addUser('prim-b')];
  const roles = async () => (await groupOf(cookie, 'Quality management')).members.map((m) => [m.id, m.isPrimary]);
  assert.equal((await put(path, { add: [a], primary: b }, cookie)).code, 'PRIMARY'); assert.deepEqual(await roles(), [], 'nothing is saved when refused');
  assert.equal((await put(path, { primary: 'x' }, cookie)).code, 'MEMBERS');
  await put(path, { add: [a, b], primary: a }, cookie); assert.deepEqual(await roles(), [[a, true], [b, false]]);
  await put(path, { primary: b }, cookie); assert.deepEqual(await roles(), [[b, true], [a, false]]);
  await put(path, {}, cookie); assert.deepEqual(await roles(), [[b, true], [a, false]], 'left out changes nothing');
  await put(path, { remove: [b] }, cookie); assert.deepEqual(await roles(), [[a, false]], 'the primary who leaves isn’t replaced silently');
  await put(path, { add: [b], remove: [a], primary: null }, cookie); assert.deepEqual(await roles(), [[b, false]]); await put(path, { remove: [b] }, cookie);
});

test('approver groups: add, rename, use in a profile, and remove only when unused', async () => {
  const cookie = await boss(), name = { nameEn: 'Office management', nameTh: 'กลุ่มบริหารสำนักงาน' };
  assert.equal((await post('/api/approvers', { nameEn: 'x' }, cookie)).status, 400); assert.equal((await post('/api/approvers', name, cookie)).status, 200); assert.equal((await post('/api/approvers', name, cookie)).status, 409);
  const group = await groupOf(cookie, name.nameEn), hr = await unitOf(cookie, 'HR'), archive = (g) => post(`/api/approvers/${g.id}/archive`, {}, cookie);
  assert.equal((await put(`/api/approvers/${group.id}`, { ...name, nameTh: 'ใหม่', version: group.version }, cookie)).status, 200); assert.equal((await put(`/api/approvers/${group.id}`, { ...name, version: group.version }, cookie)).code, 'CHANGED');
  await put(`/api/teams/${hr.id}`, formOf(hr, { approverGroupId: group.id }), cookie); assert.deepEqual((await groupOf(cookie, name.nameEn)).units.map((u) => u.id), [hr.id]);
  assert.equal((await archive(group)).code, 'USED'); assert.equal((await archive(await groupOf(cookie, 'Management'))).code, 'USED');
  await put(`/api/teams/${hr.id}`, formOf(await unitOf(cookie, 'HR'), { approverGroupId: hr.approverGroupId }), cookie); assert.equal((await archive(group)).status, 200); assert.equal(await groupOf(cookie, name.nameEn), undefined);
  assert.equal((await put(`/api/teams/${hr.id}`, formOf(await unitOf(cookie, 'HR'), { approverGroupId: group.id }), cookie)).code, 'approverGroupId', 'a removed group can’t be chosen');
  assert.equal((await post('/api/approvers', name, cookie)).status, 200, 'its name is free again');
});

test('from outside STI: the invitation signs in, and only a genuine one', async () => {
  await addUser('far', { email: 'Far@example.com', remote_access: 1, must_change_password: 1 }); await addUser('near', { email: 'near@example.com' }); await addUser('chief', { is_admin: 1, email: 'chief@example.com', remote_access: 1 });
  const get = (path, token, extra = {}) => call(path, { headers: { 'X-Requested-With': 'sti-k', 'cf-ray': 'x', ...(token ? { 'cf-access-jwt-assertion': token } : {}), ...extra } }), me = async (token, extra) => { const r = await get('/api/auth/me', token, extra); return r.data?.username ?? r.code; };
  assert.equal(await me(invitation('far@example.com')), 'far'); assert.equal((await get('/api/teams', invitation('far@example.com'))).status, 200, 'no second sign-in and no password change');
  const good = invitation('far@example.com'), [head, , seal] = good.split('.'), forged = [head, Buffer.from(JSON.stringify({ email: 'far@example.com', aud: [AUD], iss: `https://${TEAM}`, exp: 9e9 })).toString('base64url'), seal].join('.');
  const none = [Buffer.from('{"alg":"none","kid":"k1"}').toString('base64url'), good.split('.')[1], ''].join('.');
  for (const [why, token, extra] of [['no token', null], ['only the e-mail header', null, { 'cf-access-authenticated-user-email': 'far@example.com' }], ['changed', forged], ['unsigned', none], ['expired', invitation('far@example.com', { exp: 1 })], ['another site', invitation('far@example.com', { aud: ['other'] })], ['another team', invitation('far@example.com', { iss: 'https://x.cloudflareaccess.com' })], ['another key', invitation('far@example.com', {}, strangers.privateKey)],
    ['not allowed outside', invitation('near@example.com')], ['administrator', invitation('chief@example.com')], ['unknown', invitation('nobody@example.com')]]) {
    assert.equal(await me(token, extra), 'NO_ACCOUNT', why); assert.equal((await get('/api/teams', token, extra)).status, 401, why);
  }
  const { cookie } = await signIn('near'); assert.equal((await get('/api/teams', null, { cookie })).status, 401, 'a session from inside doesn’t work outside');
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'far', password: PASSWORD }, headers: { 'X-Requested-With': 'sti-k', 'cf-ray': 'x' } })).code, 'REMOTE', 'passwords don’t work outside');
  await pool.query("UPDATE app_user SET is_active = 0 WHERE username = 'far'"); assert.equal(await me(good), 'NO_ACCOUNT', 'disabling works at once');
});

test('feedback: anyone sends, administrators read and tick off', async () => {
  const sales = (await signIn('somchai')).cookie, boss = (await signIn('boss')).cookie, list = async (state) => (await call(`/api/feedback?state=${state}`, { cookie: boss })).data.rows;
  assert.equal((await post('/api/feedback', { kind: 'X', message: 'a' }, sales)).code, 'kind'); assert.equal((await post('/api/feedback', { kind: 'IDEA', message: ' ' }, sales)).code, 'message');
  await post('/api/feedback', { kind: 'DATA', message: 'ราคาผิด', page: '#teams/1' }, sales); await post('/api/feedback', { kind: 'IDEA', message: 'x', page: 'javascript:alert(1)' }, sales);
  const [second, first] = await list('open'); assert.deepEqual([first.message, first.page, first.userName, second.page], ['ราคาผิด', '#teams/1', 'Test somchai', null]);
  assert.equal((await call('/api/feedback', { cookie: sales })).status, 403); assert.equal((await call(`/api/feedback/${first.id}`, { method: 'PUT', cookie: boss, body: { done: true } })).status, 200);
  assert.equal((await list('open')).length, 1); assert.equal((await list('done'))[0].id, first.id);
});

test('plain HTTP is sent to HTTPS, except the health check', async () => {
  const s = http.createServer(toHttps((_req, res) => res.end('app'))).listen(0); await new Promise((r) => s.once('listening', r));
  const at = `http://127.0.0.1:${s.address().port}`, r = await fetch(`${at}/x?y=1`, { redirect: 'manual' });
  assert.equal(r.status, 308); assert.equal(r.headers.get('location'), 'https://127.0.0.1/x?y=1');
  assert.equal(await (await fetch(`${at}/api/health`)).text(), 'app'); s.close();
});

// The library
const importLibrary = (file, ...more) => promisify(execFile)(process.execPath, ['scripts/import-library.js', file, ...more], { env: { ...env, DB_USER: env.TEST_DB_USER, DB_PASSWORD: env.TEST_DB_PASSWORD, DB_NAME: env.TEST_DB_NAME } }).then((r) => r.stdout, (e) => { throw new Error(e.stderr); });
const entryOf = async (cookie, code) => (await call(`/api/library?q=${code}`, { cookie })).data.rows.find((e) => e.code === code);
test('library import: check writes nothing, everything is a draft, and it can be repeated', async () => {
  const cookie = await boss(), sample = 'test/library-sample.json', count = async () => (await pool.query('SELECT COUNT(*) AS n FROM kpi_library'))[0][0].n;
  assert.match(await importLibrary(sample, '--check'), /nothing written/); assert.equal(await count(), 0);
  assert.match(await importLibrary(sample), /6 added, 0 updated, 1 JDs written/); assert.match(await importLibrary(sample), /0 added, 6 updated, 1 JDs written, 1 monthly lists written, 0 left alone/); assert.equal(await count(), 6);
  const [states] = await pool.query('SELECT DISTINCT status_code AS s, version_no AS v FROM kpi_definition'); assert.deepEqual(states.map((r) => ({ ...r })), [{ s: 'DRAFT', v: null }], 'nothing is approved because it was imported');
  const base = await entryOf(cookie, 'B-K1'); assert.equal(base.strategy.code, 'S1', 'the strategy follows from the parent'); assert.equal((await entryOf(cookie, 'B-K2')).strategy, null);
  const codes = async (query) => (await call(`/api/library?${query}`, { cookie })).data.rows.map((e) => e.code).sort(), units = await tree(cookie), id = (code) => units.find((u) => u.code === code).id;
  assert.deepEqual(await codes(`unit=${id('NP-TAPC')}`), ['B-K1', 'S-K1'], 'a KPI for Production includes its sub-sections'); assert.deepEqual(await codes(`unit=${id('HR')}`), ['B-K2']);
  assert.deepEqual(await codes(`strategy=${(await entryOf(cookie, 'S1')).id}&type=KPI`), ['B-K1', 'S-K1']); assert.deepEqual(await codes('q=%25'), [], 'a % is searched as a %'); const whole = (await call('/api/library?type=BASE_KPI&all=1', { cookie })).data; assert.equal(whole.rows.length, whole.total); assert.ok(whole.rows.every((e) => e.ownerUnitId)); assert.ok((await call('/api/library?type=DIRECTION', { cookie })).data.rows.every((e) => ['GOAL', 'STRATEGY'].includes(e.type)));
  const map = (await call('/api/strategy-map', { cookie })).data; assert.deepEqual(map.goals[0].below.map((s) => [s.code, s.kpis.length, s.below.length, s.actions.map((a) => a.tag)]), [['S1', 2, 0, ['GREEN']], ['S9', 0, 0, []]], 'key actions are text, not entries'); assert.equal(map.unlinked.baseKpis, 1);
  assert.deepEqual(map.statements.map((s) => [s.kind, s.textEn]), [['VISION', 'A sample vision.'], ['MISSION', null], ['VALUE', null]], 'approved text as loaded, once, although imported twice');
});
test('library: who may register and change what', async () => {
  const cookie = await boss(), team = await unitOf(cookie, 'HR'), other = await unitOf(cookie, 'QC'), goalId = await addUser('goalie', { edit_goal_kpi: 1 }), baseId = await addUser('basie', { edit_base_kpi: 1 }), strategist = (await signIn('goalie')).cookie, member = (await signIn('basie')).cookie; assert.ok(goalId);
  const base = { type: 'BASE_KPI', code: 'T-1', nameEn: 'Test', nameTh: 'ทดสอบ', ownerUnitId: team.id };
  assert.equal((await post('/api/library', base, member)).code, 'ROLE', 'not in the team yet'); await put(`/api/teams/${team.id}/members`, { add: [baseId] }, cookie);
  assert.equal((await post('/api/library', { ...base, ownerUnitId: other.id }, member)).code, 'ROLE'); assert.equal((await post('/api/library', { ...base, type: 'GOAL_KPI' }, member)).code, 'ROLE'); assert.equal((await post('/api/library', base, strategist)).code, 'ROLE'); assert.equal((await post('/api/library', base, cookie)).code, 'ROLE', 'an administrator has no right to KPIs');
  const auto = [await post('/api/library', { ...base, code: '' }, member), await post('/api/library', { ...base, code: undefined }, member)], coded = await Promise.all(auto.map(async (r) => (await call(`/api/library/${r.data.id}`, { cookie: member })).data.code)); assert.match(coded[0], /^BK-\d{3}$/, 'the system gives the code'); assert.equal(Number(coded[1].slice(3)), Number(coded[0].slice(3)) + 1);
  const made = await post('/api/library', { ...base, code: 't-1', goalFigure: 'TEAM', expectedUnits: [team.id] }, member); assert.equal(made.status, 200); assert.equal((await post('/api/library', base, member)).status, 409);
  const path = `/api/library/${made.data.id}`, now = async (c = member) => (await call(path, { cookie: c })).data, first = await now();
  assert.equal(first.code, 'T-1'); assert.equal(first.goalFigure, null, 'not a field of a Base KPI'); assert.equal(first.canEdit, true); assert.equal((await now(strategist)).canEdit, false); assert.deepEqual(first.expected.map((u) => u.id), [team.id]); assert.ok(first.missing.includes('formula'));
  const form = { ...first, formulaEn: 'A ÷ B', expectedUnits: [other.id] }; assert.equal((await put(path, form, strategist)).code, 'ROLE'); assert.equal((await put(path, form, member)).status, 200); assert.equal((await put(path, form, member)).code, 'CHANGED');
  const second = await now(); assert.equal(second.formulaEn, 'A ÷ B'); assert.deepEqual(second.expected.map((u) => u.id), [other.id]); assert.ok(!second.missing.includes('formula'));
  assert.equal((await put(path, { ...second, unit: 'x'.repeat(41) }, member)).code, 'unit'); assert.equal((await put(path, { ...second, direction: 'UP' }, member)).code, 'direction'); assert.equal((await put(path, { ...second, groupId: 999999 }, member)).code, 'groupId');
  await pool.query("UPDATE kpi_definition SET status_code = 'APPROVED', version_no = 1 WHERE library_id = ?", [made.data.id]); assert.equal((await put(path, await now(), member)).code, 'STATUS', 'an approved version can’t be changed'); assert.equal((await now()).canEdit, false);
  await put(`/api/teams/${team.id}/members`, { remove: [baseId] }, cookie);
});
test('team JD: read by all, kept by the team, and the reason for its KPIs', async () => {
  const cookie = await boss(), unit = await unitOf(cookie, 'NP-TAPC'), other = await unitOf(cookie, 'QC'), userId = await addUser('jdkeeper', { edit_base_kpi: 1 }), keeper = (await signIn('jdkeeper')).cookie, path = `/api/jds/${unit.id}`, get = async (c = keeper, p = path) => (await call(p, { cookie: c })).data;
  const seen = await get(); assert.equal(seen.status, 'DRAFT'); assert.equal(seen.canEdit, false, 'not in the team'); assert.deepEqual(seen.duties.map((d) => [d.roles, d.kpis.length, d.isSuggested]), [[[1], 2, false], [[1], 0, true]]);
  assert.deepEqual(seen.gaps, { kpis: [], duties: 1, items: [2] }); assert.equal((await put(path, seen, keeper)).code, 'ROLE'); assert.equal((await put(path, seen, cookie)).code, 'ROLE', 'an administrator has no right to it');
  const kpi = await entryOf(cookie, 'B-K1'), why = (await call(`/api/library/${kpi.id}`, { cookie })).data.duties; assert.deepEqual(why.map((d) => [d.unitEn, d.nameEn, d.roles]), [[unit.nameEn, 'Sample work', 'R1']]);
  await put(`/api/teams/${unit.id}/members`, { add: [userId] }, cookie); const jd = await get(); assert.equal(jd.canEdit, true);
  for (const [bad, code] of [[{ items: [{ no: 1 }] }, 'items'], [{ items: [jd.items[0], jd.items[0]] }, 'items'], [{ duties: [{ nameTh: ' ' }] }, 'nameTh'], [{ duties: [{ nameTh: 'x', roles: [7] }] }, 'roles'], [{ duties: [{ nameTh: 'x', kpis: [(await entryOf(cookie, 'S1')).id] }] }, 'kpis'], [{ duties: 'x' }, 'duties']]) assert.equal((await put(path, { ...jd, ...bad }, keeper)).code, code);
  assert.deepEqual(await get(), jd, 'a refused change leaves everything as it was');
  assert.equal((await put(path, { ...jd, roleEn: 'New role', duties: [{ ...jd.duties[0], roles: [2, 1], kpis: [] }] }, keeper)).status, 200); assert.equal((await put(path, jd, keeper)).code, 'CHANGED');
  const now = await get(); assert.equal(now.roleEn, 'New role'); assert.equal(now.roleTh, jd.roleTh); assert.deepEqual(now.duties.map((d) => d.roles), [[1, 2]]); assert.deepEqual(now.gaps.kpis, [kpi.id], 'its KPI has lost its reason');
  assert.equal((await call('/api/jds', { cookie })).data.find((t) => t.id === unit.id).duties, 1);
  // A team without a JD starts one.
  await put(`/api/teams/${other.id}/members`, { add: [userId] }, cookie); const none = await get(keeper, `/api/jds/${other.id}`); assert.equal(none.status, null); assert.equal(none.canEdit, true);
  assert.equal((await put(`/api/jds/${other.id}`, { ...none, roleTh: 'บทบาท' }, keeper)).status, 200); assert.equal((await put(`/api/jds/${other.id}`, { ...none, roleTh: 'บทบาท' }, keeper)).code, 'CHANGED'); assert.equal((await get(keeper, `/api/jds/${other.id}`)).status, 'DRAFT');
  await pool.query("UPDATE jd SET status_code = 'APPROVED', version_no = 1 WHERE unit_id = ?", [other.id]); const approved = await get(keeper, `/api/jds/${other.id}`); assert.equal(approved.canEdit, false); assert.equal((await put(`/api/jds/${other.id}`, approved, keeper)).code, 'STATUS');
  assert.equal((await call('/api/jds/999999', { cookie })).status, 404); await Promise.all([unit, other].map((u) => put(`/api/teams/${u.id}/members`, { remove: [userId] }, cookie)));
});
test('library: links follow Goal, strategy and KPI, without loops', async () => {
  const cookie = (await signIn('goalie')).cookie, id = async (code) => (await entryOf(cookie, code)).id, add = (type, code, more) => post('/api/library', { type, code, nameEn: code, nameTh: code, ...more }, cookie), [goal, s1, kpi, baseKpi] = await Promise.all(['GOAL-1', 'S1', 'S-K1', 'B-K1'].map(id));
  assert.equal((await add('STRATEGY', 'X-1', {})).code, 'parentId', 'a strategy needs a Goal'); assert.equal((await add('STRATEGY', 'X-1', { parentId: s1 })).code, 'parentId', 'nothing but KPIs below a strategy'); assert.equal((await add('STRATEGY', 'X-1', { parentId: kpi })).code, 'parentId');
  assert.equal((await add('GOAL_KPI', 'X-1', { parentId: s1 })).code, 'parentId'); assert.equal((await add('GOAL_KPI', 'X-1', { parentId: baseKpi })).code, 'parentId'); assert.equal((await add('GOAL_KPI', 'X-1', { strategyId: kpi })).code, 'strategyId'); assert.equal((await add('GOAL_KPI', 'X-1', { parentId: 999999 })).code, 'parentId');
  const child = (await add('GOAL_KPI', 'X-1', { parentId: kpi, strategyId: goal })).data.id, get = async (x) => (await call(`/api/library/${x}`, { cookie })).data; assert.deepEqual((await get(child)).trail.map((t) => t.code), ['GOAL-1']);
  assert.equal((await put(`/api/library/${kpi}`, { ...(await get(kpi)), parentId: child }, cookie)).code, 'parentId', 'no loop'); assert.equal((await put(`/api/library/${kpi}`, { ...(await get(kpi)), parentId: kpi }, cookie)).code, 'parentId', 'not under itself');
  const s2 = (await add('STRATEGY', 'S2', { parentId: goal })).data.id; assert.equal((await put(`/api/library/${s1}`, { ...(await get(s1)), parentId: s2 }, cookie)).code, 'parentId', 'a strategy can’t move under another');
  await put(`/api/library/${kpi}`, { ...(await get(kpi)), nameEn: 'Changed by a person' }, cookie); assert.match(await importLibrary('test/library-sample.json'), /5 updated, 0 JDs written, 1 monthly lists written, 2 left alone: S-K1, JD NP-TAPC/); assert.equal((await get(kpi)).nameEn, 'Changed by a person');
});
test('versions: the team revises, Management approves, and the approved one stays live until then', async () => {
  const cookie = await boss(), unit = await unitOf(cookie, 'NP-TAPC'), group = await groupOf(cookie, 'Production management'), management = await groupOf(cookie, 'Management'), [keeper, md, both] = await Promise.all(['v-keeper', 'v-md', 'v-both'].map((n) => addUser(n)));
  await put(`/api/approvers/${group.id}/members`, { add: [keeper, both] }, cookie); await put(`/api/approvers/${management.id}/members`, { add: [md, both] }, cookie);
  const [k, m, b, other] = await Promise.all(['v-keeper', 'v-md', 'v-both', 'somchai'].map(async (n) => (await signIn(n)).cookie)), step = (action, items, c, comment) => post(`/api/revisions/${action}`, { items, comment }, c);
  const made = await post('/api/library', { type: 'BASE_KPI', code: 'V-1', nameEn: 'Version one', nameTh: 'ฉบับหนึ่ง', ownerUnitId: unit.id }, k); assert.equal(made.status, 200, 'the group in the team profile keeps its Base KPIs');
  const id = made.data.id, path = `/api/library/${id}`, get = async (c = k, query = '') => (await call(path + query, { cookie: c })), ref = async (query = '') => [{ kind: 'library', id, version: (await get(k, query)).data.version }];
  assert.equal((await step('submit', await ref(), k)).code, 'MISSING'); const groupId = (await pool.query('SELECT id FROM kpi_group LIMIT 1'))[0][0].id, full = { definitionEn: 'd', formulaEn: 'f', unit: '%', direction: 'HIGHER', frequency: 'MONTHLY', dataSourceEn: 's', groupId };
  await put(path, { ...(await get()).data, ...full }, k); assert.equal((await step('submit', await ref(), m)).code, 'ROLE', 'Management approves, it doesn’t submit for a team'); assert.equal((await step('approve', await ref(), m)).code, 'STATUS', 'a draft can’t be approved');
  const old = await ref(); assert.equal((await step('submit', old, k)).status, 200); assert.equal((await step('submit', old, k)).code, 'CHANGED'); assert.equal((await put(path, (await get()).data, k)).code, 'STATUS', 'locked while it waits');
  assert.equal((await step('approve', await ref(), k)).code, 'ROLE'); assert.equal((await step('approve', await ref(), cookie)).code, 'ROLE', 'an administrator approves nothing'); assert.equal((await step('return', await ref(), m)).code, 'comment');
  assert.equal((await step('return', await ref(), m, 'Say which parts')).status, 200); let now = (await get()).data; assert.deepEqual([now.status, now.revision.note.comment, now.revision.can.submit], ['DRAFT', 'Say which parts', true]);
  await step('submit', await ref(), k); await step('take-back', await ref(), k); assert.equal((await get()).data.status, 'DRAFT'); await step('submit', await ref(), k); const [one, two] = await Promise.all([ref(), ref()]), both1 = await Promise.all([step('approve', one, m), step('approve', two, m)]); assert.deepEqual(both1.map((r) => r.status).sort(), [200, 400], 'approved once');
  now = (await get()).data; assert.deepEqual([now.status, now.versionNo, now.canEdit, now.revision.can.revise], ['APPROVED', 1, false, true]);
  // A revision stays apart until it is approved.
  assert.equal((await step('revise', await ref(), other)).code, 'ROLE'); assert.equal((await step('revise', await ref(), k)).status, 200); assert.equal((await step('revise', await ref(), k)).code, 'STATUS', 'one at a time');
  await put(path, { ...(await get(k, '?revision=1')).data, nameEn: 'Version two' }, k); assert.equal((await get()).data.nameEn, 'Version one'); assert.equal((await entryOf(cookie, 'V-1')).nameEn, 'Version one'); assert.equal((await get(k, '?revision=1')).data.nameEn, 'Version two');
  assert.equal((await get(other, '?revision=1')).status, 403); assert.equal((await get(other)).data.revision.open, null, 'others aren’t told'); assert.equal((await get(m)).data.revision.open, 'DRAFT');
  assert.equal((await step('submit', await ref('?revision=1'), b)).code, 'comment', 'a change needs its reason'); assert.equal((await step('submit', await ref('?revision=1'), b, 'Clearer name')).status, 200); assert.equal((await step('approve', await ref('?revision=1'), b)).code, 'SELF', 'nobody approves what they submitted');
  const list = async (c) => (await call('/api/revisions', { cookie: c })).data.find((r) => r.code === 'V-1'); assert.deepEqual([(await list(m)).canDecide, (await list(b)).canDecide, (await list(m)).comment, await list(other)], [true, false, 'Clearer name', undefined]);
  assert.equal((await step('approve', await ref('?revision=1'), m)).status, 200); now = (await get()).data; assert.deepEqual([now.nameEn, now.versionNo, now.revision.versions.map((v) => v.versionNo)], ['Version two', 2, [2, 1]]);
  await step('revise', await ref(), k); assert.equal((await step('discard', await ref('?revision=1'), k)).status, 200); assert.equal((await get()).data.versionNo, 2); assert.equal((await get(k, '?revision=1')).status, 404);
  // The JD, together with a KPI: all or nothing.
  const jdPath = `/api/jds/${unit.id}`, jd = async (query = '') => (await call(jdPath + query, { cookie: k })).data, jdRef = async (query = '') => ({ kind: 'jd', id: unit.id, version: (await jd(query)).version }), first = await jd();
  await step('revise', await ref(), k); await put(path, { ...(await get(k, '?revision=1')).data, unit: '' }, k);
  await put(jdPath, { ...first, duties: first.duties.map((d) => ({ ...d, isSuggested: true })) }, k); assert.equal((await step('submit', [await jdRef()], k)).code, 'MISSING', 'suggested work is confirmed first'); await put(jdPath, { ...(await jd()), duties: first.duties.map((d) => ({ ...d, isSuggested: false })) }, k);
  assert.equal((await step('submit', [await jdRef(), ...(await ref('?revision=1'))], k, 'x')).code, 'MISSING'); assert.equal((await jd()).status, 'DRAFT', 'nothing was sent'); await step('discard', await ref('?revision=1'), k);
  await step('submit', [await jdRef()], k); assert.equal((await put(jdPath, await jd(), k)).code, 'STATUS'); assert.equal((await step('approve', [await jdRef()], m)).status, 200); const live = await jd(); assert.deepEqual([live.status, live.versionNo], ['APPROVED', 1]);
  await step('revise', [await jdRef()], k); const next = await jd('?revision=1'); assert.deepEqual([next.items, next.duties, next.roleEn], [live.items, live.duties, live.roleEn], 'copied with its links'); await put(jdPath, { ...next, roleEn: 'Next role', duties: [next.duties[0]] }, k);
  assert.equal((await jd()).roleEn, live.roleEn); await step('submit', [await jdRef('?revision=1')], k, 'New role'); await step('approve', [await jdRef('?revision=1')], m); assert.deepEqual([(await jd()).roleEn, (await jd()).versionNo], ['Next role', 2]);
  assert.match(await importLibrary('test/library-sample.json'), /JD NP-TAPC/, 'the import leaves approved versions alone'); assert.equal((await jd()).roleEn, 'Next role');
  for (const bad of [[], 'x', [{ kind: 'user', id: 1 }], [{ kind: 'jd', id: '1' }]]) assert.equal((await step('approve', bad, m)).code, 'items'); assert.equal((await step('constructor', await ref(), m)).status, 404); assert.equal((await step('approve', await ref(), other)).code, 'ROLE');
  const [logged] = await pool.query("SELECT action_code AS a FROM approval_log WHERE kind_code = 'JD' ORDER BY id"); assert.deepEqual(logged.map((r) => r.a), ['SUBMIT', 'APPROVE', 'SUBMIT', 'APPROVE']);
  await put(`/api/approvers/${group.id}/members`, { remove: [keeper, both] }, cookie); await put(`/api/approvers/${management.id}/members`, { remove: [md, both] }, cookie);
});
test('monthly lists: plan, submit, approve, and later KPI versions change nothing', async () => {
  const cookie = await boss(), unit = await unitOf(cookie, 'HR'), management = await groupOf(cookie, 'Management'), [a, b, c, d] = await Promise.all(['l-member', 'l-md', 'l-md2', 'l-other'].map((n) => addUser(n)));
  await put(`/api/teams/${unit.id}/members`, { add: [a, b] }, cookie); await put(`/api/approvers/${management.id}/members`, { add: [b, c] }, cookie);
  const [m, md, md2, other] = await Promise.all(['l-member', 'l-md', 'l-md2', 'l-other'].map(async (n) => (await signIn(n)).cookie)), path = `/api/lists/${unit.id}/2027`, get = async (k = m, q = '') => (await call(path + q, { cookie: k })).data;
  const step = async (action, k, comment) => { const l = await get(m); return post(`/api/revisions/${action}`, { items: [{ kind: 'list', id: l.registerId, version: l.version }], comment }, k); }, version = async () => (await get()).version;
  const [group] = (await pool.query('SELECT id FROM kpi_group LIMIT 1'))[0], [[s1]] = await pool.query("SELECT id FROM kpi_library WHERE code = 'S1'"), kpi = async (code, type, status = 'APPROVED') => { const [r] = await pool.query('INSERT INTO kpi_library SET ?', [{ code, type_code: type, owner_unit_id: type === 'BASE_KPI' ? unit.id : null }]); await pool.query('INSERT INTO kpi_definition SET ?', [{ library_id: r.insertId, name_en: code, name_th: code, unit: '%', direction_code: 'HIGHER', formula_en: 'a/b', status_code: status, version_no: status === 'APPROVED' ? 1 : null, kpi_group_id: group.id, strategy_library_id: s1.id }]); return r.insertId; };
  const goal = await kpi('L-G', 'GOAL_KPI'), bases = await kpi('L-B', 'BASE_KPI'), raw = await kpi('L-D', 'BASE_KPI', 'DRAFT'), set = async (id, months, more = {}, k = m) => put(`${path}/kpis/${id}`, { version: await version(), months, targetType: 'NUMBER', target: '90', weight: id === goal ? '60' : '40', owner: 'Head', ...more }, k), off = async (id, months) => post(`${path}/kpis/${id}/take-off`, { version: await version(), months }, m);
  assert.equal((await call(`/api/lists/${unit.id}/2026`, { cookie: m })).status, 404, 'starts with 2027'); assert.equal((await call(`/api/lists/${unit.id}/2028`, { cookie: m })).status, 404);
  assert.equal((await post(path, {}, other)).code, 'ROLE'); assert.equal((await post(path, {}, m)).status, 200); assert.equal((await post(path, {}, m)).code, 'STATUS'); assert.equal((await step('submit', m)).code, 'MISSING', 'an empty list');
  assert.equal((await set(goal, [1], {}, other)).code, 'ROLE'); assert.equal((await set(goal, [])).code, 'months'); assert.equal((await set(goal, [13])).code, 'months'); assert.equal((await set(goal, [1], { target: 'x' })).code, 'target'); assert.equal((await set(goal, [1], { weight: '-1' })).code, 'weight'); assert.equal((await set(s1.id, [1])).status, 404, 'only KPIs');
  const stale = await version(); assert.equal((await set(goal, [1, 2])).status, 200); assert.equal((await put(`${path}/kpis/${goal}`, { version: stale, months: [1] }, m)).code, 'CHANGED');
  assert.deepEqual((await get()).missing.map((x) => [x.month, x.what]), [[1, 'base'], [1, 'total'], [2, 'base'], [2, 'total']]); await set(raw, [1, 2], { weight: '', owner: '', targetType: 'REPORT', report: '' });
  assert.deepEqual((await get()).missing.filter((x) => x.month === 1).map((x) => x.what), ['approval', 'target', 'weight', 'owner']); await off(raw, [1, 2]); assert.equal((await off(raw, [1])).status, 404); await set(bases, [1, 2], { targetType: 'REPORT', report: 'Baseline', target: '5' });
  const weigh = async (months, list) => put(`${path}/weights`, { version: await version(), months, weights: list.map(([id, weight]) => ({ id, weight })) }, m); assert.equal((await weigh([1], [[goal, '60'], [bases, '39.9']])).status, 200); assert.deepEqual((await get()).missing.map((x) => [x.month, x.what]), [[1, 'total']], 'exactly 100'); assert.equal((await step('submit', m)).code, 'MISSING');
  assert.equal((await weigh([1], [[goal, '101'], [bases, '1']])).code, 'weight'); assert.equal((await weigh([1], [[goal, '100']])).code, 'months', 'every KPI of the month'); assert.equal((await weigh([1, 2], [[goal, '66.67'], [bases, '33.33']])).status, 200);
  // The month a member sees on My teams: the draft until something is approved, then what is approved.
  const mine = async (k = m, q = '') => call(`/api/months/mine${q}`, { cookie: k }), seen = async (q) => { const { data } = await mine(m, q), [t] = data.teams; return [data.year, data.month, t.status, t.versionNo, t.items.length]; };
  assert.deepEqual(await seen(), [2027, 1, 'DRAFT', null, 2], 'before 2027 starts: its January'); assert.deepEqual((await mine()).data.before, null); assert.deepEqual((await mine(other)).data.teams, [], 'only the teams someone is in'); for (const q of ['?year=2026&month=12', '?year=2027&month=13', '?year=2027']) assert.equal((await mine(m, q)).status, 404);
  let l = await get(); assert.deepEqual(l.missing, []); assert.equal(l.items.find((i) => i.type === 'BASE_KPI').target, null, 'a report has no number'); assert.equal((await get(other)).status, null, 'others don’t see a draft'); assert.equal((await get(md)).status, 'DRAFT');
  // Approval by the group in the team profile, never by the one who submitted.
  assert.equal((await step('submit', md2)).code, 'ROLE'); assert.equal((await step('submit', md)).status, 200); assert.equal((await set(goal, [3])).code, 'STATUS', 'locked while it waits'); assert.equal((await step('approve', md)).code, 'SELF'); assert.equal((await step('approve', m)).code, 'ROLE');
  const waits = async (k) => (await call('/api/revisions', { cookie: k })).data.filter((r) => r.kind === 'list' && r.unitId === unit.id).map((r) => r.canDecide); assert.deepEqual([await waits(md2), await waits(md), await waits(m), await waits(other)], [[true], [false], [false], []]);
  assert.equal((await step('return', md2, 'Weights?')).status, 200); assert.equal((await get()).revision.note.comment, 'Weights?'); await step('submit', m); assert.equal((await step('approve', md2)).status, 200);
  l = await get(other); assert.deepEqual([l.status, l.versionNo, l.ready, l.items.length], ['APPROVED', 1, [1, 2], 4]); const row = (await call('/api/lists?year=2027', { cookie: other })).data.units.find((u) => u.id === unit.id); assert.deepEqual(row.next, [{ year: 2027, month: 1, ready: true }, { year: 2027, month: 2, ready: true }]); assert.equal(row.canEdit, false);
  // A new version of a KPI: approved months keep theirs, copied months get the new one and ask to confirm a changed formula.
  await pool.query("UPDATE kpi_definition SET status_code = 'SUPERSEDED' WHERE library_id = ?", [goal]); await pool.query('INSERT INTO kpi_definition SET ?', [{ library_id: goal, name_en: 'L-G', name_th: 'L-G', unit: '%', direction_code: 'HIGHER', formula_en: 'a/c', status_code: 'APPROVED', version_no: 2 }]);
  assert.equal((await get()).items[0].versionNo, 1); assert.equal((await step('revise', m)).status, 200); const copy = async (from, until, kpis = [goal, bases]) => post(`${path}/copy`, { version: await version(), from, until, kpis }, m);
  assert.equal((await copy(2, 2)).code, 'months'); assert.equal((await copy(0, 1)).code, 'EMPTY', 'no year before'); assert.equal((await copy(1, 4)).status, 200); l = await get(); const at = (month, id) => l.items.find((i) => i.month === month && i.libraryId === id);
  assert.deepEqual([at(2, goal).versionNo, at(3, goal).versionNo, at(3, goal).needsCheck, at(3, bases).needsCheck, at(4, goal).target], [1, 2, true, false, 90]); assert.equal((await copy(1, 4)).code, 'EMPTY', 'nothing is overwritten'); assert.deepEqual(l.missing.map((x) => x.what), ['check', 'check']);
  await set(goal, [3, 4], { target: '95', weight: '66.67' }); assert.equal((await step('submit', m)).code, 'comment'); assert.equal((await get(other)).items.length, 4, 'the approved list stays'); assert.equal((await get(m, '?live=1')).versionNo, 1);
  // Time passes: changes look forward only.
  await set(goal, [2], { target: '99' }); clock = '2027-02-10'; assert.deepEqual(await seen(), [2027, 2, 'APPROVED', 1, 2]); assert.deepEqual([(await mine()).data.teams[0].items.find((i) => i.libraryId === goal)].map((i) => [i.target, i.versionNo, i.formulaEn]), [[90, 1, 'a/b']], 'the running month shows what was approved, not the draft'); assert.deepEqual(await seen('?year=2027&month=3'), [2027, 3, 'DRAFT', null, 2]); assert.deepEqual(await seen('?year=2027&month=9'), [2027, 9, null, null, 0]); assert.deepEqual((await get()).missing.map((x) => [x.month, x.what]), [[2, 'started']]); assert.equal((await step('submit', m, 'Up to April')).code, 'MISSING'); assert.equal((await post(`${path}/restore`, { version: await version() }, m)).status, 200); l = await get(); assert.deepEqual([at(2, goal).target, at(2, goal).versionNo, l.missing], [90, 1, []]);
  assert.equal((await set(goal, [2])).code, 'LOCKED', 'an approved KPI stays until the month ends'); assert.equal((await off(bases, [2, 3])).code, 'LOCKED'); assert.equal((await weigh([2], [[goal, '50'], [bases, '50']])).code, 'LOCKED'); assert.equal((await set(raw, [1])).code, 'LOCKED', 'a month that has passed'); assert.equal((await copy(0, 1)).code, 'EMPTY');
  const extra = await kpi('L-X', 'BASE_KPI'); assert.equal((await set(extra, [2])).code, 'LOCKED', 'nothing is added during the month'); await weigh([3, 4], [[goal, '60'], [bases, '40']]); assert.equal((await step('submit', m, 'Up to April')).status, 200); assert.equal((await step('approve', md2)).status, 200); l = await get(other); assert.deepEqual([l.versionNo, l.ready, l.lockedMonths], [2, [1, 2, 3, 4], [1, 2]]);
  // Submitted in time but approved too late: the running month doesn't change.
  await step('revise', m); await set(goal, [3], { target: '97' }); await step('submit', m, 'March'); clock = '2027-03-02'; assert.equal((await step('approve', md2)).code, 'STARTED'); assert.equal((await step('return', md2, 'Too late')).status, 200); await post(`${path}/restore`, { version: await version() }, m); await step('discard', m); clock = '2027-02-10';
  await step('revise', m); assert.equal((await step('discard', m)).status, 200); assert.equal((await get()).versionNo, 2);
  // Next year opens in November, and January can copy December.
  await pool.query('UPDATE kpi_list_item i JOIN kpi_list v ON v.id = i.list_id SET i.month_no = 12 WHERE v.version_no = 2 AND v.register_id = ? AND i.month_no = 4', [l.registerId]); clock = '2027-10-31'; assert.equal((await call(`/api/lists/${unit.id}/2028`, { cookie: m })).status, 404); clock = '2027-11-01';
  const next = `/api/lists/${unit.id}/2028`; await post(next, {}, m); const v28 = (await call(next, { cookie: m })).data.version; assert.equal((await post(`${next}/copy`, { version: v28, from: 0, until: 2, kpis: [goal, bases] }, m)).status, 200); assert.equal((await call(next, { cookie: m })).data.items.length, 4); clock = '2026-12-28';
  const choices = (await call(`${path}/choices`, { cookie: m })).data; assert.ok(choices.find((k) => k.code === 'L-B').suggested); assert.ok(!choices.find((k) => k.code === 'B-K1').suggested); assert.equal(choices.some((k) => k.code === 'S1'), false);
  assert.match(await importLibrary('test/library-sample.json'), /monthly lists written/); const tapc = await unitOf(cookie, 'NP-TAPC'), loaded = (await call(`/api/lists/${tapc.id}/2027`, { cookie: md })).data; assert.deepEqual([loaded.status, loaded.items.length], ['DRAFT', 6], 'the import plans the months it names');
  assert.deepEqual(listMissing([], [], 2027, { year: 2026, month: 12 }).map((x) => x.what), ['empty']); await put(`/api/approvers/${management.id}/members`, { remove: [b, c] }, cookie); await put(`/api/teams/${unit.id}/members`, { remove: [a, b] }, cookie);
});
test('trial settings work only in development, and open an earlier year', () => {
  const trial = { TRY_FIRST_YEAR: '2026', TRY_DATE: '2027-02-05' }, dev = appConfig({ ...trial, ENVIRONMENT_NAME: 'Development' }), live = appConfig(trial); assert.deepEqual([dev.firstYear, dev.today(), live.firstYear, live.today], [2026, '2027-02-05', undefined, undefined]);
  assert.deepEqual(yearsOpen({ year: 2026, month: 12, first: 2026 }), [2026, 2027]); assert.deepEqual(yearsOpen({ year: 2026, month: 12 }), [2027]);
});

test('scoring: every kind of KPI at each limit', () => {
  const level = (direction, target, value, targetMax = null) => levelOf({ targetType: 'NUMBER', direction, target, targetMax }, { value })?.level;
  assert.deepEqual([89.9, 89.996, 90, 99.99, 100, 109.99, 110].map((v) => level('HIGHER', 100, v)), ['FAIL', 'FAIL', 'PARTIAL', 'PARTIAL', 'PASS', 'PASS', 'BEYOND']); assert.equal(level('HIGHER', 0.3, 0.27), 'PARTIAL', 'no rounding trouble');
  assert.deepEqual([[2, 0], [2, 1.8], [2, 2], [2, 2.2], [2, 2.3], [0, 0], [0, 1]].map(([t, v]) => level('LOWER', t, v)), ['BEYOND', 'BEYOND', 'PASS', 'PARTIAL', 'FAIL', 'PASS', 'FAIL']);
  assert.deepEqual([4, 5, 7, 7.1].map((v) => level('RANGE', 5, v, 7)), ['FAIL', 'PASS', 'PASS', 'FAIL']); assert.equal(level('HIGHER', 5, null), undefined);
  const report = (delivered) => levelOf({ targetType: 'REPORT' }, { value: 5, delivered })?.level; assert.deepEqual([report(true), report(false), report(null)], ['PASS', 'FAIL', undefined]);
  assert.deepEqual([1, 3, 6, 12].map((m) => ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'].map((frequency) => isDue({ targetType: 'NUMBER', frequency }, m))), [[true, false, false, false], [true, true, false, false], [true, true, true, false], [true, true, true, true]]); assert.ok(isDue({ targetType: 'REPORT', frequency: 'YEARLY' }, 1));
  const one = (weight, points, due = true) => ({ weight, due, score: points === null ? null : { points } }); assert.equal(scoreOf([one(60, 100), one(40, 50)]), 80); assert.equal(scoreOf([one(40, 100), one(40, 0), one(20, 0, false)]), 50, 'what isn’t due doesn’t count'); assert.equal(scoreOf([one(50, null)]), null);
});

test('monthly results: management enters, members read, someone else confirms, and a closed month stays', async () => {
  const cookie = await boss(), unit = await unitOf(cookie, 'QC'), [lead, member, second] = [await addUser('r-lead', { edit_base_kpi: 1 }), await addUser('r-member'), await addUser('r-second')]; await addUser('r-other');
  await put(`/api/teams/${unit.id}/members`, { add: [lead, member] }, cookie); await put(`/api/approvers/${unit.approverGroupId}/members`, { add: [lead, second] }, cookie);
  const [l, m, s, o] = await Promise.all(['r-lead', 'r-member', 'r-second', 'r-other'].map(async (n) => (await signIn(n)).cookie)), at = (month) => `/api/results/${unit.id}/2027/${month}`, get = async (k = l, month = 1) => (await call(at(month), { cookie: k })).data;
  const kpi = async (code, type, more = {}) => { const [r] = await pool.query('INSERT INTO kpi_library SET ?', [{ code, type_code: type, owner_unit_id: type === 'BASE_KPI' ? unit.id : null }]); const [d] = await pool.query('INSERT INTO kpi_definition SET ?', [{ library_id: r.insertId, name_en: code, name_th: code, unit: '%', direction_code: 'HIGHER', frequency_code: 'MONTHLY', formula_en: 'a/b', status_code: 'APPROVED', version_no: 1, ...more }]); return [r.insertId, d.insertId]; };
  const goal = await kpi('R-G', 'GOAL_KPI'), base = await kpi('R-B', 'BASE_KPI'), quarter = await kpi('R-Q', 'BASE_KPI', { frequency_code: 'QUARTERLY' }), [reg] = await pool.query('INSERT INTO kpi_register (unit_id, year_no) VALUES (?, 2027)', [unit.id]);
  const list = async (no) => { const [v] = await pool.query("INSERT INTO kpi_list (register_id, version_no, status_code) VALUES (?, ?, 'APPROVED')", [reg.insertId, no]); for (const month of [1, 2, 3]) for (const [[lib, def], weight, more] of [[goal, 40, { target_type: 'NUMBER', target_value: 90 }], [base, 40, { target_type: 'REPORT', report_text: 'Baseline' }], [quarter, 20, { target_type: 'NUMBER', target_value: 10 }]]) await pool.query('INSERT INTO kpi_list_item SET ?', [{ list_id: v.insertId, month_no: month, library_id: lib, definition_id: def, weight, owner_title: 'Head', ...more }]); return v.insertId; }; const v1 = await list(1);
  const log = async (id, body, k = l, month = 1) => put(`${at(month)}/kpis/${id}`, { version: (await get(l, month)).results.version, ...body }, k), step = async (name, k, body = {}, month = 1) => post(`${at(month)}/${name}`, { version: (await get(l, month)).results.version, ...body }, k);
  assert.equal((await log(goal[0], { value: '95' })).code, 'NOT_STARTED'); clock = '2027-01-20';
  assert.equal((await log(goal[0], { value: '95' }, m)).code, 'ROLE', 'members only read'); assert.equal((await log(goal[0], { value: '95' }, o)).code, 'ROLE'); assert.equal((await log(goal[0], { value: '95' }, cookie)).code, 'ROLE', 'an administrator has no KPI rights'); assert.equal((await log(goal[0], { value: 'x' })).code, 'value'); assert.equal((await log(goal[0], {})).code, 'value'); assert.equal((await log(base[0], { value: '3' })).code, 'delivered'); assert.equal((await log(base[0], { delivered: 'yes' })).code, 'evidence');
  assert.equal((await log(goal[0], { value: '80' })).status, 200); assert.equal((await put(`${at(1)}/kpis/${goal[0]}`, { version: 1, value: '1' }, l)).code, 'CHANGED'); assert.equal((await log(goal[0], { value: '85.5' })).status, 200);
  let r = await get(m); const of = (id) => r.results.items.find((i) => i.libraryId === id); assert.deepEqual([of(goal[0]).result.value, of(goal[0]).history.length, of(goal[0]).score.level, of(goal[0]).score.achievement, of(quarter[0]).due, r.results.score, r.can.log], [85.5, 2, 'PARTIAL', 95, false, 50, false]); assert.equal((await get(o)).results, null, 'a running month is for the team');
  const home = (await call('/api/months/mine', { cookie: m })).data.teams.find((t) => t.id === unit.id); assert.deepEqual([home.results.entered, home.results.due, home.items.length], [1, 2, 3]);
  assert.deepEqual(r.missing.map((x) => [x.code, x.what]).sort(), [['R-B', 'result'], ['R-G', 'comment']]); await log(goal[0], { value: '85.5', comment: 'Machine down' }); await log(base[0], { delivered: 'yes', evidence: 'DOC-1', value: '3' }); assert.equal((await step('submit', l)).code, 'NOT_OVER'); clock = '2027-02-03';
  // A new version of the list for later months doesn't touch the month being entered.
  await pool.query("UPDATE kpi_list SET status_code = 'SUPERSEDED' WHERE id = ?", [v1]); await list(2); assert.equal((await get()).results.items[0].result?.value ?? null, 85.5); await pool.query('UPDATE kpi_list_item SET target_value = 50 WHERE library_id = ? AND list_id <> ?', [goal[0], v1]); assert.equal((await get()).results.items.find((i) => i.libraryId === goal[0]).target, 90);
  const todo = async (k) => (await call('/api/todo', { cookie: k })).data, lines = (d) => d.results.filter((x) => x.unit.id === unit.id).map((x) => [x.month, x.over, x.missing]); assert.deepEqual(lines(await todo(l)), [[1, true, 0], [2, false, 2]], 'January to submit, February to enter'); assert.deepEqual((await todo(m)).results, [], 'members enter nothing'); assert.deepEqual((await todo(m)).plan.map((p) => p.months.map((x) => x.month)), [[4]], 'March is approved, April is not'); assert.deepEqual(await todo(o), { results: [], plan: [] });
  assert.equal((await step('confirm', s)).code, 'STATUS'); assert.equal((await step('submit', m)).code, 'ROLE'); assert.equal((await step('submit', l)).status, 200); assert.equal((await log(goal[0], { value: '99' })).code, 'STATUS'); assert.equal((await step('confirm', l)).code, 'SELF'); assert.equal((await step('confirm', m)).code, 'ROLE');
  assert.equal((await call('/api/results/waiting', { cookie: s })).data.length, 1); assert.equal((await call('/api/results/waiting', { cookie: l })).data.length, 0); assert.equal((await step('return', s)).code, 'comment'); assert.equal((await step('return', s, { comment: 'Check R-G' })).status, 200); assert.equal((await get()).results.comment, 'Check R-G');
  await step('submit', l); assert.equal((await step('take-back', l)).status, 200); await step('submit', l); assert.equal((await step('confirm', s)).status, 200); r = await get(o); assert.deepEqual([r.results.status, r.results.score, of(goal[0]).score.level], ['CLOSED', 75, 'PARTIAL'], 'everyone reads a closed month');
  // The board: the last month that is over, by default. Others see a team once its month is closed.
  const board = async (k, q = '') => (await call(`/api/board${q}`, { cookie: k })).data, here = (x) => x.units.find((u) => u.id === unit.id); let b = await board(o); assert.deepEqual([b.year, b.month, b.over, b.company.closed, b.company.average, here(b).score, here(b).levels.PARTIAL, b.failed.length], [2027, 1, true, 1, 75, 75, 1, 0]); assert.deepEqual(b.trend.map((t) => [t.month, t.average, t.teams]), [[1, 75, 1]]); assert.ok(b.units.some((u) => !u.planned));
  const kpiNow = async () => (await call('/api/months/mine', { cookie: m })).data.teams.find((t) => t.id === unit.id).items.find((i) => i.libraryId === goal[0]); let k = await kpiNow(); assert.deepEqual([k.result, k.last.result.value, k.last.score.level], [null, 85.5, 'PARTIAL'], 'no result yet: the month before is shown'); const own = (await call('/api/months/mine', { cookie: m })).data.teams.find((t) => t.id === unit.id); assert.deepEqual([own.trend, own.previous], [[{ month: 1, score: 75 }], { status: 'CLOSED', score: 75 }]);
  await log(goal[0], { value: '10' }, l, 2); k = await kpiNow(); assert.deepEqual([k.result.value, k.last], [10, null]); b = await board(o, '?year=2027&month=2'); assert.deepEqual([here(b).planned, here(b).status, here(b).levels, here(b).before, b.failed.length, b.company.average], [true, null, null, 75, 0, null]); b = await board(m, '?year=2027&month=2'); assert.deepEqual([here(b).status, b.failed.map((f) => [f.code, f.again]), b.over], ['OPEN', [['R-G', false]], false]); assert.equal((await call('/api/board?year=2025&month=1', { cookie: m })).status, 404);
  assert.equal((await log(goal[0], { value: '99' })).code, 'STATUS'); assert.equal((await step('reopen', s, { comment: 'x' })).code, 'ROLE'); assert.equal((await step('reopen', cookie, { comment: 'Wrong figure' })).status, 200); r = await get(); assert.deepEqual([r.results.status, of(goal[0]).history.length], ['OPEN', 3]);
  assert.equal((await call('/api/results?year=2027&month=1', { cookie: o })).data.units.find((u) => u.id === unit.id).month, null); assert.equal((await call(at(13), { cookie: l })).status, 404); assert.equal((await post(`${at(9)}/submit`, { version: 1 }, l)).code, 'NO_LIST');
  clock = '2026-12-28'; await put(`/api/approvers/${unit.approverGroupId}/members`, { remove: [lead, second] }, cookie); await put(`/api/teams/${unit.id}/members`, { remove: [lead, member] }, cookie);
});

test('the data dictionary matches the database and explains every column', async () => {
  const { markdown, missing } = await dictionary(pool);
  assert.deepEqual(missing, []);
  assert.equal((await readFile(new URL('../Doc/data-dictionary.md', import.meta.url), 'utf8')).replaceAll('\r\n', '\n'), markdown, 'run: npm run docs:dictionary');
});

test('changes are logged without passwords', async () => {
  const [rows] = await pool.query('SELECT action, detail FROM audit_log');
  const actions = new Set(rows.map((r) => r.action));
  for (const a of ['SIGN_IN', 'SIGN_IN_REFUSED', 'SIGN_OUT', 'CREATE', 'UPDATE', 'RESET_PASSWORD', 'CHANGE_PASSWORD']) assert.ok(actions.has(a), a);
  assert.ok(!JSON.stringify(rows).includes('scrypt$') && !JSON.stringify(rows).includes(PASSWORD));
});
