// Versions of library entries, team JDs and monthly lists: revise, submit, take back, return, approve. The approved version stays in force until the next one is approved.
import { ApiError, audit } from './http.js';
import { readJd, readParts, writeParts } from './jd.js';
import { canEditEntry, checkLinks, missingOf, readLinks, strategyOf } from './library.js';
import { lateChanges, listMissing, nowOf, readItems } from './lists.js';
import { can, canApproveList, canEditBaseKpi, canEditList } from './perm.js';
import { changed, notFound } from './records.js';

const refuse = (message, code) => { throw new ApiError(400, message, code); };
const forbidden = (message = 'You don’t have the right to do this · คุณไม่มีสิทธิ์ทำรายการนี้', code = 'ROLE') => new ApiError(403, message, code);
const COPIED = 'name_en, name_th, kpi_group_id, parent_library_id, strategy_library_id, definition_en, definition_th, formula_en, formula_th, unit, direction_code, frequency_code, goal_figure_code, data_source_en, data_source_th';
const JD_COPIED = 'role_en, role_th, customers_en, customers_th, not_ours_en, not_ours_th, source_doc';
const ITEM_COPIED = 'month_no, library_id, definition_id, needs_check, target_type, target_value, target_max, report_text, weight, owner_title, baseline, note';

// key: the lasting record a version belongs to: an entry of the library, a unit, or a team and year.
export const KINDS = {
  library: { log: 'LIBRARY', table: 'kpi_definition', key: 'library_id' },
  jd: { log: 'JD', table: 'jd', key: 'unit_id' },
  list: { log: 'LIST', table: 'kpi_list', key: 'register_id' },
};
const LABELS = { library: 'SELECT code AS label FROM kpi_library WHERE id = ?', jd: "SELECT CONCAT('JD ', name_en) AS label FROM org_unit WHERE id = ?", list: "SELECT CONCAT(u.name_en, ' ', r.year_no) AS label FROM kpi_register r JOIN org_unit u ON u.id = r.unit_id WHERE r.id = ?" };
const isOpen = (r) => r.status_code === 'DRAFT' || r.status_code === 'SUBMITTED';
const labelOf = async (db, kind, id) => (await db.query(LABELS[kind], [id]))[0][0]?.label;

/** Team, year and approver group of a monthly list. */
const registerOf = async (db, id) => (await db.query("SELECT r.unit_id AS unitId, r.year_no AS year, p.approver_group_id AS approverGroupId, u.has_register = 1 AND (u.closed_on IS NULL OR u.closed_on > CURDATE()) AS isOpen FROM kpi_register r JOIN org_unit u ON u.id = r.unit_id JOIN org_placement p ON p.unit_id = u.id JOIN org_revision v ON v.id = p.revision_id AND v.status_code = 'APPROVED' WHERE r.id = ?", [id]))[0][0];
/** Who approves it: the group in the team profile for a monthly list, else Management. */
async function mayDecide(db, user, kind, id) { if (kind !== 'list') return can(user, 'approveRevisions'); const r = await registerOf(db, id); return Boolean(r) && canApproveList(user, r); }
/** Who keeps the record: for a JD the management of the team, for an entry see canEditEntry. */
async function mayEdit(db, user, kind, id) {
  if (kind === 'list') { const r = await registerOf(db, id); return Boolean(r?.isOpen) && canEditList(user, r.unitId); }
  if (kind === 'jd') return canEditBaseKpi(user, id);
  const [[e]] = await db.query('SELECT type_code, owner_unit_id FROM kpi_library WHERE id = ? AND retired_at IS NULL', [id]);
  return Boolean(e) && canEditEntry(user, e.type_code, e.owner_unit_id);
}
/** What a JD still needs before it can be submitted. */
export const jdMissing = (j) => [!(j.role_en || j.role_th) && 'role', !j.items && 'items', !j.duties && 'duties', j.suggested > 0 && 'suggested'].filter(Boolean);
export const JD_COUNTS = '(SELECT COUNT(*) FROM jd_role_item i WHERE i.jd_id = j.id) AS items, (SELECT COUNT(*) FROM jd_duty d WHERE d.jd_id = j.id) AS duties, (SELECT COUNT(*) FROM jd_duty d WHERE d.jd_id = j.id AND d.is_suggested = 1) AS suggested';

