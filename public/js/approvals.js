// New versions of KPIs, strategies and JDs: what waits for Management, what is still a draft, and the buttons on each record.
import { api, badgeOf, dialog, buttons, day, empty, esc, onSubmit, toast, values } from './lib.js';

const MISSING = { role: 'Role · บทบาท', items: 'R1–R4', duties: 'Work points · งาน', suggested: 'Suggested work points to confirm or remove · งานที่เสนอไว้ ต้องยืนยันหรือลบ' };
export const missingName = (key, names = {}) => names[key] ?? MISSING[key] ?? key;
const urlOf = (r, revision) => (r.kind === 'list' ? `#lists/${r.unitId}/${r.year}` : `#${r.kind}/${r.id}${revision ? '/revision' : ''}`);
const send = (action, items, comment) => api(`/revisions/${action}`, { method: 'POST', body: { items: items.map(({ kind, id, version }) => ({ kind, id, version })), comment } });

const STEPS = {
  submit: ['Submit for approval · ส่งอนุมัติ', 'The version in use stays live until this one is approved. · ฉบับปัจจุบันยังใช้อยู่จนกว่าฉบับนี้จะได้รับอนุมัติ', 'What changed and why · แก้ไขอะไร เพราะอะไร', 'Submit · ส่ง'],
  approve: ['Approve · อนุมัติ', 'It gets the next version number and goes live now. · จะได้เลขฉบับถัดไปและมีผลใช้งานทันที', 'Comment, optional · ความเห็น (ไม่บังคับ)', 'Approve · อนุมัติ'],
  return: ['Return · ส่งกลับ', 'It becomes a draft again, for the team to change. · กลับเป็นร่างให้ทีมแก้ไข', 'What should change · สิ่งที่ต้องแก้ไข', 'Return · ส่งกลับ'],
  discard: ['Discard this new version · ยกเลิกฉบับแก้ไข', 'The changes are lost. The approved version stays as it is. · สิ่งที่แก้ไว้จะหายไป ฉบับที่อนุมัติแล้วยังเหมือนเดิม', null, 'Discard · ยกเลิกฉบับแก้ไข'],
};
function step(action, items, done) {
  const [title, text, label, yes] = STEPS[action], needed = action === 'return' || (action === 'submit' && items.some((i) => i.isRevision));
  const el = dialog(`<h2>${title}${items.length > 1 ? `<br><small>${items.length} items · รายการ</small>` : ''}</h2><p class="sub">${text}</p><form class="form">${label ? `<label>${label}${action === 'submit' && !needed ? ', optional · (ไม่บังคับ)' : ''}<textarea name="comment" rows="3" maxlength="2000" ${needed ? 'required' : ''}></textarea></label>` : ''}${buttons('', yes)}</form>`);
  onSubmit(el.querySelector('form'), async (f) => { await send(action, items, values(f).comment); el.close(); toast({ submit: 'Submitted · ส่งอนุมัติแล้ว', approve: 'Approved, now live · อนุมัติแล้ว มีผลใช้งาน', return: 'Returned · ส่งกลับแล้ว', discard: 'Discarded · ยกเลิกแล้ว' }[action]); await done(action); });
}
const at = (v) => (v ? day(v) : '');

