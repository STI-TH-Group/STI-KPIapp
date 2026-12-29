// Company board: one month of the whole company. Scores, failed KPIs, teams that are late, and the trend of the year.
import { MONTHS, say } from './lang.js';
import { named, api, badgeOf, esc, table } from './lib.js';
import { num, targetOf } from './lists.js';
import { LEVELS, monthSteps, resultOf } from './results.js';

const ORDER = ['FAIL', 'PARTIAL', 'PASS', 'BEYOND'], KIND = { FAIL: 'fail', PARTIAL: 'partial', PASS: 'pass', BEYOND: 'beyond' };
const STATE = { CLOSED: [say('Closed', 'ปิดแล้ว'), 'ok'], SUBMITTED: [say('Waiting to be confirmed', 'รอยืนยัน'), 'info'], OPEN: [say('Figures being entered', 'กำลังกรอกผล'), ''], LATE: [say('Late', 'ล่าช้า'), 'warn'] };
/** How many KPIs are at each level, as one bar. Widths are set after drawing. */
export const levelBar = (levels) => { const some = ORDER.filter((l) => levels[l]); return some.length ? `<span class="levels" role="img" aria-label="${some.map((l) => `${levels[l]} ${LEVELS[l][0].split(' · ')[0]}`).join(', ')}">${some.map((l) => `<i class="${KIND[l]}" data-n="${levels[l]}" title="${levels[l]} ${LEVELS[l][0]}">${levels[l]}</i>`).join('')}</span>` : '<span class="sub">–</span>'; };
export const legend = `<p class="level-key">${ORDER.map((l) => `<span><i class="${KIND[l]}"></i>${LEVELS[l][0]}</span>`).join('')}</p>`;
const change = (u) => { if (u.score === null || u.before === null) return ''; const d = Math.round((u.score - u.before) * 100) / 100; return `<small>${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${num(Math.abs(d))} ${say('from the month before', 'จากเดือนก่อน')}</small>`; };

/** Columns by month of a year. points: [{ month, value, lines, soFar }]; the lines are shown on pointing. */
export function trendCard(d, points, { title, note }) {
  const W = 760, H = 220, left = 40, top = 18, bottom = 30, plot = H - top - bottom, y = (v) => top + plot * (1 - v / 120), step = (W - left - 78) / 12, at = new Map(points.map((p) => [p.month, p])), one = (v) => num(Math.round(v * 10) / 10);
  const last = points.at(-1)?.month, bars = MONTHS.map((name, i) => { const t = at.get(i + 1), x = left + step * i, w = 24, bx = x + (step - w) / 2, by = t && y(t.value), r = Math.min(4, t ? y(0) - by : 0);
    return `${t ? `<path class="column${i + 1 === d.month ? ' on' : ''}${t.soFar ? ' so-far' : ''}" d="M${bx} ${y(0)}V${by + r}Q${bx} ${by} ${bx + r} ${by}H${bx + w - r}Q${bx + w} ${by} ${bx + w} ${by + r}V${y(0)}Z"/>${i + 1 === last || i + 1 === d.month ? `<text class="value" x="${x + step / 2}" y="${by - 5}" text-anchor="middle">${one(t.value)}</text>` : ''}` : ''}<text x="${x + step / 2}" y="${H - 10}" text-anchor="middle">${name}</text>${t ? `<rect class="hit" x="${x}" y="${top}" width="${step}" height="${plot}" tabindex="0" role="img" data-month="${i + 1}" aria-label="${name}: ${one(t.value)}, ${t.lines.join(', ')}"/>` : ''}`; }).join('');
  return `<section class="card trend"><h2>${title}</h2><p class="sub">${note}</p>
    <div class="chart"><div class="scroll" tabindex="0" role="region" aria-label="${say('Score by month', 'คะแนนรายเดือน')}"><svg viewBox="0 0 ${W} ${H}">${[0, 40, 80, 120].map((v) => `<line class="grid" x1="${left}" x2="${W - 78}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}${bars}<line class="limit" x1="${left}" x2="${W - 78}" y1="${y(100)}" y2="${y(100)}"/><text x="${W - 72}" y="${y(100) + 4}">${say('All pass', 'ผ่าน')} 100</text></svg></div><div class="tip" role="status" hidden></div></div></section>`;
}
/** Tooltips of the columns and widths of the level bars. */
export function bindCharts(main, d, points) {
  main.querySelectorAll('.levels i').forEach((i) => { i.style.flexGrow = i.dataset.n; });
  const box = main.querySelector('.chart'); if (!box) return; const tip = box.querySelector('.tip'), at = new Map(points.map((p) => [p.month, p]));
  const show = (hit) => { const t = at.get(Number(hit.dataset.month)); tip.innerHTML = `<b>${num(Math.round(t.value * 10) / 10)}</b> ${MONTHS[t.month - 1]} ${d.year}<br>${t.lines.join('<br>')}<br>${say('All pass', 'ผ่านทั้งหมด: 100')}`; tip.hidden = false; const h = hit.getBoundingClientRect(), b = box.getBoundingClientRect(); tip.style.left = `${Math.max(0, Math.min(h.left - b.left + h.width / 2 - tip.offsetWidth / 2, b.width - tip.offsetWidth))}px`; tip.style.top = '0px'; };
  box.querySelectorAll('.hit').forEach((h) => { h.onpointerenter = () => show(h); h.onfocus = () => show(h); h.onpointerleave = () => { tip.hidden = true; }; h.onblur = h.onpointerleave; });
}
export const tile = (icon, en, th, value, small, late) => `<div class="tile"><span><i class="bi ${icon} kind"></i>${say(en, th)}</span><b>${value}</b><small class="${late ? 'late' : ''}">${small}</small></div>`;

