// Monthly results: the management of a team enters figures, members follow them, and the approver group confirms the month.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok } from '../http.js';
import { nowOf, yearsOpen } from '../lists.js';
import { can, canApproveList, canLogResults } from '../perm.js';
import { changed, idOf, notFound, readNumber, readText } from '../records.js';
import { readMonths, resultsMissing, summaryOf } from '../results.js';

const refuse = (message, code) => { throw new ApiError(400, message, code); };
const forbidden = () => new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
const UNITS = `SELECT u.id, u.code, u.name_en AS nameEn, u.name_th AS nameTh, p.kind_code AS kind, p.parent_unit_id AS parentId, p.approver_group_id AS approverGroupId, g.name_en AS approverEn, g.name_th AS approverTh
  FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' JOIN org_unit u ON u.id = p.unit_id LEFT JOIN approver_group g ON g.id = p.approver_group_id WHERE u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE())`;
// A running month is for the team, its management and those who approve. A closed one is for everyone.
const follows = (user, unit) => user.teams.some((t) => t.id === unit.id) || canLogResults(user, unit.id) || canApproveList(user, unit) || can(user, 'approveRevisions');
/** The month n steps away, when its year is open. */
const stepFrom = (at, n, now) => { const m = at.month - 1 + n, to = { year: at.year + Math.floor(m / 12), month: ((m + 12) % 12) + 1 }; return yearsOpen(now).includes(to.year) ? to : null; };
const ago = (at, now) => (now.year - at.year) * 12 + now.month - at.month; // 0 = running, 1 or more = over

