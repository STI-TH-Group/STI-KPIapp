// The rules of the KPI library: what each type needs, and how entries are linked. Used by the screens' API and the import.
import { ApiError } from './http.js';
import { can, canEditBaseKpi } from './perm.js';

export const TYPES = ['GOAL', 'STRATEGY', 'GOAL_KPI', 'BASE_KPI'];
export const DIRECTIONS = ['HIGHER', 'LOWER', 'RANGE'], FREQUENCIES = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'], FIGURES = ['COMPANY', 'TEAM'];
export const isKpi = (type) => type === 'GOAL_KPI' || type === 'BASE_KPI';
export const CODE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;
const refuse = (message, code) => { throw new ApiError(400, message, code); };

/** Goals, strategies and Goal KPIs belong to the Strategy team, a Base KPI to the management of its team. */
export const canEditEntry = (user, type, ownerUnitId) => (type === 'BASE_KPI' ? canEditBaseKpi(user, ownerUnitId) : can(user, 'editGoalKpi'));

// The version in force: the approved one. An entry never approved shows its draft. A revision stays apart until it is approved.
export const IN_FORCE = "d.id = COALESCE((SELECT x.id FROM kpi_definition x WHERE x.library_id = l.id AND x.status_code = 'APPROVED'), (SELECT MAX(x.id) FROM kpi_definition x WHERE x.library_id = l.id))";
export const OPEN_VERSION = "d.status_code IN ('DRAFT','SUBMITTED')";

/** Every entry with its links, by id. */
export async function readLinks(db) {
  const [rows] = await db.query(`SELECT l.id, l.code, l.type_code AS type, l.sort_order AS sortOrder, l.retired_at IS NOT NULL AS isRetired, d.name_en AS nameEn, d.name_th AS nameTh, d.status_code AS status, d.kpi_group_id AS groupId, d.parent_library_id AS parentId, d.strategy_library_id AS strategyId
    FROM kpi_library l JOIN kpi_definition d ON d.library_id = l.id AND ${IN_FORCE} ORDER BY l.sort_order, l.code`);
  return new Map(rows.map((r) => [r.id, r]));
}
/** The strategy a KPI serves: its own, or the one of the nearest parent that has one. */
export function strategyOf(links, entry) {
  const seen = new Set();
  for (let e = entry; e && !seen.has(e.id); e = links.get(e.parentId)) { if (e.strategyId) return links.get(e.strategyId) ?? null; seen.add(e.id); }
  return null;
}
/** From the Goal down to the strategy, for example Goal › S1. */
export function trailOf(links, strategy) {
  const trail = [];
  for (let e = strategy; e && !trail.includes(e); e = links.get(e.parentId)) trail.unshift(e);
  return trail;
}

/** Refuses links that make no sense. entry: { id, type, parentId, strategyId }. Runs on every change, so loops can't arise. */
export function checkLinks(links, entry) {
  const parent = entry.parentId ? links.get(entry.parentId) : null, strategy = entry.strategyId ? links.get(entry.strategyId) : null;
  if (entry.parentId && !parent) refuse('The entry above was not found · ไม่พบรายการที่อยู่เหนือขึ้นไป', 'parentId');
  if (entry.strategyId && !strategy) refuse('The strategy was not found · ไม่พบกลยุทธ์', 'strategyId');
  if (entry.type === 'GOAL' && (parent || strategy)) refuse('A Goal is the top level · เป้าหมายเป็นระดับบนสุด', 'parentId');
  if (entry.type === 'STRATEGY') {
    if (strategy) refuse('A strategy belongs to a Goal · กลยุทธ์อยู่ใต้เป้าหมาย', 'strategyId');
    if (parent?.type !== 'GOAL') refuse('Choose the Goal of this strategy · กรุณาเลือกเป้าหมายของกลยุทธ์นี้', 'parentId');
  }
  if (isKpi(entry.type)) {
    if (parent && !isKpi(parent.type)) refuse('The parent of a KPI is a KPI · KPI แม่ต้องเป็น KPI', 'parentId');
    if (parent && entry.type === 'GOAL_KPI' && parent.type !== 'GOAL_KPI') refuse('The parent of a Goal KPI is a Goal KPI · KPI แม่ของ KPI ตามเป้าหมายต้องเป็น KPI ตามเป้าหมาย', 'parentId');
    if (strategy && !['GOAL', 'STRATEGY'].includes(strategy.type)) refuse('Choose a Goal or a strategy · กรุณาเลือกเป้าหมายหรือกลยุทธ์', 'strategyId');
    if (strategy?.type === 'GOAL' && entry.type === 'BASE_KPI') refuse('A Base KPI serves a strategy · KPI พื้นฐานเชื่อมกับกลยุทธ์', 'strategyId');
  }
  const seen = new Set();
  for (let e = parent; e; e = links.get(e.parentId)) { if (e.id === entry.id || seen.has(e.id)) refuse('An entry can’t be placed under itself · รายการอยู่ใต้ตัวเองไม่ได้', 'parentId'); seen.add(e.id); }
}

/** What is still needed before the entry can be submitted. d: a definition as the API returns it. */
export function missingOf(type, d, hasStrategy) {
  if (!isKpi(type)) return []; // a Goal or strategy is complete with its name
  const need = { groupId: d.groupId, definition: d.definitionEn || d.definitionTh, formula: d.formulaEn || d.formulaTh, unit: d.unit, direction: d.direction, frequency: d.frequency, dataSource: d.dataSourceEn || d.dataSourceTh, ...(type === 'GOAL_KPI' ? { strategyId: hasStrategy, goalFigure: d.goalFigure } : {}) };
  return Object.keys(need).filter((k) => !need[k]);
}
