// The monthly lists: which KPIs a team uses in each month, with targets and weights. Submitting and approving: routes/revisions.js.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { lateChanges, listMissing, lockOf, nextTwo, nowOf, readFigures, readItems, readWeight, readyMonths, yearsOpen } from '../lists.js';
import { canApproveList, canEditList, can } from '../perm.js';
import { changed, idOf, notFound } from '../records.js';
import { readMonths, summaryOf } from '../results.js';
import { stateOf } from '../revisions.js';

const refuse = (message, code) => { throw new ApiError(400, message, code); };
const forbidden = () => new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
const UNITS = `SELECT u.id, u.code, u.name_en AS nameEn, u.name_th AS nameTh, p.parent_unit_id AS parentId, p.kind_code AS kind, p.head_title AS headTitle, p.approver_group_id AS approverGroupId, g.name_en AS approverEn, g.name_th AS approverTh, u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) AS isOpen
  FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' JOIN org_unit u ON u.id = p.unit_id LEFT JOIN approver_group g ON g.id = p.approver_group_id`;
const OPEN = ['DRAFT', 'SUBMITTED'];
const readsDrafts = (user, unit) => canEditList(user, unit.id) || canApproveList(user, unit) || can(user, 'approveRevisions');
const monthsOf = (value) => { if (!Array.isArray(value) || !value.length || value.length > 12 || !value.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)) refuse('Choose at least one month · กรุณาเลือกอย่างน้อยหนึ่งเดือน', 'months'); return [...new Set(value)].sort((a, b) => a - b); };
const COPIED = 'library_id, target_type, target_value, target_max, report_text, weight, owner_title, baseline, note';

