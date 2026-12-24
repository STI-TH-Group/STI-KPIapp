// Mirror of STI.Kpi.Api/Features/Scoring/ScoringService.cs, used only for the live preview while typing.
// The server's answer is the one that is stored. Both are tested against tests/scoring-cases.json.
export type Rules = { green: number; amber: number; cap: number; bands: { minAchievement: number; score: number }[] };
export type Rag = 'green' | 'amber' | 'red';

export function achievement(dir: string, v: number | null | undefined, target: number | null | undefined, low: number | null | undefined, high: number | null | undefined, r: Rules): number | null {
  if (v == null || Number.isNaN(v)) return null;
  let x: number;
  if (dir === 'up') { if (target == null) return null; x = target === 0 ? (v > 0 ? 9 : 1) : v / target; }
  else if (dir === 'down') { if (target == null) return null; x = v <= 0 ? 9 : target / v; }
  else if (dir === 'range') { if (low == null || high == null) return null; x = v >= low && v <= high ? 1 : v < low ? (low === 0 ? 0 : v / low) : high / v; }
  else if (dir === 'pass') x = v >= 1 ? 1 : 0;
  else return null;
  return Math.round(Math.min(Math.max(x * 100, 0), r.cap) * 1e4) / 1e4;
}
export const ragOf = (a: number | null, r: Rules): Rag | null => (a == null ? null : a >= r.green ? 'green' : a >= r.amber ? 'amber' : 'red');
export const scoreOf = (a: number | null, r: Rules): number | null =>
  a == null ? null : ([...r.bands].sort((x, y) => y.minAchievement - x.minAchievement).find(b => a >= b.minAchievement)?.score ?? 1);
