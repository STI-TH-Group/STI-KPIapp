// What the person who asks has to do now, as a team's management or member. Approvals: /revisions and /results/waiting.
import express from 'express';
import { ok } from '../http.js';
import { nextTwo, nowOf, readItems, readyMonths, yearsOpen } from '../lists.js';
import { readMonths, resultsMissing } from '../results.js';

const LOOK_BACK = 3; // closed late or never submitted: months before this one that are still shown

export function todoRouter(pool) {
  const router = express.Router();
  router.get('/todo', async (req, res) => {
    const now = nowOf(req), years = yearsOpen(now), { teams, manages } = req.user, unit = new Map([...teams, ...manages].map((t) => [t.id, { id: t.id, nameEn: t.nameEn, nameTh: t.nameTh }])), keeps = manages.map((t) => t.id);
    const months = Array.from({ length: LOOK_BACK + 1 }, (_, i) => { const m = now.month - 1 - LOOK_BACK + i; return { year: now.year + Math.floor(m / 12), month: ((m + 12) % 12) + 1 }; }).filter((m) => years.includes(m.year));
    const read = await Promise.all(months.map((m) => readMonths(pool, keeps, m.year, m.month)));
    const results = months.flatMap((at, i) => [...read[i]].filter(([, m]) => m.status === 'OPEN').map(([id, m]) => ({ unit: unit.get(id), ...at, over: at.year !== now.year || at.month !== now.month, missing: new Set(resultsMissing(m.items).map((x) => x.code)).size, due: m.items.filter((x) => x.due).length, returned: Boolean(m.comment) })).filter((r) => r.missing || r.over));
    const next = nextTwo(now), ids = [...unit.keys()], [lists] = ids.length && next.length ? await pool.query("SELECT v.id, v.status_code AS status, r.unit_id AS unitId, r.year_no AS year FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id WHERE v.status_code <> 'SUPERSEDED' AND r.unit_id IN (?) AND r.year_no IN (?)", [ids, [...new Set(next.map((n) => n.year))]]) : [[]];
    const items = Map.groupBy(await readItems(pool, lists.filter((l) => l.status === 'APPROVED').map((l) => l.id)), (i) => i.listId);
    const plan = ids.flatMap((id) => { const mine = lists.filter((l) => l.unitId === id), waits = (y) => mine.some((l) => l.year === y && l.status === 'SUBMITTED'), ready = (n) => { const l = mine.find((x) => x.year === n.year && x.status === 'APPROVED'); return l && readyMonths(items.get(l.id) ?? []).includes(n.month); }, open = next.filter((n) => !waits(n.year) && !ready(n)); return open.length ? [{ unit: unit.get(id), months: open }] : []; });
    ok(res, { results, plan });
  });
  return router;
}
