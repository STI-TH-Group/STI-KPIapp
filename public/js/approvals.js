// New versions of KPIs, strategies and JDs: what waits for Management, what is still a draft, and the buttons on each record.
import { LOCALE, MONTHS, say } from './lang.js';
import { named, api, badgeOf, dialog, buttons, day, empty, esc, onSubmit, toast, values } from './lib.js';

const MISSING = { role: say('Role', 'บทบาท'), items: 'R1–R4', duties: say('Work points', 'งาน'), suggested: say('Suggested work points to confirm or remove', 'งานที่เสนอไว้ ต้องยืนยันหรือลบ') };
export const missingName = (key, names = {}) => names[key] ?? MISSING[key] ?? key;
const urlOf = (r, revision) => (r.kind === 'list' ? `#lists/${r.unitId}/${r.year}` : `#${r.kind}/${r.id}${revision ? '/revision' : ''}`);
const send = (action, items, comment) => api(`/revisions/${action}`, { method: 'POST', body: { items: items.map(({ kind, id, version }) => ({ kind, id, version })), comment } });

const STEPS = {
  submit: [say('Submit for approval', 'ส่งอนุมัติ'), say('The version in use stays live until this one is approved.', 'ฉบับปัจจุบันยังใช้อยู่จนกว่าฉบับนี้จะได้รับอนุมัติ'), say('What changed and why', 'แก้ไขอะไร เพราะอะไร'), say('Submit', 'ส่ง')],
  approve: [say('Approve', 'อนุมัติ'), say('It gets the next version number and goes live now.', 'จะได้เลขฉบับถัดไปและมีผลใช้งานทันที'), say('Comment, optional', 'ความเห็น (ไม่บังคับ)'), say('Approve', 'อนุมัติ')],
  return: [say('Return', 'ส่งกลับ'), say('It becomes a draft again, for the team to change.', 'กลับเป็นร่างให้ทีมแก้ไข'), say('What should change', 'สิ่งที่ต้องแก้ไข'), say('Return', 'ส่งกลับ')],
  discard: [say('Discard this new version', 'ยกเลิกฉบับแก้ไข'), say('The changes are lost. The approved version stays as it is.', 'สิ่งที่แก้ไว้จะหายไป ฉบับที่อนุมัติแล้วยังเหมือนเดิม'), null, say('Discard', 'ยกเลิกฉบับแก้ไข')],
};
function step(action, items, done) {
  const [title, text, label, yes] = STEPS[action], needed = action === 'return' || (action === 'submit' && items.some((i) => i.isRevision));
  const el = dialog(`<h2>${title}${items.length > 1 ? `<br><small>${items.length} ${say('items', 'รายการ')}</small>` : ''}</h2><p class="sub">${text}</p><form class="form">${label ? `<label>${label}${action === 'submit' && !needed ? `, ${say('optional', '(ไม่บังคับ)')}` : ''}<textarea name="comment" rows="3" maxlength="2000" ${needed ? 'required' : ''}></textarea></label>` : ''}${buttons('', yes)}</form>`);
  onSubmit(el.querySelector('form'), async (f) => { await send(action, items, values(f).comment); el.close(); toast({ submit: say('Submitted', 'ส่งอนุมัติแล้ว'), approve: say('Approved, now live', 'อนุมัติแล้ว มีผลใช้งาน'), return: say('Returned', 'ส่งกลับแล้ว'), discard: say('Discarded', 'ยกเลิกแล้ว') }[action]); await done(action); });
}
const at = (v) => (v ? day(v) : '');

