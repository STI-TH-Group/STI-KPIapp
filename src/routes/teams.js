// The team tree. Everyone who signs in reads it; administrators keep it until the org chart of Phase 1.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { changeMembers, readChanges } from '../members.js';
import { can, need } from '../perm.js';
import { changed, diff, idOf, notFound, readDate, readNumber, readText } from '../records.js';

export const KINDS = ['COMPANY', 'DEPARTMENT', 'SECTION', 'SUB_SECTION', 'WORK_GROUP'];
const refuse = (message, code) => { throw new ApiError(400, message, code); };

export function teamsRouter(pool) {
  const router = express.Router(), admin = need('administer');

  router.get('/teams', async (_req, res) => {
    const [[revision]] = await pool.query("SELECT id, revision_no AS revisionNo, source_doc AS sourceDoc, effective_from AS effectiveFrom FROM org_revision WHERE status_code = 'APPROVED'");
    const [units] = await pool.query(
      `SELECT u.id, u.code, u.name_en AS nameEn, u.name_th AS nameTh, u.closed_on AS closedOn, (u.closed_on IS NOT NULL AND u.closed_on <= CURDATE()) AS isClosed, u.version, u.has_register AS hasRegister,
         p.parent_unit_id AS parentId, p.kind_code AS kind, p.is_staff AS isStaff, p.head_title AS headTitle, p.headcount, p.note, p.approver_group_id AS approverGroupId,
         (SELECT COUNT(*) FROM team_member m WHERE m.unit_id = u.id AND m.removed_at IS NULL) AS members
       FROM org_placement p JOIN org_unit u ON u.id = p.unit_id
       WHERE p.revision_id = ? ORDER BY p.sort_order, u.id`, [revision.id]);
    ok(res, { revision, units: units.map((u) => ({ ...u, isClosed: Boolean(u.isClosed), isStaff: Boolean(u.isStaff), hasRegister: Boolean(u.hasRegister) })) });
  });

  // Names on the org chart. What is still to confirm is for administrators only.
  router.get('/org-people', async (req, res) => {
    const [rows] = await pool.query('SELECT unit_id AS unitId, full_name AS fullName, title, is_head AS isHead, source_doc AS sourceDoc, check_note AS checkNote FROM unit_person ORDER BY unit_id, sort_order, id');
    ok(res, rows.map(({ checkNote, ...p }) => ({ ...p, isHead: Boolean(p.isHead), ...(can(req.user, 'administer') ? { checkNote } : {}) })));
  });

  /** One change of the tree at a time: two moves at once could otherwise make a loop. */
  const change = (fn) => tx(pool, async (db) => {
    const [[revision]] = await db.query("SELECT id FROM org_revision WHERE status_code = 'APPROVED' FOR UPDATE");
    const [rows] = await db.query('SELECT u.id, u.code, u.name_en, u.name_th, u.has_register, u.closed_on, u.version, p.parent_unit_id, p.kind_code, p.is_staff, p.head_title, p.headcount, p.note, p.approver_group_id, p.sort_order FROM org_placement p JOIN org_unit u ON u.id = p.unit_id WHERE p.revision_id = ? ORDER BY p.sort_order, u.id', [revision.id]);
    const units = new Map(rows.map((r) => [r.id, r]));
    return fn({ db, revisionId: revision.id, units, find: (id, version) => { const u = units.get(idOf(id)); if (!u) throw notFound(); if (u.version !== Number(version)) throw changed(); return u; } });
  });

  function read(body, isCompany) {
    const text = readText(body, { nameEn: ['name_en', 120, 'English name', true], nameTh: ['name_th', 120, 'Thai name', true], headTitle: ['head_title', 120, 'Title of the head'], note: ['note', 255, 'Note'] });
    const { name_en, name_th, ...place } = text;
    if (isCompany ? body.kind !== 'COMPANY' : !KINDS.includes(body?.kind) || body.kind === 'COMPANY') refuse('Choose a level · กรุณาเลือกระดับ', 'kind');
    return { unit: { name_en, name_th, has_register: !isCompany && body.hasRegister === true ? 1 : 0 }, place: { ...place, kind_code: body.kind, is_staff: body.isStaff === true ? 1 : 0, headcount: readNumber(body.headcount, 'Headcount · จำนวนคน', 'headcount', { max: 9999, digits: 1 }) } };
  }
  function parentOf(units, value, unit) {
    const parent = units.get(Number(value));
    if (!parent) refuse('Choose the unit above · กรุณาเลือกหน่วยงานที่สังกัด', 'parentId');
    if (parent.closed_on && parent.id !== unit?.parent_unit_id) refuse('The unit above is closed · หน่วยงานที่สังกัดปิดแล้ว', 'parentId');
    for (let p = parent; p; p = units.get(p.parent_unit_id)) if (p.id === unit?.id) refuse('A unit can’t be placed under itself · หน่วยงานอยู่ใต้ตัวเองไม่ได้', 'parentId');
    return parent.id;
  }
  // Every KPI list has an approver. A unit without a list needs none.
  async function approverOf(db, body, unit) {
    if (!unit.has_register) return null;
    const [[group]] = await db.query('SELECT id FROM approver_group WHERE id = ? AND archived_at IS NULL FOR SHARE', [Number(body.approverGroupId) || 0]);
    if (!group) refuse('Choose who approves the KPI list · กรุณาเลือกกลุ่มผู้อนุมัติ', 'approverGroupId');
    return group.id;
  }

  router.post('/teams', admin, async (req, res) => {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code)) refuse('Code: 2 to 20 of A–Z, 0–9, dash · รหัสใช้ A–Z, 0–9 และขีด 2–20 ตัว', 'code');
    const { unit, place } = read(req.body, false);
    const id = await change(async ({ db, revisionId, units }) => {
      const parent_unit_id = parentOf(units, req.body.parentId);
      place.approver_group_id = await approverOf(db, req.body, unit);
      const [r] = await db.query('INSERT INTO org_unit SET ?', [{ code, ...unit, created_by: req.user.id, updated_by: req.user.id }]).catch((e) => { if (e.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'This code is already used · รหัสนี้มีอยู่แล้ว', 'code'); throw e; });
      const sort_order = Math.max(0, ...[...units.values()].map((u) => u.sort_order)) + 1;
      await db.query('INSERT INTO org_placement SET ?', [{ revision_id: revisionId, unit_id: r.insertId, parent_unit_id, sort_order, ...place }]);
      await audit(db, req, 'CREATE', 'unit', r.insertId, { code, ...unit, parent_unit_id, ...place });
      return r.insertId;
    });
    ok(res, { id }, 'Unit added · เพิ่มหน่วยงานแล้ว');
  });

  router.put('/teams/:id', admin, async (req, res) => {
    await change(async ({ db, revisionId, units, find }) => {
      const before = find(req.params.id, req.body?.version), isCompany = before.parent_unit_id === null, { unit, place } = read(req.body, isCompany);
      place.parent_unit_id = isCompany ? null : parentOf(units, req.body.parentId, before);
      place.approver_group_id = await approverOf(db, req.body, unit);
      if (before.has_register && !unit.has_register) {
        const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM team_member WHERE unit_id = ? AND removed_at IS NULL', [before.id]);
        if (n) refuse('Remove its members first · กรุณานำสมาชิกออกก่อน', 'hasRegister');
      }
      const changes = diff(before, { ...unit, ...place });
      await db.query('UPDATE org_unit SET ?, version = version + 1, updated_by = ? WHERE id = ?', [unit, req.user.id, before.id]);
      await db.query('UPDATE org_placement SET ? WHERE revision_id = ? AND unit_id = ?', [place, revisionId, before.id]);
      if (Object.keys(changes).length) await audit(db, req, 'UPDATE', 'unit', before.id, changes);
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });

  // Changes places with the neighbour above or below, under the same unit.
  router.post('/teams/:id/move', admin, async (req, res) => {
    await change(async ({ db, revisionId, units, find }) => {
      const unit = find(req.params.id, req.body?.version), same = [...units.values()].filter((u) => u.parent_unit_id === unit.parent_unit_id);
      const other = same[same.indexOf(unit) + (req.body.direction === 'up' ? -1 : 1)];
      if (!other) return;
      for (const [u, order] of [[unit, other.sort_order], [other, unit.sort_order]]) await db.query('UPDATE org_placement SET sort_order = ? WHERE revision_id = ? AND unit_id = ?', [order, revisionId, u.id]);
      await audit(db, req, 'MOVE', 'unit', unit.id, { direction: req.body.direction === 'up' ? 'up' : 'down' });
    });
    ok(res);
  });

  // closedOn empty opens the unit again.
  router.post('/teams/:id/close', admin, async (req, res) => {
    const closedOn = readDate(req.body?.closedOn, 'Closed from', 'closedOn');
    await change(async ({ db, units, find }) => {
      const unit = find(req.params.id, req.body?.version);
      if (unit.parent_unit_id === null) refuse('The company can’t be closed · ปิดบริษัทไม่ได้', 'closedOn');
      const parent = units.get(unit.parent_unit_id);
      if (parent.closed_on && (!closedOn || closedOn > parent.closed_on)) refuse('Open the unit above first · กรุณาเปิดหน่วยงานที่สังกัดก่อน', 'closedOn');
      if (closedOn && [...units.values()].some((u) => u.parent_unit_id === unit.id && (!u.closed_on || u.closed_on > closedOn))) refuse('Close or move the units below it first · กรุณาปิดหรือย้ายหน่วยงานข้างใต้ก่อน', 'closedOn');
      await db.query('UPDATE org_unit SET closed_on = ?, version = version + 1, updated_by = ? WHERE id = ?', [closedOn, req.user.id, unit.id]);
      await audit(db, req, closedOn ? 'CLOSE' : 'REOPEN', 'unit', unit.id, { closed_on: [unit.closed_on, closedOn] });
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });

  router.get('/teams/:id/members', admin, async (req, res) => {
    const [rows] = await pool.query('SELECT user_id AS id FROM team_member WHERE unit_id = ? AND removed_at IS NULL', [idOf(req.params.id)]);
    ok(res, rows.map((r) => r.id));
  });

  router.put('/teams/:id/members', admin, async (req, res) => {
    const changes = readChanges(req.body);
    await change(async ({ db, units }) => {
      const unit = units.get(idOf(req.params.id));
      if (!unit) throw notFound();
      if (changes.add.length && (!unit.has_register || unit.closed_on)) refuse('This unit has no members · หน่วยงานนี้ไม่มีสมาชิก', 'MEMBERS');
      await changeMembers(db, req, 'team_member', 'unit_id', 'unit', unit.id, changes);
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });
  return router;
}
