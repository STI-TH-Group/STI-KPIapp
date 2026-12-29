// The KPI library: search it, read an entry, register a new one or change a draft.
import { say } from './lang.js';
import { changesCard, versionBar } from './approvals.js';
import { codeTag, named, api, badgeOf, buttons, dialog, empty, esc, field, liveSearch, onSubmit, options, selectOf, table, toast, values } from './lib.js';

export const TYPES = { GOAL: [say('Goal', 'เป้าหมาย'), 'bi-bullseye'], STRATEGY: [say('Strategy', 'กลยุทธ์'), 'bi-signpost-split'], GOAL_KPI: [say('Goal KPI', 'KPI ตามเป้าหมาย'), 'bi-graph-up-arrow'], BASE_KPI: [say('Base KPI', 'KPI พื้นฐาน'), 'bi-speedometer2'] };
const STATUS = { DRAFT: [say('Draft', 'ร่าง'), 'warn'], SUBMITTED: [say('Submitted', 'ส่งแล้ว'), 'info'], APPROVED: [say('Approved', 'อนุมัติแล้ว'), 'ok'], SUPERSEDED: [say('Superseded', 'มีฉบับใหม่แล้ว'), 'off'] };
const DIRECTIONS = { HIGHER: say('Higher is better', 'ยิ่งมากยิ่งดี'), LOWER: say('Lower is better', 'ยิ่งน้อยยิ่งดี'), RANGE: say('Within a range', 'อยู่ในช่วงที่กำหนด') };
const FREQUENCIES = { MONTHLY: say('Monthly', 'รายเดือน'), QUARTERLY: say('Every 3 months', 'ทุก 3 เดือน'), HALF_YEARLY: say('Every 6 months', 'ทุก 6 เดือน'), YEARLY: say('Yearly', 'รายปี') };
const FIGURES = { COMPANY: say('One company figure', 'ตัวเลขเดียวทั้งบริษัท'), TEAM: say('Each team’s own figure', 'ตัวเลขของแต่ละทีม') };
const MISSING = { groupId: say('KPI group', 'กลุ่ม KPI'), definition: say('Definition', 'นิยาม'), formula: say('Formula', 'สูตร'), unit: say('Unit', 'หน่วย'), direction: say('Direction', 'ทิศทาง'), frequency: say('Frequency', 'ความถี่'), dataSource: say('Data source', 'แหล่งข้อมูล'), strategyId: say('Strategy link', 'กลยุทธ์'), goalFigure: say('Company or team figure', 'ตัวเลขบริษัทหรือทีม') };
const isKpi = (type) => type === 'GOAL_KPI' || type === 'BASE_KPI';

export const typeBadge = (type) => `<span class="badge kind-${type.toLowerCase()}"><i class="bi ${TYPES[type][1]}"></i> ${TYPES[type][0]}</span>`;
const statusBadge = (e) => (e.isRetired ? badgeOf([say('Retired', 'เลิกใช้'), 'off']) : badgeOf(e.versionNo ? [`${say('Version', 'ฉบับที่')} ${e.versionNo} · ${STATUS[e.status][0]}`, STATUS[e.status][1]] : STATUS[e.status]));
/** Key actions are text to read, not entries. */
export const actionList = (actions) => `<ul class="actions">${actions.map((a) => `<li>${esc(say(a.textEn, a.textTh))}${a.tag ? ` <span class="badge">${esc(a.tag)}</span>` : ''}</li>`).join('')}</ul>`;
const link = (e) => `<a href="#library/${e.id}">${named(e)}</a>`;
const both = (en, th) => { const text = say(en, th); return text ? `<p>${esc(text)}</p>` : ''; };
const GOALS = 'goals', BASE = 'base'; // #library alone: Goal KPIs
const TABS = [[GOALS, 'bi-signpost-split', say('Goals and strategies', 'เป้าหมายและกลยุทธ์')], ['', TYPES.GOAL_KPI[1], TYPES.GOAL_KPI[0]], [BASE, TYPES.BASE_KPI[1], TYPES.BASE_KPI[0]]];
const statusCell = (e) => `${statusBadge(e)}${e.missing.length ? `<small>${say(`${e.missing.length} missing`, `ยังขาด ${e.missing.length} ข้อ`)}</small>` : ''}`;
const kpiTable = (rows) => table([[say('KPI', 'KPI')], [say('KPI group', 'กลุ่ม KPI')], [say('How often', 'ความถี่')], [say('Status', 'สถานะ')]], rows.map((e) => `<tr><td>${link(e)}</td><td>${esc(say(e.groupEn, e.groupTh) || '–')}</td><td>${FREQUENCIES[e.frequency] ?? '–'}</td><td>${statusCell(e)}</td></tr>`));
const count = (n) => `<span class="badge ${n ? '' : 'warn'}">${n ? `${n} KPI` : say('No KPI yet', 'ยังไม่มี KPI')}</span>`;
const opened = new Map(); // folds someone opened or closed, kept while the app is open
const fold = (key, title, list, open, extra = '') => `<details class="card lib-group" data-key="${key}" ${opened.get(key) ?? open ? 'open' : ''}><summary>${title}${count(list.length)}${extra}</summary>${list.length ? kpiTable(list) : ''}</details>`;
let find = '';

