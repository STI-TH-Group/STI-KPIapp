// The KPI library and the strategy map. Everyone who signs in reads them, drafts included and marked as such, so nobody registers a KPI twice.
import express from 'express';
import { tx } from '../db.js';
import { ApiError, audit, ok, paged } from '../http.js';
import { CODE, DIRECTIONS, FIGURES, FREQUENCIES, IN_FORCE, OPEN_VERSION, TYPES, canEditEntry, checkLinks, isKpi, missingOf, readLinks, strategyOf, trailOf } from '../library.js';
import { JD_IN_FORCE } from '../jd.js';
import { can } from '../perm.js';
import { changed, diff, idOf, likeOf, notFound, readText } from '../records.js';
import { stateOf } from '../revisions.js';

/** Codes come from the system: GK-001, BK-001, STR-001, GOAL-001, always one after the highest. */
const PREFIX = { GOAL_KPI: 'GK', BASE_KPI: 'BK', STRATEGY: 'STR', GOAL: 'GOAL' };
async function nextCode(db, type) {
  const p = PREFIX[type], [rows] = await db.query('SELECT code FROM kpi_library WHERE code REGEXP ? FOR UPDATE', [`^${p}-[0-9]+$`]);
  return `${p}-${String(Math.max(0, ...rows.map((r) => Number(r.code.slice(p.length + 1)))) + 1).padStart(3, '0')}`;
}
const refuse = (message, code) => { throw new ApiError(400, message, code); };
const forbidden = () => new ApiError(403, 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', 'ROLE');
const brief = (e) => e && { id: e.id, code: e.code, type: e.type, nameEn: e.nameEn, nameTh: e.nameTh };
const COLUMNS = `l.id, l.code, l.type_code AS type, l.owner_unit_id AS ownerUnitId, l.retired_at IS NOT NULL AS isRetired, l.source_doc AS sourceDoc, d.id AS definitionId, d.version, d.version_no AS versionNo, d.status_code AS status,
  d.name_en AS nameEn, d.name_th AS nameTh, d.kpi_group_id AS groupId, d.parent_library_id AS parentId, d.strategy_library_id AS strategyId, d.definition_en AS definitionEn, d.definition_th AS definitionTh, d.formula_en AS formulaEn, d.formula_th AS formulaTh,
  d.unit, d.direction_code AS direction, d.frequency_code AS frequency, d.goal_figure_code AS goalFigure, d.data_source_en AS dataSourceEn, d.data_source_th AS dataSourceTh, d.updated_at AS updatedAt`;

function read(body, type) {
  const text = readText(body, { nameEn: ['name_en', 200, 'English name', true], nameTh: ['name_th', 200, 'Thai name', true], definitionEn: ['definition_en', 4000, 'Definition'], definitionTh: ['definition_th', 4000, 'Definition · นิยาม'] });
  const id = (key) => { const v = body?.[key]; if (v === undefined || v === null || v === '') return null; if (!/^\d{1,9}$/.test(String(v))) refuse('Request isn’t valid', key); return Number(v); };
  const code = (key, list) => { const v = body?.[key]; if (v === undefined || v === null || v === '') return null; if (!list.includes(v)) refuse('Choose from the list · กรุณาเลือกจากรายการ', key); return v; };
  // Fields a type doesn't have are left empty, whatever was sent.
  const kpi = isKpi(type) ? { ...readText(body, { formulaEn: ['formula_en', 4000, 'Formula'], formulaTh: ['formula_th', 4000, 'Formula · สูตร'], unit: ['unit', 40, 'Unit · หน่วย'], dataSourceEn: ['data_source_en', 500, 'Data source'], dataSourceTh: ['data_source_th', 500, 'Data source · แหล่งข้อมูล'] }),
    kpi_group_id: id('groupId'), strategy_library_id: id('strategyId'), direction_code: code('direction', DIRECTIONS), frequency_code: code('frequency', FREQUENCIES), goal_figure_code: type === 'GOAL_KPI' ? code('goalFigure', FIGURES) : null } : {};
  return { ...text, ...kpi, parent_library_id: type === 'GOAL' ? null : id('parentId') };
}
const actionsOf = async (db, id) => Map.groupBy((await db.query(`SELECT library_id AS id, text_en AS textEn, text_th AS textTh, tag FROM strategy_action ${id ? 'WHERE library_id = ?' : ''} ORDER BY library_id, sort_order`, id ? [id] : []))[0], (a) => a.id);
const unitsOf = (value = []) => { if (!Array.isArray(value) || value.length > 100 || !value.every((v) => Number.isInteger(v) && v > 0)) refuse('Request isn’t valid', 'expectedUnits'); return [...new Set(value)]; };

export function libraryRouter(pool) {
  const router = express.Router();

  // Changes that touch links go one at a time: two at once could otherwise make a loop.
  const change = (fn) => tx(pool, async (db) => { await db.query("SELECT id FROM org_revision WHERE status_code = 'APPROVED' FOR UPDATE"); return fn(db); });
  async function checkGroup(db, id) {
    if (id && !(await db.query('SELECT id FROM kpi_group WHERE id = ?', [id]))[0].length) refuse('Choose a KPI group · กรุณาเลือกกลุ่ม KPI', 'groupId');
  }
  async function setExpected(db, req, id, wanted) {
    const [rows] = await db.query('SELECT unit_id AS id FROM kpi_expected_unit WHERE library_id = ?', [id]), now = rows.map((r) => r.id), added = wanted.filter((x) => !now.includes(x)), removed = now.filter((x) => !wanted.includes(x));
    if (added.length) {
      const [units] = await db.query("SELECT u.id FROM org_unit u JOIN org_placement p ON p.unit_id = u.id JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED' WHERE u.id IN (?) AND (u.closed_on IS NULL OR u.closed_on > CURDATE())", [added]);
      if (units.length !== added.length) refuse('Choose units that are open · เลือกได้เฉพาะหน่วยงานที่เปิดอยู่', 'expectedUnits');
      await db.query('INSERT INTO kpi_expected_unit (library_id, unit_id, added_by) VALUES ?', [added.map((u) => [id, u, req.user.id])]);
    }
    if (removed.length) await db.query('DELETE FROM kpi_expected_unit WHERE library_id = ? AND unit_id IN (?)', [id, removed]);
    if (added.length || removed.length) await audit(db, req, 'EXPECTED', 'library', id, { added, removed });
  }

  // What the filters and forms offer.
  router.get('/library/lists', async (req, res) => {
    const links = await readLinks(pool), [groups] = await pool.query('SELECT id, code, name_en AS nameEn, name_th AS nameTh, strategy_library_id AS strategyId FROM kpi_group ORDER BY sort_order, id');
    const all = [...links.values()], [[total]] = await pool.query("SELECT COUNT(*) AS n FROM kpi_library");
    ok(res, { total: total.n, groups, strategies: all.filter((e) => ['GOAL', 'STRATEGY'].includes(e.type)).map((e) => ({ ...brief(e), parentId: e.parentId })), kpis: all.filter((e) => isKpi(e.type) && !e.isRetired).map(brief),
      mayAdd: { goal: can(req.user, 'editGoalKpi'), baseUnits: req.user.manages } });
  });

  router.get('/library', async (req, res) => {
    const q = req.query, where = [], values = [], add = (sql, ...v) => { where.push(sql); values.push(...v); }, like = likeOf(q.q);
    if (like) add('(l.code LIKE ? OR d.name_en LIKE ? OR d.name_th LIKE ?)', like, like, like);
    if (q.type === 'DIRECTION') add("l.type_code IN ('GOAL','STRATEGY')"); else if (TYPES.includes(q.type)) add('l.type_code = ?', q.type); else if (q.type === 'KPI') add("l.type_code IN ('GOAL_KPI','BASE_KPI')");
    if (q.group) add('d.kpi_group_id = ?', idOf(q.group));
    const [placements] = await pool.query("SELECT p.unit_id AS id, p.parent_unit_id AS parentId FROM org_placement p JOIN org_revision r ON r.id = p.revision_id AND r.status_code = 'APPROVED'");
    if (q.unit) { // the KPIs a unit owns or is expected to work on; an upper unit named on a KPI includes it
      const up = [], parent = new Map(placements.map((p) => [p.id, p.parentId])); for (let u = idOf(q.unit); u; u = parent.get(u)) up.push(u);
      add('(l.owner_unit_id = ? OR EXISTS (SELECT 1 FROM kpi_expected_unit x WHERE x.library_id = l.id AND x.unit_id IN (?)))', up[0], up);
    }
    const links = await readLinks(pool);
    if (q.strategy) {
      const wanted = idOf(q.strategy), hits = [...links.values()].filter((e) => trailOf(links, isKpi(e.type) ? strategyOf(links, e) : e).some((s) => s.id === wanted)).map((e) => e.id);
      add('l.id IN (?)', hits.length ? hits : [0]);
    }
    const page = await paged(pool, req, { select: `${COLUMNS}, o.name_en AS ownerEn, g.name_en AS groupEn, g.name_th AS groupTh`, from: `kpi_library l JOIN kpi_definition d ON d.library_id = l.id WHERE ${[IN_FORCE, ...where].join(' AND ')}`,
      extra: 'LEFT JOIN org_unit o ON o.id = l.owner_unit_id LEFT JOIN kpi_group g ON g.id = d.kpi_group_id', order: 'l.type_code, l.sort_order, l.code', values, all: q.all === '1' }); // all=1: the library page groups them itself
    ok(res, { ...page, rows: page.rows.map((r) => { const strategy = isKpi(r.type) ? strategyOf(links, links.get(r.id)) : null; return { id: r.id, code: r.code, type: r.type, nameEn: r.nameEn, nameTh: r.nameTh, status: r.status, versionNo: r.versionNo, isRetired: Boolean(r.isRetired), ownerUnitId: r.ownerUnitId, frequency: r.frequency, ownerEn: r.ownerEn, groupEn: r.groupEn, groupTh: r.groupTh, unit: r.unit, strategy: brief(strategy), missing: missingOf(r.type, r, strategy) }; }) });
  });

  // ?revision=1: the version being prepared, for those who keep or approve it.
  router.get('/library/:id', async (req, res) => {
    const id = idOf(req.params.id), open = Boolean(req.query.revision), [[entry]] = await pool.query(`SELECT ${COLUMNS}, o.name_en AS ownerEn, o.name_th AS ownerTh, g.name_en AS groupEn, g.name_th AS groupTh FROM kpi_library l JOIN kpi_definition d ON d.library_id = l.id AND ${open ? OPEN_VERSION : IN_FORCE} LEFT JOIN org_unit o ON o.id = l.owner_unit_id LEFT JOIN kpi_group g ON g.id = d.kpi_group_id WHERE l.id = ?`, [id]);
    if (!entry) throw notFound();
    const editor = canEditEntry(req.user, entry.type, entry.ownerUnitId) && !entry.isRetired; if (open && !editor && !can(req.user, 'approveRevisions')) throw forbidden();
    const links = await readLinks(pool), me = { ...links.get(id), parentId: entry.parentId, strategyId: entry.strategyId }, strategy = isKpi(entry.type) ? strategyOf(links, me) : null;
    const [expected] = await pool.query('SELECT u.id, u.name_en AS nameEn, u.name_th AS nameTh FROM kpi_expected_unit x JOIN org_unit u ON u.id = x.unit_id WHERE x.library_id = ? ORDER BY u.name_en', [id]);
    const [duties] = isKpi(entry.type) ? await pool.query(`SELECT u.id AS unitId, u.name_en AS unitEn, d.name_en AS nameEn, d.name_th AS nameTh, (SELECT GROUP_CONCAT(CONCAT('R', i.item_no) ORDER BY i.item_no SEPARATOR ', ') FROM jd_duty_role x JOIN jd_role_item i ON i.id = x.role_item_id WHERE x.duty_id = d.id) AS roles FROM jd_duty_kpi k JOIN jd_duty d ON d.id = k.duty_id JOIN jd j ON j.id = d.jd_id AND ${JD_IN_FORCE} JOIN org_unit u ON u.id = j.unit_id WHERE k.library_id = ? ORDER BY u.name_en, d.sort_order`, [id]) : [[]];
    const all = [...links.values()], serving = isKpi(entry.type) ? [] : all.filter((e) => isKpi(e.type) && strategyOf(links, e)?.id === id);
    ok(res, { ...entry, isRetired: Boolean(entry.isRetired), parent: brief(links.get(entry.parentId)) ?? null, trail: trailOf(links, isKpi(entry.type) ? strategy : links.get(entry.parentId)).map(brief), ownStrategy: Boolean(entry.strategyId),
      below: all.filter((e) => e.parentId === id).map(brief), serving: serving.map(brief), actions: entry.type === 'STRATEGY' ? (await actionsOf(pool, id)).get(id) ?? [] : [], duties, expected, missing: missingOf(entry.type, entry, strategy), canEdit: editor && entry.status === 'DRAFT', revision: await stateOf(pool, req.user, 'library', id, entry.definitionId, editor) });
  });

  router.post('/library', async (req, res) => {
    const asked = String(req.body?.code ?? '').trim().toUpperCase(), type = req.body?.type;
    if (!TYPES.includes(type)) refuse('Choose a type · กรุณาเลือกประเภท', 'type');
    const owner = type === 'BASE_KPI' ? Number(req.body.ownerUnitId) || 0 : null;
    if (!canEditEntry(req.user, type, owner)) throw forbidden();
    if (asked && !CODE.test(asked)) refuse('Code: 2 to 20 of A–Z, 0–9, dash · รหัสใช้ A–Z, 0–9 และขีด 2–20 ตัว', 'code');
    const row = read(req.body, type), expected = isKpi(type) ? unitsOf(req.body.expectedUnits) : [];
    const id = await change(async (db) => {
      const code = asked || await nextCode(db, type); await checkGroup(db, row.kpi_group_id); checkLinks(await readLinks(db), { id: null, type, parentId: row.parent_library_id, strategyId: row.strategy_library_id });
      const [r] = await db.query('INSERT INTO kpi_library SET ?, sort_order = (SELECT n FROM (SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM kpi_library) t)', [{ code, type_code: type, owner_unit_id: owner, created_by: req.user.id }]).catch((e) => { if (e.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'This code is already used · รหัสนี้มีอยู่แล้ว', 'code'); throw e; });
      await db.query('INSERT INTO kpi_definition SET ?', [{ library_id: r.insertId, ...row, created_by: req.user.id, updated_by: req.user.id }]);
      await audit(db, req, 'CREATE', 'library', r.insertId, { code, type, owner_unit_id: owner, ...row }); await setExpected(db, req, r.insertId, expected);
      return r.insertId;
    });
    ok(res, { id }, 'Registered as draft · ลงทะเบียนเป็นร่างแล้ว');
  });

  // Changes the draft. An approved version is never touched.
  router.put('/library/:id', async (req, res) => {
    const id = idOf(req.params.id);
    await change(async (db) => {
      const [[entry]] = await db.query('SELECT id, type_code, owner_unit_id, retired_at FROM kpi_library WHERE id = ? FOR UPDATE', [id]);
      if (!entry) throw notFound();
      if (!canEditEntry(req.user, entry.type_code, entry.owner_unit_id)) throw forbidden();
      const [[before]] = await db.query("SELECT * FROM kpi_definition WHERE library_id = ? AND status_code = 'DRAFT' FOR UPDATE", [id]);
      if (!before || entry.retired_at) refuse('Only a draft can be changed · แก้ไขได้เฉพาะร่าง', 'STATUS');
      if (before.version !== Number(req.body?.version)) throw changed();
      const row = read(req.body, entry.type_code), changes = diff(before, row);
      await checkGroup(db, row.kpi_group_id); checkLinks(await readLinks(db), { id, type: entry.type_code, parentId: row.parent_library_id, strategyId: row.strategy_library_id });
      if (Object.keys(changes).length) {
        await db.query('UPDATE kpi_definition SET ?, version = version + 1, updated_by = ? WHERE id = ?', [row, req.user.id, before.id]);
        await audit(db, req, 'UPDATE', 'library', id, changes);
      }
      if (isKpi(entry.type_code) && req.body.expectedUnits !== undefined) await setExpected(db, req, id, unitsOf(req.body.expectedUnits));
    });
    ok(res, null, 'Saved · บันทึกแล้ว');
  });

  // The Goal, its strategies, and the KPIs that serve each of them. Key actions come along as text.
  router.get('/strategy-map', async (_req, res) => {
    const links = await readLinks(pool), all = [...links.values()].filter((e) => !e.isRetired), kpis = Map.groupBy(all.filter((e) => isKpi(e.type)), (e) => strategyOf(links, e)?.id ?? 0);
    const actions = await actionsOf(pool);
    const node = (e) => ({ ...brief(e), actions: actions.get(e.id) ?? [], status: e.status, kpis: (kpis.get(e.id) ?? []).map((k) => ({ ...brief(k), status: k.status })), below: all.filter((x) => x.type === 'STRATEGY' && x.parentId === e.id).map(node) });
    const unlinked = kpis.get(0) ?? [];
    const [statements] = await pool.query('SELECT kind_code AS kind, name_en AS nameEn, name_th AS nameTh, text_en AS textEn, text_th AS textTh, source_doc AS sourceDoc FROM company_statement ORDER BY kind_code, sort_order');
    ok(res, { statements, goals: all.filter((e) => e.type === 'GOAL').map(node), unlinked: { goalKpis: unlinked.filter((e) => e.type === 'GOAL_KPI').map(brief), baseKpis: unlinked.filter((e) => e.type === 'BASE_KPI').length } });
  });
  return router;
}
