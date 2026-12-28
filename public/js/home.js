// The board of the person's own team for a month, and what that person may do.
import { api, badgeOf, esc, table, toast } from './lib.js';
import { typeBadge } from './library.js';
import { EN, STATUS, TH, num, sumOf, targetOf } from './lists.js';
import { bindCharts, legend, levelBar, tile, trendCard } from './board.js';
import { levelBadge, monthSteps, resultOf } from './results.js';

const tick = ([yes, en, th]) => `<li class="${yes ? '' : 'no'}"><i class="bi ${yes ? 'bi-check-lg' : 'bi-dash'}"></i>${en} <small>${th}</small></li>`;
const nameOf = (t) => `${esc(t.nameEn)}${t.nameTh === t.nameEn ? '' : ` <small>${esc(t.nameTh)}</small>`}`;

const kpiRow = (i, live, before) => `<tr><td>${typeBadge(i.type)}</td><td><a href="#library/${i.libraryId}"><b>${esc(i.code)}</b> ${esc(i.nameEn)}</a><small>${esc(i.nameTh)}</small>${i.formulaEn || i.formulaTh ? `<details><summary>How it is measured · วิธีวัด</summary>${esc(i.formulaEn)}${i.formulaTh && i.formulaTh !== i.formulaEn ? `<br><span class="th">${esc(i.formulaTh)}</span>` : ''}</details>` : ''}</td>
  <td><small class="on-phone">Target · เป้าหมาย</small>${esc(targetOf(i)) || '<span class="sub">Not set yet · ยังไม่กำหนด</span>'}${i.targetType === 'REPORT' ? '<small>Report · รายงาน</small>' : ''}</td>${live ? `<td>${i.result ? `<b>${resultOf(i)}</b> ` : ''}${levelBadge(i)}${i.result?.comment ? `<small>${esc(i.result.comment)}</small>` : ''}${i.last ? `<small class="last">${EN[before.month - 1]} · ${TH[before.month - 1]}: ${resultOf(i.last)}${i.last.score ? ` ${levelBadge(i.last)}` : ''}</small>` : ''}</td>` : ''}<td class="r"><small class="on-phone">Weight · น้ำหนัก</small>${i.weight === null ? '–' : num(i.weight)}</td><td><small class="on-phone">Owner · ผู้รับผิดชอบ</small>${esc(i.owner) || '–'}</td></tr>`;