async function missingNow(db, kind, id, row, now) {
  if (kind === 'list') { const { year } = await registerOf(db, id), [[live]] = await db.query("SELECT id FROM kpi_list WHERE register_id = ? AND status_code = 'APPROVED'", [id]); return listMissing(await readItems(db, [row.id]), live ? await readItems(db, [live.id]) : [], year, now); }
  if (kind === 'jd') return jdMissing((await db.query(`SELECT j.role_en, j.role_th, ${JD_COUNTS} FROM jd j WHERE j.id = ?`, [row.id]))[0][0]);
  const [[{ type }]] = await db.query('SELECT type_code AS type FROM kpi_library WHERE id = ?', [id]), links = await readLinks(db);
  return missingOf(type, { groupId: row.kpi_group_id, definitionEn: row.definition_en, definitionTh: row.definition_th, formulaEn: row.formula_en, formulaTh: row.formula_th, unit: row.unit, direction: row.direction_code, frequency: row.frequency_code, goalFigure: row.goal_figure_code, dataSourceEn: row.data_source_en, dataSourceTh: row.data_source_th },
    strategyOf(links, { id, parentId: row.parent_library_id, strategyId: row.strategy_library_id }));
}

/** The versions of a record and what this person may do with the one on screen. shown: its id. */
export async function stateOf(db, user, kind, id, shown, editor, approver = can(user, 'approveRevisions'), reader = approver) {
  const k = KINDS[kind], [rows] = await db.query(`SELECT r.id, r.version_no AS versionNo, r.status_code, r.submitted_by, r.submitted_at AS submittedAt, r.decided_at AS decidedAt, s.full_name AS submittedBy, a.full_name AS decidedBy FROM ${k.table} r LEFT JOIN app_user s ON s.id = r.submitted_by LEFT JOIN app_user a ON a.id = r.decided_by WHERE r.${k.key} = ? ORDER BY r.id DESC`, [id]);
  const live = rows.find((r) => r.status_code === 'APPROVED'), open = rows.find(isOpen), at = rows.find((r) => r.id === shown), seesOpen = Boolean(open) && (editor || reader);
  const [log] = open ? await db.query('SELECT l.action_code AS action, l.comment, l.at, u.full_name AS byName FROM approval_log l JOIN app_user u ON u.id = l.user_id WHERE l.kind_code = ? AND l.record_id = ? ORDER BY l.id DESC', [k.log, open.id]) : [[]];
  const mine = at && at === open, submitted = open?.status_code === 'SUBMITTED';
  return {
    liveNo: live?.versionNo ?? null, isRevision: Boolean(live && mine), open: live && seesOpen ? open.status_code : null,
    note: mine && seesOpen ? (submitted ? log.find((l) => l.action === 'SUBMIT') : log[0]?.action === 'RETURN' ? log[0] : null) ?? null : null,
    versions: rows.filter((r) => r.versionNo).map(({ versionNo, submittedBy, submittedAt, decidedBy, decidedAt }) => ({ versionNo, submittedBy, submittedAt, decidedBy, decidedAt })),
    can: { submit: Boolean(mine && editor && !submitted), discard: Boolean(mine && editor && !submitted && live), takeBack: Boolean(mine && editor && submitted), decide: Boolean(mine && submitted && approver && open.submitted_by !== user.id), revise: Boolean(editor && live && !open) },
    ownSubmission: Boolean(mine && submitted && approver && open.submitted_by === user.id),
  };
}

