// The strategy map, drawn as a house: the vision is the roof, the mission the beam, the strategies the pillars
// and the core values the foundation. Roof, beam and foundation stay for years; the Goal and strategies are reviewed.
import { say } from './lang.js';
import { api, dialog, empty, esc, named, toast } from './lib.js';
import { actionList } from './library.js';

const lines = (text) => esc(text).replaceAll('\n', '<br>');
const kpi = (k) => `<a class="map-kpi ${k.type === 'GOAL_KPI' ? 'goal' : 'base'}" href="#library/${k.id}">${named(k)}</a>`;
const kpis = (list) => `<div class="map-kpis">${list.map(kpi).join('')}</div>`;
// Icons in the order the statements are kept; the wording itself is only in the database.
const ICONS = { MISSION: ['truck', 'recycle', 'graph-up-arrow', 'robot', 'mortarboard'], other: ['shield-check', 'bullseye', 'person-check', 'arrow-repeat', 'chat-dots', 'people'] };
const block = (s, i) => `<li><i class="bi bi-${(ICONS[s.kind] ?? ICONS.other)[i] ?? 'star'}" aria-hidden="true"></i><b>${esc(say(s.nameEn, s.nameTh))}</b><p>${lines(say(s.textEn, s.textTh))}</p></li>`;

const TITLE = say('Strategy map', 'ผังกลยุทธ์'), SUB = say('Why we are here, what we want to reach, and how', 'เราอยู่เพื่ออะไร ต้องการบรรลุอะไร และทำอย่างไร');

async function map() {
  const { statements, goals, unlinked } = await api('/strategy-map'), of = (kind) => statements.filter((s) => s.kind === kind), [vision, ...why] = of('VISION'), [first, ...rest] = say(vision?.textEn, vision?.textTh).split('\n');
  const pillar = (s) => `<section class="pillar"><a href="#library/${s.id}"><span class="code">${esc(s.code)}</span><b>${esc(say(s.nameEn, s.nameTh))}</b></a>
      ${s.kpis.length ? `<details><summary>${s.kpis.length} KPI</summary>${kpis(s.kpis)}</details>` : `<span class="badge warn">${say('No KPI yet', 'ยังไม่มี KPI')}</span>`}
      ${s.actions.length ? `<details><summary>${say('Key actions', 'แนวทางหลัก')} <small>${s.actions.length}</small></summary>${actionList(s.actions)}</details>` : ''}</section>`;
  const goal = (g) => `<div class="house-goal"><a href="#library/${g.id}"><small><i class="bi bi-bullseye" aria-hidden="true"></i> ${say('Goal', 'เป้าหมาย')}</small><b>${esc(say(g.nameEn, g.nameTh))}</b></a>${g.kpis.length ? `<details><summary>${g.kpis.length} KPI</summary>${kpis(g.kpis)}</details>` : ''}</div><div class="pillars">${g.below.map(pillar).join('')}</div>`;
  return `<div class="house">
    ${vision ? `<section class="roof"><small>${esc(say(vision.nameEn, vision.nameTh))}</small><h2>${esc(first)}</h2>${rest.map((l) => `<p>${esc(l)}</p>`).join('')}${why.map((s) => `<p class="why"><b>${esc(say(s.nameEn, s.nameTh))}</b> ${lines(say(s.textEn, s.textTh))}</p>`).join('')}</section>` : ''}
    ${of('MISSION').length ? `<section class="beam"><h2>${say('Mission', 'พันธกิจ')}</h2><ol>${of('MISSION').map(block).join('')}</ol></section>` : ''}
    <section class="rooms">${goals.map(goal).join('') || empty('bi-signpost-split', say('No Goal registered yet', 'ยังไม่มีเป้าหมายในคลัง'))}</section>
    ${of('VALUE').length ? `<section class="base"><h2>${say('Core values', 'ค่านิยม')}</h2><ul>${of('VALUE').map(block).join('')}</ul></section>` : ''}
    </div>
    ${unlinked.goalKpis.length ? `<section class="card note-below"><h2>${say('Goal KPIs without a strategy', 'KPI ตามเป้าหมายที่ยังไม่เชื่อมกับกลยุทธ์')}</h2>${kpis(unlinked.goalKpis)}</section>` : ''}
    ${unlinked.baseKpis ? `<p class="note-below sub">${say(`${unlinked.baseKpis} Base KPIs have no strategy link. That is allowed: they keep everyday work at standard.`, `KPI พื้นฐาน ${unlinked.baseKpis} ตัวไม่ได้เชื่อมกับกลยุทธ์ ซึ่งทำได้ เพราะเป็นการรักษามาตรฐานงานประจำ`)}</p>` : ''}`;
}

/** The map as a page, for a link or a bookmark. */
export async function strategyPage(main) {
  const html = await map(); main.innerHTML = `<div class="head"><div><h1>${TITLE}</h1><p class="sub">${SUB}</p></div></div>${html}`;
}

/** The map over whatever page is open. Closing it leaves that page as it was; a link in it goes to the KPI. */
let opening = false;
export async function strategyPopup() {
  if (opening || document.querySelector('.map-popup')) return;
  opening = true;
  try {
    const html = await map(), el = dialog(`<div class="popup-head"><div><h2 id="map-title">${TITLE}</h2><p class="sub">${SUB}</p></div><button type="button" class="icon-btn" data-close aria-label="${say('Close', 'ปิด')}" title="${say('Close', 'ปิด')}"><i class="bi bi-x-lg"></i></button></div>${html}`);
    el.classList.add('map-popup'); el.setAttribute('aria-labelledby', 'map-title');
    el.addEventListener('click', (e) => { if (e.target === el) { const b = el.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) el.close(); } }); // beside the popup
  } catch (e) { toast(e.message); } finally { opening = false; }
}
