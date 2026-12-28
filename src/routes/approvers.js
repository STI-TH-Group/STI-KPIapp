// Approver groups: who approves KPI lists. The profile of each team names one group. Everyone reads them; administrators keep them.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { changeMembers, readChanges } from '../members.js';
import { need } from '../perm.js';
import { changed, diff, idOf, notFound, readText } from '../records.js';

const read = (body) => readText(body, { nameEn: ['name_en', 120, 'English name', true], nameTh: ['name_th', 120, 'Thai name', true] });
const duplicate = (e) => { if (e.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'This name is already used · ชื่อนี้มีอยู่แล้ว', 'nameEn'); throw e; };

export function approversRouter(pool) {
  const router = express.Router(), admin = need('administer');

  router.get('/approvers', async (_req, res) => {
    const [groups] = await pool.query('SELECT id, name_en AS nameEn, name_th AS nameTh, is_management AS isManagement, version FROM approver_group WHERE archived_at IS NULL ORDER BY is_management DESC, name_en');
    const [members] = await pool.query('SELECT m.group_id AS groupId, u.id, u.full_name AS fullName, u.is_active AS isActive, m.is_primary AS isPrimary FROM approver_member m JOIN app_user u ON u.id = m.user_id WHERE m.removed_at IS NULL ORDER BY m.is_primary DESC, u.full_name');
    const [units] = await pool.query(`SELECT p.approver_group_id AS groupId, u.id, u.name_en AS nameEn, u.name_th AS nameTh FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' JOIN org_unit u ON u.id = p.unit_id
      WHERE u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY p.sort_order, u.id`);
    const people = Map.groupBy(members, (m) => m.groupId), lists = Map.groupBy(units, (u) => u.groupId);
    ok(res, groups.map((g) => ({ ...g, isManagement: Boolean(g.isManagement), members: (people.get(g.id) ?? []).map(({ groupId, ...m }) => ({ ...m, isActive: Boolean(m.isActive), isPrimary: Boolean(m.isPrimary) })), units: (lists.get(g.id) ?? []).map(({ groupId, ...u }) => u) })));
  });

  /** A group, locked until the change is done. */
  async function find(db, id) {
    const [[group]] = await db.query('SELECT * FROM approver_group WHERE id = ? AND archived_at IS NULL FOR UPDATE', [idOf(id)]);
    if (!group) throw notFound();
    return group;
  }

  router.post('/approvers', admin, async (req, res) => {
    const row = read(req.body), [r] = await pool.query('INSERT INTO approver_group SET ?', [{ ...row, created_by: req.user.id, updated_by: req.user.id }]).catch(duplicate);
    await audit(pool, req, 'CREATE', 'approver_group', r.insertId, row);
    ok(res, { id: r.insertId }, 'Group added · เพิ่มกลุ่มแล้ว');
  });

  router.put('/approvers/:id', admin, async (req, res) => {
    const row = read(req.body);
    await tx(pool, async (db) => {
      const before = await find(db, req.params.id), changes = diff(before, row);
      if (before.version !== Number(req.body?.version)) throw changed();
      if (!Object.keys(changes).length) return;
      await db.query('UPDATE approver_group SET ?, version = version + 1, updated_by = ? WHERE id = ?', [row, req.user.id, before.id]).catch(duplicate);
      await audit(db, req, 'UPDATE', 'approver_group', before.id, changes);
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });

  router.post('/approvers/:id/archive', admin, async (req, res) => {
    await tx(pool, async (db) => {
      const group = await find(db, req.params.id);
      if (group.is_management) throw new ApiError(400, 'Management approves the Goal KPIs and can’t be removed · กลุ่มผู้บริหารอนุมัติ KPI ตามเป้าหมาย จึงนำออกไม่ได้', 'USED');
      const [[used]] = await db.query('SELECT u.name_en AS name FROM org_placement p JOIN org_unit u ON u.id = p.unit_id WHERE p.approver_group_id = ? LIMIT 1', [group.id]);
      if (used) throw new ApiError(400, `Still approves ${used.name}. Choose another group in that team’s profile first · ยังเป็นผู้อนุมัติของหน่วยงาน กรุณาเลือกกลุ่มอื่นก่อน`, 'USED');
      await db.query('UPDATE approver_group SET archived_at = NOW(), updated_by = ? WHERE id = ?', [req.user.id, group.id]);
      await audit(db, req, 'ARCHIVE', 'approver_group', group.id);
    });
    ok(res, null, 'Removed · นำออกแล้ว');
  });

  router.put('/approvers/:id/members', admin, async (req, res) => {
    const changes = readChanges(req.body), { primary } = req.body; // primary left out = no change, null = none
    if (primary !== undefined && primary !== null && !(Number.isInteger(primary) && primary > 0)) throw new ApiError(400, 'Request isn’t valid', 'MEMBERS');
    await tx(pool, async (db) => {
      const group = await find(db, req.params.id);
      await changeMembers(db, req, 'approver_member', 'group_id', 'approver_group', group.id, changes);
      if (primary === undefined) return;
      const [members] = await db.query('SELECT id, user_id AS userId, is_primary AS isPrimary FROM approver_member WHERE group_id = ? AND removed_at IS NULL', [group.id]);
      const before = members.find((m) => m.isPrimary)?.userId ?? null;
      if (primary !== null && !members.some((m) => m.userId === primary)) throw new ApiError(400, 'The primary approver must be a member · ผู้อนุมัติหลักต้องเป็นสมาชิกของกลุ่ม', 'PRIMARY');
      if (before === primary) return;
      await db.query('UPDATE approver_member SET is_primary = 0 WHERE group_id = ? AND removed_at IS NULL', [group.id]);
      if (primary !== null) await db.query('UPDATE approver_member SET is_primary = 1 WHERE group_id = ? AND user_id = ? AND removed_at IS NULL', [group.id, primary]);
      await audit(db, req, 'PRIMARY', 'approver_group', group.id, { primary: [before, primary] });
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });
  return router;
}
