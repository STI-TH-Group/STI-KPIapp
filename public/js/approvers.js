// Groups that approve KPI lists. Which group approves a team is in the profile of the team.
import { say } from './lang.js';
import { api, buttons, dialog, esc, field, onSubmit, toast, values } from './lib.js';
import { membersDialog } from './members.js';

/** What a group still needs: a primary approver and at least one delegate, both able to sign in. */
const missing = (g) => { const active = g.members.filter((m) => m.isActive); return [!active.some((m) => m.isPrimary) && say('Primary missing', 'ยังไม่มีผู้อนุมัติหลัก'), !active.some((m) => !m.isPrimary) && say('Delegate missing', 'ยังไม่มีผู้อนุมัติแทน')].filter(Boolean); };

export async function approversPage(main, me) {
  const groups = await api('/approvers'), admin = me.perms.administer, reload = () => approversPage(main, me);
  main.innerHTML = `<div class="head"><div><h1>${say('Approver groups', 'กลุ่มผู้อนุมัติ')}</h1><p class="sub">${say('Who approves which KPI lists', 'กลุ่มใดอนุมัติรายการ KPI ของทีมใด')}</p></div>
      ${admin ? `<button class="btn primary" id="add"><i class="bi bi-plus-lg"></i>${say('Add group', 'เพิ่มกลุ่ม')}</button>` : ''}</div>
    <div class="cards-2">${groups.map((g) => `<section class="card"><div class="card-head"><h2>${esc(say(g.nameEn, g.nameTh))}</h2>${admin ? `<span class="nowrap"><button class="btn" data-members="${g.id}">${say('Members', 'สมาชิก')}</button> <button class="btn" data-edit="${g.id}" aria-label="Edit ${esc(say(g.nameEn, g.nameTh))}"><i class="bi bi-pencil"></i></button></span>` : ''}</div>
      <div class="names">${g.members.map((m) => `<span class="badge ${m.isActive ? 'ok' : 'off'}">${m.isPrimary ? `<i class="bi bi-star-fill"></i> <b>${say('Primary', 'หลัก')}</b>` : say('Delegate', 'แทน')}: ${esc(m.fullName)}${m.isActive ? '' : ` · ${say('Disabled', 'ปิดใช้งาน')}`}</span>`).join('')}${missing(g).map((t) => `<span class="badge warn">${t}</span>`).join('')}</div>
      <h3>${say('Approves', 'อนุมัติ')}</h3><div class="names">${g.isManagement ? `<span class="badge info">${say('Goal KPIs', 'KPI ตามเป้าหมาย')}</span>` : ''}${g.units.map((u) => `<span class="badge">${esc(say(u.nameEn, u.nameTh))}</span>`).join('') || (g.isManagement ? '' : `<span class="sub">${say('No team yet', 'ยังไม่มีทีม')}</span>`)}</div></section>`).join('')}</div>
    <p class="notice"><i class="bi bi-info-circle"></i><span>${say('Choose the group of a team in its profile on the <a href="#teams">Teams</a> page.', 'เลือกกลุ่มผู้อนุมัติของทีมในโปรไฟล์ทีม ที่หน้า<a href="#teams">ทีม</a>')}</span></p>`;
  if (!admin) return;
  const of = (id) => groups.find((g) => g.id === Number(id));
  main.querySelectorAll('[data-members]').forEach((b) => { const g = of(b.dataset.members); b.onclick = () => membersDialog({ title: say(g.nameEn, g.nameTh), now: g.members.map((m) => m.id), path: `/approvers/${g.id}/members`, saved: reload, primary: g.members.find((m) => m.isPrimary)?.id ?? null, note: say('Choose at least two people: one primary and one delegate. Lists go to the primary first; a delegate can approve or return them too.', 'เลือกอย่างน้อยสองคน: ผู้อนุมัติหลักหนึ่งคนและผู้อนุมัติแทน รายการส่งถึงผู้อนุมัติหลักก่อน ผู้อนุมัติแทนอนุมัติหรือส่งกลับได้เช่นกัน') }).catch((e) => toast(e.message)); });
  const edit = (g) => {
    const el = dialog(`<h2>${g ? say('Approver group', 'กลุ่มผู้อนุมัติ') : say('Add group', 'เพิ่มกลุ่ม')}</h2><form class="form">${field(say('English name', 'ชื่ออังกฤษ'), 'nameEn', g?.nameEn, 'required maxlength="120"')}${field(say('Thai name', 'ชื่อไทย'), 'nameTh', g?.nameTh, 'required maxlength="120"')}
      ${buttons(g && !g.isManagement ? `<button class="btn left" type="button" id="remove">${say('Remove group', 'นำกลุ่มออก')}</button>` : '')}</form>`);
    onSubmit(el.querySelector('form'), async (f) => { await api(g ? `/approvers/${g.id}` : '/approvers', { method: g ? 'PUT' : 'POST', body: { ...values(f), version: g?.version } }); el.close(); toast(say('Saved', 'บันทึกแล้ว')); await reload(); });
    el.querySelector('#remove')?.addEventListener('click', async () => {
      if (!confirm(say(`Remove ${g.nameEn}?`, `นำกลุ่ม ${g.nameTh} ออก?`))) return;
      try { await api(`/approvers/${g.id}/archive`, { method: 'POST' }); el.close(); await reload(); } catch (e) { el.querySelector('.error').textContent = e.message; }
    });
  };
  main.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => edit(of(b.dataset.edit)); });
  main.querySelector('#add').onclick = () => edit(null);
}