/** Buttons and notes of one record. x: its answer from the server; ready: nothing is missing. */
export function versionBar(x, kind, id, ready, { base = `#${kind}/${id}`, live = base, open = `${base}/revision`, by = say('Management', 'ผู้บริหาร') } = {}) {
  const r = x.revision; if (!r) return { actions: '', notes: '', history: '', bind() {} };
  const button = (key, icon, text, more = '', off = false) => `<button class="btn ${more}" data-step="${key}" ${off ? `disabled title="${say('Something is still missing', 'ยังไม่ครบ')}"` : ''}><i class="bi ${icon}"></i>${text}</button>`;
  const actions = [r.can.revise && button('revise', 'bi-pencil', say('Revise', 'แก้ไขเป็นฉบับใหม่'), 'primary'), r.can.discard && button('discard', 'bi-x-lg', say('Discard', 'ยกเลิก')), r.can.submit && button('submit', 'bi-send', say('Submit', 'ส่งอนุมัติ'), '', !ready), r.can.takeBack && button('take-back', 'bi-arrow-counterclockwise', say('Take back', 'ดึงกลับ')), r.can.decide && button('return', 'bi-reply', say('Return', 'ส่งกลับ')), r.can.decide && button('approve', 'bi-check-lg', say('Approve', 'อนุมัติ'), 'primary')].filter(Boolean).join('');
  const note = (html, warn = '') => `<div class="notice ${warn}"><i class="bi bi-info-circle"></i><div>${html}</div></div>`;
  const notes = [
    r.isRevision && note(`<p>${say(`This new version goes live when ${esc(by)} approves it. Version ${r.liveNo} stays in use until then.`, `ฉบับใหม่นี้มีผลเมื่อ${esc(by)}อนุมัติ ระหว่างนี้ใช้ฉบับที่ ${r.liveNo} ต่อไป`)} <a href="${live}">${say(`See version ${r.liveNo}`, `ดูฉบับที่ ${r.liveNo}`)}</a></p>`),
    r.open && !r.isRevision && note(`<p>${r.open === 'DRAFT' ? say('A new version is being prepared.', 'กำลังจัดทำฉบับใหม่') : say('A new version is waiting for approval.', 'ฉบับใหม่รออนุมัติ')} <a href="${open}">${say('Open it', 'เปิดดู')}</a></p>`),
    r.note && note(`<p><b>${r.note.action === 'RETURN' ? say('Returned', 'ส่งกลับ') : say('Submitted', 'ส่งแล้ว')}</b> ${esc(r.note.byName)}, ${at(r.note.at)}${r.note.comment ? `: ${esc(r.note.comment)}` : ''}</p>`, r.note.action === 'RETURN' ? 'warn' : ''),
    r.ownSubmission && note(`<p>${say('You submitted this, so another approver decides.', 'คุณเป็นผู้ส่ง จึงต้องให้ผู้อนุมัติท่านอื่นอนุมัติ')}</p>`),
  ].filter(Boolean).join('');
  const history = r.versions.length ? `<section class="card versions"><h2>${say('Approved versions', 'ฉบับที่อนุมัติแล้ว')}</h2><ul class="plain">${r.versions.map((v) => `<li><b>${say('Version', 'ฉบับที่')} ${v.versionNo}</b>${v.versionNo === r.liveNo ? ` ${badgeOf([say('In use', 'ใช้อยู่'), 'ok'])}` : ''}<small>${v.decidedBy ? `${say('Approved by', 'อนุมัติโดย')} ${esc(v.decidedBy)}, ${at(v.decidedAt)}` : ''}${v.submittedBy ? ` · ${say('Submitted by', 'ส่งโดย')} ${esc(v.submittedBy)}` : ''}</small></li>`).join('')}</ul></section>` : '';
  const bind = (main, reload) => main.querySelectorAll('[data-step]').forEach((b) => { b.onclick = async () => {
    const key = b.dataset.step, item = { kind, id: Number(id), version: x.version, isRevision: r.isRevision }, go = (url) => { if (location.hash === url) return reload(); location.hash = url; return null; };
    if (key !== 'revise' && key !== 'take-back') { step(key, [item], (k) => go(k === 'approve' || k === 'discard' ? live : location.hash)); return; }
    b.disabled = true; try { await send(key, [item]); await go(key === 'revise' ? open : location.hash); } catch (e) { toast(e.message); b.disabled = false; }
  }; });
  return { actions, notes, history, bind };
}
/** What a new version changes. rows: [label, before, now]. */
export function changesCard(rows) {
  const text = (v, cls) => (v ? `<p class="${cls}">${esc(v)}</p>` : `<p class="${cls} none">${say('Empty', 'ว่าง')}</p>`), changed = rows.filter(([, a, b]) => (a || '') !== (b || ''));
  return `<section class="card changes"><h2>${say('What changes', 'สิ่งที่เปลี่ยน')} <small>${changed.length}</small></h2>${changed.length ? `<dl>${changed.map(([label, a, b]) => `<div><dt>${esc(label)}</dt><dd>${text(a, 'was')}${text(b, 'now')}</dd></div>`).join('')}</dl>` : `<p class="sub">${say('Nothing yet', 'ยังไม่มี')}</p>`}</section>`;
}