export function listsRouter(pool) {
  const router = express.Router();
  async function target(req, db = pool) {
    const id = idOf(req.params.unit), year = Number(req.params.year), now = nowOf(req), [[unit]] = await db.query(`${UNITS} WHERE u.id = ?`, [id]);
    if (!unit?.isOpen || !yearsOpen(now).includes(year)) throw notFound();
    return { unit, year, now };
  }

  // Every team with its plan for the year, and whether its next two months are ready.
  router.get('/lists', async (req, res) => {
    const now = nowOf(req), years = yearsOpen(now), year = years.includes(Number(req.query.year)) ? Number(req.query.year) : years.includes(now.year) ? now.year : years[0], next = nextTwo(now);
    const [units] = await pool.query(`${UNITS} ORDER BY p.sort_order, u.id`), [lists] = await pool.query("SELECT v.id, v.version_no AS versionNo, v.status_code AS status, r.unit_id AS unitId, r.year_no AS year FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE v.status_code <> 'SUPERSEDED' AND r.year_no IN (?)", [[...new Set([year, ...next.map((n) => n.year)])]]);
    const items = Map.groupBy(await readItems(pool, lists.map((l) => l.id)), (i) => i.listId), of = (l) => (l && items.get(l.id)) || [];
    ok(res, { year, years, next, units: units.filter((u) => u.isOpen).map((u) => {
      const mine = lists.filter((l) => l.unitId === u.id), live = (y) => mine.find((l) => l.year === y && l.status === 'APPROVED'), open = mine.find((l) => l.year === year && OPEN.includes(l.status)), seen = readsDrafts(req.user, u), shown = (seen && open) || live(year), month = Map.groupBy(of(shown), (i) => i.month), ready = readyMonths(of(live(year)));
      return { id: u.id, nameEn: u.nameEn, nameTh: u.nameTh, kind: u.kind, approverEn: u.approverEn, approverTh: u.approverTh, canEdit: canEditList(req.user, u.id), canApprove: canApproveList(req.user, u), liveNo: live(year)?.versionNo ?? null, open: open?.status ?? null,
        months: Array.from({ length: 12 }, (_, i) => { const l = month.get(i + 1) ?? []; return { goal: l.filter((x) => x.type === 'GOAL_KPI').length, base: l.filter((x) => x.type === 'BASE_KPI').length, ready: ready.includes(i + 1) }; }), next: next.map((n) => ({ ...n, ready: readyMonths(of(live(n.year))).includes(n.month) })) };
    }) });
  });

  // One month of the teams someone is in: what is approved, else the draft. Before the first year starts, its January.
  router.get('/months/mine', async (req, res) => {
    const now = nowOf(req), years = yearsOpen(now), first = { year: years[0], month: 1 }, asked = { year: Number(req.query.year), month: Number(req.query.month) }, at = !req.query.year ? (years.includes(now.year) ? now : first) : asked;
    if (!years.includes(at.year) || !Number.isInteger(at.month) || at.month < 1 || at.month > 12) throw notFound();
    const step = (n) => { const m = at.month - 1 + n, to = { year: at.year + Math.floor(m / 12), month: ((m + 12) % 12) + 1 }; return years.includes(to.year) ? to : null; }, ids = req.user.teams.map((t) => t.id);
    const [lists] = ids.length ? await pool.query("SELECT v.id, v.version_no AS versionNo, v.status_code AS status, r.unit_id AS unitId FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE v.status_code <> 'SUPERSEDED' AND r.year_no = ? AND r.unit_id IN (?)", [at.year, ids]) : [[]];
    const items = Map.groupBy((await readItems(pool, lists.map((l) => l.id))).filter((i) => i.month === at.month), (i) => i.listId);
    const [closed] = ids.length ? await pool.query("SELECT unit_id AS unitId, month_no AS month, score FROM kpi_month WHERE status_code = 'CLOSED' AND score IS NOT NULL AND year_no = ? AND unit_id IN (?) ORDER BY month_no", [at.year, ids]) : [[]];
    const prior = step(-1), [results, earlier] = await Promise.all([readMonths(pool, ids, at.year, at.month), prior ? readMonths(pool, ids, prior.year, prior.month) : new Map()]), pick = (id) => { const mine = lists.filter((l) => l.unitId === id && items.has(l.id)); return mine.find((l) => l.status === 'APPROVED') ?? mine[0]; };
    ok(res, { ...at, now, before: step(-1), after: step(1), teams: req.user.teams.map((t) => { const l = pick(t.id), m = results.get(t.id), p = earlier.get(t.id), trend = closed.filter((c) => c.unitId === t.id).map(({ month, score }) => ({ month, score })), previous = p ? { status: p.status, score: p.score } : null; if (m) return { ...t, trend, previous, status: 'APPROVED', versionNo: lists.find((x) => x.unitId === t.id && x.status === 'APPROVED')?.versionNo ?? null, items: m.items.map(({ history, ...i }) => { const e = p?.items.find((x) => x.libraryId === i.libraryId && x.result), x = i.result ? null : e; return { ...i, again: Boolean(e?.due && e.score?.level === 'FAIL'), last: x ? { ...x, history: undefined } : null }; }), results: summaryOf(m) }; return { ...t, trend, previous, status: l?.status ?? null, versionNo: l?.versionNo ?? null, items: l ? items.get(l.id).map(({ listId, ...i }) => i) : [] }; }) });
  });

  // One team and year: the version being prepared for those who keep or approve it, else the approved one. ?live=1 always gives the approved one.
  router.get('/lists/:unit/:year', async (req, res) => {
    const { unit, year, now } = await target(req), canEdit = canEditList(req.user, unit.id), seen = readsDrafts(req.user, unit), next = nextTwo(now);
    const [rows] = await pool.query("SELECT v.id, v.register_id AS registerId, v.version, v.version_no AS versionNo, v.status_code AS status FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE r.unit_id = ? AND r.year_no = ? AND v.status_code <> 'SUPERSEDED'", [unit.id, year]);
    const live = rows.find((r) => r.status === 'APPROVED'), open = rows.find((r) => OPEN.includes(r.status)), shown = (!req.query.live && seen && open) || live, all = await readItems(pool, rows.map((r) => r.id)), items = all.filter((i) => i.listId === shown?.id), before = all.filter((i) => i.listId === live?.id), locked = lockOf(before, year, now), clean = ({ listId, ...i }) => i;
    ok(res, { unit: { id: unit.id, nameEn: unit.nameEn, nameTh: unit.nameTh, headTitle: unit.headTitle, approverEn: unit.approverEn, approverTh: unit.approverTh }, year, years: yearsOpen(now), now, next: next.filter((n) => n.year === year).map((n) => n.month), registerId: shown?.registerId ?? null, version: shown?.version ?? null, versionNo: shown?.versionNo ?? null, status: shown?.status ?? null,
      items: items.map((i) => ({ ...clean(i), locked: locked(i.month) })), before: shown && live && shown !== live ? before.map(clean) : null, lockedMonths: Array.from({ length: 12 }, (_, i) => i + 1).filter(locked), ready: readyMonths(before),
      missing: shown && shown === open ? listMissing(items, before, year, now) : [], canStart: canEdit && !rows.length, canEdit: Boolean(canEdit && shown && shown.status === 'DRAFT'), revision: shown ? await stateOf(pool, req.user, 'list', shown.registerId, shown.id, canEdit, canApproveList(req.user, unit), seen) : null });
  });

  // What a team can pick from, the KPIs that name it first.
  router.get('/lists/:unit/:year/choices', async (req, res) => {
    const { unit } = await target(req), [units] = await pool.query(UNITS), parent = new Map(units.map((u) => [u.id, u.parentId])), up = []; for (let u = unit.id; u; u = parent.get(u)) up.push(u);
    const [rows] = await pool.query(`SELECT l.id, l.code, l.type_code AS type, d.name_en AS nameEn, d.name_th AS nameTh, d.unit, d.direction_code AS direction, d.version_no AS versionNo, o.name_en AS ownerEn, (l.owner_unit_id <=> ? OR EXISTS (SELECT 1 FROM kpi_expected_unit x WHERE x.library_id = l.id AND x.unit_id IN (?))) AS suggested
      FROM kpi_library l JOIN kpi_definition d ON d.library_id = l.id LEFT JOIN org_unit o ON o.id = l.owner_unit_id WHERE l.type_code IN ('GOAL_KPI','BASE_KPI') AND l.retired_at IS NULL AND d.id = COALESCE((SELECT x.id FROM kpi_definition x WHERE x.library_id = l.id AND x.status_code = 'APPROVED'), (SELECT MAX(x.id) FROM kpi_definition x WHERE x.library_id = l.id)) ORDER BY suggested DESC, l.sort_order, l.code`, [unit.id, up]);
    ok(res, rows.map((r) => ({ ...r, suggested: Boolean(r.suggested) })));
  });

  // The first draft of a team for a year. Later versions start with Revise.
  router.post('/lists/:unit/:year', async (req, res) => {
    await tx(pool, async (db) => {
      const { unit, year } = await target(req, db); if (!canEditList(req.user, unit.id)) throw forbidden();
      await db.query('INSERT INTO kpi_register (unit_id, year_no, created_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE id = id', [unit.id, year, req.user.id]);
      const [[register]] = await db.query('SELECT id FROM kpi_register WHERE unit_id = ? AND year_no = ? FOR UPDATE', [unit.id, year]);
      if ((await db.query('SELECT id FROM kpi_list WHERE register_id = ? LIMIT 1', [register.id]))[0].length) refuse('This list has been started already · เริ่มรายการนี้แล้ว', 'STATUS');
      const [{ insertId }] = await db.query('INSERT INTO kpi_list (register_id, created_by, updated_by) VALUES (?,?,?)', [register.id, req.user.id, req.user.id]); await audit(db, req, 'CREATE', 'list', register.id, { record: insertId, unit: unit.code, year });
    });
    ok(res, null, 'List started · เริ่มรายการแล้ว');
  });

  /** One change of a draft. Two people on the same list: the second is told. */
  const change = (work) => async (req, res) => {
    const message = await tx(pool, async (db) => {
      const { unit, year, now } = await target(req, db); if (!canEditList(req.user, unit.id)) throw forbidden();
      const [[register]] = await db.query('SELECT id FROM kpi_register WHERE unit_id = ? AND year_no = ? FOR UPDATE', [unit.id, year]); if (!register) throw notFound();
      const [rows] = await db.query("SELECT id, version, status_code FROM kpi_list WHERE register_id = ? AND status_code <> 'SUPERSEDED' FOR UPDATE", [register.id]), draft = rows.find((r) => r.status_code === 'DRAFT'), live = rows.find((r) => r.status_code === 'APPROVED');
      if (!draft) refuse('Only a draft can be changed · แก้ไขได้เฉพาะร่าง', 'STATUS'); if (draft.version !== Number(req.body?.version)) throw changed();
      const approved = live ? await readItems(db, [live.id]) : [], done = await work({ db, req, unit, year, now, draft, live, approved, locked: lockOf(approved, year, now) });
      await db.query('UPDATE kpi_list SET version = version + 1, updated_by = ? WHERE id = ?', [req.user.id, draft.id]); await audit(db, req, done.action, 'list', register.id, { record: draft.id, ...done.detail }); return done.message;
    });
    ok(res, null, message);
  };
  const stop = (months, locked) => { const late = months.filter(locked); if (late.length) refuse(`Month ${late.join(', ')} has started, so its approved list stays · เดือนที่ ${late.join(', ')} เริ่มแล้ว รายการที่อนุมัติแล้วคงเดิมทั้งเดือน`, 'LOCKED'); };

  // Puts a KPI on the months, or changes it there. It gets the approved version of today.
  router.put('/lists/:unit/:year/kpis/:kpi', change(async ({ db, req, draft, locked }) => {
    const id = idOf(req.params.kpi), months = monthsOf(req.body?.months), [[kpi]] = await db.query(`SELECT l.id, l.code, l.retired_at, d.id AS definitionId, d.status_code, d.direction_code FROM kpi_library l JOIN kpi_definition d ON d.library_id = l.id WHERE l.id = ? AND l.type_code IN ('GOAL_KPI','BASE_KPI') ORDER BY d.status_code = 'APPROVED' DESC, d.id DESC LIMIT 1`, [id]);
    if (!kpi) throw notFound(); if (kpi.retired_at) refuse('This KPI is retired · KPI นี้เลิกใช้แล้ว', 'STATUS'); stop(months, locked);
    const row = { ...readFigures(req.body, kpi.direction_code), definition_id: kpi.status_code === 'APPROVED' ? kpi.definitionId : null, needs_check: 0 };
    await db.query('DELETE FROM kpi_list_item WHERE list_id = ? AND library_id = ? AND month_no IN (?)', [draft.id, id, months]);
    for (const m of months) await db.query('INSERT INTO kpi_list_item SET ?', [{ list_id: draft.id, month_no: m, library_id: id, ...row }]);
    return { action: 'SET_KPI', detail: { kpi: kpi.code, months, ...row }, message: 'Saved · บันทึกแล้ว' };
  }));
  // All weights of a month at once, so they can be balanced to 100. The months hold the same KPIs.
  router.put('/lists/:unit/:year/weights', change(async ({ db, req, draft, locked }) => {
    const months = monthsOf(req.body?.months), wanted = req.body?.weights; stop(months, locked);
    if (!Array.isArray(wanted) || !wanted.length || wanted.length > 300 || !wanted.every((w) => Number.isInteger(w?.id))) refuse('Request isn’t valid', 'weights');
    const weights = new Map(wanted.map((w) => [w.id, readWeight(w.weight)])), items = await readItems(db, [draft.id]);
    for (const m of months) { const on = items.filter((i) => i.month === m); if (on.length !== weights.size || !on.every((i) => weights.has(i.libraryId))) refuse('These months don’t have the same KPIs · เดือนที่เลือกมี KPI ไม่เหมือนกัน', 'months'); }
    for (const [id, weight] of weights) await db.query('UPDATE kpi_list_item SET weight = ? WHERE list_id = ? AND library_id = ? AND month_no IN (?)', [weight, draft.id, id, months]);
    return { action: 'SET_WEIGHTS', detail: { months, weights: [...weights] }, message: 'Saved · บันทึกแล้ว' };
  }));
  router.post('/lists/:unit/:year/kpis/:kpi/take-off', change(async ({ db, req, draft, locked }) => {
    const id = idOf(req.params.kpi), months = monthsOf(req.body?.months); stop(months, locked);
    const [r] = await db.query('DELETE FROM kpi_list_item WHERE list_id = ? AND library_id = ? AND month_no IN (?)', [draft.id, id, months]); if (!r.affectedRows) throw notFound();
    return { action: 'TAKE_OFF_KPI', detail: { library: id, months }, message: 'Taken off · นำออกแล้ว' };
  }));

  // Fills months from the one before them. from 0 = December of the year before. What is planned already stays.
  router.post('/lists/:unit/:year/copy', change(async ({ db, req, unit, year, draft, locked }) => {
    const from = Number(req.body?.from), until = Number(req.body?.until), wanted = req.body?.kpis; if (!Number.isInteger(from) || !Number.isInteger(until) || from < 0 || until <= from || until > 12) refuse('Choose the months · กรุณาเลือกเดือน', 'months');
    if (!Array.isArray(wanted) || !wanted.length || wanted.length > 300 || !wanted.every(Number.isInteger)) refuse('Choose at least one KPI · กรุณาเลือกอย่างน้อยหนึ่ง KPI', 'kpis');
    let list = draft.id, month = from; if (!from) { const [[last]] = await db.query("SELECT v.id FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE r.unit_id = ? AND r.year_no = ? AND v.status_code = 'APPROVED'", [unit.id, year - 1]); list = last?.id ?? 0; month = 12; }
    let copied = 0;
    for (let m = from + 1; m <= until; m += 1) {
      if (locked(m)) continue;
      const [r] = await db.query(`INSERT IGNORE INTO kpi_list_item (list_id, month_no, ${COPIED}, definition_id, needs_check) SELECT ?, ?, ${COPIED.split(', ').map((c) => `i.${c}`).join(', ')}, COALESCE(a.id, i.definition_id),
          i.needs_check = 1 OR (i.definition_id IS NOT NULL AND a.id <> i.definition_id AND NOT (a.unit <=> o.unit AND a.formula_en <=> o.formula_en AND a.formula_th <=> o.formula_th AND a.direction_code <=> o.direction_code))
        FROM kpi_list_item i JOIN kpi_library l ON l.id = i.library_id LEFT JOIN kpi_definition a ON a.library_id = l.id AND a.status_code = 'APPROVED' LEFT JOIN kpi_definition o ON o.id = i.definition_id
        WHERE i.list_id = ? AND i.month_no = ? AND l.retired_at IS NULL AND i.library_id IN (?)`, [draft.id, m, list, month, wanted]); copied += r.affectedRows;
    }
    if (!copied) refuse('Nothing to copy: these KPIs are on those months already · ไม่มีรายการให้คัดลอก', 'EMPTY');
    return { action: 'COPY_MONTH', detail: { from, until, copied }, message: `${copied} copied · คัดลอก ${copied} รายการ` };
  }));

  // A draft left lying until a month has started: that month goes back to what was approved.
  router.post('/lists/:unit/:year/restore', change(async ({ db, draft, live, approved, year, now }) => {
    const items = await readItems(db, [draft.id]), months = lateChanges(items, approved, year, now); if (!months.length) refuse('Nothing to put back · ไม่มีรายการให้คืนค่า', 'EMPTY');
    for (const m of months) {
      await db.query('DELETE FROM kpi_list_item WHERE list_id = ? AND month_no = ?', [draft.id, m]); await db.query(`INSERT INTO kpi_list_item (list_id, month_no, ${COPIED}, definition_id, needs_check) SELECT ?, month_no, ${COPIED}, definition_id, 0 FROM kpi_list_item WHERE list_id = ? AND month_no = ?`, [draft.id, live.id, m]);
    }
    return { action: 'RESTORE', detail: { months }, message: 'Put back as approved · คืนค่าตามที่อนุมัติแล้ว' };
  }));
  return router;
}
