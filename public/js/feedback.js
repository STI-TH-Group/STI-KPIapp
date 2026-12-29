// The Feedback button on every page, and the administrator's list.
import { say } from './lang.js';
import { api, badgeOf, buttons, day, dialog, empty, esc, onSubmit, pagedList, selectOf, table, toast, values } from './lib.js';

const KINDS = { PROBLEM: [say('Something doesn’t work', 'ใช้งานไม่ได้'), 'warn'], DATA: [say('Data is wrong or missing', 'ข้อมูลผิดหรือขาด'), 'info'], IDEA: [say('Idea or request', 'ข้อเสนอแนะ'), 'ok'] };

export function feedbackDialog(title) {
  const page = location.hash;
  const el = dialog(`<h2>${say('Feedback', 'ความคิดเห็น')}</h2><p class="sub">${say('About this page:', 'เกี่ยวกับหน้านี้:')} <b>${esc(title)}</b></p><br><form class="form">${selectOf(say('What is it about', 'ประเภท'), 'kind', KINDS, 'PROBLEM')}
    <label>${say('Your comment, in Thai or English', 'ความคิดเห็น ภาษาไทยหรืออังกฤษ')}<textarea name="message" rows="5" maxlength="4000" required></textarea></label>${buttons('', say('Send', 'ส่ง'))}</form>`);
  el.querySelector('textarea').focus();
  onSubmit(el.querySelector('form'), async (f) => { await api('/feedback', { method: 'POST', body: { ...values(f), page } }); el.close(); toast(say('Thank you, it was sent', 'ขอบคุณ ส่งเรียบร้อยแล้ว')); });
}

let state = 'open';
export async function feedbackPage(main) {
  main.innerHTML = `<div class="head"><div><h1>${say('Feedback', 'ความคิดเห็น')}</h1><p class="sub">${say('What people say about the app', 'ความคิดเห็นจากผู้ใช้')}</p></div></div>
    <div class="tools"><div class="filters" role="group" aria-label="${say('Filter', 'ตัวกรอง')}">${[['open', say('Open', 'ยังไม่ดำเนินการ')], ['done', say('Done', 'เสร็จแล้ว')], ['', say('All', 'ทั้งหมด')]].map(([v, t]) => `<button class="filter" data-state="${v}">${t}</button>`).join('')}</div></div><div id="list"></div>`;
  let at = 1;
  const list = main.querySelector('#list'), mark = () => main.querySelectorAll('[data-state]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.state === state)));
  const show = pagedList(list, { unit: say('comments', 'ความคิดเห็น'), fetchPage: (page) => api(`/feedback?state=${state}&page=${page}`), empty: () => empty('bi-chat-square-text', say('Nothing here', 'ไม่มีความคิดเห็น')),
    draw: (rows) => table([[say('Comment', 'ความคิดเห็น')], [say('About', 'ประเภท')], [say('From', 'จาก')], [say('Page', 'หน้า')], ['']], rows.map((f) => `<tr><td class="pre">${esc(f.message)}</td><td>${badgeOf(KINDS[f.kind])}</td><td data-label="From">${esc(f.userName)}<small>${day(f.createdAt)} ${f.createdAt.slice(11, 16)} · v${esc(f.version)}</small></td><td data-label="Page">${f.page ? `<a href="${esc(f.page)}">${esc(f.page)}</a>` : '–'}</td><td><button class="btn" data-done="${f.id}" data-to="${f.doneAt ? '' : 1}">${f.doneAt ? say('Open again', 'เปิดใหม่') : `<i class="bi bi-check-lg"></i>${say('Done', 'เสร็จ')}`}</button></td></tr>`)),
    ready: (_rows, page) => { at = page; list.querySelectorAll('[data-done]').forEach((b) => { b.onclick = async () => { try { await api(`/feedback/${b.dataset.done}`, { method: 'PUT', body: { done: b.dataset.to === '1' } }); await show(at); } catch (e) { toast(e.message); } }; }); } });
  main.querySelectorAll('[data-state]').forEach((b) => { b.onclick = () => { state = b.dataset.state; mark(); show(); }; });
  mark(); await show();
}
