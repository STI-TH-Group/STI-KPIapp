// The board of the person's own team for a month, and what that person may do.
import { MONTHS, say } from './lang.js';
import { named, api, badgeOf, esc, table, toast } from './lib.js';
import { typeBadge } from './library.js';
import { STATUS, num, sumOf, targetOf } from './lists.js';
import { bindCharts, legend, levelBar, tile, trendCard } from './board.js';
import { levelBadge, monthSteps, resultOf } from './results.js';

const tick = ([yes, en, th]) => `<li class="${yes ? '' : 'no'}"><i class="bi ${yes ? 'bi-check-lg' : 'bi-dash'}"></i>${say(en, th)}</li>`;
const nameOf = (t) => esc(say(t.nameEn, t.nameTh));

const kpiRow = (i, live, before) => `<tr><td>${typeBadge(i.type)}</td><td><a href="#library/${i.libraryId}">${named(i)}</a>${i.formulaEn || i.formulaTh ? `<details><summary>${say('How it is measured', 'วิธีวัด')}</summary>${esc(say(i.formulaEn, i.formulaTh))}</details>` : ''}</td>
  <td><small class="on-phone">${say('Target', 'เป้าหมาย')}</small>${esc(targetOf(i)) || `<span class="sub">${say('Not set yet', 'ยังไม่กำหนด')}</span>`}${i.targetType === 'REPORT' ? `<small>${say('Report', 'รายงาน')}</small>` : ''}</td>${live ? `<td>${i.result ? `<b>${resultOf(i)}</b> ` : ''}${levelBadge(i)}${i.result?.comment ? `<small>${esc(i.result.comment)}</small>` : ''}${i.last ? `<small class="last">${MONTHS[before.month - 1]}: ${resultOf(i.last)}${i.last.score ? ` ${levelBadge(i.last)}` : ''}</small>` : ''}</td>` : ''}<td class="r"><small class="on-phone">${say('Weight', 'น้ำหนัก')}</small>${i.weight === null ? '–' : num(i.weight)}</td><td><small class="on-phone">${say('Owner', 'ผู้รับผิดชอบ')}</small>${esc(i.owner) || '–'}</td></tr>`;