/** Checks a list of { kind, id, version }. */
export function readRefs(value) {
  if (!Array.isArray(value) || !value.length || value.length > 300) refuse('Choose at least one · กรุณาเลือกอย่างน้อยหนึ่งรายการ', 'items');
  const refs = value.map((v) => { if (!Object.hasOwn(KINDS, v?.kind) || !Number.isInteger(v.id) || v.id < 1) refuse('Request isn’t valid', 'items'); return { kind: v.kind, id: v.id, version: Number(v.version) }; });
  if (new Set(refs.map((r) => `${r.kind} ${r.id}`)).size !== refs.length) refuse('Request isn’t valid', 'items');
  return refs.sort((a, b) => a.kind.localeCompare(b.kind) || a.id - b.id); // always the same order, so two people can't block each other
}
export function readComment(value, needed, message) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (needed && !text) refuse(message, 'comment');
  if (text.length > 2000) refuse('At most 2000 characters · ยาวเกิน 2000 ตัวอักษร', 'comment');
  return text || null;
}

/** All versions of one record, locked, and the open one. */
async function load(db, ref) {
  const k = KINDS[ref.kind], [rows] = await db.query(`SELECT * FROM ${k.table} WHERE ${k.key} = ? ORDER BY id FOR UPDATE`, [ref.id]);
  if (!rows.length) throw notFound();
  return { k, rows, live: rows.find((r) => r.status_code === 'APPROVED'), open: rows.find(isOpen) };
}
async function openIn(db, ref, status) {
  const found = await load(db, ref), { open } = found;
  if (open && open.version !== ref.version) throw changed();
  if (open?.status_code !== status) refuse(`${await labelOf(db, ref.kind, ref.id)}: ${status === 'DRAFT' ? 'it isn’t a draft · ไม่ใช่ร่าง' : 'it isn’t waiting for approval · ไม่ได้รออนุมัติ'}`, 'STATUS');
  return found;
}
const log = async (db, req, ref, row, action, comment, more = {}) => {
  await db.query('INSERT INTO approval_log (kind_code, record_id, action_code, comment, user_id) VALUES (?,?,?,?,?)', [KINDS[ref.kind].log, row.id, action, comment, req.user.id]);
  await audit(db, req, action, ref.kind, ref.id, { record: row.id, ...(comment ? { comment } : {}), ...more });
};
const own = async (db, req, ref) => { if (!(await mayEdit(db, req.user, ref.kind, ref.id))) throw forbidden(); };