/** Goal KPIs under the strategy they serve. */
function byStrategy(rows, lists, searching) {
  const known = new Set(lists.strategies.map((s) => s.id)), of = (id) => rows.filter((e) => e.strategy?.id === id), none = rows.filter((e) => !known.has(e.strategy?.id));
  return `${lists.strategies.map((s) => { const l = of(s.id); return l.length || (!searching && s.type === 'STRATEGY') ? fold(`s${s.id}`, `${codeTag(s.code)} <b>${esc(say(s.nameEn, s.nameTh))}</b>`, l, false) : ''; }).join('')}${none.length ? fold('s0', `<b>${say('Not linked to a strategy yet', 'ยังไม่เชื่อมกับกลยุทธ์')}</b>`, none, false) : ''}`;
}
/** Base KPIs under the team that keeps them: the own teams first, then the others by department. */
function byTeam(rows, units, me, searching) {
  const own = new Set([...me.teams, ...me.manages].map((t) => t.id)), few = own.size <= 3, unit = new Map(units.map((u) => [u.id, u])), top = (u) => { let x = u; while (unit.get(x.parentId) && unit.get(x.parentId).kind !== 'COMPANY') x = unit.get(x.parentId); return x; };
  const teams = units.filter((u) => u.hasRegister).map((u) => ({ u, list: rows.filter((e) => e.ownerUnitId === u.id) })).filter((x) => x.list.length || !searching), line = ({ u, list }, open) => fold(`t${u.id}`, `<b>${esc(say(u.nameEn, u.nameTh))}</b>`, list, open || searching);
  const mine = few ? teams.filter((x) => own.has(x.u.id)) : [], groups = [...Map.groupBy(teams.filter((x) => !mine.includes(x)), (x) => top(x.u))].map(([u, l]) => `<h2 class="part">${esc(say(u.nameEn, u.nameTh))}</h2>${l.map((x) => line(x, false)).join('')}`).join('');
  return `${mine.length ? `<h2 class="part">${say('Your team', 'ทีมของคุณ')}</h2>${mine.map((x) => line(x, true)).join('')}` : ''}${groups}`;
}
const directions = (rows) => table([[say('Name', 'ชื่อ')], [say('Type', 'ประเภท')], [say('Status', 'สถานะ')]], rows.map((e) => `<tr><td>${link(e)}</td><td>${typeBadge(e.type)}</td><td>${statusCell(e)}</td></tr>`));

