// Results: every team in one month, and the figures of one team, which its management enters and its approver group confirms.
import { LOCALE, MONTHS, say } from './lang.js';
import { named, api, badgeOf, buttons, dialog, empty, esc, field, onSubmit, ownTeam, table, toast, values } from './lib.js';
import { typeBadge } from './library.js';
import { num, targetOf } from './lists.js';

export const LEVELS = { FAIL: [say('Fail', 'ไม่ผ่าน'), 'level fail'], PARTIAL: [say('Partially pass', 'ผ่านบางส่วน'), 'level partial'], PASS: [say('Pass', 'ผ่าน'), 'level pass'], BEYOND: [say('Beyond expectation', 'เกินคาด'), 'level beyond'] };
const STATUS = { OPEN: [say('Open for figures', 'เปิดให้กรอกผล'), ''], SUBMITTED: [say('Waiting to be confirmed', 'รอยืนยัน'), 'info'], CLOSED: [say('Closed', 'ปิดเดือนแล้ว'), 'ok'] };
const WHAT = { result: say('result', 'ผลลัพธ์'), comment: say('comment, required below Pass', 'คำอธิบาย (จำเป็นเมื่อต่ำกว่าผ่าน)') };
const when = (v) => new Date(v.replace(' ', 'T')).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const link = (v) => (/^https?:\/\//i.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(v));
/** 92 % · or, for a report, delivered or not. */
export const resultOf = (i, r = i.result) => (!r ? '' : i.targetType === 'REPORT' ? `${r.delivered ? say('Delivered', 'ส่งแล้ว') : say('Late or missing', 'ล่าช้าหรือไม่ส่ง')}${r.value === null ? '' : ` (${num(r.value)}${i.unit ? ` ${esc(i.unit)}` : ''})`}` : `${num(r.value)}${i.unit ? ` ${esc(i.unit)}` : ''}`);
export const levelBadge = (i) => (!i.due ? `<span class="sub">${say('Not due this month', 'ยังไม่ถึงกำหนด')}</span>` : i.score ? badgeOf(LEVELS[i.score.level]) : `<span class="sub">${say('No result yet', 'ยังไม่มีผล')}</span>`);
/** Score with the number of KPIs at each level, so a good score can't hide a failed KPI. */
export const scoreText = (r) => `<b>${r.score === null ? '–' : num(r.score)}</b> <small>${r.status === 'CLOSED' ? say('score', 'คะแนน') : say('score so far', 'คะแนนถึงตอนนี้')} · ${r.entered}/${r.due} KPI</small>${Object.entries(LEVELS).filter(([l]) => r.levels[l]).map(([l, [text, kind]]) => ` <span class="badge ${kind}" title="${text}">${r.levels[l]} ${text}</span>`).join('')}`;
export const monthSteps = (d) => { const step = (to, icon, text) => `<button class="btn" data-to="${to ? `${to.year}-${to.month}` : ''}" aria-label="${text}" ${to ? '' : 'disabled'}><i class="bi ${icon}"></i></button>`; return `<span class="names">${step(d.before, 'bi-chevron-left', say('Month before', 'เดือนก่อน'))}${step(d.after, 'bi-chevron-right', say('Month after', 'เดือนถัดไป'))}</span>`; };

export async function resultsPage(main, me, unit, year, month) {
  if (/^\d+$/.test(unit ?? '')) return monthPage(main, me, unit, year, month);
  const asked = /^\d+$/.test(year ?? '') && /^\d+$/.test(month ?? ''), d = await api(`/results${asked ? `?year=${year}&month=${month}` : ''}`); if (!unit && ownTeam(me) && d.units.some((u) => u.id === ownTeam(me) && u.planned)) return monthPage(main, me, ownTeam(me), d.year, d.month);
  const mine = d.units.filter((u) => u.mine), rest = d.units.filter((u) => !u.mine);
  const row = (u) => `<tr><td><a href="#results/${u.id}/${d.year}/${d.month}"><b>${esc(say(u.nameEn, u.nameTh))}</b></a></td><td>${u.month ? badgeOf(STATUS[u.month.status]) : u.planned ? `<span class="sub">${say('Not closed yet', 'ยังไม่ปิดเดือน')}</span>` : `<span class="sub">${say('No approved list', 'ยังไม่มีรายการที่อนุมัติ')}</span>`}</td><td>${u.month ? scoreText(u.month) : '–'}</td><td>${u.approverEn ? `${esc(say(u.approverEn, u.approverTh))}` : '–'}</td></tr>`;
  const part = (en, th, list) => (list.length ? `<h2 class="part">${say(en, th)} <small>${list.length}</small></h2>${table([[say('Team', 'ทีม')], [say('Status', 'สถานะ')], [say('Score', 'คะแนน')], [say('Confirmed by', 'ผู้ยืนยัน')]], list.map(row))}` : '');
  main.innerHTML = `<div class="head"><div><h1>${say('Results', 'ผลลัพธ์')}</h1><p class="sub">${say('What each team reached against its targets', 'ผลลัพธ์ของแต่ละทีมเทียบกับเป้าหมาย')}</p></div></div>
    <div class="month-bar"><h2>${MONTHS[d.month - 1]} ${d.year}</h2>${monthSteps(d)}</div>
    <p class="sub">${say('100 = every KPI passed. Fail 0, Partially pass 50, Pass 100, Beyond expectation 120, weighed by the KPI’s weight.', '100 = ผ่านทุก KPI')}</p>
    ${part('Teams you follow', 'ทีมที่คุณติดตาม', mine)}${part(mine.length ? 'Other teams' : 'All teams', mine.length ? 'ทีมอื่น' : 'ทุกทีม', rest)}`;
  main.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { location.hash = `results/all/${b.dataset.to.replace('-', '/')}`; }; });
}