let chosen = null; // the team last looked at, for the few people in more than one
/** The board of one team: score, trend, failed KPIs and every KPI with its result. */
async function teamBoard(box, me, at) {
  const d = await api(`/months/mine${at ? `?year=${at.year}&month=${at.month}` : ''}`), gap = (d.year - d.now.year) * 12 + d.month - d.now.month, t = d.teams.find((x) => x.id === chosen) ?? d.teams[0], r = gap <= 0 ? t.results : null, name = `${EN[d.month - 1]} ${d.year}`;
  const when = gap === 0 ? badgeOf(['This month · เดือนนี้', 'ok']) : gap > 0 ? badgeOf([`Starts 1 ${name} · เริ่ม 1 ${TH[d.month - 1]}`, 'info']) : badgeOf(['Past month · เดือนที่ผ่านมา', '']);
  const goals = t.items.filter((i) => i.type === 'GOAL_KPI'), bases = t.items.filter((i) => i.type === 'BASE_KPI'), failed = r ? t.items.filter((i) => i.due && i.score?.level === 'FAIL') : [], closed = r?.status === 'CLOSED', late = Boolean(r) && gap < 0 && r.status === 'OPEN', manages = me.manages.some((m) => m.id === t.id);
  const points = t.trend.map((p) => ({ month: p.month, value: p.score, lines: ['Closed · ปิดเดือนแล้ว'] })); if (r && !closed && r.score !== null) points.push({ month: d.month, value: r.score, soFar: true, lines: [`So far, ${r.entered} of ${r.due} KPIs · ถึงตอนนี้`] }); points.sort((a, b) => a.month - b.month);
  const state = closed ? 'closed · ปิดเดือนแล้ว' : r?.status === 'SUBMITTED' ? 'waiting to be confirmed · รอยืนยัน' : late ? 'late, not submitted · ล่าช้า ยังไม่ส่ง' : 'being entered · กำลังกรอกผล', gone = d.before && t.previous;
  const board = r ? `<div class="tiles">${tile('bi-speedometer2', closed ? 'Score' : 'Score so far', closed ? 'คะแนน' : 'คะแนนถึงตอนนี้', r.score === null ? '–' : num(r.score), '100 = every KPI passed · ผ่านทุก KPI')}${tile('bi-check2-circle', 'Results', 'ผลลัพธ์', `${r.entered} / ${r.due}`, state, late)}
      ${tile('bi-x-circle', 'Failed KPIs', 'KPI ที่ไม่ผ่าน', failed.length, `of ${r.entered} KPIs with a result · จาก ${r.entered} KPI`)}${tile('bi-clock-history', gone ? EN[d.before.month - 1] : 'Month before', gone ? TH[d.before.month - 1] : 'เดือนก่อน', gone && t.previous.score !== null ? num(t.previous.score) : '–', gone ? (t.previous.status === 'CLOSED' ? 'score, closed · คะแนน ปิดเดือนแล้ว' : 'score so far, not closed · ยังไม่ปิดเดือน') : 'no KPIs · ไม่มี KPI')}</div>
    <section class="card level-card"><h2>KPIs at each level · <span class="th">จำนวน KPI แต่ละระดับ</span></h2>${levelBar(r.levels)}${legend}</section>
    ${trendCard(d, points, { title: `Score by month, ${d.year} · <span class="th">คะแนนรายเดือน</span>`, note: 'An outlined column is a month that isn’t closed yet. · <span class="th">แท่งที่มีแต่เส้นขอบคือเดือนที่ยังไม่ปิด</span>' })}
    ${failed.length ? `<h2 class="part">KPIs that failed · <span class="th">KPI ที่ไม่ผ่าน</span> <small>${failed.length}</small></h2>${table([['KPI'], ['Target · เป้าหมาย'], ['Result · ผลลัพธ์'], ['Comment · คำอธิบาย']], [...failed].sort((a, b) => b.again - a.again || b.weight - a.weight).map((i) => `<tr><td><b>${esc(i.code)}</b> ${esc(i.nameEn)}<small>${esc(i.nameTh)}</small></td><td><small class="on-phone">Target · เป้าหมาย</small>${esc(targetOf(i)) || '–'}</td><td><small class="on-phone">Result · ผลลัพธ์</small><b>${resultOf(i)}</b>${i.again ? `<small>${badgeOf(['Failed the month before too · เดือนก่อนก็ไม่ผ่าน', 'warn'])}</small>` : ''}</td><td>${esc(i.result.comment) || '–'}</td></tr>`))}` : ''}` : '';
  box.innerHTML = `<div class="month-bar"><h2>${nameOf(t)} · ${name} <span class="th">${TH[d.month - 1]}</span></h2>${when}${d.teams.length > 1 ? `<label class="team-pick">Team · ทีม<select>${d.teams.map((x) => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(x.nameEn)}</option>`).join('')}</select></label>` : ''}${monthSteps(d)}</div>${board}
    <h2 class="part">${r ? 'All KPIs of the month' : 'KPIs of the month'} · <span class="th">KPI ของเดือนนี้</span> <small>Goal ${goals.length} · Base ${bases.length}</small> ${t.status === 'APPROVED' ? badgeOf(['Approved · อนุมัติแล้ว', 'ok']) : t.status ? badgeOf(STATUS[t.status]) : ''}</h2>
    ${t.status && t.status !== 'APPROVED' ? '<p class="sub">Not approved yet, so it can still change. · <span class="th">ยังไม่อนุมัติ อาจเปลี่ยนแปลงได้</span></p>' : ''}
    <div class="team-month">${t.items.length ? `${table([['Type · ประเภท'], ['KPI'], ['Target · เป้าหมาย'], ...(r ? [['Result · ผลลัพธ์']] : []), ['Weight · น้ำหนัก', 'r'], ['Owner · ผู้รับผิดชอบ']], [...goals, ...bases].map((i) => kpiRow(i, r, d.before)))}<p class="sub">Total weight · น้ำหนักรวม ${num(sumOf(t.items))} / 100</p>` : '<p class="sub">No KPIs are planned for this month. · <span class="th">ยังไม่มี KPI ในเดือนนี้</span></p>'}
      <p>${r ? `<a class="btn" href="#results/${t.id}/${d.year}/${d.month}"><i class="bi bi-graph-up-arrow"></i>${manages && r.status === 'OPEN' ? 'Enter results · กรอกผล' : 'Open the results · เปิดผลลัพธ์'}</a> ` : ''}<a href="#lists/${t.id}/${d.year}/m${d.month}">KPI plan of the year · แผน KPI ทั้งปี</a></p></div>`;
  bindCharts(box, d, points); const again = async (to, focus) => { try { await teamBoard(box, me, to); (box.querySelector(focus) ?? box.querySelector('[data-to]:not(:disabled)'))?.focus(); } catch (e) { toast(e.message); } };
  box.querySelectorAll('[data-to]').forEach((b, n) => { b.onclick = () => { const [year, month] = b.dataset.to.split('-').map(Number); again({ year, month }, `[data-to]:nth-child(${n + 1}):not(:disabled)`); }; });
  const pick = box.querySelector('.team-pick select'); if (pick) pick.onchange = () => { chosen = Number(pick.value); again({ year: d.year, month: d.month }, '.team-pick select'); };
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
  main.innerHTML = `<div class="head"><div><h1>My team</h1><p class="sub">Where your team stands this month · <span class="th">ผลงานของทีมคุณในเดือนนี้</span></p></div></div>
    ${waiting ? `<p class="notice"><i class="bi bi-check2-square"></i><span><a href="#approvals">${waiting} waiting for your approval · รอคุณอนุมัติ ${waiting} รายการ</a></span></p>` : ''}
    ${toConfirm.length ? `<p class="notice"><i class="bi bi-graph-up-arrow"></i><span>Results to confirm · ผลที่รอคุณยืนยัน: ${toConfirm.map((r) => `<a href="#results/${r.unitId}/${r.year}/${r.month}">${esc(r.nameEn)} ${EN[r.month - 1]} ${r.year}</a>`).join(', ')}</span></p>` : ''}
    ${me.teams.length ? '<div id="months"></div>' : ''}
    ${me.teams.length ? '<details class="rights"><summary>What you can do · <span class="th">สิทธิ์ของฉัน</span></summary>' : '<h2 class="part">What you can do · <span class="th">สิทธิ์ของฉัน</span></h2>'}<div class="cards-2"><section class="card"><h2>In the whole company · ทั้งบริษัท</h2><ul class="ticks">${company.map(tick).join('')}</ul></section>
    ${approves.length ? `<section class="card"><h2>Lists you approve · รายการที่คุณอนุมัติ</h2><p class="sub">${me.approverGroups.map((g) => esc(g.nameEn)).join(', ')}</p><div class="names">${approves.map((u) => `<span class="badge">${esc(u.nameEn)}</span>`).join('')}</div></section>` : ''}
    ${me.manages.length ? `<section class="card"><h2>Teams you manage · ทีมที่คุณดูแล</h2><p class="sub">You keep their JD and Base KPIs and enter their <a href="#results">results</a>. <span class="th">คุณดูแล JD และ KPI พื้นฐาน และกรอกผลของทีมเหล่านี้</span></p><div class="names">${me.manages.map((u) => `<a class="badge" href="#jd/${u.id}">${esc(u.nameEn)}</a>`).join('')}</div></section>` : ''}
    ${me.teams.map((t) => `<section class="card"><h2>${nameOf(t)}</h2><ul class="ticks">${[
    [true, 'Pick KPIs, set weights and submit the list', 'เลือก KPI กำหนดน้ำหนัก และส่งรายการ'], [me.manages.some((m) => m.id === t.id), 'Keep its JD and Base KPIs, and enter its results', 'ดูแล JD และ KPI พื้นฐาน และกรอกผลของทีม']].map(tick).join('')}</ul></section>`).join('')}</div>${me.teams.length ? '</details>' : ''}
    ${me.teams.length || me.approverGroups.length ? '' : '<p class="notice"><i class="bi bi-info-circle"></i><span>You are not in a team yet. If you should keep a team’s KPIs, ask your administrator. <span class="th">คุณยังไม่ได้อยู่ในทีมใด หากต้องดูแล KPI ของทีม กรุณาติดต่อผู้ดูแลระบบ</span></span></p>'}
`;
  if (me.teams.length) await teamBoard(main.querySelector('#months'), me);
}
