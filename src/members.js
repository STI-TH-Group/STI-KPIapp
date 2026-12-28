// Members of a team and of an approver group are kept the same way.
import { ApiError, audit } from './http.js';

const refuse = (message) => { throw new ApiError(400, message, 'MEMBERS'); };
const idList = (value = []) => {
  if (!Array.isArray(value) || value.length > 200 || !value.every((v) => Number.isInteger(v) && v > 0)) refuse('Request isn’t valid');
  return [...new Set(value)];
};
/** Screens send only the differences, so two administrators working at once don't undo each other. */
export function readChanges(body) {
  const add = idList(body?.add), remove = idList(body?.remove);
  if (add.some((id) => remove.includes(id))) refuse('Request isn’t valid');
  return { add, remove };
}

/** Runs inside a transaction that has locked the team or group. Adding a member twice, or removing someone who isn't one, changes nothing. */
export async function changeMembers(db, req, table, column, entity, id, { add, remove }) {
  const [rows] = await db.query('SELECT user_id FROM ?? WHERE ?? = ? AND removed_at IS NULL', [table, column, id]);
  const now = new Set(rows.map((r) => r.user_id)), added = add.filter((x) => !now.has(x)), removed = remove.filter((x) => now.has(x));
  if (added.length) {
    const [users] = await db.query('SELECT id FROM app_user WHERE id IN (?) AND is_active = 1', [added]);
    if (users.length !== added.length) refuse('Only active users can be added · เพิ่มได้เฉพาะผู้ใช้ที่เปิดใช้งาน');
    await db.query('INSERT INTO ?? (??, user_id, added_by) VALUES ?', [table, column, added.map((x) => [id, x, req.user.id])]);
  }
  if (removed.length) await db.query('UPDATE ?? SET removed_at = NOW(), removed_by = ? WHERE ?? = ? AND user_id IN (?) AND removed_at IS NULL', [table, req.user.id, column, id, removed]);
  if (added.length || removed.length) await audit(db, req, 'MEMBERS', entity, id, { added, removed });
}
