// The KPIs of the month for the teams of the person who signed in, and what that person may do.
import { api, badgeOf, esc, table, toast } from './lib.js';
import { typeBadge } from './library.js';
import { EN, STATUS, TH, num, sumOf, targetOf } from './lists.js';
import { levelBadge, monthSteps, resultOf, scoreText } from './results.js';

const tick = ([yes, en, th]) => `<li class="${yes ? '' : 'no'}"><i class="bi ${yes ? 'bi-check-lg' : 'bi-dash'}"></i>${en} <small>${th}</small></li>`;
const nameOf = (t) => `${esc(t.nameEn)}${t.nameTh === t.nameEn ? '' : ` <small>${esc(t.nameTh)}</small>`}`;

const kpiRow = (i, live) => `<tr><td>${typeBadge(i.type)}</td><td><a href="#library/${i.libraryId}"><b>${esc(i.code)}</b> ${esc(i.nameEn)}</a><small>${esc(i.nameTh)}</small>${i.formulaEn || i.formulaTh ? `<details><summary>How it is measured · วิธีวัด</summary>${esc(i.formulaEn)}${i.formulaTh && i.formulaTh !== i.formulaEn ? `<br><span class="th">${esc(i.formulaTh)}</span>` : ''}</details>` : ''}</td>
  <td><small class="on-phone">Target · เป้าหมาย</small>${esc(targetOf(i)) || '<span class="sub">Not set yet · ยังไม่กำหนด</span>'}${i.targetType === 'REPORT' ? '<small>Report · รายงาน</small>' : ''}</td>${live ? `<td>${i.result ? `<b>${resultOf(i)}</b> ` : ''}${levelBadge(i)}${i.result?.comment ? `<small>${esc(i.result.comment)}</small>` : ''}</td>` : ''}<td class="r"><small class="on-phone">Weight · น้ำหนัก</small>${i.weight === null ? '–' : num(i.weight)}</td><td><small class="on-phone">Owner · ผู้รับผิดชอบ</small>${esc(i.owner) || '–'}</td></tr>`;
/** One month of every team the person is in, with a step back and forward. */
async function monthPart(box, me, at) {
  const d = await api(`/months/mine${at ? `?year=${at.year}&month=${at.month}` : ''}`), gap = (d.year - d.now.year) * 12 + d.month - d.now.month;
  const when = gap === 0 ? badgeOf(['This month · เดือนนี้', 'ok']) : gap > 0 ? badgeOf([`Starts 1 ${EN[d.month - 1]} ${d.year} · เริ่ม 1 ${TH[d.month - 1]}`, 'info']) : badgeOf(['Past month · เดือนที่ผ่านมา', '']);
  const team = (t) => { const goals = t.items.filter((i) => i.type === 'GOAL_KPI'), bases = t.items.filter((i) => i.type === 'BASE_KPI'), href = `#lists/${t.id}/${d.year}/m${d.month}`, live = t.results && gap <= 0;
    return `<details class="card team-month" ${me.teams.length <= 3 ? 'open' : ''}><summary><b>${nameOf(t)}</b> ${t.status === 'APPROVED' ? badgeOf(['Approved · อนุมัติแล้ว', 'ok']) : t.status ? badgeOf(STATUS[t.status]) : badgeOf(['No KPIs · ไม่มี KPI', ''])} <span class="sub">Goal ${goals.length} · Base ${bases.length}</span></summary>
      ${t.status && t.status !== 'APPROVED' ? '<p class="sub">Not approved yet, so it can still change. · <span class="th">ยังไม่อนุมัติ อาจเปลี่ยนแปลงได้</span></p>' : ''}
      ${live ? `<p class="score">${scoreText(t.results)}</p>` : ''}
      ${t.items.length ? `${table([['Type · ประเภท'], ['KPI'], ['Target · เป้าหมาย'], ...(live ? [['Result · ผลลัพธ์']] : []), ['Weight · น้ำหนัก', 'r'], ['Owner · ผู้รับผิดชอบ']], [...goals, ...bases].map((i) => kpiRow(i, live)))}<p class="sub">Total weight · น้ำหนักรวม ${num(sumOf(t.items))} / 100</p>` : '<p class="sub">No KPIs are planned for this month. · <span class="th">ยังไม่มี KPI ในเดือนนี้</span></p>'}
      <p>${live ? `<a class="btn" href="#results/${t.id}/${d.year}/${d.month}"><i class="bi bi-graph-up-arrow"></i>${me.manages.some((m) => m.id === t.id) && t.results.status === 'OPEN' ? 'Enter results · กรอกผล' : 'Open the results · เปิดผลลัพธ์'}</a> ` : ''}<a href="${href}">The whole year · ดูทั้งปี</a></p></details>`; };
  box.innerHTML = `<div class="month-bar"><h2>KPIs of ${EN[d.month - 1]} ${d.year} · <span class="th">KPI เดือน ${TH[d.month - 1]}</span></h2>${when}${monthSteps(d)}</div>${d.teams.map(team).join('')}`;
  box.querySelectorAll('[data-to]').forEach((b, n) => { b.onclick = async () => { const [year, month] = b.dataset.to.split('-').map(Number), open = [...box.querySelectorAll('details.team-month')].map((x) => x.open); try { await monthPart(box, me, { year, month }); box.querySelectorAll('details.team-month').forEach((x, i) => { x.open = open[i]; }); const same = box.querySelectorAll('[data-to]')[n]; (same.disabled ? box.querySelector('[data-to]:not(:disabled)') : same)?.focus(); } catch (e) { toast(e.message); } }; });
}