export async function boardPage(main, me, _all, year, month) {
  const asked = /^\d+$/.test(year ?? '') && /^\d+$/.test(month ?? ''), d = await api(`/board${asked ? `?year=${year}&month=${month}` : ''}`), c = d.company, name = `${MONTHS[d.month - 1]} ${d.year}`, planned = d.units.filter((u) => u.planned), none = d.units.filter((u) => !u.planned);
  const points = d.trend.map((t) => ({ month: t.month, value: t.average, lines: [`${t.teams} / ${t.planned} ${say('teams closed', 'ทีมปิดแล้ว')}`] }));
  const stateOf = (u) => badgeOf(STATE[u.status === 'OPEN' && d.over ? 'LATE' : u.status] ?? (d.over ? STATE.LATE : [say('Not closed yet', 'ยังไม่ปิดเดือน'), '']));
  const row = (u) => `<tr><td><a href="#results/${u.id}/${d.year}/${d.month}"><b>${esc(say(u.nameEn, u.nameTh))}</b></a></td><td>${stateOf(u)}</td><td><small class="on-phone">${say('Score', 'คะแนน')}</small>${u.status === 'CLOSED' ? `<b>${u.score === null ? '–' : num(u.score)}</b>${change(u)}` : u.score === null ? '–' : `${num(u.score)}<small>${say('so far', 'ถึงตอนนี้')}</small>`}</td><td>${u.levels ? levelBar(u.levels) : `<span class="sub">${say('Shown when the month is closed', 'แสดงเมื่อปิดเดือนแล้ว')}</span>`}</td></tr>`;
  const groups = [...Map.groupBy(planned, (u) => u.group)].map(([, l]) => `${l.length > 1 || l[0].groupEn !== l[0].nameEn ? `<tr class="group-row"><th colspan="4" scope="rowgroup">${esc(say(l[0].groupEn, l[0].groupTh))}</th></tr>` : ''}${l.map(row).join('')}`);
  const failRow = (f) => `<tr><td><a href="#results/${f.unitId}/${d.year}/${d.month}"><b>${esc(say(f.unitEn, f.unitTh))}</b></a></td><td>${named(f)}</td><td><small class="on-phone">${say('Target', 'เป้าหมาย')}</small>${esc(targetOf(f)) || '–'}</td><td><small class="on-phone">${say('Result', 'ผลลัพธ์')}</small><b>${resultOf(f)}</b>${f.again ? `<small>${badgeOf([say('Failed the month before too', 'เดือนก่อนก็ไม่ผ่าน'), 'warn'])}</small>` : ''}</td><td>${esc(f.result.comment) || '–'}</td></tr>`;
  const HEAD = [[say('Team', 'ทีม')], ['KPI'], [say('Target', 'เป้าหมาย')], [say('Result', 'ผลลัพธ์')], [say('Comment', 'คำอธิบาย')]], first = d.failed.slice(0, 10), more = d.failed.slice(10);
  main.innerHTML = `<div class="head"><div><h1>${say('Company board', 'ภาพรวมบริษัท')}</h1><p class="sub">${say('Every team in one month', 'ภาพรวมของทุกทีมในหนึ่งเดือน')}</p></div></div>
    <div class="month-bar"><h2>${name}</h2>${d.over ? '' : badgeOf([d.started ? say('Still running', 'ยังไม่สิ้นเดือน') : say('Not started', 'ยังไม่เริ่ม'), 'info'])}${monthSteps(d)}</div>
    <div class="tiles">${tile('bi-speedometer2', 'Average score', 'คะแนนเฉลี่ย', c.average === null ? '–' : num(Math.round(c.average * 10) / 10), `${c.closed} closed teams · 100 = every KPI passed`)}
      ${tile('bi-check2-circle', 'Months closed', 'ปิดเดือนแล้ว', `${c.closed} / ${c.planned}`, d.over && c.closed < c.planned ? `${c.planned - c.closed} ${say('teams not closed yet', 'ทีมยังไม่ปิดเดือน')}` : say('teams', 'ทีม'), d.over && c.closed < c.planned)}
      ${tile('bi-x-circle', 'Failed KPIs', 'KPI ที่ไม่ผ่าน', d.failed.length, say(`of ${c.counted} KPIs with a result`, `จาก ${c.counted} KPI ที่มีผล`))}
      ${tile('bi-calendar-x', 'Without a list', 'ยังไม่มีรายการ', none.length, none.length ? say('teams without approved KPIs', 'ทีม') : say('every team has KPIs', 'ครบทุกทีม'), none.length > 0)}</div>
    ${d.follows ? '' : `<p class="notice"><i class="bi bi-info-circle"></i><span>${say('You see the results of a team here once its month is closed.', 'ผลของแต่ละทีมแสดงเมื่อปิดเดือนแล้ว')}</span></p>`}
    ${trendCard(d, points, { title: `${say('Average score,', 'คะแนนเฉลี่ยรายเดือน')} ${d.year}`, note: say('Average of the teams whose month is closed; every team counts the same.', 'เฉลี่ยจากทีมที่ปิดเดือนแล้ว ทุกทีมนับเท่ากัน') })}
    <h2 class="part">${say('KPIs that failed', 'KPI ที่ไม่ผ่าน')} <small>${d.failed.length}</small></h2>${d.failed.length ? `${table(HEAD, first.map(failRow))}${more.length ? `<details class="more"><summary>${say(`Show ${more.length} more`, `แสดงอีก ${more.length} รายการ`)}</summary>${table(HEAD, more.map(failRow))}</details>` : ''}` : `<p class="sub">${say('None', 'ไม่มี')}</p>`}
    <h2 class="part">${say('Teams', 'ทีม')} <small>${planned.length}</small></h2>${legend}${planned.length ? table([[say('Team', 'ทีม')], [say('Status', 'สถานะ')], [say('Score', 'คะแนน')], [say('KPIs at each level', 'จำนวน KPI แต่ละระดับ')]], groups) : `<p class="sub">${say('No team has approved KPIs for this month.', 'ยังไม่มีทีมที่มี KPI อนุมัติแล้วในเดือนนี้')}</p>`}
    ${none.length ? `<p class="sub note-below">${say('Without an approved list', 'ยังไม่มีรายการที่อนุมัติ')}: ${none.map((u) => `<a href="#lists/${u.id}/${d.year}">${esc(say(u.nameEn, u.nameTh))}</a>`).join(', ')}</p>` : ''}`;
  main.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { location.hash = `board/all/${b.dataset.to.replace('-', '/')}`; }; }); bindCharts(main, d, points);
}