export async function approvalsPage(main, me) {
  const [rows, results] = await Promise.all([api('/revisions'), me.approverGroups.length ? api('/results/waiting') : []]), reload = () => approvalsPage(main, me), key = (r) => `${r.kind}-${r.id}`, find = new Map(rows.map((r) => [key(r), r]));
  const parts = [
    ['decide', say('Waiting for your approval', 'รอคุณอนุมัติ'), rows.filter((r) => r.canDecide), say('Nothing is waiting for you', 'ไม่มีรายการรออนุมัติ'), me.approverGroups.length > 0],
    ['waiting', say('Submitted, waiting for approval', 'ส่งแล้ว รออนุมัติ'), rows.filter((r) => r.status === 'SUBMITTED' && !r.canDecide), '', false],
    ['drafts', say('Your drafts', 'ร่างของคุณ'), rows.filter((r) => r.canEdit && r.status === 'DRAFT'), say('No drafts', 'ไม่มีร่าง'), true],
  ];
  const item = (part, r) => { const ready = !r.missing.length, pick = part === 'decide' || (part === 'drafts' && ready) || (part === 'waiting' && r.canEdit);
    return `<li><label><input type="checkbox" value="${key(r)}" ${pick ? '' : 'disabled'} aria-label="${esc(r.code || r.nameEn)}"></label><div><a href="${urlOf(r, r.isRevision)}">${named(r)}</a><small>${esc(say(r.nameEn, r.nameTh))}</small>
      ${r.isRevision ? badgeOf([say('New version', 'ฉบับแก้ไข'), 'info']) : ''}${ready ? '' : ` ${badgeOf([`${r.missing.length} ${say('missing', 'ยังขาด')}`, 'warn'])}`}
      ${r.status === 'SUBMITTED' ? `<small>${esc(r.submittedBy)}, ${at(r.submittedAt)}${r.comment ? `: ${esc(r.comment)}` : ''}</small>` : ''}${r.isOwn && r.approves && r.status === 'SUBMITTED' ? `<small>${say('Another approver decides', 'ผู้อนุมัติท่านอื่นเป็นผู้พิจารณา')}</small>` : ''}</div></li>`; };
  const BUTTONS = { decide: [['return', say('Return', 'ส่งกลับ'), ''], ['approve', say('Approve', 'อนุมัติ'), 'primary']], waiting: [['take-back', say('Take back', 'ดึงกลับ'), '']], drafts: [['submit', say('Submit', 'ส่งอนุมัติ'), 'primary']] };
  const team = (part, list) => { const [r] = list, can = list.some((x) => (part === 'drafts' ? !x.missing.length : part === 'decide' || x.canEdit)), ready = list.filter((x) => !x.missing.length).length;
    return `<details class="card approval" data-part="${part}" ${part === 'decide' ? 'open' : ''}><summary><b>${esc(say(r.unitEn ?? 'Strategy team', r.unitTh ?? 'ทีมกลยุทธ์'))}</b> <span class="badge">${list.length}</span>${part === 'drafts' ? `<small>${ready} ${say('ready to submit', 'พร้อมส่ง')} ${ready}</small>` : ''}</summary>
      ${can ? `<label class="all"><input type="checkbox" data-all> ${say('Choose all', 'เลือกทั้งหมด')}</label>` : ''}<ul class="plain">${list.map((x) => item(part, x)).join('')}</ul>${can ? `<div class="buttons">${BUTTONS[part].map(([k, t, c]) => `<button class="btn ${c}" data-send="${k}" disabled>${t}</button>`).join('')}</div>` : ''}</details>`; };
  main.innerHTML = `<div class="head"><div><h1>${say('Approvals', 'ส่งและอนุมัติ')}</h1><p class="sub">${say('A new version goes live when it is approved: KPIs and JDs by Management, monthly lists by the team’s approver group.', 'ฉบับใหม่มีผลเมื่ออนุมัติแล้ว KPI และ JD โดยผู้บริหาร รายการรายเดือนโดยกลุ่มผู้อนุมัติของทีม')}</p></div></div>
    ${results.length ? `<h2 class="part">${say('Results to confirm', 'ผลลัพธ์ที่รอคุณยืนยัน')} <small>${results.length}</small></h2><section class="card to-confirm"><ul class="plain">${results.map((r) => `<li><a href="#results/${r.unitId}/${r.year}/${r.month}"><b>${esc(say(r.nameEn, r.nameTh))}</b> ${MONTHS[r.month - 1]} ${r.year}</a></li>`).join('')}</ul></section>` : ''}
    ${parts.filter(([, , list, , always]) => list.length || always).map(([part, title, list, none]) => `<h2 class="part">${title} <small>${list.length}</small></h2>${list.length ? [...Map.groupBy(list, (r) => r.unitId ?? 0).values()].map((l) => team(part, l)).join('') : `<p class="sub">${none}</p>`}`).join('') || empty('bi-check2-circle', say('Nothing to do', 'ไม่มีรายการ'))}`;
  main.querySelectorAll('.approval').forEach((box) => {
    const picks = [...box.querySelectorAll('li input:not(:disabled)')], all = box.querySelector('[data-all]'), chosen = () => picks.filter((p) => p.checked).map((p) => find.get(p.value));
    const show = () => { const n = chosen().length; box.querySelectorAll('[data-send]').forEach((b) => { b.disabled = !n; }); if (all) all.checked = n === picks.length; };
    picks.forEach((p) => { p.onchange = show; }); if (all) all.onchange = () => { picks.forEach((p) => { p.checked = all.checked; }); show(); };
    box.querySelectorAll('[data-send]').forEach((b) => { b.onclick = async () => { if (b.dataset.send !== 'take-back') { step(b.dataset.send, chosen(), reload); return; } try { await send('take-back', chosen()); toast(say('Taken back', 'ดึงกลับแล้ว')); await reload(); } catch (e) { toast(e.message); } }; });
  });
}
