// Results: every team in one month, and the figures of one team, which its management enters and its approver group confirms.
import { api, badgeOf, buttons, dialog, empty, esc, field, onSubmit, table, toast, values } from './lib.js';
import { typeBadge } from './library.js';
import { EN, TH, num, targetOf } from './lists.js';

export const LEVELS = { FAIL: ['Fail · ไม่ผ่าน', 'level fail'], PARTIAL: ['Partially pass · ผ่านบางส่วน', 'level partial'], PASS: ['Pass · ผ่าน', 'level pass'], BEYOND: ['Beyond expectation · เกินคาด', 'level beyond'] };
const STATUS = { OPEN: ['Open for figures · เปิดให้กรอกผล', ''], SUBMITTED: ['Waiting to be confirmed · รอยืนยัน', 'info'], CLOSED: ['Closed · ปิดเดือนแล้ว', 'ok'] };
const WHAT = { result: 'result · ผลลัพธ์', comment: 'comment, required below Pass · คำอธิบาย (จำเป็นเมื่อต่ำกว่าผ่าน)' };
const when = (v) => new Date(v.replace(' ', 'T')).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const link = (v) => (/^https?:\/\//i.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(v));
/** 92 % · or, for a report, delivered or not. */
export const resultOf = (i, r = i.result) => (!r ? '' : i.targetType === 'REPORT' ? `${r.delivered ? 'Delivered · ส่งแล้ว' : 'Late or missing · ล่าช้าหรือไม่ส่ง'}${r.value === null ? '' : ` (${num(r.value)}${i.unit ? ` ${esc(i.unit)}` : ''})`}` : `${num(r.value)}${i.unit ? ` ${esc(i.unit)}` : ''}`);
export const levelBadge = (i) => (!i.due ? '<span class="sub">Not due this month · ยังไม่ถึงกำหนด</span>' : i.score ? badgeOf(LEVELS[i.score.level]) : '<span class="sub">No result yet · ยังไม่มีผล</span>');
/** Score with the number of KPIs at each level, so a good score can't hide a failed KPI. */
export const scoreText = (r) => `<b>${r.score === null ? '–' : num(r.score)}</b> <small>${r.status === 'CLOSED' ? 'score · คะแนน' : 'score so far · คะแนนถึงตอนนี้'} · ${r.entered}/${r.due} KPIs</small>${Object.entries(LEVELS).filter(([l]) => r.levels[l]).map(([l, [text, kind]]) => ` <span class="badge ${kind}" title="${text}">${r.levels[l]} ${text.split(' · ')[0]}</span>`).join('')}`;
export const monthSteps = (d) => { const step = (to, icon, text) => `<button class="btn" data-to="${to ? `${to.year}-${to.month}` : ''}" aria-label="${text}" ${to ? '' : 'disabled'}><i class="bi ${icon}"></i></button>`; return `<span class="names">${step(d.before, 'bi-chevron-left', 'Month before · เดือนก่อน')}${step(d.after, 'bi-chevron-right', 'Month after · เดือนถัดไป')}</span>`; };

export async function resultsPage(main, me, unit, year, month) {
  if (/^\d+$/.test(unit ?? '')) return monthPage(main, me, unit, year, month);
  const asked = /^\d+$/.test(year ?? '') && /^\d+$/.test(month ?? ''), d = await api(`/results${asked ? `?year=${year}&month=${month}` : ''}`), mine = d.units.filter((u) => u.mine), rest = d.units.filter((u) => !u.mine);
  const row = (u) => `<tr><td><a href="#results/${u.id}/${d.year}/${d.month}"><b>${esc(u.nameEn)}</b></a><small>${esc(u.nameTh)}</small></td><td>${u.month ? badgeOf(STATUS[u.month.status]) : u.planned ? '<span class="sub">Not closed yet · ยังไม่ปิดเดือน</span>' : '<span class="sub">No approved list · ยังไม่มีรายการที่อนุมัติ</span>'}</td><td>${u.month ? scoreText(u.month) : '–'}</td><td>${u.approverEn ? `${esc(u.approverEn)}<small>${esc(u.approverTh)}</small>` : '–'}</td></tr>`;
  const part = (en, th, list) => (list.length ? `<h2 class="part">${en} · <span class="th">${th}</span> <small>${list.length}</small></h2>${table([['Team · ทีม'], ['Status · สถานะ'], ['Score · คะแนน'], ['Confirmed by · ผู้ยืนยัน']], list.map(row))}` : '');
  main.innerHTML = `<div class="head"><div><h1>Results</h1><p class="sub">What each team reached against its targets · <span class="th">ผลลัพธ์ของแต่ละทีมเทียบกับเป้าหมาย</span></p></div></div>
    <div class="month-bar"><h2>${EN[d.month - 1]} ${d.year} · <span class="th">${TH[d.month - 1]}</span></h2>${monthSteps(d)}</div>
    <p class="sub">100 = every KPI passed. Fail 0, Partially pass 50, Pass 100, Beyond expectation 120, weighed by the KPI’s weight. · <span class="th">100 = ผ่านทุก KPI</span></p>
    ${part('Teams you follow', 'ทีมที่คุณติดตาม', mine)}${part(mine.length ? 'Other teams' : 'All teams', mine.length ? 'ทีมอื่น' : 'ทุกทีม', rest)}`;
  main.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { location.hash = `results/all/${b.dataset.to.replace('-', '/')}`; }; });
}