let chosen = null; // the team last looked at, for the few people in more than one
/** The board of one team: score, trend, failed KPIs and every KPI with its result. */
async function teamBoard(box, me, at) {
  const d = await api(`/months/mine${at ? `?year=${at.year}&month=${at.month}` : ''}`), gap = (d.year - d.now.year) * 12 + d.month - d.now.month, t = d.teams.find((x) => x.id === chosen) ?? d.teams[0], r = gap <= 0 ? t.results : null, name = `${MONTHS[d.month - 1]} ${d.year}`;
  const when = gap === 0 ? badgeOf([say('This month', 'เดือนนี้'), 'ok']) : gap > 0 ? badgeOf([`${say('Starts', 'เริ่ม')} 1 ${name}`, 'info']) : badgeOf([say('Past month', 'เดือนที่ผ่านมา'), '']);
  const goals = t.items.filter((i) => i.type === 'GOAL_KPI'), bases = t.items.filter((i) => i.type === 'BASE_KPI'), failed = r ? t.items.filter((i) => i.due && i.score?.level === 'FAIL') : [], closed = r?.status === 'CLOSED', late = Boolean(r) && gap < 0 && r.status === 'OPEN', manages = me.manages.some((m) => m.id === t.id);
  const points = t.trend.map((p) => ({ month: p.month, value: p.score, lines: [say('Closed', 'ปิดเดือนแล้ว')] })); if (r && !closed && r.score !== null) points.push({ month: d.month, value: r.score, soFar: true, lines: [say(`So far, ${r.entered} of ${r.due} KPIs`, `ถึงตอนนี้ ${r.entered} จาก ${r.due} KPI`)] }); points.sort((a, b) => a.month - b.month);
  const state = closed ? say('closed', 'ปิดเดือนแล้ว') : r?.status === 'SUBMITTED' ? say('waiting to be confirmed', 'รอยืนยัน') : late ? say('late, not submitted', 'ล่าช้า ยังไม่ส่ง') : say('being entered', 'กำลังกรอกผล'), gone = d.before && t.previous;
  const board = r ? `<div class="tiles">${tile('bi-speedometer2', closed ? 'Score' : 'Score so far', closed ? 'คะแนน' : 'คะแนนถึงตอนนี้', r.score === null ? '–' : num(r.score), say('100 = every KPI passed', '100 = ผ่านทุก KPI'))}${tile('bi-check2-circle', 'Results', 'ผลลัพธ์', `${r.entered} / ${r.due}`, state, late)}
      ${tile('bi-x-circle', 'Failed KPIs', 'KPI ที่ไม่ผ่าน', failed.length, say(`of ${r.entered} KPIs with a result`, `จาก ${r.entered} KPI ที่มีผล`))}${tile('bi-clock-history', gone ? MONTHS[d.before.month - 1] : 'Month before', gone ? MONTHS[d.before.month - 1] : 'เดือนก่อน', gone && t.previous.score !== null ? num(t.previous.score) : '–', gone ? (t.previous.status === 'CLOSED' ? say('score, closed', 'คะแนน ปิดเดือนแล้ว') : say('score so far, not closed', 'ยังไม่ปิดเดือน')) : say('no KPIs', 'ไม่มี KPI'))}</div>
    <section class="card level-card"><h2>${say('KPIs at each level', 'จำนวน KPI แต่ละระดับ')}</h2>${levelBar(r.levels)}${legend}</section>
    ${trendCard(d, points, { title: `${say('Score by month,', 'คะแนนรายเดือน')} ${d.year}`, note: say('An outlined column is a month that isn’t closed yet.', 'แท่งที่มีแต่เส้นขอบคือเดือนที่ยังไม่ปิด') })}
    ${failed.length ? `<h2 class="part">${say('KPIs that failed', 'KPI ที่ไม่ผ่าน')} <small>${failed.length}</small></h2>${table([['KPI'], [say('Target', 'เป้าหมาย')], [say('Result', 'ผลลัพธ์')], [say('Comment', 'คำอธิบาย')]], [...failed].sort((a, b) => b.again - a.again || b.weight - a.weight).map((i) => `<tr><td>${named(i)}</td><td><small class="on-phone">${say('Target', 'เป้าหมาย')}</small>${esc(targetOf(i)) || '–'}</td><td><small class="on-phone">${say('Result', 'ผลลัพธ์')}</small><b>${resultOf(i)}</b>${i.again ? `<small>${badgeOf([say('Failed the month before too', 'เดือนก่อนก็ไม่ผ่าน'), 'warn'])}</small>` : ''}</td><td>${esc(i.result.comment) || '–'}</td></tr>`))}` : ''}` : '';
  box.innerHTML = `<div class="month-bar"><h2>${nameOf(t)}, ${name}</h2>${when}${d.teams.length > 1 ? `<label class="team-pick">${say('Team', 'ทีม')}<select>${d.teams.map((x) => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(say(x.nameEn, x.nameTh))}</option>`).join('')}</select></label>` : ''}${monthSteps(d)}</div>${board}
    <h2 class="part">${r ? say('All KPIs of the month', 'KPI ทั้งหมดของเดือน') : say('KPIs of the month', 'KPI ของเดือน')} <small>Goal ${goals.length} · Base ${bases.length}</small> ${t.status === 'APPROVED' ? badgeOf([say('Approved', 'อนุมัติแล้ว'), 'ok']) : t.status ? badgeOf(STATUS[t.status]) : ''}</h2>
    ${t.status && t.status !== 'APPROVED' ? `<p class="sub">${say('Not approved yet, so it can still change.', 'ยังไม่อนุมัติ อาจเปลี่ยนแปลงได้')}</p>` : ''}
    <div class="team-month">${t.items.length ? `${table([[say('Type', 'ประเภท')], ['KPI'], [say('Target', 'เป้าหมาย')], ...(r ? [[say('Result', 'ผลลัพธ์')]] : []), [say('Weight', 'น้ำหนัก'), 'r'], [say('Owner', 'ผู้รับผิดชอบ')]], [...goals, ...bases].map((i) => kpiRow(i, r, d.before)))}<p class="sub">${say('Total weight', 'น้ำหนักรวม')} ${num(sumOf(t.items))} / 100</p>` : `<p class="sub">${say('No KPIs are planned for this month.', 'ยังไม่มี KPI ในเดือนนี้')}</p>`}
      <p>${r ? `<a class="btn" href="#results/${t.id}/${d.year}/${d.month}"><i class="bi bi-graph-up-arrow"></i>${manages && r.status === 'OPEN' ? say('Enter results', 'กรอกผล') : say('Open the results', 'เปิดผลลัพธ์')}</a> ` : ''}<a href="#lists/${t.id}/${d.year}/m${d.month}">${say('KPI plan of the year', 'แผน KPI ทั้งปี')}</a></p></div>`;
  bindCharts(box, d, points); const again = async (to, focus) => { try { await teamBoard(box, me, to); (box.querySelector(focus) ?? box.querySelector('[data-to]:not(:disabled)'))?.focus(); } catch (e) { toast(e.message); } };
  box.querySelectorAll('[data-to]').forEach((b, n) => { b.onclick = () => { const [year, month] = b.dataset.to.split('-').map(Number); again({ year, month }, `[data-to]:nth-child(${n + 1}):not(:disabled)`); }; });
  const pick = box.querySelector('.team-pick select'); if (pick) pick.onchange = () => { chosen = Number(pick.value); again({ year: d.year, month: d.month }, '.team-pick select'); };
}

/** What waits for this person, most urgent first, each with one button. Many of a kind become one line. */
function todoCard({ results, plan }, waiting, toConfirm, me) {
  const at = (r) => `${MONTHS[r.month - 1]} ${r.year}`, several = new Set([...me.teams, ...me.manages].map((t) => t.id)).size > 1, team = (r) => (several ? `${nameOf(r.unit)}, ` : ''), rows = [], late = results.filter((r) => r.over), running = results.filter((r) => !r.over);
  const line = (icon, text, note, href, button, urgent) => rows.push(`<li class="${urgent ? 'urgent' : ''}"><i class="bi ${icon}" aria-hidden="true"></i><span><b>${text}</b>${note ? `<small>${note}</small>` : ''}</span><a class="btn ${urgent ? 'primary' : ''}" href="${href}">${button}</a></li>`), many = (list, one, all) => (list.length > 3 ? all() : list.forEach(one));
  many(late, (r) => line(r.missing ? 'bi-pencil-square' : 'bi-send', `${team(r)}${r.missing ? say(`Finish the results of ${at(r)}`, `กรอกผลเดือน ${at(r)} ให้ครบ`) : say(`Submit the results of ${at(r)}`, `ส่งผลเดือน ${at(r)}`)}`, r.missing ? say(`${r.missing} of ${r.due} KPIs still need a result or a comment`, `ยังขาดผลหรือคำอธิบาย ${r.missing} จาก ${r.due} KPI`) : say('Everything is entered', 'กรอกครบแล้ว'), `#results/${r.unit.id}/${r.year}/${r.month}`, r.missing ? say('Enter', 'กรอกผล') : say('Submit', 'ส่งผล'), true),
    () => line('bi-pencil-square', say(`${late.length} months of results are not submitted yet`, `ผลที่ยังไม่ได้ส่ง ${late.length} รายการ`), say('Months that are over', 'เดือนที่สิ้นสุดแล้ว'), `#results/all/${late[0].year}/${late[0].month}`, say('Open', 'เปิด'), true));
  toConfirm.length > 3 ? line('bi-check2-square', say(`${toConfirm.length} teams wait for you to confirm their results`, `ผลของ ${toConfirm.length} ทีมรอคุณยืนยัน`), '', '#approvals', say('Open', 'เปิด'), true) : toConfirm.forEach((r) => line('bi-check2-square', `${say('Confirm the results of', 'ยืนยันผลของ')} ${nameOf(r)}, ${at(r)}`, '', `#results/${r.unitId}/${r.year}/${r.month}`, say('Check', 'ตรวจสอบ'), true));
  if (waiting) line('bi-patch-check', say(`${waiting} ${waiting === 1 ? 'item waits' : 'items wait'} for your approval`, `รอคุณอนุมัติ ${waiting} รายการ`), say('Plans, KPIs and JDs', 'แผน KPI, KPI และ JD'), '#approvals', say('Open', 'เปิด'), true);
  many(running, (r) => line('bi-graph-up-arrow', `${team(r)}${say(`Enter the results of ${at(r)}`, `กรอกผลเดือน ${at(r)}`)}`, say(`${r.missing} of ${r.due} KPIs to go`, `เหลืออีก ${r.missing} จาก ${r.due} KPI`), `#results/${r.unit.id}/${r.year}/${r.month}`, say('Enter', 'กรอกผล')),
    () => line('bi-graph-up-arrow', say(`${running.length} teams still need results for ${at(running[0])}`, `${running.length} ทีมยังกรอกผลเดือน ${at(running[0])} ไม่ครบ`), '', `#results/all/${running[0].year}/${running[0].month}`, say('Open', 'เปิด')));
  many(plan, (p) => line('bi-calendar3', `${team(p)}${say('Plan the KPIs of', 'วางแผน KPI เดือน')} ${p.months.map(at).join(', ')}`, say('Pick KPIs, set the weights, then submit', 'เลือก KPI กำหนดน้ำหนัก แล้วส่งอนุมัติ'), `#lists/${p.unit.id}/${p.months[0].year}/m${p.months[0].month}`, say('Plan', 'วางแผน')),
    () => line('bi-calendar3', say(`${plan.length} teams have no approved plan for the next two months`, `${plan.length} ทีมยังไม่มีแผนที่อนุมัติสำหรับสองเดือนข้างหน้า`), '', '#lists', say('Open', 'เปิด')));
  if (!rows.length && !me.teams.length && !me.manages.length && !me.approverGroups.length) return '';
  return `<section class="card todo"><h2>${say('What to do now', 'สิ่งที่ต้องทำตอนนี้')}</h2>${rows.length ? `<ul>${rows.join('')}</ul>` : `<p class="done"><i class="bi bi-check-circle"></i> ${say('Nothing to do right now', 'ตอนนี้ไม่มีอะไรต้องทำ')}</p>`}</section>`;
}