export async function libraryPage(main, me, id, tab) {
  if (id && /^\d+$/.test(id)) return entryPage(main, me, id, tab === 'revision');
  const view = [GOALS, BASE].includes(id) ? id : '', type = { [GOALS]: 'DIRECTION', [BASE]: 'BASE_KPI' }[view] ?? 'GOAL_KPI';
  const [lists, { units }, { rows }] = await Promise.all([api('/library/lists'), api('/teams'), api(`/library?type=${type}&all=1`)]), open = units.filter((u) => !u.isClosed), mayAdd = view === BASE ? lists.mayAdd.baseUnits.length : lists.mayAdd.goal;
  main.innerHTML = `<div class="head"><div><h1>${say('KPI library', 'คลัง KPI')}</h1><p class="sub">${{ [GOALS]: say('What the company wants to reach, and how', 'สิ่งที่บริษัทต้องการบรรลุ และแนวทาง'), [BASE]: say('KPIs of everyday work, by team', 'KPI ของงานประจำ แยกตามทีม') }[view] ?? say('KPIs that move the company forward, by strategy', 'KPI ที่ขับเคลื่อนบริษัท แยกตามกลยุทธ์')}</p></div>${mayAdd ? `<button class="btn primary" id="add"><i class="bi bi-plus-lg"></i>${say('Register', 'ลงทะเบียน')}</button>` : ''}</div>
    <nav class="tabs" aria-label="${say('KPI library', 'คลัง KPI')}">${TABS.map(([key, icon, name]) => `<a href="#library${key ? `/${key}` : ''}" class="${key === view ? 'on' : ''}" ${key === view ? 'aria-current="page"' : ''}><i class="bi ${icon}"></i>${name}</a>`).join('')}</nav>
    ${view === GOALS ? '' : `<div class="tools library-tools"><div class="search"><i class="bi bi-search"></i><input type="search" name="q" value="${esc(find)}" placeholder="${say('Find a KPI by name or code', 'ค้นหา KPI จากชื่อหรือรหัส')}" aria-label="${say('Find a KPI by name or code', 'ค้นหา KPI จากชื่อหรือรหัส')}"></div></div>`}<div id="list"></div>`;
  const list = main.querySelector('#list'), search = main.querySelector('[name=q]');
  const draw = () => {
    const words = view === GOALS ? '' : find.trim().toLowerCase(), hit = words ? rows.filter((e) => `${e.code} ${e.nameEn} ${e.nameTh}`.toLowerCase().includes(words)) : rows;
    list.innerHTML = (words && !hit.length ? empty('bi-search', say('Nothing found', 'ไม่พบรายการ')) : view === GOALS ? directions(hit) : view === BASE ? byTeam(hit, open, me, Boolean(words)) : byStrategy(hit, lists, Boolean(words))) || empty('bi-collection', say('The library is empty', 'ยังไม่มีรายการในคลัง'));
    if (!words) list.querySelectorAll('.lib-group > summary').forEach((s) => { s.onclick = () => opened.set(s.parentElement.dataset.key, !s.parentElement.open); });
    else list.querySelectorAll('.lib-group').forEach((d) => { d.open = true; });
  };
  if (search) search.oninput = () => { find = search.value; draw(); };
  main.querySelector('#add')?.addEventListener('click', () => entryDialog({ types: view === GOALS ? ['STRATEGY', 'GOAL'] : [type], lists, units: open, saved: (e) => { location.hash = `#library/${e.id}`; } }));
  draw();
}

// What a new version is compared on.
const facts = (e) => [[say('Name, English', 'ชื่ออังกฤษ'), e.nameEn], [say('Name, Thai', 'ชื่อไทย'), e.nameTh], [say('Definition, English', 'นิยาม อังกฤษ'), e.definitionEn], [say('Definition, Thai', 'นิยาม ไทย'), e.definitionTh], [say('Formula, English', 'สูตร อังกฤษ'), e.formulaEn], [say('Formula, Thai', 'สูตร ไทย'), e.formulaTh], [say('Unit', 'หน่วย'), e.unit], [say('Direction', 'ทิศทาง'), DIRECTIONS[e.direction]], [say('Frequency', 'ความถี่'), FREQUENCIES[e.frequency]], [say('Figure', 'ตัวเลข'), FIGURES[e.goalFigure]],
  [say('KPI group', 'กลุ่ม KPI'), say(e.groupEn, e.groupTh)], [say('Parent', 'รายการแม่'), e.parent && `${say(e.parent.nameEn, e.parent.nameTh)} (${e.parent.code})`], [say('Strategy', 'กลยุทธ์'), e.trail.at(-1) && `${say(e.trail.at(-1).nameEn, e.trail.at(-1).nameTh)} (${e.trail.at(-1).code})`], [say('Data source, English', 'แหล่งข้อมูล อังกฤษ'), e.dataSourceEn], [say('Data source, Thai', 'แหล่งข้อมูล ไทย'), e.dataSourceTh]];
