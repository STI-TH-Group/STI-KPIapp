// The KPI library: search it, read an entry, register a new one or change a draft.
import { changesCard, versionBar } from './approvals.js';
import { api, badgeOf, buttons, dialog, empty, esc, field, liveSearch, onSubmit, options, pagedList, selectOf, table, toast, values } from './lib.js';

export const TYPES = { GOAL: ['Goal', 'เป้าหมาย', 'bi-bullseye'], STRATEGY: ['Strategy', 'กลยุทธ์', 'bi-signpost-split'], GOAL_KPI: ['Goal KPI', 'KPI ตามเป้าหมาย', 'bi-graph-up-arrow'], BASE_KPI: ['Base KPI', 'KPI พื้นฐาน', 'bi-speedometer2'] };
const STATUS = { DRAFT: ['Draft · ร่าง', 'warn'], SUBMITTED: ['Submitted · ส่งแล้ว', 'info'], APPROVED: ['Approved · อนุมัติแล้ว', 'ok'], SUPERSEDED: ['Superseded · มีฉบับใหม่แล้ว', 'off'] };
const DIRECTIONS = { HIGHER: 'Higher is better · ยิ่งมากยิ่งดี', LOWER: 'Lower is better · ยิ่งน้อยยิ่งดี', RANGE: 'Within a range · อยู่ในช่วงที่กำหนด' };
const FREQUENCIES = { MONTHLY: 'Monthly · รายเดือน', QUARTERLY: 'Every 3 months · ทุก 3 เดือน', HALF_YEARLY: 'Every 6 months · ทุก 6 เดือน', YEARLY: 'Yearly · รายปี' };
const FIGURES = { COMPANY: 'One company figure · ตัวเลขเดียวทั้งบริษัท', TEAM: 'Each team’s own figure · ตัวเลขของแต่ละทีม' };
const MISSING = { groupId: 'KPI group · กลุ่ม KPI', definition: 'Definition · นิยาม', formula: 'Formula · สูตร', unit: 'Unit · หน่วย', direction: 'Direction · ทิศทาง', frequency: 'Frequency · ความถี่', dataSource: 'Data source · แหล่งข้อมูล', strategyId: 'Strategy link · กลยุทธ์', goalFigure: 'Company or team figure · ตัวเลขบริษัทหรือทีม' };
const isKpi = (type) => type === 'GOAL_KPI' || type === 'BASE_KPI';

export const typeBadge = (type) => `<span class="badge kind-${type.toLowerCase()}"><i class="bi ${TYPES[type][2]}"></i> ${TYPES[type][0]}</span>`;
const statusBadge = (e) => (e.isRetired ? badgeOf(['Retired · เลิกใช้', 'off']) : badgeOf(e.versionNo ? [`Version ${e.versionNo} · ${STATUS[e.status][0]}`, STATUS[e.status][1]] : STATUS[e.status]));
/** Key actions are text to read, not entries. */
export const actionList = (actions) => `<ul class="actions">${actions.map((a) => `<li><span class="th">${esc(a.textTh)}</span>${a.tag ? ` <span class="badge">${esc(a.tag)}</span>` : ''}<small>${esc(a.textEn)}</small></li>`).join('')}</ul>`;
const link = (e) => `<a href="#library/${e.id}"><b>${esc(e.code)}</b> ${esc(e.nameEn)}</a>`;
const both = (en, th) => [en && `<p>${esc(en)}</p>`, th && th !== en && `<p class="th">${esc(th)}</p>`].filter(Boolean).join('');
const filters = { q: '', type: '', group: '', unit: '', strategy: '' };
let page = 1;

