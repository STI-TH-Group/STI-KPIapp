// Reads the results of a month for one or more teams, with levels and score.
import { readItems } from './lists.js';
import { isDue, levelOf, scoreOf } from './scoring.js';

/** Map: unit id → { id, status, version, score, items, ... }. Only teams with an approved list for the month. */
export async function readMonths(db, unitIds, year, month) {
  if (!unitIds.length) return new Map();
  const [months] = await db.query(`SELECT m.id, m.unit_id AS unitId, m.list_id AS listId, m.status_code AS status, m.score, m.version, m.submitted_by AS submittedBy, m.submitted_at AS submittedAt, m.decided_at AS decidedAt, m.comment, s.full_name AS submittedName, d.full_name AS decidedName
    FROM kpi_month m LEFT JOIN app_user s ON s.id = m.submitted_by LEFT JOIN app_user d ON d.id = m.decided_by WHERE m.unit_id IN (?) AND m.year_no = ? AND m.month_no = ?`, [unitIds, year, month]);
  const [lists] = await db.query("SELECT v.id, r.unit_id AS unitId FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE v.status_code = 'APPROVED' AND r.unit_id IN (?) AND r.year_no = ?", [unitIds, year]);
  const row = new Map(months.map((m) => [m.unitId, m])), listOf = new Map([...lists.map((l) => [l.unitId, l.id]), ...months.map((m) => [m.unitId, m.listId])]);
  const items = Map.groupBy((await readItems(db, [...listOf.values()])).filter((i) => i.month === month), (i) => i.listId), ids = months.map((m) => m.id);
  const [results] = ids.length ? await db.query('SELECT r.id, r.month_id AS monthId, r.library_id AS libraryId, r.value, r.is_delivered AS delivered, r.comment, r.evidence, r.entered_at AS enteredAt, u.full_name AS enteredBy FROM kpi_result r JOIN app_user u ON u.id = r.entered_by WHERE r.month_id IN (?) ORDER BY r.id DESC', [ids]) : [[]];
  const [kept] = ids.length ? await db.query('SELECT month_id AS monthId, library_id AS libraryId, achievement, level_code AS level, points FROM kpi_month_score WHERE month_id IN (?)', [ids]) : [[]];
  const found = new Map();
  for (const id of unitIds) {
    const m = row.get(id), list = items.get(listOf.get(id)); if (!list) continue;
    const full = list.map(({ listId, ...i }) => {
      const history = results.filter((r) => r.monthId === m?.id && r.libraryId === i.libraryId).map(({ monthId, libraryId, ...r }) => ({ ...r, delivered: r.delivered === null ? null : Boolean(r.delivered) })), result = history[0] ?? null, k = m?.status === 'CLOSED' && kept.find((x) => x.monthId === m.id && x.libraryId === i.libraryId);
      return { ...i, due: isDue(i, month), result, history, score: k ? { level: k.level, points: k.points, achievement: k.achievement } : levelOf(i, result) };
    });
    found.set(id, { ...(m ?? { id: null, unitId: id, status: 'OPEN', version: 1, comment: null, submittedBy: null, submittedAt: null, decidedAt: null, submittedName: null, decidedName: null }), listId: listOf.get(id), items: full, score: m?.status === 'CLOSED' ? m.score : scoreOf(full) });
  }
  return found;
}
/** What still stops a month from being submitted: [{ code, what }]. */
export const resultsMissing = (items) => items.filter((i) => i.due).flatMap((i) => (!i.score ? [{ code: i.code, what: 'result' }] : i.score.points < 100 && !i.result.comment ? [{ code: i.code, what: 'comment' }] : []));
/** Counts for the lists of teams. */
export const summaryOf = (m) => ({ status: m.status, score: m.score, due: m.items.filter((i) => i.due).length, entered: m.items.filter((i) => i.due && i.score).length, levels: Object.fromEntries(['FAIL', 'PARTIAL', 'PASS', 'BEYOND'].map((l) => [l, m.items.filter((i) => i.due && i.score?.level === l).length])) });