async function entryPage(main, me, id, revision = false) {
  const e = await api(`/library/${id}${revision ? '?revision=1' : ''}`), kpi = isKpi(e.type), reload = () => entryPage(main, me, id, revision), bar = versionBar(e, 'library', id, !e.missing.length), before = e.revision.isRevision ? facts(await api(`/library/${id}`)) : null;
  const row = ([label, html]) => `<div><dt>${label}</dt><dd>${html || `<span class="missing">${say('Missing', 'ยังไม่ระบุ')}</span>`}</dd></div>`;
  const listOf = (title, rows) => (rows.length ? `<section class="card"><h2>${title} <small>${rows.length}</small></h2><ul class="plain linked">${rows.map((x) => `<li>${typeBadge(x.type)} ${link(x)}</li>`).join('')}</ul></section>` : '');
  main.innerHTML = `<p><a class="back" href="#library${{ GOAL_KPI: '', BASE_KPI: '/base' }[e.type] ?? '/goals'}"><i class="bi bi-arrow-left"></i> ${kpi ? TYPES[e.type][0] : say('Goals and strategies', 'เป้าหมายและกลยุทธ์')}</a></p>
    <div class="head"><div><h1>${esc(say(e.nameEn, e.nameTh))}</h1><div class="names">${typeBadge(e.type)}${codeTag(e.code)}${statusBadge(e)}</div></div><div class="names">${e.canEdit ? `<button class="btn primary" id="edit"><i class="bi bi-pencil"></i>${say('Edit draft', 'แก้ไขร่าง')}</button>` : ''}${bar.actions}</div></div>
    ${bar.notes}
    ${e.missing.length ? `<p class="notice"><i class="bi bi-exclamation-circle"></i><span>${say('Needed before it can be submitted', 'ต้องกรอกก่อนส่งอนุมัติ')}: ${e.missing.map((m) => MISSING[m]).join(', ')}</span></p>` : ''}
    ${e.trail.length ? `<nav class="trail" aria-label="${say('Goal and strategy', 'เป้าหมายและกลยุทธ์')}">${e.trail.map((t) => `<a href="#library/${t.id}"><small>${t.type === 'GOAL' ? say('Goal', 'เป้าหมาย') : say('Strategy', 'กลยุทธ์')}</small>${esc(say(t.nameEn, t.nameTh))}</a>`).join('<i class="bi bi-chevron-right"></i>')}</nav>${kpi && !e.ownStrategy ? `<p class="sub">${say('Strategy taken from its parent KPI', 'กลยุทธ์มาจาก KPI แม่')}</p>` : ''}` : ''}
    ${before ? changesCard(facts(e).map(([label, now], i) => [label, before[i][1], now])) : ''}
    <div class="cards-2"><section class="card"><h2>${say('What it says', 'รายละเอียด')}</h2><dl class="entry">${[
    [say('Definition', 'นิยาม'), both(e.definitionEn, e.definitionTh) || (kpi ? '' : say('Not described yet', 'ยังไม่มีคำอธิบาย'))],
    ...(kpi ? [[say('Formula', 'สูตร'), both(e.formulaEn, e.formulaTh)], [say('Data source', 'แหล่งข้อมูล'), both(e.dataSourceEn, e.dataSourceTh)]] : [])].map(row).join('')}</dl></section>
    ${e.actions.length ? `<section class="card"><h2>${say('Key actions', 'แนวทางหลัก')}</h2>${actionList(e.actions)}</section>` : ''}
    ${kpi ? `<section class="card"><h2>${say('How it is measured', 'การวัดผล')}</h2><dl class="entry">${[[say('Unit', 'หน่วย'), esc(e.unit)], [say('Direction', 'ทิศทาง'), DIRECTIONS[e.direction]], [say('Frequency', 'ความถี่'), FREQUENCIES[e.frequency]], ...(e.type === 'GOAL_KPI' ? [[say('Figure', 'ตัวเลข'), FIGURES[e.goalFigure]]] : []),
    [say('KPI group', 'กลุ่ม KPI'), e.groupEn && `${esc(say(e.groupEn, e.groupTh))}`], [say('Parent KPI', 'KPI แม่'), e.parent ? link(e.parent) : say('None', 'ไม่มี')], [say('Kept by', 'ผู้ดูแล'), esc(e.ownerEn ?? say('Strategy team', 'ทีมกลยุทธ์'))],
    [say('Teams expected to contribute', 'ทีมที่คาดว่าจะร่วมทำ'), e.expected.length ? `<div class="names">${e.expected.map((u) => `<span class="badge">${esc(say(u.nameEn, u.nameTh))}</span>`).join('')}</div>` : say('None named', 'ไม่ได้ระบุ')]].map(row).join('')}</dl></section>` : ''}
    ${kpi ? `<section class="card"><h2>${say('Work it measures', 'งานที่วัด')}${e.duties.length ? ` <small>${e.duties.length}</small>` : ''}</h2>${e.duties.length ? `<ul class="plain linked">${e.duties.map((d) => `<li><a href="#jd/${d.unitId}"><b>${esc(say(d.unitEn, d.unitTh))}</b> ${esc(say(d.nameEn, d.nameTh))}</a>${d.roles ? ` <span class="badge">${d.roles}</span>` : ''}</li>`).join('')}</ul>` : `<p class="sub">${e.type === 'BASE_KPI' ? `<span class="missing">${say('No work point of a team is linked yet: the reason for this KPI is missing', 'ยังไม่ผูกกับงานของทีม จึงยังไม่มีเหตุผลรองรับ KPI นี้')}</span>` : say('No team has linked its work to it yet', 'ยังไม่มีทีมผูกงานกับ KPI นี้')}</p>`}</section>` : ''}
    ${listOf(kpi ? say('KPIs below it', 'KPI ที่อยู่ข้างใต้') : say('Strategies', 'กลยุทธ์'), e.below)}${listOf(say('KPIs that serve it', 'KPI ที่ตอบเรื่องนี้'), e.serving)}${bar.history}</div>
    ${e.sourceDoc ? `<p class="note-below sub">${say('Imported as a draft from', 'นำเข้าเป็นร่างจาก')}: ${esc(e.sourceDoc)}</p>` : ''}`;
  bar.bind(main, reload);
  main.querySelector('#edit')?.addEventListener('click', async () => {
    try { const [lists, { units }] = await Promise.all([api('/library/lists'), api('/teams')]); entryDialog({ entry: e, lists, units: units.filter((u) => !u.isClosed), saved: reload }); } catch (error) { toast(error.message); }
  });
}