export async function homePage(main, me) {
  const [todo, { units }, open, toConfirm] = await Promise.all([api('/todo'), api('/teams'), me.approverGroups.length ? api('/revisions') : [], me.approverGroups.length ? api('/results/waiting') : []]), waiting = open.filter((r) => r.canDecide).length, mine = new Set(me.approverGroups.map((g) => g.id));
  const approves = units.filter((u) => u.hasRegister && !u.isClosed && mine.has(u.approverGroupId));
  const company = [
    [true, 'Read approved KPIs of every team', 'อ่าน KPI ที่อนุมัติแล้วของทุกทีม'],
    [me.perms.editGoalKpi, 'Create and revise Goal KPIs', 'สร้างและแก้ไข KPI ตามเป้าหมาย'],
    [me.perms.approveRevisions, 'Approve new versions of KPIs and JDs, as Management', 'อนุมัติฉบับใหม่ของ KPI และ JD ในฐานะผู้บริหาร'],
    [me.perms.administer, 'Administrator: users, teams and approver groups', 'ผู้ดูแลระบบ: ผู้ใช้ ทีม และกลุ่มผู้อนุมัติ'],
  ];
  main.innerHTML = `<div class="head"><div><h1>${say('My team', 'ทีมของฉัน')}</h1><p class="sub">${say('Where your team stands this month', 'ผลงานของทีมคุณในเดือนนี้')}</p></div></div>
    ${todoCard(todo, waiting, toConfirm, me)}
    ${me.teams.length ? '<div id="months"></div>' : ''}
    ${me.teams.length ? `<details class="rights"><summary>${say('What you can do', 'สิทธิ์ของฉัน')}</summary>` : `<h2 class="part">${say('What you can do', 'สิทธิ์ของฉัน')}</h2>`}<div class="cards-2"><section class="card"><h2>${say('In the whole company', 'ทั้งบริษัท')}</h2><ul class="ticks">${company.map(tick).join('')}</ul></section>
    ${approves.length ? `<section class="card"><h2>${say('Lists you approve', 'รายการที่คุณอนุมัติ')}</h2><p class="sub">${me.approverGroups.map((g) => esc(say(g.nameEn, g.nameTh))).join(', ')}</p><div class="names">${approves.map((u) => `<span class="badge">${esc(say(u.nameEn, u.nameTh))}</span>`).join('')}</div></section>` : ''}
    ${me.manages.length ? `<section class="card"><h2>${say('Teams you manage', 'ทีมที่คุณดูแล')}</h2><p class="sub">${say('You keep their JD and Base KPIs and enter their results.', 'คุณดูแล JD และ KPI พื้นฐาน และกรอกผลของทีมเหล่านี้')}</p><div class="names">${me.manages.map((u) => `<a class="badge" href="#jd/${u.id}">${esc(say(u.nameEn, u.nameTh))}</a>`).join('')}</div></section>` : ''}
    ${me.teams.map((t) => `<section class="card"><h2>${nameOf(t)}</h2><ul class="ticks">${[
    [true, 'Pick KPIs, set weights and submit the list', 'เลือก KPI กำหนดน้ำหนัก และส่งรายการ'], [me.manages.some((m) => m.id === t.id), 'Keep its JD and Base KPIs, and enter its results', 'ดูแล JD และ KPI พื้นฐาน และกรอกผลของทีม']].map(tick).join('')}</ul></section>`).join('')}</div>${me.teams.length ? '</details>' : ''}
    ${me.teams.length || me.approverGroups.length ? '' : `<p class="notice"><i class="bi bi-info-circle"></i><span>${say('You are not in a team yet. If you should keep a team’s KPIs, ask your administrator.', 'คุณยังไม่ได้อยู่ในทีมใด หากต้องดูแล KPI ของทีม กรุณาติดต่อผู้ดูแลระบบ')}</span></p>`}
`;
  if (me.teams.length) await teamBoard(main.querySelector('#months'), me);
}
