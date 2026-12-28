// Team JDs: how they are read, checked and written. Used by the screens' API and the import.
import { ApiError } from './http.js';
import { readText } from './records.js';

const refuse = (message, code) => { throw new ApiError(400, message, code); };
// The version in force, as in the library: the approved one, else the first draft.
export const JD_IN_FORCE = "j.id = COALESCE((SELECT x.id FROM jd x WHERE x.unit_id = j.unit_id AND x.status_code = 'APPROVED'), (SELECT MAX(x.id) FROM jd x WHERE x.unit_id = j.unit_id))";
const long = (key, column, label) => ({ [`${key}En`]: [`${column}_en`, 6000, label], [`${key}Th`]: [`${column}_th`, 6000, label] });
const HEAD = { ...long('role', 'role', 'Role · บทบาท'), ...long('customers', 'customers', 'Customers · ลูกค้า'), ...long('notOurs', 'not_ours', 'Not our job · ไม่ใช่งานของทีม') };
const DUTY = { nameEn: ['name_en', 300, 'Work point'], nameTh: ['name_th', 300, 'Work point · งาน'], ...long('description', 'description', 'Description · รายละเอียด'), ...long('delivers', 'delivers', 'Delivers · ส่งมอบ'),
  frequencyEn: ['frequency_en', 500, 'How often'], frequencyTh: ['frequency_th', 500, 'How often · ความถี่'], ...long('note', 'note', 'Note · หมายเหตุ') };
const listOf = (value, max, key) => { if (!Array.isArray(value) || value.length > max) refuse('Request isn’t valid', key); return value; };

/** Checks a whole JD as sent: { head, items: [{ no, ... }], duties: [{ row, roles: [no], kpis: [id] }] }. */
export function readJd(body) {
  const items = listOf(body?.items, 9, 'items').map((i) => ({ no: i?.no, ...readText(i, { textEn: ['text_en', 3000, `R${i?.no}`], textTh: ['text_th', 3000, `R${i?.no}`] }) })), numbers = new Set(items.map((i) => i.no));
  if (numbers.size !== items.length || items.some((i) => !Number.isInteger(i.no) || i.no < 1 || i.no > 9 || !(i.text_en || i.text_th))) refuse('Write each role item · กรุณากรอกข้อบทบาททุกข้อ', 'items');
  const duties = listOf(body.duties, 60, 'duties').map((d) => {
    const row = readText(d, DUTY), roles = [...new Set(listOf(d.roles ?? [], 9, 'roles'))], kpis = [...new Set(listOf(d.kpis ?? [], 30, 'kpis'))];
    if (!row.name_en && !row.name_th) refuse('Work point: name is required · กรุณากรอกชื่องาน', 'nameTh');
    if (roles.some((r) => !numbers.has(r))) refuse('Choose a role item of this JD · กรุณาเลือกข้อบทบาทใน JD นี้', 'roles');
    if (kpis.some((k) => !Number.isInteger(k) || k < 1)) refuse('Request isn’t valid', 'kpis');
    return { row: { ...row, is_suggested: d.isSuggested ? 1 : 0 }, roles, kpis };
  });
  return { head: readText(body, HEAD), items, duties };
}

/** Writes role items, work points and their links in place of the ones there. */
export async function writeParts(db, jdId, { items, duties }) {
  const wanted = [...new Set(duties.flatMap((d) => d.kpis))];
  if (wanted.length) {
    const [found] = await db.query("SELECT id FROM kpi_library WHERE id IN (?) AND type_code IN ('GOAL_KPI','BASE_KPI')", [wanted]);
    if (found.length !== wanted.length) refuse('Choose KPIs from the library · กรุณาเลือก KPI จากคลัง', 'kpis');
  }
  await db.query('DELETE FROM jd_duty WHERE jd_id = ?', [jdId]); await db.query('DELETE FROM jd_role_item WHERE jd_id = ?', [jdId]);
  const ids = new Map();
  for (const { no, ...text } of items) ids.set(no, (await db.query('INSERT INTO jd_role_item SET ?', [{ jd_id: jdId, item_no: no, ...text }]))[0].insertId);
  for (const [i, d] of duties.entries()) {
    const id = (await db.query('INSERT INTO jd_duty SET ?', [{ jd_id: jdId, sort_order: i + 1, ...d.row }]))[0].insertId;
    if (d.roles.length) await db.query('INSERT INTO jd_duty_role (duty_id, role_item_id) VALUES ?', [d.roles.map((r) => [id, ids.get(r)])]);
    if (d.kpis.length) await db.query('INSERT INTO jd_duty_kpi (duty_id, library_id) VALUES ?', [d.kpis.map((k) => [id, k])]);
  }
}

/** Role items and work points of one JD. */
export async function readParts(db, jdId) {
  const [items] = await db.query('SELECT item_no AS no, text_en AS textEn, text_th AS textTh FROM jd_role_item WHERE jd_id = ? ORDER BY item_no', [jdId]);
  const [rows] = await db.query(`SELECT id, name_en AS nameEn, name_th AS nameTh, description_en AS descriptionEn, description_th AS descriptionTh, delivers_en AS deliversEn, delivers_th AS deliversTh,
    frequency_en AS frequencyEn, frequency_th AS frequencyTh, note_en AS noteEn, note_th AS noteTh, is_suggested AS isSuggested FROM jd_duty WHERE jd_id = ? ORDER BY sort_order`, [jdId]);
  const [roles] = await db.query('SELECT x.duty_id AS id, r.item_no AS no FROM jd_duty_role x JOIN jd_role_item r ON r.id = x.role_item_id WHERE r.jd_id = ? ORDER BY r.item_no', [jdId]);
  const [kpis] = await db.query('SELECT x.duty_id AS id, x.library_id AS kpi FROM jd_duty_kpi x JOIN jd_duty d ON d.id = x.duty_id JOIN kpi_library l ON l.id = x.library_id WHERE d.jd_id = ? ORDER BY l.sort_order, l.code', [jdId]);
  return { items, duties: rows.map(({ id, ...d }) => ({ ...d, isSuggested: Boolean(d.isSuggested), roles: roles.filter((r) => r.id === id).map((r) => r.no), kpis: kpis.filter((k) => k.id === id).map((k) => k.kpi) })) };
}