export const ACTIONS = {
  /** A new draft, copied from the approved version. */
  async revise(db, req, ref) {
    await own(db, req, ref); const { live, open, rows } = await load(db, ref);
    if (open) refuse('A new version is already being prepared · มีฉบับใหม่ที่กำลังแก้ไขอยู่แล้ว', 'STATUS'); if (!live) refuse('Only an approved version can be revised · แก้ไขเป็นฉบับใหม่ได้เฉพาะฉบับที่อนุมัติแล้ว', 'STATUS');
    const jd = ref.kind === 'jd', columns = { jd: `, ${JD_COPIED}`, library: `, ${COPIED}`, list: '' }[ref.kind], { table, key } = KINDS[ref.kind];
    const [{ insertId }] = await db.query(`INSERT INTO ${table} (${key}${columns}, created_by, updated_by) SELECT ${key}${columns}, ?, ? FROM ${table} WHERE id = ?`, [req.user.id, req.user.id, live.id]);
    if (ref.kind === 'list') await db.query(`INSERT INTO kpi_list_item (list_id, ${ITEM_COPIED}) SELECT ?, ${ITEM_COPIED} FROM kpi_list_item WHERE list_id = ?`, [insertId, live.id]);
    if (jd) await writeParts(db, insertId, readJd(await readParts(db, live.id)));
    await audit(db, req, 'REVISE', ref.kind, ref.id, { record: insertId, from: live.version_no, versions: rows.length });
  },
  /** Gives up a revision. The approved version simply stays. */
  async discard(db, req, ref) {
    await own(db, req, ref); const { k, live, open } = await openIn(db, ref, 'DRAFT');
    if (!live) refuse('Only a new version of something approved can be discarded · ยกเลิกได้เฉพาะฉบับแก้ไข', 'STATUS');
    if (ref.kind === 'list') await db.query('DELETE FROM kpi_list_item WHERE list_id = ?', [open.id]);
    if (ref.kind === 'jd') { await db.query('DELETE FROM jd_duty WHERE jd_id = ?', [open.id]); await db.query('DELETE FROM jd_role_item WHERE jd_id = ?', [open.id]); }
    await db.query('DELETE FROM approval_log WHERE kind_code = ? AND record_id = ?', [k.log, open.id]); await db.query(`DELETE FROM ${k.table} WHERE id = ?`, [open.id]); await audit(db, req, 'DISCARD', ref.kind, ref.id, { record: open.id });
  },
  async submit(db, req, ref, comment) {
    await own(db, req, ref); const { k, live, open } = await openIn(db, ref, 'DRAFT');
    if (live && !comment) refuse('Say what changed and why · กรุณาระบุว่าแก้ไขอะไรและเพราะอะไร', 'comment');
    if ((await missingNow(db, ref.kind, ref.id, open, nowOf(req))).length) refuse(`${await labelOf(db, ref.kind, ref.id)}: something is still missing · ยังกรอกไม่ครบ`, 'MISSING');
    if (ref.kind === 'list') await db.query("UPDATE kpi_list_item i JOIN kpi_definition d ON d.library_id = i.library_id AND d.status_code = 'APPROVED' SET i.definition_id = d.id WHERE i.list_id = ? AND i.definition_id IS NULL", [open.id]); // from now on fixed to this version of each KPI
    await db.query(`UPDATE ${k.table} SET status_code = 'SUBMITTED', submitted_by = ?, submitted_at = NOW(), updated_by = ?, version = version + 1 WHERE id = ?`, [req.user.id, req.user.id, open.id]); await log(db, req, ref, open, 'SUBMIT', comment);
  },
  async 'take-back'(db, req, ref) {
    await own(db, req, ref); const { k, open } = await openIn(db, ref, 'SUBMITTED');
    await db.query(`UPDATE ${k.table} SET status_code = 'DRAFT', submitted_by = NULL, submitted_at = NULL, version = version + 1 WHERE id = ?`, [open.id]); await log(db, req, ref, open, 'TAKE_BACK', null);
  },
  async return(db, req, ref, comment) {
    const { k, open } = await decide(db, req, ref);
    await db.query(`UPDATE ${k.table} SET status_code = 'DRAFT', submitted_by = NULL, submitted_at = NULL, version = version + 1 WHERE id = ?`, [open.id]); await log(db, req, ref, open, 'RETURN', comment);
  },
  /** The next number, and from now on the version in force. */
  async approve(db, req, ref, comment) {
    const { k, rows, live, open } = await decide(db, req, ref), no = Math.max(0, ...rows.map((r) => r.version_no ?? 0)) + 1;
    if (ref.kind === 'library') { // other entries may have moved since it was written
      const links = await readLinks(db); checkLinks(links, { ...links.get(ref.id), parentId: open.parent_library_id, strategyId: open.strategy_library_id });
    }
    if (ref.kind === 'list' && live) { // it may have waited until one of its months started
      const { year } = await registerOf(db, ref.id), late = lateChanges(await readItems(db, [open.id]), await readItems(db, [live.id]), year, nowOf(req));
      if (late.length) refuse(`${await labelOf(db, ref.kind, ref.id)}: month ${late.join(', ')} has started, so it can’t change any more. Return the list · เดือนที่ ${late.join(', ')} เริ่มแล้ว แก้ไขไม่ได้ กรุณาส่งกลับ`, 'STARTED');
    }
    if (live) await db.query(`UPDATE ${k.table} SET status_code = 'SUPERSEDED' WHERE id = ?`, [live.id]);
    await db.query(`UPDATE ${k.table} SET status_code = 'APPROVED', version_no = ?, decided_by = ?, decided_at = NOW(), version = version + 1 WHERE id = ?`, [no, req.user.id, open.id]); await log(db, req, ref, open, 'APPROVE', comment, { version_no: no });
  },
};
async function decide(db, req, ref) {
  if (!(await mayDecide(db, req.user, ref.kind, ref.id))) throw forbidden();
  const found = await openIn(db, ref, 'SUBMITTED');
  if (found.open.submitted_by === req.user.id) throw forbidden('You submitted this, so another approver decides · คุณเป็นผู้ส่ง จึงต้องให้ผู้อนุมัติท่านอื่นอนุมัติ', 'SELF');
  return found;
}
