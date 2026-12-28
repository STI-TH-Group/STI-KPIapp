// Approvals: what is waiting, and every step from draft to approved. Several can be sent or decided at once; then all succeed or none does.
import express from 'express';
import { tx } from '../db.js';
import { ok } from '../http.js';
import { canEditEntry, missingOf, readLinks, strategyOf } from '../library.js';
import { can, canEditBaseKpi, need } from '../perm.js';
import { ACTIONS, JD_COUNTS, jdMissing, readComment, readRefs } from '../revisions.js';

const DONE = { revise: 'New version started · เริ่มฉบับใหม่แล้ว', discard: 'Discarded · ยกเลิกฉบับแก้ไขแล้ว', submit: 'Submitted · ส่งอนุมัติแล้ว', 'take-back': 'Taken back · ดึงกลับแล้ว', return: 'Returned · ส่งกลับแล้ว', approve: 'Approved, now live · อนุมัติแล้ว มีผลใช้งาน' };

export function revisionsRouter(pool) {
  const router = express.Router();

  // Every open version this person may edit or decide on.
  router.get('/revisions', async (req, res) => {
    const approver = can(req.user, 'approveRevisions'), last = (kind, id) => `(SELECT l.comment FROM approval_log l WHERE l.kind_code = '${kind}' AND l.record_id = ${id} ORDER BY l.id DESC LIMIT 1)`;
    const shared = (r, kind) => `${r}.version, ${r}.status_code AS status, ${r}.submitted_by AS submitterId, ${r}.submitted_at AS submittedAt, s.full_name AS submittedBy, ${last(kind, `${r}.id`)} AS comment`;
    const [entries] = await pool.query(`SELECT l.id, l.code, l.type_code AS type, l.owner_unit_id AS unitId, o.name_en AS unitEn, o.name_th AS unitTh, d.name_en AS nameEn, d.name_th AS nameTh, d.kpi_group_id AS groupId, d.parent_library_id AS parentId, d.strategy_library_id AS strategyId, d.definition_en AS definitionEn, d.definition_th AS definitionTh, d.formula_en AS formulaEn, d.formula_th AS formulaTh,
      d.unit, d.direction_code AS direction, d.frequency_code AS frequency, d.goal_figure_code AS goalFigure, d.data_source_en AS dataSourceEn, d.data_source_th AS dataSourceTh, EXISTS (SELECT 1 FROM kpi_definition a WHERE a.library_id = l.id AND a.status_code = 'APPROVED') AS isRevision, ${shared('d', 'LIBRARY')}
      FROM kpi_definition d JOIN kpi_library l ON l.id = d.library_id LEFT JOIN org_unit o ON o.id = l.owner_unit_id LEFT JOIN app_user s ON s.id = d.submitted_by WHERE d.status_code IN ('DRAFT','SUBMITTED') AND l.retired_at IS NULL ORDER BY l.type_code, l.sort_order, l.code`);
    const [jds] = await pool.query(`SELECT j.unit_id AS id, j.unit_id AS unitId, u.name_en AS unitEn, u.name_th AS unitTh, j.role_en, j.role_th, ${JD_COUNTS}, EXISTS (SELECT 1 FROM jd a WHERE a.unit_id = j.unit_id AND a.status_code = 'APPROVED') AS isRevision, ${shared('j', 'JD')}
      FROM jd j JOIN org_unit u ON u.id = j.unit_id LEFT JOIN app_user s ON s.id = j.submitted_by WHERE j.status_code IN ('DRAFT','SUBMITTED') AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) ORDER BY u.name_en`);
    const links = await readLinks(pool);
    const row = (kind, r, canEdit, more) => ({ kind, id: r.id, version: r.version, status: r.status, unitId: r.unitId, unitEn: r.unitEn, unitTh: r.unitTh, isRevision: Boolean(r.isRevision), submittedBy: r.submittedBy, submittedAt: r.submittedAt, comment: r.comment, canEdit, canDecide: approver && r.status === 'SUBMITTED' && r.submitterId !== req.user.id, isOwn: r.submitterId === req.user.id, ...more });
    const all = [...jds.map((j) => row('jd', j, canEditBaseKpi(req.user, j.id), { type: 'JD', code: '', nameEn: 'Team JD', nameTh: 'JD ของทีม', missing: jdMissing(j) })),
      ...entries.map((e) => row('library', e, canEditEntry(req.user, e.type, e.unitId), { type: e.type, code: e.code, nameEn: e.nameEn, nameTh: e.nameTh, missing: missingOf(e.type, e, strategyOf(links, e)) }))];
    ok(res, all.filter((r) => r.canEdit || (approver && r.status === 'SUBMITTED')));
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
