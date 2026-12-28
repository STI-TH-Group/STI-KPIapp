// Team JDs. Everyone who signs in reads them; the management of a team keeps its JD, and Management approves each version.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { JD_IN_FORCE, readJd, readParts, writeParts } from '../jd.js';
import { readLinks } from '../library.js';
import { can, canEditBaseKpi } from '../perm.js';
import { changed, diff, idOf, notFound } from '../records.js';
import { stateOf } from '../revisions.js';

const OPEN = "u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE())";
const PLACED = "org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED'";

export function jdRouter(pool) {
  const router = express.Router();

  // Every team that keeps a list, with how far its JD is.
  router.get('/jds', async (_req, res) => {
    const [rows] = await pool.query(`SELECT u.id, u.name_en AS nameEn, u.name_th AS nameTh, a.name_en AS aboveEn, j.status_code AS status, j.version_no AS versionNo, j.role_en AS roleEn, j.role_th AS roleTh,
      (SELECT COUNT(*) FROM jd_role_item i WHERE i.jd_id = j.id) AS items, (SELECT COUNT(*) FROM jd_duty d WHERE d.jd_id = j.id) AS duties,
      (SELECT COUNT(*) FROM jd_duty d WHERE d.jd_id = j.id AND EXISTS (SELECT 1 FROM jd_duty_kpi k WHERE k.duty_id = d.id)) AS measured
      FROM org_unit u JOIN ${PLACED} ON p.unit_id = u.id LEFT JOIN org_unit a ON a.id = p.parent_unit_id LEFT JOIN jd j ON j.unit_id = u.id AND ${JD_IN_FORCE} WHERE ${OPEN} ORDER BY p.sort_order, u.name_en`);
    ok(res, rows);
  });

  // ?revision=1: the version being prepared, for those who keep or approve it.
  router.get('/jds/:unitId', async (req, res) => {
    const unitId = idOf(req.params.unitId), [[unit]] = await pool.query(`SELECT u.id, u.code, u.name_en AS nameEn, u.name_th AS nameTh FROM org_unit u WHERE u.id = ? AND ${OPEN}`, [unitId]);
    if (!unit) throw notFound();
    const editor = canEditBaseKpi(req.user, unitId), open = Boolean(req.query.revision); if (open && !editor && !can(req.user, 'approveRevisions')) throw new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
    const [[jd]] = await pool.query(`SELECT j.id, j.version, j.version_no AS versionNo, j.status_code AS status, j.role_en AS roleEn, j.role_th AS roleTh, j.customers_en AS customersEn, j.customers_th AS customersTh, j.not_ours_en AS notOursEn, j.not_ours_th AS notOursTh, j.source_doc AS sourceDoc FROM jd j WHERE j.unit_id = ? AND ${open ? "j.status_code IN ('DRAFT','SUBMITTED')" : JD_IN_FORCE}`, [unitId]);
    if (open && !jd) throw notFound();
    const parts = jd ? await readParts(pool, jd.id) : { items: [], duties: [] }, links = await readLinks(pool);
    // KPIs the team owns or is expected to work on, by itself or through a unit above it.
    const [placed] = await pool.query(`SELECT p.unit_id AS id, p.parent_unit_id AS parentId FROM ${PLACED}`), parent = new Map(placed.map((p) => [p.id, p.parentId])), up = []; for (let u = unitId; u; u = parent.get(u)) up.push(u);
    const [own] = await pool.query("SELECT DISTINCT l.id, l.owner_unit_id = ? OR EXISTS (SELECT 1 FROM kpi_expected_unit y WHERE y.library_id = l.id AND y.unit_id = ?) AS direct FROM kpi_library l LEFT JOIN kpi_expected_unit x ON x.library_id = l.id WHERE l.type_code IN ('GOAL_KPI','BASE_KPI') AND l.retired_at IS NULL AND (l.owner_unit_id = ? OR x.unit_id IN (?))", [unitId, unitId, unitId, up]);
    const used = new Set(parts.duties.flatMap((d) => d.kpis)), direct = new Set(own.filter((k) => k.direct).map((k) => k.id)), offered = new Set([...own.map((k) => k.id), ...used]);
    const kpis = [...links.values()].filter((e) => offered.has(e.id)).map((e) => ({ id: e.id, code: e.code, type: e.type, nameEn: e.nameEn, nameTh: e.nameTh }));
    ok(res, { unit, version: 0, status: null, versionNo: null, ...jd, ...parts, kpis, canEdit: editor && (!jd || jd.status === 'DRAFT'), revision: await stateOf(pool, req.user, 'jd', unitId, jd?.id, editor),
      // What doesn't add up yet: a Base KPI needs a work point as its reason, a work point a KPI or a remark, a role item some work.
      gaps: { kpis: kpis.filter((k) => k.type === 'BASE_KPI' && direct.has(k.id) && !used.has(k.id)).map((k) => k.id), duties: parts.duties.filter((d) => !d.kpis.length).length, items: parts.items.filter((i) => !parts.duties.some((d) => d.roles.includes(i.no))).map((i) => i.no) } });
  });

  // Saves the whole JD as one draft. An approved version is never touched.
  router.put('/jds/:unitId', async (req, res) => {
    const unitId = idOf(req.params.unitId), next = readJd(req.body);
    if (!canEditBaseKpi(req.user, unitId)) throw new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
    await tx(pool, async (db) => {
      await db.query('SELECT id FROM org_unit WHERE id = ? FOR UPDATE', [unitId]);
      const [[before]] = await db.query(`SELECT j.* FROM jd j WHERE j.unit_id = ? ORDER BY j.id DESC LIMIT 1`, [unitId]);
      if (before && before.status_code !== 'DRAFT') throw new ApiError(400, 'Only a draft can be changed · แก้ไขได้เฉพาะร่าง', 'STATUS');
      if ((before?.version ?? 0) !== Number(req.body.version)) throw changed();
      const id = before?.id ?? (await db.query('INSERT INTO jd SET ?', [{ unit_id: unitId, version: 0, created_by: req.user.id }]))[0].insertId, old = await readParts(db, id);
      await db.query('UPDATE jd SET ?, version = version + 1, updated_by = ? WHERE id = ?', [next.head, req.user.id, id]); await writeParts(db, id, next);
      const now = await readParts(db, id), other = (a, b) => a.filter((x) => !b.some((y) => JSON.stringify(x) === JSON.stringify(y)));
      await audit(db, req, before ? 'UPDATE' : 'CREATE', 'jd', id, { unit_id: unitId, ...diff(before ?? {}, next.head), items: [other(old.items, now.items), other(now.items, old.items)], duties: [other(old.duties, now.duties), other(now.duties, old.duties)] });
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });
  return router;
}