async function monthPage(main, me, unit, year, month) {
  const path = `/results/${unit}/${year}/${month}`, d = await api(path), r = d.results, reload = () => monthPage(main, me, unit, year, month), send = async (url, method, body, el) => { await api(`${path}${url}`, { method, body: { ...body, version: r.version } }); el?.close(); await reload(); };
  const name = `${EN[d.month - 1]} ${d.year}`, head = `<p><a href="#results/all/${d.year}/${d.month}">← Results · ผลลัพธ์</a></p><div class="head"><div><h1>${esc(d.unit.nameEn)}, ${name}</h1><p class="sub th">${esc(d.unit.nameTh)} · ${TH[d.month - 1]}</p>${r ? `<div class="names">${badgeOf(STATUS[r.status])}${d.unit.approverEn ? badgeOf([`Confirmed by · ยืนยันโดย ${esc(d.unit.approverEn)}`, '']) : ''}</div>` : ''}</div>`;
  if (!r) { main.innerHTML = `${head}</div>${d.planned ? empty('bi-hourglass-split', 'This month isn’t closed yet', 'เดือนนี้ยังไม่ปิด ผลจะแสดงเมื่อยืนยันแล้ว') : empty('bi-calendar3', 'No approved KPI list for this month', 'เดือนนี้ยังไม่มีรายการ KPI ที่อนุมัติแล้ว')}<p><a href="#lists/${unit}/${d.year}/m${d.month}">Open the monthly KPIs · เปิด KPI รายเดือน</a></p>`; return; }
  const c = d.can, bySort = [...r.items].sort((a, b) => b.type.localeCompare(a.type));
  const row = (i) => `<tr><td>${typeBadge(i.type)}</td><td><a href="#library/${i.libraryId}"><b>${esc(i.code)}</b> ${esc(i.nameEn)}</a><small>${esc(i.nameTh)}</small></td><td><small class="on-phone">Target · เป้าหมาย</small>${esc(targetOf(i)) || '–'}</td><td><small class="on-phone">Weight · น้ำหนัก</small>${num(i.weight)}</td>
    <td>${i.result ? `<b>${resultOf(i)}</b>${i.score?.achievement == null ? '' : ` <small>${num(i.score.achievement)}% of target · ของเป้าหมาย</small>`}` : ''} ${levelBadge(i)}${i.result?.comment ? `<small>${esc(i.result.comment)}</small>` : ''}${i.result?.evidence ? `<small><i class="bi bi-paperclip"></i> ${link(i.result.evidence)}</small>` : ''}
      ${i.history.length ? `<details><summary>${i.history.length === 1 ? `${esc(i.result.enteredBy)}, ${when(i.result.enteredAt)}` : `${i.history.length} updates · ปรับปรุง ${i.history.length} ครั้ง`}</summary><ul class="plain">${i.history.map((h) => `<li>${when(h.enteredAt)} · ${esc(h.enteredBy)}: <b>${resultOf(i, h)}</b>${h.comment ? ` ${esc(h.comment)}` : ''}</li>`).join('')}</ul></details>` : ''}</td>
    ${c.log ? `<td><button class="btn" data-log="${i.libraryId}"><i class="bi bi-pencil"></i>${i.result ? 'Update · แก้ไข' : 'Enter · กรอกผล'}</button></td>` : ''}</tr>`;
  const missing = Map.groupBy(d.missing, (m) => m.what), notes = [
    !d.started ? 'This month hasn’t started. Figures can be entered from its first day. · <span class="th">เดือนนี้ยังไม่เริ่ม กรอกผลได้ตั้งแต่วันแรกของเดือน</span>' : '',
    r.comment && r.status === 'OPEN' ? `Sent back by ${esc(r.decidedName)}: ${esc(r.comment)} · <span class="th">ส่งกลับเพื่อแก้ไข</span>` : '',
    c.log && missing.size ? `Still needed · ยังต้องมี: ${[...missing].map(([w, l]) => `${WHAT[w]} (${l.map((x) => esc(x.code)).join(', ')})`).join('; ')}` : '',
    c.log && !missing.size && !d.over ? 'Everything is entered. Submit after the month has ended; figures can still be updated. · <span class="th">กรอกครบแล้ว ส่งได้เมื่อสิ้นเดือน ระหว่างนี้ยังแก้ไขได้</span>' : '',
    r.status === 'SUBMITTED' ? `Submitted by ${esc(r.submittedName)}, ${when(r.submittedAt)}.${c.own ? ' Someone else has to confirm it. · <span class="th">ผู้อื่นต้องเป็นผู้ยืนยัน</span>' : ''}` : '',
    r.status === 'CLOSED' ? `Confirmed by ${esc(r.decidedName)}, ${when(r.decidedAt)}. · <span class="th">ยืนยันแล้ว</span>` : '',
    r.status === 'OPEN' && d.started && !c.log ? 'The team’s management enters the figures. · <span class="th">ผู้ดูแลทีมเป็นผู้กรอกผล</span>' : ''].filter(Boolean);
  main.innerHTML = `${head}<div class="names">${c.takeBack ? '<button class="btn" data-step="take-back">Take back · ดึงกลับ</button>' : ''}${c.decide ? '<button class="btn" data-step="return">Return · ส่งกลับ</button><button class="btn primary" data-step="confirm"><i class="bi bi-check-lg"></i>Confirm and close · ยืนยันและปิดเดือน</button>' : ''}${c.reopen ? '<button class="btn" data-step="reopen">Open again · เปิดเดือนอีกครั้ง</button>' : ''}${c.log ? `<button class="btn primary" data-step="submit" ${c.submit ? '' : 'disabled'}><i class="bi bi-send"></i>Submit results · ส่งผล</button>` : ''}</div></div>
    ${notes.map((n) => `<p class="notice"><i class="bi bi-info-circle"></i><span>${n}</span></p>`).join('')}
    <section class="card score-card"><h2>${r.status === 'CLOSED' ? 'Score of the month · คะแนนของเดือน' : 'So far · ถึงตอนนี้'}</h2><p class="score">${scoreText(r)}</p></section>
    <div class="results">${table([['Type · ประเภท'], ['KPI'], ['Target · เป้าหมาย'], ['Weight · น้ำหนัก'], ['Result · ผลลัพธ์'], ...(c.log ? [['']] : [])], bySort.map(row))}</div>`;
  main.querySelectorAll('[data-log]').forEach((b) => { b.onclick = () => {
    const i = r.items.find((x) => x.libraryId === Number(b.dataset.log)), v = i.result ?? {}, report = i.targetType === 'REPORT', unitText = i.unit ? ` (${esc(i.unit)})` : '';
    const el = dialog(`<h2>${esc(i.code)} ${esc(i.nameEn)}<br><small>${esc(i.nameTh)}</small></h2><p class="sub">Target · เป้าหมาย: <b>${esc(targetOf(i))}</b>${i.formulaEn || i.formulaTh ? `<br>How it is measured · วิธีวัด: ${esc(i.formulaEn ?? i.formulaTh)}` : ''}</p><form class="form">
      ${report ? `<label>Report · รายงาน<select name="delivered"><option value=""></option><option value="yes" ${v.delivered === true ? 'selected' : ''}>Delivered on time · ส่งตามกำหนด</option><option value="no" ${v.delivered === false ? 'selected' : ''}>Late or missing · ล่าช้าหรือไม่ส่ง</option></select></label>${field(`Baseline figure, optional · ค่าฐาน (ไม่บังคับ)${unitText}`, 'value', v.value, 'inputmode="decimal"')}` : field(`Result · ผลลัพธ์${unitText}`, 'value', v.value, 'inputmode="decimal"')}
      ${field(report ? 'Document number or link · เลขที่เอกสารหรือลิงก์' : 'Evidence: document number or link · หลักฐาน', 'evidence', v.evidence, 'maxlength="500"')}
      <label class="wide">Comment, required below Pass · คำอธิบาย (จำเป็นเมื่อต่ำกว่าผ่าน)<textarea name="comment" rows="3" maxlength="1000">${esc(v.comment)}</textarea></label>${buttons()}</form>`);
    onSubmit(el.querySelector('form'), async (f) => { await send(`/kpis/${i.libraryId}`, 'PUT', values(f), el); toast('Saved · บันทึกแล้ว'); });
  }; });
  const ASK = { return: ['Return to the team · ส่งกลับให้ทีม', 'What should change · สิ่งที่ต้องแก้ไข'], reopen: ['Open the month again · เปิดเดือนอีกครั้ง', 'Reason · เหตุผล'] };
  main.querySelectorAll('[data-step]').forEach((b) => { b.onclick = async () => {
    const step = b.dataset.step; if (ASK[step]) { const el = dialog(`<h2>${ASK[step][0]}</h2><form class="form"><label class="wide">${ASK[step][1]}<textarea name="comment" rows="3" maxlength="500" required></textarea></label>${buttons('', 'OK · ตกลง')}</form>`); onSubmit(el.querySelector('form'), async (f) => { await send(`/${step}`, 'POST', values(f), el); }); return; }
    b.disabled = true; try { await send(`/${step}`, 'POST', {}); toast('Done · เรียบร้อย'); } catch (e) { toast(e.message); b.disabled = false; }
  }; });
}