const area = (label, name, value) => `<label>${label}<textarea name="${name}" rows="3" maxlength="4000">${esc(value)}</textarea></label>`;
function entryDialog({ entry: e, types = [], lists, units, saved }) {
  const expected = new Set((e?.expected ?? []).map((u) => u.id));
  const named = (rows) => rows.filter((x) => x.id !== e?.id).map((x) => ({ id: x.id, name: say(x.nameEn, x.nameTh) })), map = (m) => ({ '': say('Choose', 'เลือก'), ...m });
  const el = dialog(`<h2>${e ? `${say('Edit draft', 'แก้ไขร่าง')}<br><small>${esc(e.code)}</small>` : say('Register in the library', 'ลงทะเบียนในคลัง')}</h2><form class="form two">
    ${e ? '' : `${selectOf(say('Type, never changes', 'ประเภท เปลี่ยนภายหลังไม่ได้'), 'type', Object.fromEntries(types.map((t) => [t, TYPES[t][0]])), types[0])}
    <label class="wide" data-for="BASE_KPI">${say('Kept by', 'ทีมผู้ดูแล')}<select name="ownerUnitId">${lists.mayAdd.baseUnits.map((u) => `<option value="${u.id}">${esc(say(u.nameEn, u.nameTh))}</option>`).join('')}</select></label>`}
    ${field(say('English name', 'ชื่ออังกฤษ'), 'nameEn', e?.nameEn, 'required maxlength="200"')}${field(say('Thai name', 'ชื่อไทย'), 'nameTh', e?.nameTh, 'required maxlength="200"')}<div class="wide similar" hidden></div>
    <label class="wide" data-for="GOAL_KPI STRATEGY BASE_KPI"><span data-parent></span><select name="parentId"></select></label>
    <label data-for="GOAL_KPI BASE_KPI">${say('Strategy', 'กลยุทธ์')}<select name="strategyId">${options(named(lists.strategies), e?.strategyId, say('From its parent, or none', 'ตาม KPI แม่ หรือไม่มี'))}</select></label>
    <label data-for="GOAL_KPI BASE_KPI">${say('KPI group', 'กลุ่ม KPI')}<select name="groupId">${options(lists.groups.map((g) => ({ id: g.id, name: say(g.nameEn, g.nameTh) })), e?.groupId, say('Choose', 'เลือก'))}</select></label>
    ${area(say('Definition, English', 'นิยาม อังกฤษ'), 'definitionEn', e?.definitionEn)}${area(say('Definition, Thai', 'นิยาม ไทย'), 'definitionTh', e?.definitionTh)}
    <div class="wide form two" data-for="GOAL_KPI BASE_KPI">${area(say('Formula, English', 'สูตร อังกฤษ'), 'formulaEn', e?.formulaEn)}${area(say('Formula, Thai', 'สูตร ไทย'), 'formulaTh', e?.formulaTh)}
      ${field(say('Unit, such as % or hours', 'หน่วย เช่น % หรือ ชั่วโมง'), 'unit', e?.unit, 'maxlength="40"')}${selectOf(say('Direction', 'ทิศทาง'), 'direction', map(DIRECTIONS), e?.direction ?? '')}${selectOf(say('Frequency', 'ความถี่'), 'frequency', map(FREQUENCIES), e?.frequency ?? '')}<div data-for="GOAL_KPI">${selectOf(say('Figure', 'ตัวเลข'), 'goalFigure', map(FIGURES), e?.goalFigure ?? '')}</div>
      ${field(say('Data source, English', 'แหล่งข้อมูล อังกฤษ'), 'dataSourceEn', e?.dataSourceEn, 'maxlength="500"')}${field(say('Data source, Thai', 'แหล่งข้อมูล ไทย'), 'dataSourceTh', e?.dataSourceTh, 'maxlength="500"')}
      <fieldset class="wide"><legend>${say('Teams expected to contribute', 'ทีมที่คาดว่าจะร่วมทำ')}</legend><div class="pick">${units.filter((u) => u.kind !== 'COMPANY').map((u) => `<label><input type="checkbox" name="expected" value="${u.id}" ${expected.has(u.id) ? 'checked' : ''}><span>${esc(say(u.nameEn, u.nameTh))}${u.nameTh === u.nameEn ? '' : ` `}</span></label>`).join('')}</div><p class="sub">${say('A suggestion for those teams, not an assignment. A department includes the teams below it.', 'เป็นคำแนะนำ ไม่ใช่การมอบหมาย การเลือกฝ่ายรวมทีมข้างใต้ด้วย')}</p></fieldset></div>
    ${buttons('', e ? say('Save', 'บันทึก') : say('Register as draft', 'บันทึกเป็นร่าง'))}</form>`);
  el.classList.add('large');
  const form = el.querySelector('form'), typeOf = () => e?.type ?? form.type.value;
  const follow = () => {
    const type = typeOf(); el.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(type); });
    const above = type === 'STRATEGY' ? lists.strategies.filter((s) => s.type === 'GOAL') : lists.kpis.filter((k) => type === 'BASE_KPI' || k.type === 'GOAL_KPI');
    el.querySelector('[data-parent]').textContent = type === 'STRATEGY' ? say('Goal it belongs to', 'เป้าหมายที่กลยุทธ์นี้สังกัด') : say('Parent KPI, the one it supports', 'KPI แม่ที่ KPI นี้สนับสนุน');
    form.parentId.innerHTML = options(named(above), e?.parentId, type === 'STRATEGY' ? say('Choose', 'เลือก') : say('None', 'ไม่มี'));
  };
  follow(); if (!e) form.type.onchange = follow;
  // While a new name is typed, entries that look alike are shown, so nobody registers a KPI twice.
  const similar = el.querySelector('.similar'); let run = 0;
  const alike = async () => {
    const text = (form.nameEn.value.trim() || form.nameTh.value.trim()), mine = run += 1; if (text.length < 3) { similar.hidden = true; return; }
    try { const { rows } = await api(`/library?${new URLSearchParams({ q: text })}`); if (mine !== run) return; similar.hidden = !rows.length; similar.innerHTML = `<b>${say('Already in the library', 'มีอยู่แล้วในคลัง')}</b><ul class="plain">${rows.slice(0, 5).map((r) => `<li>${typeBadge(r.type)} ${link(r)}</li>`).join('')}</ul>`; } catch { similar.hidden = true; }
  };
  if (!e) { liveSearch(form.nameEn, alike); liveSearch(form.nameTh, alike); }
  onSubmit(form, async (f) => {
    const { expected: _one, ...body } = values(f), result = await api(e ? `/library/${e.id}` : '/library', { method: e ? 'PUT' : 'POST', body: { ...body, version: e?.version, ...(isKpi(typeOf()) ? { expectedUnits: f.getAll('expected').map(Number) } : {}) } });
    el.close(); toast(e ? say('Saved', 'บันทึกแล้ว') : say('Registered as draft', 'ลงทะเบียนเป็นร่างแล้ว')); await saved(result);
  });
}
