// The strategy map, drawn as a house: the vision is the roof, the mission the beam, the strategies the pillars
// and the core values the foundation. Roof, beam and foundation stay for years; the Goal and strategies are reviewed.
import { say } from './lang.js';
import { api, empty, esc, named } from './lib.js';
import { actionList } from './library.js';

const lines = (text) => esc(text).replaceAll('\n', '<br>');
const kpi = (k) => `<a class="map-kpi ${k.type === 'GOAL_KPI' ? 'goal' : 'base'}" href="#library/${k.id}">${named(k)}</a>`;
const kpis = (list) => `<div class="map-kpis">${list.map(kpi).join('')}</div>`;
// Pictures by the English name of a statement. A new one gets the plain mark.
// Icons in the order the statements are kept; the wording itself is only in the database.
const ICONS = { MISSION: ['truck', 'recycle', 'graph-up-arrow', 'robot', 'mortarboard'], other: ['shield-check', 'bullseye', 'person-check', 'arrow-repeat', 'chat-dots', 'people'] };
const block = (s, i) => `<li><i class="bi bi-${(ICONS[s.kind] ?? ICONS.other)[i] ?? 'star'}" aria-hidden="true"></i><b>${esc(say(s.nameEn, s.nameTh))}</b><p>${lines(say(s.textEn, s.textTh))}</p></li>`;

export async function strategyPage(main) {
  const { statements, goals, unlinked } = await api('/strategy-map'), of = (kind) => statements.filter((s) => s.kind === kind), [vision, ...why] = of('VISION'), [first, ...rest] = say(vision?.textEn, vision?.textTh).split('\n');
  const pillar = (s) => `<section class="pillar"><a href="#library/${s.id}"><span class="code">${esc(s.code)}</span><b>${esc(say(s.nameEn, s.nameTh))}</b></a>
      ${s.kpis.length ? `<details><summary>${s.kpis.length} KPI</summary>${kpis(s.kpis)}</details>` : `<span class="badge warn">${say('No KPI yet', 'ยังไม่มี KPI')}</span>`}
      ${s.actions.length ? `<details><summary>${say('Key actions', 'แนวทางหลัก')} <small>${s.actions.length}</small></summary>${actionList(s.actions)}</details>` : ''}</section>`;
  const goal = (g) => `<div class="house-goal"><a href="#library/${g.id}"><small><i class="bi bi-bullseye" aria-hidden="true"></i> ${say('Goal', 'เป้าหมาย')}</small><b>${esc(say(g.nameEn, g.nameTh))}</b></a>${g.kpis.length ? `<details><summary>${g.kpis.length} KPI</summary>${kpis(g.kpis)}</details>` : ''}</div><div class="pillars">${g.below.map(pillar).join('')}</div>`;
  main.innerHTML = `<div class="head"><div><h1>${say('Strategy map', 'ผังกลยุทธ์')}</h1><p class="sub">${say('Why we are here, what we want to reach, and how', 'เราอยู่เพื่ออะไร ต้องการบรรลุอะไร และทำอย่างไร')}</p></div></div>
    <div class="house">
    ${vision ? `<section class="roof"><small>${esc(say(vision.nameEn, vision.nameTh))}</small><h2>${esc(first)}</h2>${rest.map((l) => `<p>${esc(l)}</p>`).join('')}${why.map((s) => `<p class="why"><b>${esc(say(s.nameEn, s.nameTh))}</b> ${lines(say(s.textEn, s.textTh))}</p>`).join('')}</section>` : ''}
    ${of('MISSION').length ? `<section class="beam"><h2>${say('Mission', 'พันธกิจ')}</h2><ol>${of('MISSION').map(block).join('')}</ol></section>` : ''}
    <section class="rooms">${goals.map(goal).join('') || empty('bi-signpost-split', say('No Goal registered yet', 'ยังไม่มีเป้าหมายในคลัง'))}</section>
    ${of('VALUE').length ? `<section class="base"><h2>${say('Core values', 'ค่านิยม')}</h2><ul>${of('VALUE').map(block).join('')}</ul></section>` : ''}
    </div>
    ${unlinked.goalKpis.length ? `<section class="card note-below"><h2>${say('Goal KPIs without a strategy', 'KPI ตามเป้าหมายที่ยังไม่เชื่อมกับกลยุทธ์')}</h2>${kpis(unlinked.goalKpis)}</section>` : ''}
    ${unlinked.baseKpis ? `<p class="note-below sub">${say(`${unlinked.baseKpis} Base KPIs have no strategy link. That is allowed: they keep everyday work at standard.`, `KPI พื้นฐาน ${unlinked.baseKpis} ตัวไม่ได้เชื่อมกับกลยุทธ์ ซึ่งทำได้ เพราะเป็นการรักษามาตรฐานงานประจำ`)}</p>` : ''}`;
}
