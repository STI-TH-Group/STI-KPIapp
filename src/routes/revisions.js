// Approvals: what is waiting, and every step from draft to approved. Several can be sent or decided at once; then all succeed or none does.
import express from 'express';
import { tx } from '../db.js';
import { ok } from '../http.js';
import { canEditEntry, missingOf, readLinks, strategyOf } from '../library.js';
import { listMissing, nowOf, readItems } from '../lists.js';
import { can, canApproveList, canEditBaseKpi, canEditList, need } from '../perm.js';
import { ACTIONS, JD_COUNTS, jdMissing, readComment, readRefs } from '../revisions.js';

const DONE = { revise: 'New version started · เริ่มฉบับใหม่แล้ว', discard: 'Discarded · ยกเลิกฉบับแก้ไขแล้ว', submit: 'Submitted · ส่งอนุมัติแล้ว', 'take-back': 'Taken back · ดึงกลับแล้ว', return: 'Returned · ส่งกลับแล้ว', approve: 'Approved, now live · อนุมัติแล้ว มีผลใช้งาน' };

export function revisionsRouter(pool) {
  const router = express.Router();

  // Every open version this person may edit or decide on.
  router.get('/revisions', async (req, res) => {
    const manager = can(req.user, 'approveRevisions'), last = (kind, id) => `(SELECT l.comment FROM approval_log l WHERE l.kind_code = '${kind}' AND l.record_id = ${id} ORDER BY l.id DESC LIMIT 1)`;
    const shared = (r, kind) => `${r}.version, ${r}.status_code AS status, ${r}.submitted_by AS submitterId, ${r}.submitted_at AS submittedAt, s.full_name AS submittedBy, ${last(kind, `${r}.id`)} AS comment`;
    const [entries] = await pool.query(`SELECT l.id, l.code, l.type_code AS type, l.owner_unit_id AS unitId, o.name_en AS unitEn, o.name_th AS unitTh, d.name_en AS nameEn, d.name_th AS nameTh, d.kpi_group_id AS groupId, d.parent_library_id AS parentId, d.strategy_library_id AS strategyId, d.definition_en AS definitionEn, d.definition_th AS definitionTh, d.formula_en AS formulaEn, d.formula_th AS formulaTh,
      d.unit, d.direction_code AS direction, d.frequency_code AS frequency, d.goal_figure_code AS goalFigure, d.data_source_en AS dataSourceEn, d.data_source_th AS dataSourceTh, EXISTS (SELECT 1 FROM kpi_definition a WHERE a.library_id = l.id AND a.status_code = 'APPROVED') AS isRevision, ${shared('d', 'LIBRARY')}
      FROM kpi_definition d JOIN kpi_library l ON l.id = d.library_id LEFT JOIN org_unit o ON o.id = l.owner_unit_id LEFT JOIN app_user s ON s.id = d.submitted_by WHERE d.status_code IN ('DRAFT','SUBMITTED') AND l.retired_at IS NULL ORDER BY l.type_code, l.sort_order, l.code`);
    const [jds] = await pool.query(`SELECT j.unit_id AS id, j.unit_id AS unitId, u.name_en AS unitEn, u.name_th AS unitTh, j.role_en, j.role_th, ${JD_COUNTS}, EXISTS (SELECT 1 FROM jd a WHERE a.unit_id = j.unit_id AND a.status_code = 'APPROVED') AS isRevision, ${shared('j', 'JD')}
      FROM jd j JOIN org_unit u ON u.id = j.unit_id LEFT JOIN app_user s ON s.id = j.submitted_by WHERE j.status_code IN ('DRAFT','SUBMITTED') AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY u.name_en`);
    const [lists] = await pool.query(`SELECT v.id AS listId, r.id, r.unit_id AS unitId, r.year_no AS year, u.name_en AS unitEn, u.name_th AS unitTh, p.approver_group_id AS approverGroupId, a.id AS liveId, a.id IS NOT NULL AS isRevision, ${shared('v', 'LIST')}
      FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id JOIN org_unit u ON u.id = r.unit_id JOIN org_placement p ON p.unit_id = u.id JOIN org_revision o ON o.id = p.revision_id AND o.status_code = 'APPROVED' LEFT JOIN kpi_list a ON a.register_id = r.id AND a.status_code = 'APPROVED' LEFT JOIN app_user s ON s.id = v.submitted_by
      WHERE v.status_code IN ('DRAFT','SUBMITTED') AND u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY u.name_en, r.year_no`), mine = lists.filter((l) => canEditList(req.user, l.unitId) || canApproveList(req.user, l));
    const links = await readLinks(pool), items = Map.groupBy(await readItems(pool, mine.flatMap((l) => [l.listId, l.liveId].filter(Boolean))), (i) => i.listId), now = nowOf(req);
    const row = (kind, r, canEdit, more, approver = manager) => ({ kind, id: r.id, version: r.version, status: r.status, unitId: r.unitId, unitEn: r.unitEn, unitTh: r.unitTh, isRevision: Boolean(r.isRevision), submittedBy: r.submittedBy, submittedAt: r.submittedAt, comment: r.comment, canEdit, approves: approver, canDecide: approver && r.status === 'SUBMITTED' && r.submitterId !== req.user.id, isOwn: r.submitterId === req.user.id, ...more });
    const all = [...mine.map((l) => row('list', l, canEditList(req.user, l.unitId), { type: 'LIST', code: '', year: l.year, nameEn: `Monthly KPIs ${l.year}`, nameTh: `KPI รายเดือน ${l.year}`, missing: listMissing(items.get(l.listId) ?? [], items.get(l.liveId) ?? [], l.year, now) }, canApproveList(req.user, l))), ...jds.map((j) => row('jd', j, canEditBaseKpi(req.user, j.id), { type: 'JD', code: '', nameEn: 'Team JD', nameTh: 'JD ของทีม', missing: jdMissing(j) })),
      ...entries.map((e) => row('library', e, canEditEntry(req.user, e.type, e.unitId), { type: e.type, code: e.code, nameEn: e.nameEn, nameTh: e.nameTh, missing: missingOf(e.type, e, strategyOf(links, e)) }))];
    ok(res, all.filter((r) => r.canEdit || (r.approves && r.status === 'SUBMITTED')));
  });

  router.post('/revisions/:action', need('revisions'), async (req, res, next) => {
    const { action } = req.params; if (!Object.hasOwn(ACTIONS, action)) return next();
    const refs = readRefs(req.body?.items), comment = readComment(req.body?.comment, action === 'return', 'Say what should change · กรุณาระบุสิ่งที่ต้องแก้ไข');
    await tx(pool, async (db) => {
      await db.query("SELECT id FROM org_revision WHERE status_code = 'APPROVED' FOR UPDATE"); // one at a time, as for every change of links
      for (const ref of refs) await ACTIONS[action](db, req, ref, comment);
    });
    ok(res, null, DONE[action]);
  });
  return router;
}
