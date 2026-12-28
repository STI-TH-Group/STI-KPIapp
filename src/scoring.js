// The four levels and the score of a month. Every rule of the scoring is in this file.
export const POINTS = { FAIL: 0, PARTIAL: 50, PASS: 100, BEYOND: 120 };
export const LIMITS = { partial: 90, pass: 100, beyond: 110 }; // achievement in percent

const EVERY = { QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 };
/** A quarterly KPI counts in March, June, September and December only. A report counts in every month it is planned. */
export const isDue = (item, month) => item.targetType === 'REPORT' || month % (EVERY[item.frequency] ?? 1) === 0;

const as = (level, achievement = null) => ({ level, points: POINTS[level], achievement });
/** { level, points, achievement } of one KPI, or null while there is no result. */
export function levelOf(item, result) {
  if (item.targetType === 'REPORT') return result?.delivered == null ? null : as(result.delivered ? 'PASS' : 'FAIL');
  if (result?.value == null || item.target === null) return null;
  const { value } = result, { target, direction } = item;
  if (direction === 'RANGE') return as(value >= target && value <= item.targetMax ? 'PASS' : 'FAIL');
  if (target === 0) return as(direction === 'LOWER' && value > 0 ? 'FAIL' : 'PASS');
  if (direction === 'LOWER' && value === 0) return as('BEYOND');
  const achievement = Math.round((direction === 'LOWER' ? target / value : value / target) * 1e4) / 100;
  // The level follows the exact figures, so 99.996% isn't rounded up to a pass.
  const exact = Math.round((direction === 'LOWER' ? target / value : value / target) * 1e10) / 1e8;
  return as(exact >= LIMITS.beyond ? 'BEYOND' : exact >= LIMITS.pass ? 'PASS' : exact >= LIMITS.partial ? 'PARTIAL' : 'FAIL', Math.min(achievement, 9999999999));
}
/** Σ(weight × points) ÷ Σ(weight) over the KPIs that have a level, or null without any. */
export function scoreOf(items) {
  const counted = items.filter((i) => i.due && i.score), all = counted.reduce((n, i) => n + i.weight, 0);
  return all ? Math.round((counted.reduce((n, i) => n + i.weight * i.score.points, 0) / all) * 100) / 100 : null;
}
