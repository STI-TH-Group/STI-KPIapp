// The rules of the monthly lists: which months are open, what a month needs, and what still stops a list from being submitted.
import { ApiError } from './http.js';
import { readNumber, readText } from './records.js';

export const FIRST_YEAR = 2027;
/** Today at STI, as { year, month }, and first when a trial opens an earlier year. */
export const nowOf = (req) => { const [year, month] = (req.app.locals.today?.() ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })).split('-').map(Number), first = req.app.locals.firstYear; return first ? { year, month, first } : { year, month }; };
/** Next year's list opens in November. */
export const yearsOpen = ({ year, month, first = FIRST_YEAR }) => { const last = Math.max(first, year + (month >= 11 ? 1 : 0)); return Array.from({ length: last - first + 1 }, (_, i) => first + i); };
export const nextTwo = ({ year, month, first = FIRST_YEAR }) => [1, 2].map((n) => { const m = month - 1 + n; return { year: year + Math.floor(m / 12), month: (m % 12) + 1 }; }).filter((x) => x.year >= first);

/** Changes look forward only: once a month has started, its approved list stays as it is. */
export function lockOf(live, year, now) {
  const has = new Set(live.map((i) => i.month));
  return (month) => (year - now.year) * 12 + month - now.month <= 0 && has.has(month);
}
const SAME = ['definitionId', 'targetType', 'target', 'targetMax', 'report', 'weight', 'owner'];
/** Months where the draft differs from what was approved although it can't change any more. */
export function lateChanges(items, live, year, now) {
  const locked = lockOf(live, year, now), at = (list) => new Map(list.filter((i) => locked(i.month)).map((i) => [`${i.month} ${i.libraryId}`, i])), a = at(live), b = at(items), late = new Set();
  for (const k of new Set([...a.keys(), ...b.keys()])) if (!a.get(k) || !b.get(k) || SAME.some((f) => a.get(k)[f] !== b.get(k)[f])) late.add(Number(k.split(' ')[0]));
  return [...late].sort((x, y) => x - y);
}
/** What still stops the list: [{ month, code, what }]. */
export function listMissing(items, live, year, now) {
  if (!items.length) return [{ month: null, code: null, what: 'empty' }];
  const locked = lockOf(live, year, now), found = lateChanges(items, live, year, now).map((month) => ({ month, code: null, what: 'started' }));
  for (const [month, list] of Map.groupBy(items, (i) => i.month)) {
    if (locked(month)) continue;
    for (const [type, what] of [['GOAL_KPI', 'goal'], ['BASE_KPI', 'base']]) if (!list.some((i) => i.type === type)) found.push({ month, code: null, what });
    for (const i of list) {
      const add = (what) => found.push({ month, code: i.code, what });
      if (!i.definitionId && !i.newestId) add('approval'); if (i.isRetired) add('retired'); if (i.needsCheck) add('check'); if (!hasTarget(i)) add('target'); if (!(i.weight > 0)) add('weight'); if (!i.owner) add('owner');
    }
    if (list.every((i) => i.weight > 0) && totalOf(list) !== 100) found.push({ month, code: null, what: 'total' });
  }
  return found.sort((a, b) => (a.month ?? 0) - (b.month ?? 0));
}
/** The weights of a month together, free of rounding errors. A list needs exactly 100 in every month. */
export const totalOf = (list) => list.reduce((n, i) => n + Math.round((i.weight ?? 0) * 100), 0) / 100;
export const readWeight = (value) => readNumber(value, 'Weight · น้ำหนัก', 'weight', { max: 100, digits: 2 });
export const hasTarget = (i) => (i.targetType === 'REPORT' ? Boolean(i.report) : i.targetType === 'NUMBER' && i.target !== null && (i.direction !== 'RANGE' || i.targetMax !== null));
/** Months of an approved list that are ready: at least one Goal KPI and one Base KPI. */
export const readyMonths = (live) => [...Map.groupBy(live, (i) => i.month)].filter(([, l]) => ['GOAL_KPI', 'BASE_KPI'].every((t) => l.some((i) => i.type === t))).map(([m]) => m).sort((a, b) => a - b);

const num = (v) => (v === null ? null : Number(v));
/** The KPIs of one or more versions, by month. */
export async function readItems(db, listIds) {
  if (!listIds.length) return [];
  const [rows] = await db.query(`SELECT i.list_id AS listId, i.month_no AS month, i.library_id AS libraryId, i.definition_id AS definitionId, i.needs_check AS needsCheck, i.target_type AS targetType, i.target_value AS target, i.target_max AS targetMax, i.report_text AS report, i.weight, i.owner_title AS owner, i.baseline, i.note,
      l.code, l.type_code AS type, l.retired_at IS NOT NULL AS isRetired, d.name_en AS nameEn, d.name_th AS nameTh, d.unit, d.direction_code AS direction, d.frequency_code AS frequency, d.formula_en AS formulaEn, d.formula_th AS formulaTh, d.version_no AS versionNo, a.id AS newestId, a.version_no AS newestNo
    FROM kpi_list_item i JOIN kpi_library l ON l.id = i.library_id LEFT JOIN kpi_definition a ON a.library_id = l.id AND a.status_code = 'APPROVED'
      JOIN kpi_definition d ON d.id = COALESCE(i.definition_id, a.id, (SELECT MAX(x.id) FROM kpi_definition x WHERE x.library_id = l.id))
    WHERE i.list_id IN (?) ORDER BY i.month_no, l.type_code, l.sort_order, l.code`, [listIds]);
  return rows.map((r) => ({ ...r, needsCheck: Boolean(r.needsCheck), isRetired: Boolean(r.isRetired), target: num(r.target), targetMax: num(r.targetMax), weight: num(r.weight) }));
}

/** Target, weight and owner from a form or the import. Everything may stay empty in a draft. direction: of the KPI. */
export function readFigures(body, direction) {
  const type = body?.targetType || null; if (type !== null && !['NUMBER', 'REPORT'].includes(type)) throw new ApiError(400, 'Choose from the list · กรุณาเลือกจากรายการ', 'targetType');
  const text = readText(body, { report: ['report_text', 300, 'Report · รายงาน'], owner: ['owner_title', 200, 'Owner · ผู้รับผิดชอบ'], baseline: ['baseline', 500, 'Baseline · ค่าฐาน'], note: ['note', 2000, 'Note · หมายเหตุ'] }), big = { max: 99999999999999 };
  const value = type === 'NUMBER' ? readNumber(body.target, 'Target · เป้าหมาย', 'target', big) : null, most = type === 'NUMBER' && direction === 'RANGE' ? readNumber(body.targetMax, 'Highest value · ค่าสูงสุด', 'targetMax', big) : null;
  if (value !== null && most !== null && most < value) throw new ApiError(400, 'The highest value is below the lowest · ค่าสูงสุดต่ำกว่าค่าต่ำสุด', 'targetMax');
  return { ...text, report_text: type === 'REPORT' ? text.report_text : null, target_type: type, target_value: value, target_max: most, weight: readWeight(body.weight) };
}
