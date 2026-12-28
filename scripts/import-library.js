// Loads Goals, strategies, KPI groups and KPIs from a local file, all as draft. The file holds real KPI figures: keep it in .local/, never in git.
// It can be repeated: it updates only the drafts it made itself. Anything a person has changed, submitted or approved is left alone.
// Usage: npm run import:library -- .local/library.json [--check]     --check only reports
import { readFile } from 'node:fs/promises';
import { dbConfig } from '../src/config.js';
import { createPool, tx } from '../src/db.js';
import { readJd, writeParts } from '../src/jd.js';
import { readFigures } from '../src/lists.js';
import { CODE, DIRECTIONS, FIGURES, FREQUENCIES, TYPES, checkLinks, missingOf, readLinks, strategyOf } from '../src/library.js';

const file = process.argv.slice(2).find((a) => !a.startsWith('--')), check = process.argv.includes('--check');
if (!file) { console.error('Usage: npm run import:library -- <file.json> [--check]'); process.exit(1); }
const data = JSON.parse(await readFile(file, 'utf8')), pool = createPool(dbConfig(process.env));
const done = { added: 0, updated: 0, jds: 0, lists: 0, kept: [] }, STOP = new Error('check only');
try {
  await tx(pool, async (db) => {
    Object.assign(done, { added: 0, updated: 0, jds: 0, lists: 0, kept: [] });
    const wrong = [], codes = new Set();
    for (const e of data.entries) { if (!CODE.test(e.code) || codes.has(e.code)) wrong.push(`${e.code}: code not valid or used twice`); codes.add(e.code); if (!TYPES.includes(e.type)) wrong.push(`${e.code}: type`); for (const [k, list] of [['direction', DIRECTIONS], ['frequency', FREQUENCIES], ['goalFigure', FIGURES]]) if (e[k] && !list.includes(e[k])) wrong.push(`${e.code}: ${k}`); }
    const units = new Map((await db.query('SELECT id, code FROM org_unit'))[0].map((u) => [u.code, u.id]));
    for (const e of data.entries) for (const c of [e.owner, ...(e.expected ?? [])]) if (c && !units.has(c)) wrong.push(`${e.code}: unknown unit ${c}`);
    if (wrong.length) throw new Error(wrong.join('\n'));
    // First every entry, then the groups, then the links between them.
    const ids = new Map(), mine = new Set();
    for (const [i, e] of data.entries.entries()) {
      const [[old]] = await db.query("SELECT l.id, l.type_code, d.status_code, d.updated_by, d.version_no FROM kpi_library l JOIN kpi_definition d ON d.library_id = l.id WHERE l.code = ? ORDER BY d.id DESC LIMIT 1 FOR UPDATE", [e.code]);
      const text = { name_en: e.nameEn, name_th: e.nameTh, definition_en: e.definitionEn ?? null, definition_th: e.definitionTh ?? null, formula_en: e.formulaEn ?? null, formula_th: e.formulaTh ?? null, unit: e.unit ?? null, direction_code: e.direction ?? null, frequency_code: e.frequency ?? null, goal_figure_code: e.goalFigure ?? null, data_source_en: e.dataSourceEn ?? null, data_source_th: e.dataSourceTh ?? null };
      if (!old) {
        const [r] = await db.query('INSERT INTO kpi_library SET ?', [{ code: e.code, type_code: e.type, owner_unit_id: e.owner ? units.get(e.owner) : null, source_doc: e.source ?? null, sort_order: i + 1 }]);
        await db.query('INSERT INTO kpi_definition SET ?', [{ library_id: r.insertId, ...text }]); ids.set(e.code, r.insertId); mine.add(e.code); done.added += 1;
      } else {
        ids.set(e.code, old.id);
        if (old.status_code !== 'DRAFT' || old.updated_by || old.version_no || old.type_code !== e.type) { done.kept.push(e.code); continue; }
        await db.query("UPDATE kpi_definition SET ? WHERE library_id = ? AND status_code = 'DRAFT'", [text, old.id]); await db.query('UPDATE kpi_library SET ? WHERE id = ?', [{ owner_unit_id: e.owner ? units.get(e.owner) : null, source_doc: e.source ?? null, sort_order: i + 1 }, old.id]); mine.add(e.code); done.updated += 1;
      }
    }
    const idOf = (code, from) => { if (!code) return null; if (!ids.has(code)) throw new Error(`${from}: ${code} not found`); return ids.get(code); };
    for (const [i, g] of data.groups.entries()) await db.query('INSERT INTO kpi_group SET ? ON DUPLICATE KEY UPDATE name_en = VALUES(name_en), name_th = VALUES(name_th), strategy_library_id = VALUES(strategy_library_id), sort_order = VALUES(sort_order)', [{ code: g.code, name_en: g.nameEn, name_th: g.nameTh, strategy_library_id: idOf(g.strategy, g.code), sort_order: i + 1 }]);
    const groups = new Map((await db.query('SELECT id, code FROM kpi_group'))[0].map((g) => [g.code, g.id]));
    for (const e of data.entries) {
      if (!mine.has(e.code)) continue;
      if (e.group && !groups.has(e.group)) throw new Error(`${e.code}: unknown group ${e.group}`);
      await db.query("UPDATE kpi_definition SET kpi_group_id = ?, parent_library_id = ?, strategy_library_id = ? WHERE library_id = ? AND status_code = 'DRAFT'", [e.group ? groups.get(e.group) : null, idOf(e.parent, e.code), idOf(e.strategy, e.code), ids.get(e.code)]);
      await db.query('DELETE FROM kpi_expected_unit WHERE library_id = ? AND added_by IS NULL', [ids.get(e.code)]);
      if (e.expected?.length) await db.query('INSERT IGNORE INTO kpi_expected_unit (library_id, unit_id) VALUES ?', [[...new Set(e.expected)].map((c) => [ids.get(e.code), units.get(c)])]);
    }
    // Team JDs, with the same rule: only drafts nobody changed.
    for (const j of data.jds ?? []) {
      const unit = units.get(j.unit); if (!unit) throw new Error(`JD: unknown unit ${j.unit}`);
      const [[old]] = await db.query('SELECT id, status_code, updated_by FROM jd WHERE unit_id = ? ORDER BY id DESC LIMIT 1 FOR UPDATE', [unit]);
      if (old && (old.status_code !== 'DRAFT' || old.updated_by)) { done.kept.push(`JD ${j.unit}`); continue; }
      let next; try { next = readJd({ ...j, duties: j.duties.map((d) => ({ ...d, kpis: (d.kpis ?? []).map((c) => idOf(c, `JD ${j.unit}`)) })) }); } catch (error) { throw new Error(`JD ${j.unit}: ${error.message}`); }
      const id = old?.id ?? (await db.query('INSERT INTO jd SET ?', [{ unit_id: unit }]))[0].insertId;
      await db.query('UPDATE jd SET ? WHERE id = ?', [{ ...next.head, source_doc: j.source ?? null }, id]); await writeParts(db, id, next); done.jds += 1;
    }
    // Starting monthly lists, with the same rule.
    const newest = new Map((await db.query("SELECT library_id AS id, MAX(CASE WHEN status_code = 'APPROVED' THEN id END) AS definitionId FROM kpi_definition GROUP BY library_id"))[0].map((r) => [r.id, r.definitionId])), kinds = new Map(data.entries.map((e) => [e.code, e]));
    for (const l of data.lists ?? []) {
      const unit = units.get(l.unit), from = `List ${l.unit} ${l.year}`; if (!unit) throw new Error(`${from}: unknown unit`);
      await db.query('INSERT INTO kpi_register (unit_id, year_no) VALUES (?,?) ON DUPLICATE KEY UPDATE id = id', [unit, l.year]); const [[register]] = await db.query('SELECT id FROM kpi_register WHERE unit_id = ? AND year_no = ? FOR UPDATE', [unit, l.year]);
      const [[old]] = await db.query('SELECT id, status_code, updated_by FROM kpi_list WHERE register_id = ? ORDER BY id DESC LIMIT 1', [register.id]); if (old && (old.status_code !== 'DRAFT' || old.updated_by)) { done.kept.push(from); continue; }
      const id = old?.id ?? (await db.query('INSERT INTO kpi_list (register_id) VALUES (?)', [register.id]))[0].insertId, rows = [];
      for (const k of l.kpis) { const kpi = idOf(k.code, from); if (!['GOAL_KPI', 'BASE_KPI'].includes(kinds.get(k.code)?.type)) throw new Error(`${from}: ${k.code} isn't a KPI`); let f; try { f = readFigures(k, kinds.get(k.code).direction); } catch (error) { throw new Error(`${from}, ${k.code}: ${error.message}`); }
        for (const m of k.months ?? l.months) rows.push([id, m, kpi, newest.get(kpi) ?? null, f.target_type, f.target_value, f.target_max, f.report_text, f.weight, f.owner_title, f.baseline, f.note]); }
      await db.query('DELETE FROM kpi_list_item WHERE list_id = ?', [id]); if (rows.length) await db.query('INSERT INTO kpi_list_item (list_id, month_no, library_id, definition_id, target_type, target_value, target_max, report_text, weight, owner_title, baseline, note) VALUES ?', [rows]); done.lists += 1;
    }
    // Key actions: text under their strategy, replaced as a whole.
    if (data.actions) {
      await db.query('DELETE FROM strategy_action');
      if (data.actions.length) await db.query('INSERT INTO strategy_action (library_id, sort_order, text_en, text_th, tag) VALUES ?', [data.actions.map((a, i) => [idOf(a.strategy, 'Key action'), i + 1, a.textEn, a.textTh, a.tag ?? null])]);
    }
    // Vision, mission and core values: the file is the only source, so it replaces what is there.
    if (data.statements) {
      await db.query('DELETE FROM company_statement');
      if (data.statements.length) await db.query('INSERT INTO company_statement (kind_code, sort_order, name_en, name_th, text_en, text_th, source_doc) VALUES ?', [data.statements.map((s) => [s.kind, s.order, s.nameEn, s.nameTh, s.textEn ?? null, s.textTh, s.source])]);
    }
    const links = await readLinks(db);
    for (const e of data.entries) { const l = links.get(ids.get(e.code)); try { checkLinks(links, l); } catch (error) { throw new Error(`${e.code}: ${error.message}`); } }
    const count = (list, key) => Object.entries(Object.groupBy(list, key)).map(([k, v]) => `${k} ${v.length}`).join(', ');
    console.log(`${data.entries.length} entries: ${count(data.entries, (e) => e.type)}; ${data.groups.length} groups; ${data.statements?.length ?? 0} statements; ${data.jds?.length ?? 0} JDs; ${data.actions?.length ?? 0} key actions`);
    console.log(`Still missing: ${count(data.entries.flatMap((e) => missingOf(e.type, { ...e, groupId: e.group }, strategyOf(links, links.get(ids.get(e.code))))), (k) => k)}`);
    if (check) throw STOP;
    await db.query('INSERT INTO audit_log (action, entity, detail) VALUES (?,?,?)', ['IMPORT', 'library', JSON.stringify({ added: done.added, updated: done.updated, kept: done.kept.length, statements: data.statements?.length ?? 0 })]);
  });
} catch (error) { if (error !== STOP) { console.error(error.message); process.exitCode = 1; } } finally { await pool.end(); }
if (!process.exitCode) console.log(`${check ? 'Check only, nothing written. Would be ' : ''}${done.added} added, ${done.updated} updated, ${done.jds} JDs written, ${done.lists} monthly lists written, ${done.kept.length} left alone${done.kept.length ? `: ${done.kept.join(', ')}` : ''}`);