async function monthPage(main, me, unit, year, month) {
  const path = `/results/${unit}/${year}/${month}`, d = await api(path), r = d.results, reload = () => monthPage(main, me, unit, year, month), send = async (url, method, body, el) => { await api(`${path}${url}`, { method, body: { ...body, version: r.version } }); el?.close(); await reload(); };
  const name = `${MONTHS[d.month - 1]} ${d.year}`, head = `<div class="month-bar"><a href="#results/all/${d.year}/${d.month}">${say('← All teams', '← ทุกทีม')}</a>${monthSteps(d)}</div><div class="head"><div><h1>${esc(say(d.unit.nameEn, d.unit.nameTh))}, ${name}</h1>${r ? `<div class="names">${badgeOf(STATUS[r.status])}${d.unit.approverEn ? badgeOf([`${say('Confirmed by', 'ยืนยันโดย')} ${esc(say(d.unit.approverEn, d.unit.approverTh))}`, '']) : ''}</div>` : ''}</div>`;
  const bindSteps = () => main.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { location.hash = `results/${unit}/${b.dataset.to.replace('-', '/')}`; }; });
  if (!r) { main.innerHTML = `${head}</div>${d.planned ? empty('bi-hourglass-split', say('This month isn’t closed yet', 'เดือนนี้ยังไม่ปิด ผลจะแสดงเมื่อยืนยันแล้ว')) : empty('bi-calendar3', say('No approved KPI list for this month', 'เดือนนี้ยังไม่มีรายการ KPI ที่อนุมัติแล้ว'))}<p><a href="#lists/${unit}/${d.year}/m${d.month}">${say('Open the KPI plan', 'เปิดแผน KPI')}</a></p>`; bindSteps(); return; }
  const c = d.can, bySort = [...r.items].sort((a, b) => b.type.localeCompare(a.type));
  const row = (i) => `<tr><td>${typeBadge(i.type)}</td><td><a href="#library/${i.libraryId}">${named(i)}</a></td><td><small class="on-phone">${say('Target', 'เป้าหมาย')}</small>${esc(targetOf(i)) || '–'}</td><td><small class="on-phone">${say('Weight', 'น้ำหนัก')}</small>${num(i.weight)}</td>
    <td>${i.result ? `<b>${resultOf(i)}</b>${i.score?.achievement == null ? '' : ` <small>${num(i.score.achievement)}${say('% of target', 'ของเป้าหมาย')}</small>`}` : ''} ${levelBadge(i)}${i.result?.comment ? `<small>${esc(i.result.comment)}</small>` : ''}${i.result?.evidence ? `<small><i class="bi bi-paperclip"></i> ${link(i.result.evidence)}</small>` : ''}
      ${i.history.length ? `<details><summary>${i.history.length === 1 ? `${esc(i.result.enteredBy)}, ${when(i.result.enteredAt)}` : say(`${i.history.length} updates`, `ปรับปรุง ${i.history.length} ครั้ง`)}</summary><ul class="plain">${i.history.map((h) => `<li>${when(h.enteredAt)} · ${esc(h.enteredBy)}: <b>${resultOf(i, h)}</b>${h.comment ? ` ${esc(h.comment)}` : ''}</li>`).join('')}</ul></details>` : ''}</td>
    ${c.log ? `<td><button class="btn" data-log="${i.libraryId}"><i class="bi bi-pencil"></i>${i.result ? say('Update', 'แก้ไข') : say('Enter', 'กรอกผล')}</button></td>` : ''}</tr>`;
  const missing = Map.groupBy(d.missing, (m) => m.what), notes = [
    !d.started ? say('This month hasn’t started. Figures can be entered from its first day.', 'เดือนนี้ยังไม่เริ่ม กรอกผลได้ตั้งแต่วันแรกของเดือน') : '',
    r.comment && r.status === 'OPEN' ? `${say('Sent back by', 'ส่งกลับโดย')} ${esc(r.decidedName)}: ${esc(r.comment)}` : '',
    c.log && missing.size ? `${say('Still needed', 'ยังต้องมี')}: ${[...missing].map(([w, l]) => `${WHAT[w]} (${l.length})`).join('; ')}` : '',
    c.log && !missing.size && !d.over ? say('Everything is entered. Submit after the month has ended; figures can still be updated.', 'กรอกครบแล้ว ส่งได้เมื่อสิ้นเดือน ระหว่างนี้ยังแก้ไขได้') : '',
    r.status === 'SUBMITTED' ? `${say('Submitted by', 'ส่งโดย')} ${esc(r.submittedName)}, ${when(r.submittedAt)}.${c.own ? ` ${say('Someone else has to confirm it.', 'ผู้อื่นต้องเป็นผู้ยืนยัน')}` : ''}` : '',
    r.status === 'CLOSED' ? `${say('Confirmed by', 'ยืนยันโดย')} ${esc(r.decidedName)}, ${when(r.decidedAt)}` : '',
    r.status === 'OPEN' && d.started && !c.log ? say('The team’s management enters the figures.', 'ผู้ดูแลทีมเป็นผู้กรอกผล') : ''].filter(Boolean);
  main.innerHTML = `${head}<div class="names">${c.takeBack ? `<button class="btn" data-step="take-back">${say('Take back', 'ดึงกลับ')}</button>` : ''}${c.decide ? `<button class="btn" data-step="return">${say('Return', 'ส่งกลับ')}</button><button class="btn primary" data-step="confirm"><i class="bi bi-check-lg"></i>${say('Confirm and close', 'ยืนยันและปิดเดือน')}</button>` : ''}${c.reopen ? `<button class="btn" data-step="reopen">${say('Open again', 'เปิดเดือนอีกครั้ง')}</button>` : ''}${c.log ? `<button class="btn primary" data-step="submit" ${c.submit ? '' : 'disabled'}><i class="bi bi-send"></i>${say('Submit results', 'ส่งผล')}</button>` : ''}</div></div>
    ${notes.map((n) => `<p class="notice"><i class="bi bi-info-circle"></i><span>${n}</span></p>`).join('')}
    <section class="card score-card"><h2>${r.status === 'CLOSED' ? say('Score of the month', 'คะแนนของเดือน') : say('So far', 'ถึงตอนนี้')}</h2><p class="score">${scoreText(r)}</p></section>
    <div class="results">${table([[say('Type', 'ประเภท')], ['KPI'], [say('Target', 'เป้าหมาย')], [say('Weight', 'น้ำหนัก')], [say('Result', 'ผลลัพธ์')], ...(c.log ? [['']] : [])], bySort.map(row))}</div>`;
  bindSteps();
  main.querySelectorAll('[data-log]').forEach((b) => { b.onclick = () => {
    const i = r.items.find((x) => x.libraryId === Number(b.dataset.log)), v = i.result ?? {}, report = i.targetType === 'REPORT', unitText = i.unit ? ` (${esc(i.unit)})` : '', next = bySort.find((x) => x.due && !x.result && x !== i);
    const el = dialog(`<h2>${named(i)}</h2><p class="sub">${say('Target', 'เป้าหมาย')}: <b>${esc(targetOf(i))}</b>${i.formulaEn || i.formulaTh ? `<br>${say('How it is measured', 'วิธีวัด')}: ${esc(say(i.formulaEn, i.formulaTh))}` : ''}</p><form class="form">
      ${report ? `<label>${say('Report', 'รายงาน')}<select name="delivered"><option value=""></option><option value="yes" ${v.delivered === true ? 'selected' : ''}>${say('Delivered on time', 'ส่งตามกำหนด')}</option><option value="no" ${v.delivered === false ? 'selected' : ''}>${say('Late or missing', 'ล่าช้าหรือไม่ส่ง')}</option></select></label>${field(`${say('Baseline figure, optional', 'ค่าฐาน (ไม่บังคับ)')}${unitText}`, 'value', v.value, 'inputmode="decimal"')}` : field(`${say('Result', 'ผลลัพธ์')}${unitText}`, 'value', v.value, 'inputmode="decimal"')}
      ${field(report ? say('Document number or link', 'เลขที่เอกสารหรือลิงก์') : say('Evidence: document number or link', 'หลักฐาน'), 'evidence', v.evidence, 'maxlength="500"')}
      <label class="wide">${say('Comment, required below Pass', 'คำอธิบาย (จำเป็นเมื่อต่ำกว่าผ่าน)')}<textarea name="comment" rows="3" maxlength="1000">${esc(v.comment)}</textarea></label>${next ? buttons('', say('Save', 'บันทึก')).replace('class="btn primary" type="submit"', 'class="btn" type="submit"').replace('</div>', `<button class="btn primary" type="submit" data-next>${say('Save and next', 'บันทึกและไปต่อ')}<i class="bi bi-arrow-right"></i></button></div>`) : buttons()}</form>`);
    let goOn = false; el.querySelector('[data-next]')?.addEventListener('click', () => { goOn = true; });
    onSubmit(el.querySelector('form'), async (f) => { try { await send(`/kpis/${i.libraryId}`, 'PUT', values(f), el); } catch (e) { goOn = false; throw e; } toast(say('Saved', 'บันทึกแล้ว')); if (goOn) main.querySelector(`[data-log="${next.libraryId}"]`)?.click(); });
  }; });
  const ASK = { return: [say('Return to the team', 'ส่งกลับให้ทีม'), say('What should change', 'สิ่งที่ต้องแก้ไข')], reopen: [say('Open the month again', 'เปิดเดือนอีกครั้ง'), say('Reason', 'เหตุผล')] };
  main.querySelectorAll('[data-step]').forEach((b) => { b.onclick = async () => {
    const step = b.dataset.step; if (ASK[step]) { const el = dialog(`<h2>${ASK[step][0]}</h2><form class="form"><label class="wide">${ASK[step][1]}<textarea name="comment" rows="3" maxlength="500" required></textarea></label>${buttons('', say('OK', 'ตกลง'))}</form>`); onSubmit(el.querySelector('form'), async (f) => { await send(`/${step}`, 'POST', values(f), el); }); return; }
    b.disabled = true; try { await send(`/${step}`, 'POST', {}); toast(say('Done', 'เรียบร้อย')); } catch (e) { toast(e.message); b.disabled = false; }
  }; });
}