/** Buttons and notes of one record. x: its answer from the server; ready: nothing is missing. */
export function versionBar(x, kind, id, ready, { base = `#${kind}/${id}`, live = base, open = `${base}/revision`, byEn = 'Management', byTh = 'ผู้บริหาร' } = {}) {
  const r = x.revision; if (!r) return { actions: '', notes: '', history: '', bind() {} };
  const button = (key, icon, text, more = '', off = false) => `<button class="btn ${more}" data-step="${key}" ${off ? 'disabled title="Something is still missing · ยังไม่ครบ"' : ''}><i class="bi ${icon}"></i>${text}</button>`;
  const actions = [r.can.revise && button('revise', 'bi-pencil', 'Revise · แก้ไขเป็นฉบับใหม่', 'primary'), r.can.discard && button('discard', 'bi-x-lg', 'Discard · ยกเลิก'), r.can.submit && button('submit', 'bi-send', 'Submit · ส่งอนุมัติ', '', !ready), r.can.takeBack && button('take-back', 'bi-arrow-counterclockwise', 'Take back · ดึงกลับ'), r.can.decide && button('return', 'bi-reply', 'Return · ส่งกลับ'), r.can.decide && button('approve', 'bi-check-lg', 'Approve · อนุมัติ', 'primary')].filter(Boolean).join('');
  const note = (html, warn = '') => `<div class="notice ${warn}"><i class="bi bi-info-circle"></i><div>${html}</div></div>`;
  const notes = [
    r.isRevision && note(`<p>This new version goes live when ${esc(byEn)} approves it. Version ${r.liveNo} stays in use until then. <a href="${live}">See version ${r.liveNo}</a></p><p class="th">ฉบับใหม่นี้มีผลเมื่อ${esc(byTh)}อนุมัติ ระหว่างนี้ใช้ฉบับที่ ${r.liveNo} ต่อไป</p>`),
    r.open && !r.isRevision && note(`<p>A new version is ${r.open === 'DRAFT' ? 'being prepared' : 'waiting for approval'} · ${r.open === 'DRAFT' ? 'กำลังจัดทำฉบับใหม่' : 'ฉบับใหม่รออนุมัติ'}. <a href="${open}">Open it · เปิดดู</a></p>`),
    r.note && note(`<p><b>${r.note.action === 'RETURN' ? 'Returned · ส่งกลับ' : 'Submitted · ส่งแล้ว'}</b> ${esc(r.note.byName)}, ${at(r.note.at)}${r.note.comment ? `: ${esc(r.note.comment)}` : ''}</p>`, r.note.action === 'RETURN' ? 'warn' : ''),
    r.ownSubmission && note('<p>You submitted this, so another approver decides. <span class="th">คุณเป็นผู้ส่ง จึงต้องให้ผู้อนุมัติท่านอื่นอนุมัติ</span></p>'),
  ].filter(Boolean).join('');
  const history = r.versions.length ? `<section class="card versions"><h2>Approved versions · ฉบับที่อนุมัติแล้ว</h2><ul class="plain">${r.versions.map((v) => `<li><b>Version ${v.versionNo}</b>${v.versionNo === r.liveNo ? ` ${badgeOf(['In use · ใช้อยู่', 'ok'])}` : ''}<small>${v.decidedBy ? `Approved by · อนุมัติโดย ${esc(v.decidedBy)}, ${at(v.decidedAt)}` : ''}${v.submittedBy ? ` · Submitted by · ส่งโดย ${esc(v.submittedBy)}` : ''}</small></li>`).join('')}</ul></section>` : '';
  const bind = (main, reload) => main.querySelectorAll('[data-step]').forEach((b) => { b.onclick = async () => {
    const key = b.dataset.step, item = { kind, id: Number(id), version: x.version, isRevision: r.isRevision }, go = (url) => { if (location.hash === url) return reload(); location.hash = url; return null; };
    if (key !== 'revise' && key !== 'take-back') { step(key, [item], (k) => go(k === 'approve' || k === 'discard' ? live : location.hash)); return; }
    b.disabled = true; try { await send(key, [item]); await go(key === 'revise' ? open : location.hash); } catch (e) { toast(e.message); b.disabled = false; }
  }; });
  return { actions, notes, history, bind };
}
/** What a new version changes. rows: [label, before, now]. */
export function changesCard(rows) {
  const text = (v, cls) => (v ? `<p class="${cls}">${esc(v)}</p>` : `<p class="${cls} none">Empty · ว่าง</p>`), changed = rows.filter(([, a, b]) => (a || '') !== (b || ''));
  return `<section class="card changes"><h2>What changes · สิ่งที่เปลี่ยน <small>${changed.length}</small></h2>${changed.length ? `<dl>${changed.map(([label, a, b]) => `<div><dt>${esc(label)}</dt><dd>${text(a, 'was')}${text(b, 'now')}</dd></div>`).join('')}</dl>` : '<p class="sub">Nothing yet · ยังไม่มี</p>'}</section>`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; // lists.js imports this file
export async function approvalsPage(main, me) {
  const [rows, results] = await Promise.all([api('/revisions'), me.approverGroups.length ? api('/results/waiting') : []]), reload = () => approvalsPage(main, me), key = (r) => `${r.kind}-${r.id}`, find = new Map(rows.map((r) => [key(r), r]));
  const parts = [
    ['decide', 'Waiting for your approval', 'รอคุณอนุมัติ', rows.filter((r) => r.canDecide), 'Nothing is waiting for you · ไม่มีรายการรออนุมัติ', me.approverGroups.length > 0],
    ['waiting', 'Submitted, waiting for approval', 'ส่งแล้ว รออนุมัติ', rows.filter((r) => r.status === 'SUBMITTED' && !r.canDecide), '', false],
    ['drafts', 'Your drafts', 'ร่างของคุณ', rows.filter((r) => r.canEdit && r.status === 'DRAFT'), 'No drafts · ไม่มีร่าง', true],
  ];
  const item = (part, r) => { const ready = !r.missing.length, pick = part === 'decide' || (part === 'drafts' && ready) || (part === 'waiting' && r.canEdit);
    return `<li><label><input type="checkbox" value="${key(r)}" ${pick ? '' : 'disabled'} aria-label="${esc(r.code || r.nameEn)}"></label><div><a href="${urlOf(r, r.isRevision)}"><b>${esc(r.code)}</b> ${esc(r.nameTh)}</a><small>${esc(r.nameEn)}</small>
      ${r.isRevision ? badgeOf(['New version · ฉบับแก้ไข', 'info']) : ''}${ready ? '' : ` ${badgeOf([`${r.missing.length} missing · ยังขาด`, 'warn'])}`}
      ${r.status === 'SUBMITTED' ? `<small>${esc(r.submittedBy)}, ${at(r.submittedAt)}${r.comment ? `: ${esc(r.comment)}` : ''}</small>` : ''}${r.isOwn && r.approves && r.status === 'SUBMITTED' ? '<small>Another approver decides · ผู้อนุมัติท่านอื่นเป็นผู้พิจารณา</small>' : ''}</div></li>`; };
  const BUTTONS = { decide: [['return', 'Return · ส่งกลับ', ''], ['approve', 'Approve · อนุมัติ', 'primary']], waiting: [['take-back', 'Take back · ดึงกลับ', '']], drafts: [['submit', 'Submit · ส่งอนุมัติ', 'primary']] };
  const team = (part, list) => { const [r] = list, can = list.some((x) => (part === 'drafts' ? !x.missing.length : part === 'decide' || x.canEdit)), ready = list.filter((x) => !x.missing.length).length;
    return `<details class="card approval" data-part="${part}" ${part === 'decide' ? 'open' : ''}><summary><b>${esc(r.unitEn ?? 'Strategy team')}</b> <span class="th">${esc(r.unitTh ?? 'ทีมกลยุทธ์')}</span> <span class="badge">${list.length}</span>${part === 'drafts' ? `<small>${ready} ready to submit · พร้อมส่ง ${ready}</small>` : ''}</summary>
      ${can ? '<label class="all"><input type="checkbox" data-all> Choose all · เลือกทั้งหมด</label>' : ''}<ul class="plain">${list.map((x) => item(part, x)).join('')}</ul>${can ? `<div class="buttons">${BUTTONS[part].map(([k, t, c]) => `<button class="btn ${c}" data-send="${k}" disabled>${t}</button>`).join('')}</div>` : ''}</details>`; };
  main.innerHTML = `<div class="head"><div><h1>Approvals</h1><p class="sub">A new version goes live when it is approved: KPIs and JDs by Management, monthly lists by the team’s approver group. · <span class="th">ฉบับใหม่มีผลเมื่ออนุมัติแล้ว KPI และ JD โดยผู้บริหาร รายการรายเดือนโดยกลุ่มผู้อนุมัติของทีม</span></p></div></div>
    ${results.length ? `<h2 class="part">Results to confirm · <span class="th">ผลลัพธ์ที่รอคุณยืนยัน</span> <small>${results.length}</small></h2><section class="card to-confirm"><ul class="plain">${results.map((r) => `<li><a href="#results/${r.unitId}/${r.year}/${r.month}"><b>${esc(r.nameEn)}</b> ${MONTHS[r.month - 1]} ${r.year}</a>${r.nameTh === r.nameEn ? '' : ` <small class="th">${esc(r.nameTh)}</small>`}</li>`).join('')}</ul></section>` : ''}
    ${parts.filter(([, , , list, , always]) => list.length || always).map(([part, en, th, list, none]) => `<h2 class="part">${en} · <span class="th">${th}</span> <small>${list.length}</small></h2>${list.length ? [...Map.groupBy(list, (r) => r.unitId ?? 0).values()].map((l) => team(part, l)).join('') : `<p class="sub">${none}</p>`}`).join('') || empty('bi-check2-circle', 'Nothing to do', 'ไม่มีรายการ')}`;
  main.querySelectorAll('.approval').forEach((box) => {
    const picks = [...box.querySelectorAll('li input:not(:disabled)')], all = box.querySelector('[data-all]'), chosen = () => picks.filter((p) => p.checked).map((p) => find.get(p.value));
    const show = () => { const n = chosen().length; box.querySelectorAll('[data-send]').forEach((b) => { b.disabled = !n; }); if (all) all.checked = n === picks.length; };
    picks.forEach((p) => { p.onchange = show; }); if (all) all.onchange = () => { picks.forEach((p) => { p.checked = all.checked; }); show(); };
    box.querySelectorAll('[data-send]').forEach((b) => { b.onclick = async () => { if (b.dataset.send !== 'take-back') { step(b.dataset.send, chosen(), reload); return; } try { await send('take-back', chosen()); toast('Taken back · ดึงกลับแล้ว'); await reload(); } catch (e) { toast(e.message); } }; });
  });
}