export function resultsRouter(pool) {
  const router = express.Router();
  const monthOf = (year, month, now) => { const at = { year: Number(year), month: Number(month) }; if (!yearsOpen(now).includes(at.year) || !Number.isInteger(at.month) || at.month < 1 || at.month > 12) throw notFound(); return at; };

  // Every team in one month. Without a month: the running one, or the first of the first year.
  router.get('/results', async (req, res) => {
    const now = nowOf(req), years = yearsOpen(now), at = req.query.year ? monthOf(req.query.year, req.query.month, now) : years.includes(now.year) ? now : { year: years[0], month: 1 };
    const step = (n) => { const m = at.month - 1 + n, to = { year: at.year + Math.floor(m / 12), month: ((m + 12) % 12) + 1 }; return years.includes(to.year) ? to : null; };
    const [units] = await pool.query(`${UNITS} ORDER BY p.sort_order, u.id`), months = await readMonths(pool, units.map((u) => u.id), at.year, at.month);
    ok(res, { ...at, now, before: step(-1), after: step(1), units: units.map((u) => { const m = months.get(u.id), open = m && (m.status === 'CLOSED' || follows(req.user, u)); return { id: u.id, nameEn: u.nameEn, nameTh: u.nameTh, kind: u.kind, approverEn: u.approverEn, approverTh: u.approverTh, mine: follows(req.user, u), planned: Boolean(m), month: open ? summaryOf(m) : null }; }) });
  });
  // The whole company in one month. Without a month: the last one that is over. Figures of a month that isn't closed only for those who follow the team.
  router.get('/board', async (req, res) => {
    const now = nowOf(req), years = yearsOpen(now), past = now.month === 1 ? { year: now.year - 1, month: 12 } : { year: now.year, month: now.month - 1 }, at = req.query.year ? monthOf(req.query.year, req.query.month, now) : years.includes(past.year) ? past : years.includes(now.year) ? { year: now.year, month: now.month } : { year: years[0], month: 1 };
    const move = (n) => { const m = at.month - 1 + n; return { year: at.year + Math.floor(m / 12), month: ((m + 12) % 12) + 1 }; }, step = (n) => { const to = move(n); return years.includes(to.year) ? to : null; }, prior = move(-1);
    const [[units], [tree]] = await Promise.all([pool.query(`${UNITS} ORDER BY p.sort_order, u.id`), pool.query("SELECT u.id, u.name_en AS nameEn, u.name_th AS nameTh, p.parent_unit_id AS parentId, p.kind_code AS kind FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' JOIN org_unit u ON u.id = p.unit_id")]);
    const ids = units.map((u) => u.id), [months, before] = await Promise.all([readMonths(pool, ids, at.year, at.month), readMonths(pool, ids, prior.year, prior.month)]), node = new Map(tree.map((u) => [u.id, u]));
    const [closed] = ids.length ? await pool.query("SELECT month_no AS month, AVG(score) AS average, COUNT(score) AS teams FROM kpi_month WHERE status_code = 'CLOSED' AND year_no = ? AND unit_id IN (?) GROUP BY month_no HAVING COUNT(score) > 0 ORDER BY month_no", [at.year, ids]) : [[]];
    const [plans] = ids.length ? await pool.query("SELECT i.month_no AS month, COUNT(DISTINCT r.unit_id) AS planned FROM kpi_list_item i JOIN kpi_list v ON v.id = i.list_id AND v.status_code = 'APPROVED' JOIN kpi_register r ON r.id = v.register_id WHERE r.year_no = ? AND r.unit_id IN (?) GROUP BY i.month_no", [at.year, ids]) : [[]];
    const topOf = (id) => { let u = node.get(id); while (u && node.get(u.parentId) && node.get(u.parentId).kind !== 'COMPANY') u = node.get(u.parentId); return u; }, sees = (u, m) => m && (m.status === 'CLOSED' || follows(req.user, u)), failedIn = (m) => m.items.filter((i) => i.due && i.score?.level === 'FAIL');
    const failed = [], list = units.map((u) => {
      const m = months.get(u.id), p = before.get(u.id), open = sees(u, m), s = open ? summaryOf(m) : null, top = topOf(u.id), earlier = new Set(sees(u, p) ? failedIn(p).map((i) => i.libraryId) : []);
      if (open) for (const { history, listId, ...i } of failedIn(m)) failed.push({ ...i, unitId: u.id, unitEn: u.nameEn, unitTh: u.nameTh, again: earlier.has(i.libraryId) });
      return { id: u.id, nameEn: u.nameEn, nameTh: u.nameTh, group: top.id, groupEn: top.nameEn, groupTh: top.nameTh, planned: Boolean(m), status: s?.status ?? null, score: s?.score ?? null, levels: s?.levels ?? null, entered: s?.entered ?? null, due: s?.due ?? null, before: p?.status === 'CLOSED' ? p.score : null };
    });
    const done = [...months.values()].filter((m) => m.status === 'CLOSED'), scores = done.map((m) => m.score).filter((v) => v !== null);
    // Repeated failures first, then the heaviest.
    failed.sort((a, b) => b.again - a.again || b.weight - a.weight);
    ok(res, { ...at, now, before: step(-1), after: step(1), started: ago(at, now) >= 0, over: ago(at, now) >= 1, follows: units.every((u) => follows(req.user, u)), company: { planned: months.size, closed: done.length, average: scores.length ? scores.reduce((n, v) => n + v, 0) / scores.length : null, counted: list.reduce((n, u) => n + (u.entered ?? 0), 0) }, trend: closed.map((t) => ({ month: t.month, average: Number(t.average), teams: t.teams, planned: plans.find((x) => x.month === t.month)?.planned ?? t.teams })), failed, units: list });
  });
  // Months waiting for the person who asks.
  router.get('/results/waiting', async (req, res) => {
    const [units] = await pool.query(UNITS), mine = units.filter((u) => canApproveList(req.user, u)); if (!mine.length) return ok(res, []);
    const [rows] = await pool.query("SELECT unit_id AS unitId, year_no AS year, month_no AS month FROM kpi_month WHERE status_code = 'SUBMITTED' AND submitted_by <> ? AND unit_id IN (?) ORDER BY year_no, month_no, unit_id", [req.user.id, mine.map((u) => u.id)]);
    return ok(res, rows.map((r) => { const u = mine.find((x) => x.id === r.unitId); return { ...r, nameEn: u.nameEn, nameTh: u.nameTh }; }));
  });

  async function target(req, db = pool) {
    const id = idOf(req.params.unit), now = nowOf(req), at = monthOf(req.params.year, req.params.month, now), [[unit]] = await db.query(`${UNITS} AND u.id = ?`, [id]); if (!unit) throw notFound();
    return { unit, at, now, passed: ago(at, now) };
  }
  router.get('/results/:unit/:year/:month', async (req, res) => {
    const { unit, at, now, passed } = await target(req), m = (await readMonths(pool, [unit.id], at.year, at.month)).get(unit.id), sees = m && (m.status === 'CLOSED' || follows(req.user, unit)), logs = canLogResults(req.user, unit.id), approves = canApproveList(req.user, unit), own = m?.submittedBy === req.user.id;
    const { listId, unitId, submittedBy, id, ...shown } = m ?? {}, head = { unit: { id: unit.id, nameEn: unit.nameEn, nameTh: unit.nameTh, approverEn: unit.approverEn, approverTh: unit.approverTh }, ...at, now, before: stepFrom(at, -1, now), after: stepFrom(at, 1, now), started: passed >= 0, over: passed >= 1, planned: Boolean(m) };
    if (!sees) return ok(res, { ...head, results: null });
    const missing = resultsMissing(m.items);
    return ok(res, { ...head, results: { ...shown, ...summaryOf(m) }, missing, can: { log: logs && passed >= 0 && m.status === 'OPEN', submit: logs && passed >= 1 && m.status === 'OPEN' && !missing.length, takeBack: logs && m.status === 'SUBMITTED', decide: approves && m.status === 'SUBMITTED' && !own, own: approves && m.status === 'SUBMITTED' && own, reopen: Boolean(req.user.is_admin) && m.status === 'CLOSED' } });
  });

  /** One change of a month. Two people on the same month: the second is told. */
  const change = (work) => async (req, res) => {
    const message = await tx(pool, async (db) => {
      const t = await target(req, db); await db.query('SELECT id FROM org_unit WHERE id = ? FOR UPDATE', [t.unit.id]);
      let m = (await readMonths(db, [t.unit.id], t.at.year, t.at.month)).get(t.unit.id); if (!m) refuse('This month has no approved KPI list · เดือนนี้ยังไม่มีรายการ KPI ที่อนุมัติแล้ว', 'NO_LIST');
      if (m.version !== Number(req.body?.version)) throw changed();
      const done = await work({ ...t, db, req, m, row: async () => { if (!m.id) { const [r] = await db.query('INSERT INTO kpi_month (unit_id, year_no, month_no, list_id) VALUES (?,?,?,?)', [t.unit.id, t.at.year, t.at.month, m.listId]); m = { ...m, id: r.insertId }; } return m.id; } });
      await db.query('UPDATE kpi_month SET version = version + 1 WHERE id = ?', [m.id]); await audit(db, req, done.action, 'month', m.id, { unit: t.unit.code, ...t.at, ...done.detail }); return done.message;
    });
    ok(res, null, message);
  };
  const reasonOf = (req) => readText(req.body, { comment: ['comment', 500, 'Reason · เหตุผล', true] }).comment;

  router.put('/results/:unit/:year/:month/kpis/:kpi', change(async ({ db, req, unit, passed, m, row }) => {
    if (!canLogResults(req.user, unit.id)) throw forbidden(); if (passed < 0) refuse('This month hasn’t started · เดือนนี้ยังไม่เริ่ม', 'NOT_STARTED'); if (m.status !== 'OPEN') refuse('This month is not open for figures · เดือนนี้ปิดรับผลแล้ว', 'STATUS');
    const item = m.items.find((i) => i.libraryId === idOf(req.params.kpi)); if (!item) throw notFound();
    const value = readNumber(req.body.value, 'Result · ผลลัพธ์', 'value', { max: 99999999999999 }), text = readText(req.body, { comment: ['comment', 1000, 'Comment · คำอธิบาย'], evidence: ['evidence', 500, 'Evidence · หลักฐาน'] }), delivered = item.targetType === 'REPORT' ? { yes: 1, no: 0 }[req.body.delivered] ?? null : null;
    if (item.targetType === 'REPORT' ? delivered === null : value === null) refuse('Enter the result · กรุณากรอกผลลัพธ์', item.targetType === 'REPORT' ? 'delivered' : 'value');
    if (delivered === 1 && !text.evidence) refuse('Name the report: a document number or link · กรุณาระบุเลขที่เอกสารหรือลิงก์ของรายงาน', 'evidence');
    const result = { library_id: item.libraryId, value, is_delivered: delivered, ...text }; await db.query('INSERT INTO kpi_result SET ?', [{ month_id: await row(), entered_by: req.user.id, ...result }]);
    return { action: 'LOG_RESULT', detail: { kpi: item.code, ...result }, message: 'Saved · บันทึกแล้ว' };
  }));
  const move = (sql, action, message) => async ({ db, req, m }, extra = {}) => { await db.query(`UPDATE kpi_month SET ${sql} WHERE id = ?`, [req.user.id, ...(extra.values ?? []), m.id]); return { action, detail: extra.detail, message }; };
  const steps = {
    submit: async (c) => {
      if (!canLogResults(c.req.user, c.unit.id)) throw forbidden(); if (c.m.status !== 'OPEN') refuse('This month was submitted already · ส่งผลแล้ว', 'STATUS'); if (c.passed < 1) refuse('Submit after the month has ended · ส่งได้เมื่อสิ้นเดือนแล้ว', 'NOT_OVER');
      if (resultsMissing(c.m.items).length) refuse('Results or comments are missing · ยังขาดผลลัพธ์หรือคำอธิบาย', 'MISSING');
      await c.row(); const [[{ id }]] = await c.db.query('SELECT id FROM kpi_month WHERE unit_id = ? AND year_no = ? AND month_no = ?', [c.unit.id, c.at.year, c.at.month]);
      return move("status_code = 'SUBMITTED', submitted_by = ?, submitted_at = NOW(), comment = NULL", 'SUBMIT', 'Submitted · ส่งแล้ว')({ ...c, m: { id } });
    },
    'take-back': async (c) => { if (!canLogResults(c.req.user, c.unit.id)) throw forbidden(); if (c.m.status !== 'SUBMITTED') refuse('It isn’t waiting any more · รายการนี้ไม่ได้รออยู่แล้ว', 'STATUS'); await c.db.query("UPDATE kpi_month SET status_code = 'OPEN', submitted_by = NULL, submitted_at = NULL WHERE id = ?", [c.m.id]); return { action: 'TAKE_BACK', message: 'Taken back · ดึงกลับแล้ว' }; },
    return: async (c) => { decides(c); const comment = reasonOf(c.req); return move("status_code = 'OPEN', submitted_by = NULL, submitted_at = NULL, decided_by = ?, decided_at = NOW(), comment = ?", 'RETURN', 'Returned · ส่งกลับแล้ว')(c, { values: [comment], detail: { comment } }); },
    confirm: async (c) => {
      decides(c); for (const i of c.m.items.filter((x) => x.due)) await c.db.query('INSERT INTO kpi_month_score SET ?', [{ month_id: c.m.id, library_id: i.libraryId, result_id: i.result.id, achievement: i.score.achievement, level_code: i.score.level, points: i.score.points, weight: i.weight }]);
      return move("status_code = 'CLOSED', decided_by = ?, decided_at = NOW(), comment = NULL, score = ?", 'CONFIRM', 'Confirmed, the month is closed · ยืนยันและปิดเดือนแล้ว')(c, { values: [c.m.score], detail: { score: c.m.score } });
    },
    reopen: async (c) => { if (!c.req.user.is_admin) throw forbidden(); if (c.m.status !== 'CLOSED') refuse('This month isn’t closed · เดือนนี้ยังไม่ปิด', 'STATUS'); const comment = reasonOf(c.req); await c.db.query('DELETE FROM kpi_month_score WHERE month_id = ?', [c.m.id]); return move("status_code = 'OPEN', score = NULL, submitted_by = NULL, submitted_at = NULL, decided_by = ?, decided_at = NOW(), comment = ?", 'REOPEN', 'Opened again · เปิดเดือนอีกครั้งแล้ว')(c, { values: [comment], detail: { comment, score: c.m.score } }); },
  };
  const decides = (c) => { if (!canApproveList(c.req.user, c.unit)) throw forbidden(); if (c.m.status !== 'SUBMITTED') refuse('It isn’t waiting any more · รายการนี้ไม่ได้รออยู่แล้ว', 'STATUS'); if (c.m.submittedBy === c.req.user.id) throw new ApiError(403, 'Someone else has to confirm what you submitted · ผู้อื่นต้องเป็นผู้ยืนยันรายการที่คุณส่ง', 'SELF'); };
  for (const [name, work] of Object.entries(steps)) router.post(`/results/:unit/:year/:month/${name}`, change(work));
  return router;
}
