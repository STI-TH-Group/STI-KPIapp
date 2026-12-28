// What the person who signed in may do, and for which teams.
import { api, esc } from './lib.js';

const tick = ([yes, en, th]) => `<li class="${yes ? '' : 'no'}"><i class="bi ${yes ? 'bi-check-lg' : 'bi-dash'}"></i>${en} <small>${th}</small></li>`;
const nameOf = (t) => `${esc(t.nameEn)}${t.nameTh === t.nameEn ? '' : ` <small>${esc(t.nameTh)}</small>`}`;

export async function homePage(main, me) {
  const [{ units }, open] = await Promise.all([api('/teams'), me.perms.approveRevisions ? api('/revisions') : []]), waiting = open.filter((r) => r.canDecide).length, mine = new Set(me.approverGroups.map((g) => g.id));
  const approves = units.filter((u) => u.hasRegister && !u.isClosed && mine.has(u.approverGroupId));
  const company = [
    [true, 'Read approved KPIs of every team', 'อ่าน KPI ที่อนุมัติแล้วของทุกทีม'],
    [me.perms.editGoalKpi, 'Create and revise Goal KPIs', 'สร้างและแก้ไข KPI ตามเป้าหมาย'],
    [me.perms.approveRevisions, 'Approve new versions of KPIs and JDs, as Management', 'อนุมัติฉบับใหม่ของ KPI และ JD ในฐานะผู้บริหาร'],
    [me.perms.administer, 'Administrator: users, teams and approver groups', 'ผู้ดูแลระบบ: ผู้ใช้ ทีม และกลุ่มผู้อนุมัติ'],
  ];
  main.innerHTML = `<div class="head"><div><h1>My teams</h1><p class="sub">What you can do in this app · <span class="th">ทีมและสิทธิ์ของฉัน</span></p></div></div>
    ${waiting ? `<p class="notice"><i class="bi bi-check2-square"></i><span><a href="#approvals">${waiting} waiting for your approval · รอคุณอนุมัติ ${waiting} รายการ</a></span></p>` : ''}
    <div class="cards-2"><section class="card"><h2>In the whole company · ทั้งบริษัท</h2><ul class="ticks">${company.map(tick).join('')}</ul></section>
    ${approves.length ? `<section class="card"><h2>Lists you approve · รายการที่คุณอนุมัติ</h2><p class="sub">${me.approverGroups.map((g) => esc(g.nameEn)).join(', ')}</p><div class="names">${approves.map((u) => `<span class="badge">${esc(u.nameEn)}</span>`).join('')}</div></section>` : ''}
    ${me.manages.length ? `<section class="card"><h2>JD and Base KPIs you keep · JD และ KPI พื้นฐานที่คุณดูแล</h2><p class="sub">Management approves each new version. <span class="th">ผู้บริหารอนุมัติฉบับใหม่ทุกฉบับ</span></p><div class="names">${me.manages.map((u) => `<a class="badge" href="#jd/${u.id}">${esc(u.nameEn)}</a>`).join('')}</div></section>` : ''}
    ${me.teams.map((t) => `<section class="card"><h2>${nameOf(t)}</h2><ul class="ticks">${[
    [true, 'Pick KPIs, set weights and submit the list', 'เลือก KPI กำหนดน้ำหนัก และส่งรายการ'], [me.manages.some((m) => m.id === t.id), 'Keep its JD and Base KPIs', 'ดูแล JD และ KPI พื้นฐานของทีม']].map(tick).join('')}</ul></section>`).join('')}</div>
    ${me.teams.length || me.approverGroups.length ? '' : '<p class="notice"><i class="bi bi-info-circle"></i><span>You are not in a team yet. If you should keep a team’s KPIs, ask your administrator. <span class="th">คุณยังไม่ได้อยู่ในทีมใด หากต้องดูแล KPI ของทีม กรุณาติดต่อผู้ดูแลระบบ</span></span></p>'}
    <p class="sub">The team lists open in the next step. <span class="th">รายการของทีมจะเปิดใช้ในขั้นถัดไป</span></p>`;
}
