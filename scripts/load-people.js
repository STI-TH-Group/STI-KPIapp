// Replaces the names on the org chart with those in a local file. The file holds staff names: keep it in .local/, never in git.
// Usage: npm run load:people -- .local/org-people.json   { "source": "...", "units": { "CODE": { "headcount": 3, "people": [{ "name", "title", "source", "check", "head": true }] } } }
import { readFile } from 'node:fs/promises';
import { dbConfig } from '../src/config.js';
import { createPool, tx } from '../src/db.js';

const file = process.argv[2];
if (!file) { console.error('Usage: npm run load:people -- <file.json>'); process.exit(1); }
const data = JSON.parse(await readFile(file, 'utf8')), pool = createPool(dbConfig(process.env));
try {
  const [units] = await pool.query("SELECT u.id, u.code, p.id AS placementId FROM org_unit u JOIN org_placement p ON p.unit_id = u.id JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED'");
  const byCode = new Map(units.map((u) => [u.code, u])), unknown = Object.keys(data.units).filter((c) => !byCode.has(c));
  if (unknown.length) throw new Error(`Unknown unit: ${unknown.join(', ')}`);
  const rows = Object.entries(data.units).flatMap(([code, u]) => (u.people ?? []).map((p, i) => [byCode.get(code).id, p.name, p.title ?? null, p.source ?? data.source, p.check ?? null, i, p.head ? 1 : 0]));
  await tx(pool, async (db) => {
    await db.query('DELETE FROM unit_person');
    if (rows.length) await db.query('INSERT INTO unit_person (unit_id, full_name, title, source_doc, check_note, sort_order, is_head) VALUES ?', [rows]);
    // A headcount someone typed in a team profile is kept.
    for (const [code, u] of Object.entries(data.units)) if (u.headcount) await db.query('UPDATE org_placement SET headcount = ? WHERE id = ? AND headcount IS NULL', [u.headcount, byCode.get(code).placementId]);
  });
  console.log(`${rows.length} names on ${new Set(rows.map((r) => r[0])).size} units`);
} finally { await pool.end(); }
