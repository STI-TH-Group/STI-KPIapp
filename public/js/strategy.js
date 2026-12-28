// The strategy map: the Goal, its strategies, and the KPIs that serve each of them.
import { api, empty, esc } from './lib.js';
import { actionList } from './library.js';

const kpi = (k) => `<a class="map-kpi ${k.type === 'GOAL_KPI' ? 'goal' : 'base'}" href="#library/${k.id}" title="${esc(k.nameTh)}"><b>${esc(k.code)}</b> ${esc(k.nameEn)}</a>`;
const kpis = (n, none) => (n.kpis.length ? `<div class="map-kpis">${n.kpis.map(kpi).join('')}</div>` : none);

// Vision, mission and core values: approved text, shown exactly as written.
const lines = (text) => esc(text).replaceAll('\n', '<br>');
const said = (s) => `<li><b>${esc(s.nameTh)}</b> <small>${esc(s.nameEn)}</small><p class="th">${lines(s.textTh)}</p>${s.textEn ? `<p>${lines(s.textEn)}</p>` : ''}</li>`;
function direction(all) {
  if (!all.length) return '';
  const of = (kind) => all.filter((s) => s.kind === kind), [vision, ...more] = of('VISION');
  return `${vision ? `<section class="card map-vision"><small>${esc(vision.nameEn)} · ${esc(vision.nameTh)}</small><p class="th lead">${lines(vision.textTh)}</p><p>${lines(vision.textEn ?? '')}</p>${more.length ? `<ul class="plain">${more.map(said).join('')}</ul>` : ''}</section>` : ''}
    <div class="cards-2 map-direction"><section class="card"><h2>Mission · พันธกิจ</h2><ol>${of('MISSION').map(said).join('')}</ol></section><section class="card"><h2>Core values · ค่านิยม</h2><ul class="plain">${of('VALUE').map(said).join('')}</ul></section></div>`;
}

export async function strategyPage(main) {
  const { statements, goals, unlinked } = await api('/strategy-map');
  const name = (n) => `<a href="#library/${n.id}"><b>${esc(n.code)}</b> ${esc(n.nameEn)}</a><small class="th">${esc(n.nameTh)}</small>`;
  const strategy = (s) => `<section class="card map-strategy"><div class="map-title">${name(s)}<span class="badge info">${s.kpis.length} ${s.kpis.length === 1 ? 'KPI' : 'KPIs'}</span></div>${kpis(s, '<span class="badge warn">No KPI yet · ยังไม่มี KPI</span>')}${s.actions.length ? `<h3>Key actions · แนวทางหลัก</h3>${actionList(s.actions)}` : ''}</section>`;
  main.innerHTML = `<div class="head"><div><h1>Strategy map</h1><p class="sub">Vision, mission and core values, then Goal › Strategy › KPI · <span class="th">วิสัยทัศน์ พันธกิจ ค่านิยม แล้วต่อด้วยเป้าหมาย › กลยุทธ์ › KPI</span></p></div></div>
    ${direction(statements)}
    ${goals.length ? `<p class="count"><span class="map-key goal"></span> Goal KPI · KPI ตามเป้าหมาย <span class="map-key base"></span> Base KPI · KPI พื้นฐาน</p>` : empty('bi-signpost-split', 'No Goal registered yet', 'ยังไม่มีเป้าหมายในคลัง')}
    ${goals.map((g) => `<section class="card map-goal"><small>Goal · เป้าหมาย</small><h2>${name(g)}</h2>${kpis(g, '')}</section><div class="cards-2 map-strategies">${g.below.map(strategy).join('')}</div>`).join('')}
    ${unlinked.goalKpis.length ? `<section class="card"><h2>Goal KPIs without a strategy · KPI ตามเป้าหมายที่ยังไม่เชื่อมกับกลยุทธ์</h2>${kpis({ kpis: unlinked.goalKpis }, '')}</section>` : ''}
    ${unlinked.baseKpis ? `<p class="note-below sub">${unlinked.baseKpis} Base KPIs have no strategy link. That is allowed: they keep everyday work at standard. <span class="th">KPI พื้นฐาน ${unlinked.baseKpis} ตัวไม่ได้เชื่อมกับกลยุทธ์ ซึ่งทำได้ เพราะเป็นการรักษามาตรฐานงานประจำ</span></p>` : ''}`;
}