export async function homePage(main, me) {
  const [{ units }, open, toConfirm] = await Promise.all([api('/teams'), me.approverGroups.length ? api('/revisions') : [], me.approverGroups.length ? api('/results/waiting') : []]), waiting = open.filter((r) => r.canDecide).length, mine = new Set(me.approverGroups.map((g) => g.id));
  const approves = units.filter((u) => u.hasRegister && !u.isClosed && mine.has(u.approverGroupId));
  const company = [
    [true, 'Read approved KPIs of every team', 'อ่าน KPI ที่อนุมัติแล้วของทุกทีม'],
    [me.perms.editGoalKpi, 'Create and revise Goal KPIs', 'สร้างและแก้ไข KPI ตามเป้าหมาย'],
    [me.perms.approveRevisions, 'Approve new versions of KPIs and JDs, as Management', 'อนุมัติฉบับใหม่ของ KPI และ JD ในฐานะผู้บริหาร'],
    [me.perms.administer, 'Administrator: users, teams and approver groups', 'ผู้ดูแลระบบ: ผู้ใช้ ทีม และกลุ่มผู้อนุมัติ'],
  ];
  main.innerHTML = `<div class="head"><div><h1>My team KPIs</h1><p class="sub">The KPIs of your teams, month by month · <span class="th">KPI ของทีมคุณในแต่ละเดือน</span></p></div></div>
    ${waiting ? `<p class="notice"><i class="bi bi-check2-square"></i><span><a href="#approvals">${waiting} waiting for your approval · รอคุณอนุมัติ ${waiting} รายการ</a></span></p>` : ''}
    ${toConfirm.length ? `<p class="notice"><i class="bi bi-graph-up-arrow"></i><span>Results to confirm · ผลที่รอคุณยืนยัน: ${toConfirm.map((r) => `<a href="#results/${r.unitId}/${r.year}/${r.month}">${esc(r.nameEn)} ${EN[r.month - 1]} ${r.year}</a>`).join(', ')}</span></p>` : ''}
    ${me.teams.length ? '<div id="months"></div>' : ''}
    <h2 class="part">What you can do · <span class="th">สิทธิ์ของฉัน</span></h2><div class="cards-2"><section class="card"><h2>In the whole company · ทั้งบริษัท</h2><ul class="ticks">${company.map(tick).join('')}</ul></section>
    ${approves.length ? `<section class="card"><h2>Lists you approve · รายการที่คุณอนุมัติ</h2><p class="sub">${me.approverGroups.map((g) => esc(g.nameEn)).join(', ')}</p><div class="names">${approves.map((u) => `<span class="badge">${esc(u.nameEn)}</span>`).join('')}</div></section>` : ''}
    ${me.manages.length ? `<section class="card"><h2>Teams you manage · ทีมที่คุณดูแล</h2><p class="sub">You keep their JD and Base KPIs and enter their <a href="#results">results</a>. <span class="th">คุณดูแล JD และ KPI พื้นฐาน และกรอกผลของทีมเหล่านี้</span></p><div class="names">${me.manages.map((u) => `<a class="badge" href="#jd/${u.id}">${esc(u.nameEn)}</a>`).join('')}</div></section>` : ''}
    ${me.teams.map((t) => `<section class="card"><h2>${nameOf(t)}</h2><ul class="ticks">${[
    [true, 'Pick KPIs, set weights and submit the list', 'เลือก KPI กำหนดน้ำหนัก และส่งรายการ'], [me.manages.some((m) => m.id === t.id), 'Keep its JD and Base KPIs, and enter its results', 'ดูแล JD และ KPI พื้นฐาน และกรอกผลของทีม']].map(tick).join('')}</ul></section>`).join('')}</div>
    ${me.teams.length || me.approverGroups.length ? '' : '<p class="notice"><i class="bi bi-info-circle"></i><span>You are not in a team yet. If you should keep a team’s KPIs, ask your administrator. <span class="th">คุณยังไม่ได้อยู่ในทีมใด หากต้องดูแล KPI ของทีม กรุณาติดต่อผู้ดูแลระบบ</span></span></p>'}
    <p><a href="#lists">Open the monthly KPIs · เปิด KPI รายเดือน</a></p>`;
  if (me.teams.length) await monthPart(main.querySelector('#months'), me);
}