export async function libraryPage(main, me, id, tab) {
  if (id && /^\d+$/.test(id)) return entryPage(main, me, id, tab === 'revision');
  const [lists, { units }] = await Promise.all([api('/library/lists'), api('/teams')]), open = units.filter((u) => !u.isClosed), mayAdd = lists.mayAdd.goal || lists.mayAdd.baseUnits.length;
  const pick = (name, label, all, rows) => `<select name="${name}" aria-label="${label}"><option value="">${all}</option>${rows.map(([v, t]) => `<option value="${v}" ${String(v) === filters[name] ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  main.innerHTML = `<div class="head"><div><h1>KPI library</h1><p class="sub">Every Goal, strategy and KPI, once · <span class="th">เป้าหมาย กลยุทธ์ และ KPI ทั้งหมดในที่เดียว</span></p></div>${mayAdd ? '<button class="btn primary" id="add"><i class="bi bi-plus-lg"></i>Register · ลงทะเบียน</button>' : ''}</div>
    <form class="tools library-tools"><div class="search"><i class="bi bi-search"></i><input type="search" name="q" value="${esc(filters.q)}" placeholder="Name or code · ชื่อหรือรหัส" aria-label="Name or code · ชื่อหรือรหัส"></div>
      ${pick('type', 'Type · ประเภท', 'All types · ทุกประเภท', Object.entries(TYPES).map(([k, v]) => [k, `${v[0]} · ${v[1]}`]))}
      ${pick('unit', 'Team · ทีม', 'All teams · ทุกทีม', open.map((u) => [u.id, esc(u.nameEn)]))}
      ${pick('strategy', 'Strategy · กลยุทธ์', 'All strategies · ทุกกลยุทธ์', lists.strategies.map((s) => [s.id, `${esc(s.code)} ${esc(s.nameEn)}`]))}
      ${pick('group', 'KPI group · กลุ่ม KPI', 'All groups · ทุกกลุ่ม', lists.groups.map((g) => [g.id, `${esc(g.nameEn)} · ${esc(g.nameTh)}`]))}</form><div id="list"></div>`;
  const form = main.querySelector('form'), list = main.querySelector('#list');
  const show = pagedList(list, { unit: 'entries · รายการ', empty: () => (lists.total ? empty('bi-search', 'Nothing found', 'ไม่พบรายการ') : empty('bi-collection', 'The library is empty', 'ยังไม่มีรายการในคลัง')),
    fetchPage: (p) => api(`/library?${new URLSearchParams({ ...filters, page: p })}`),
    draw: (rows) => table([['Entry · รายการ'], ['Type · ประเภท'], ['Kept by · ผู้ดูแล'], ['Strategy · กลยุทธ์'], ['KPI group · กลุ่ม'], ['Status · สถานะ']], rows.map((e) => `<tr><td data-label="Entry">${link(e)}${e.nameTh === e.nameEn ? '' : `<small>${esc(e.nameTh)}</small>`}</td><td data-label="Type">${typeBadge(e.type)}</td>
      <td data-label="Kept by">${esc(e.ownerEn ?? 'Strategy team')}</td><td data-label="Strategy">${e.strategy ? `<a href="#library/${e.strategy.id}" title="${esc(e.strategy.nameEn)}">${esc(e.strategy.code)}</a>` : '–'}</td><td data-label="KPI group">${esc(e.groupEn ?? '–')}</td>
      <td data-label="Status">${statusBadge(e)}${e.missing.length ? `<small>${e.missing.length} missing · ยังขาด</small>` : ''}</td></tr>`)),
    ready: (_rows, p) => { page = p; } });
  const filter = () => { Object.assign(filters, values(new FormData(form))); show(1); };
  form.onsubmit = (e) => { e.preventDefault(); filter(); }; form.querySelectorAll('select').forEach((s) => { s.onchange = filter; }); liveSearch(form.q, filter);
  main.querySelector('#add')?.addEventListener('click', () => entryDialog({ lists, units: open, saved: (e) => { location.hash = `#library/${e.id}`; } }));
  await show(page);
}

// What a new version is compared on.
const facts = (e) => [['Name, English · ชื่ออังกฤษ', e.nameEn], ['Name, Thai · ชื่อไทย', e.nameTh], ['Definition, English · นิยาม อังกฤษ', e.definitionEn], ['Definition, Thai · นิยาม ไทย', e.definitionTh], ['Formula, English · สูตร อังกฤษ', e.formulaEn], ['Formula, Thai · สูตร ไทย', e.formulaTh], ['Unit · หน่วย', e.unit], ['Direction · ทิศทาง', DIRECTIONS[e.direction]], ['Frequency · ความถี่', FREQUENCIES[e.frequency]], ['Figure · ตัวเลข', FIGURES[e.goalFigure]],
  ['KPI group · กลุ่ม KPI', e.groupEn], ['Parent · รายการแม่', e.parent && `${e.parent.code} ${e.parent.nameEn}`], ['Strategy · กลยุทธ์', e.trail.at(-1) && `${e.trail.at(-1).code} ${e.trail.at(-1).nameEn}`], ['Data source, English · แหล่งข้อมูล อังกฤษ', e.dataSourceEn], ['Data source, Thai · แหล่งข้อมูล ไทย', e.dataSourceTh]];
async function entryPage(main, me, id, revision = false) {
  const e = await api(`/library/${id}${revision ? '?revision=1' : ''}`), kpi = isKpi(e.type), reload = () => entryPage(main, me, id, revision), bar = versionBar(e, 'library', id, !e.missing.length), before = e.revision.isRevision ? facts(await api(`/library/${id}`)) : null;
  const row = ([label, html]) => `<div><dt>${label}</dt><dd>${html || '<span class="missing">Missing · ยังไม่ระบุ</span>'}</dd></div>`;
  const listOf = (title, rows) => (rows.length ? `<section class="card"><h2>${title} <small>${rows.length}</small></h2><ul class="plain linked">${rows.map((x) => `<li>${typeBadge(x.type)} ${link(x)}</li>`).join('')}</ul></section>` : '');
  main.innerHTML = `<p><a class="back" href="#library"><i class="bi bi-arrow-left"></i> KPI library · คลัง KPI</a></p>
    <div class="head"><div><h1>${esc(e.nameEn)}</h1><p class="sub th">${esc(e.nameTh)}</p><div class="names">${typeBadge(e.type)}<span class="badge">${esc(e.code)}</span>${statusBadge(e)}</div></div><div class="names">${e.canEdit ? '<button class="btn primary" id="edit"><i class="bi bi-pencil"></i>Edit draft · แก้ไขร่าง</button>' : ''}${bar.actions}</div></div>
    ${bar.notes}
    ${e.missing.length ? `<p class="notice"><i class="bi bi-exclamation-circle"></i><span>Needed before it can be submitted · ต้องกรอกก่อนส่งอนุมัติ: ${e.missing.map((m) => MISSING[m]).join(', ')}</span></p>` : ''}
    ${e.trail.length ? `<nav class="trail" aria-label="Goal and strategy · เป้าหมายและกลยุทธ์">${e.trail.map((t) => `<a href="#library/${t.id}"><small>${t.type === 'GOAL' ? 'Goal · เป้าหมาย' : 'Strategy · กลยุทธ์'}</small>${t.type === 'GOAL' ? '' : `<b>${esc(t.code)}</b> `}${esc(t.nameEn)}</a>`).join('<i class="bi bi-chevron-right"></i>')}</nav>${kpi && !e.ownStrategy ? '<p class="sub">Strategy taken from its parent KPI · <span class="th">กลยุทธ์มาจาก KPI แม่</span></p>' : ''}` : ''}
    ${before ? changesCard(facts(e).map(([label, now], i) => [label, before[i][1], now])) : ''}
    <div class="cards-2"><section class="card"><h2>What it says · รายละเอียด</h2><dl class="entry">${[
    ['Definition · นิยาม', both(e.definitionEn, e.definitionTh) || (kpi ? '' : 'Not described yet · ยังไม่มีคำอธิบาย')],
    ...(kpi ? [['Formula · สูตร', both(e.formulaEn, e.formulaTh)], ['Data source · แหล่งข้อมูล', both(e.dataSourceEn, e.dataSourceTh)]] : [])].map(row).join('')}</dl></section>
    ${e.actions.length ? `<section class="card"><h2>Key actions · แนวทางหลัก</h2>${actionList(e.actions)}</section>` : ''}
    ${kpi ? `<section class="card"><h2>How it is measured · การวัดผล</h2><dl class="entry">${[['Unit · หน่วย', esc(e.unit)], ['Direction · ทิศทาง', DIRECTIONS[e.direction]], ['Frequency · ความถี่', FREQUENCIES[e.frequency]], ...(e.type === 'GOAL_KPI' ? [['Figure · ตัวเลข', FIGURES[e.goalFigure]]] : []),
    ['KPI group · กลุ่ม KPI', e.groupEn && `${esc(e.groupEn)} · ${esc(e.groupTh)}`], ['Parent KPI · KPI แม่', e.parent ? link(e.parent) : 'None · ไม่มี'], ['Kept by · ผู้ดูแล', esc(e.ownerEn ?? 'Strategy team · ทีมกลยุทธ์')],
    ['Teams expected to contribute · ทีมที่คาดว่าจะร่วมทำ', e.expected.length ? `<div class="names">${e.expected.map((u) => `<span class="badge">${esc(u.nameEn)}</span>`).join('')}</div>` : 'None named · ไม่ได้ระบุ']].map(row).join('')}</dl></section>` : ''}
    ${kpi ? `<section class="card"><h2>Work it measures · งานที่วัด${e.duties.length ? ` <small>${e.duties.length}</small>` : ''}</h2>${e.duties.length ? `<ul class="plain linked">${e.duties.map((d) => `<li><a href="#jd/${d.unitId}"><b>${esc(d.unitEn)}</b> ${esc(d.nameEn ?? d.nameTh)}</a>${d.roles ? ` <span class="badge">${d.roles}</span>` : ''}<br><small class="th">${esc(d.nameTh)}</small></li>`).join('')}</ul>` : `<p class="sub">${e.type === 'BASE_KPI' ? '<span class="missing">No work point of a team is linked yet: the reason for this KPI is missing · ยังไม่ผูกกับงานของทีม จึงยังไม่มีเหตุผลรองรับ KPI นี้</span>' : 'No team has linked its work to it yet · ยังไม่มีทีมผูกงานกับ KPI นี้'}</p>`}</section>` : ''}
    ${listOf(kpi ? 'KPIs below it · KPI ที่อยู่ข้างใต้' : 'Strategies · กลยุทธ์', e.below)}${listOf('KPIs that serve it · KPI ที่ตอบเรื่องนี้', e.serving)}${bar.history}</div>
    ${e.sourceDoc ? `<p class="note-below sub">Imported as a draft from · นำเข้าเป็นร่างจาก: ${esc(e.sourceDoc)}</p>` : ''}`;
  bar.bind(main, reload);
  main.querySelector('#edit')?.addEventListener('click', async () => {
    try { const [lists, { units }] = await Promise.all([api('/library/lists'), api('/teams')]); entryDialog({ entry: e, lists, units: units.filter((u) => !u.isClosed), saved: reload }); } catch (error) { toast(error.message); }
  });
}

const area = (label, name, value) => `<label>${label}<textarea name="${name}" rows="3" maxlength="4000">${esc(value)}</textarea></label>`;
function entryDialog({ entry: e, lists, units, saved }) {
  const types = [...(lists.mayAdd.goal ? ['GOAL_KPI', 'STRATEGY', 'GOAL'] : []), ...(lists.mayAdd.baseUnits.length ? ['BASE_KPI'] : [])], expected = new Set((e?.expected ?? []).map((u) => u.id));
  const named = (rows) => rows.filter((x) => x.id !== e?.id).map((x) => ({ id: x.id, name: `${x.code} ${x.nameEn}` })), map = (m) => ({ '': 'Choose · เลือก', ...m });
  const el = dialog(`<h2>${e ? `Edit draft · แก้ไขร่าง<br><small>${esc(e.code)}</small>` : 'Register in the library · ลงทะเบียนในคลัง'}</h2><form class="form two">
    ${e ? '' : `${selectOf('Type, never changes · ประเภท เปลี่ยนภายหลังไม่ได้', 'type', Object.fromEntries(types.map((t) => [t, `${TYPES[t][0]} · ${TYPES[t][1]}`])), types[0])}${field('Code, never changes · รหัส เปลี่ยนภายหลังไม่ได้', 'code', '', 'required maxlength="20"')}
    <label class="wide" data-for="BASE_KPI">Kept by · ทีมผู้ดูแล<select name="ownerUnitId">${lists.mayAdd.baseUnits.map((u) => `<option value="${u.id}">${esc(u.nameEn)}</option>`).join('')}</select></label>`}
    ${field('English name · ชื่ออังกฤษ', 'nameEn', e?.nameEn, 'required maxlength="200"')}${field('Thai name · ชื่อไทย', 'nameTh', e?.nameTh, 'required maxlength="200"')}<div class="wide similar" hidden></div>
    <label class="wide" data-for="GOAL_KPI STRATEGY BASE_KPI"><span data-parent></span><select name="parentId"></select></label>
    <label data-for="GOAL_KPI BASE_KPI">Strategy · กลยุทธ์<select name="strategyId">${options(named(lists.strategies), e?.strategyId, 'From its parent, or none · ตาม KPI แม่ หรือไม่มี')}</select></label>
    <label data-for="GOAL_KPI BASE_KPI">KPI group · กลุ่ม KPI<select name="groupId">${options(lists.groups.map((g) => ({ id: g.id, name: `${g.nameEn} · ${g.nameTh}` })), e?.groupId, 'Choose · เลือก')}</select></label>
    ${area('Definition, English · นิยาม อังกฤษ', 'definitionEn', e?.definitionEn)}${area('Definition, Thai · นิยาม ไทย', 'definitionTh', e?.definitionTh)}
    <div class="wide form two" data-for="GOAL_KPI BASE_KPI">${area('Formula, English · สูตร อังกฤษ', 'formulaEn', e?.formulaEn)}${area('Formula, Thai · สูตร ไทย', 'formulaTh', e?.formulaTh)}
      ${field('Unit, such as % or hours · หน่วย เช่น % หรือ ชั่วโมง', 'unit', e?.unit, 'maxlength="40"')}${selectOf('Direction · ทิศทาง', 'direction', map(DIRECTIONS), e?.direction ?? '')}${selectOf('Frequency · ความถี่', 'frequency', map(FREQUENCIES), e?.frequency ?? '')}<div data-for="GOAL_KPI">${selectOf('Figure · ตัวเลข', 'goalFigure', map(FIGURES), e?.goalFigure ?? '')}</div>
      ${field('Data source, English · แหล่งข้อมูล อังกฤษ', 'dataSourceEn', e?.dataSourceEn, 'maxlength="500"')}${field('Data source, Thai · แหล่งข้อมูล ไทย', 'dataSourceTh', e?.dataSourceTh, 'maxlength="500"')}
      <fieldset class="wide"><legend>Teams expected to contribute · ทีมที่คาดว่าจะร่วมทำ</legend><div class="pick">${units.filter((u) => u.kind !== 'COMPANY').map((u) => `<label><input type="checkbox" name="expected" value="${u.id}" ${expected.has(u.id) ? 'checked' : ''}><span>${esc(u.nameEn)}${u.nameTh === u.nameEn ? '' : ` <small>${esc(u.nameTh)}</small>`}</span></label>`).join('')}</div><p class="sub">A suggestion for those teams, not an assignment. A department includes the teams below it. <span class="th">เป็นคำแนะนำ ไม่ใช่การมอบหมาย การเลือกฝ่ายรวมทีมข้างใต้ด้วย</span></p></fieldset></div>
    ${buttons('', e ? 'Save · บันทึก' : 'Register as draft · บันทึกเป็นร่าง')}</form>`);
  el.classList.add('large');
  const form = el.querySelector('form'), typeOf = () => e?.type ?? form.type.value;
  const follow = () => {
    const type = typeOf(); el.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(type); });
    const above = type === 'STRATEGY' ? lists.strategies.filter((s) => s.type === 'GOAL') : lists.kpis.filter((k) => type === 'BASE_KPI' || k.type === 'GOAL_KPI');
    el.querySelector('[data-parent]').textContent = type === 'STRATEGY' ? 'Goal it belongs to · เป้าหมายที่กลยุทธ์นี้สังกัด' : 'Parent KPI, the one it supports · KPI แม่ที่ KPI นี้สนับสนุน';
    form.parentId.innerHTML = options(named(above), e?.parentId, type === 'STRATEGY' ? 'Choose · เลือก' : 'None · ไม่มี');
  };
  follow(); if (!e) form.type.onchange = follow;
  // While a new name is typed, entries that look alike are shown, so nobody registers a KPI twice.
  const similar = el.querySelector('.similar'); let run = 0;
  const alike = async () => {
    const text = (form.nameEn.value.trim() || form.nameTh.value.trim()), mine = run += 1; if (text.length < 3) { similar.hidden = true; return; }
    try { const { rows } = await api(`/library?${new URLSearchParams({ q: text })}`); if (mine !== run) return; similar.hidden = !rows.length; similar.innerHTML = `<b>Already in the library · มีอยู่แล้วในคลัง</b><ul class="plain">${rows.slice(0, 5).map((r) => `<li>${typeBadge(r.type)} ${link(r)}</li>`).join('')}</ul>`; } catch { similar.hidden = true; }
  };
  if (!e) { liveSearch(form.nameEn, alike); liveSearch(form.nameTh, alike); }
  onSubmit(form, async (f) => {
    const { expected: _one, ...body } = values(f), result = await api(e ? `/library/${e.id}` : '/library', { method: e ? 'PUT' : 'POST', body: { ...body, version: e?.version, ...(isKpi(typeOf()) ? { expectedUnits: f.getAll('expected').map(Number) } : {}) } });
    el.close(); toast(e ? 'Saved · บันทึกแล้ว' : 'Registered as draft · ลงทะเบียนเป็นร่างแล้ว'); await saved(result);
  });
}
