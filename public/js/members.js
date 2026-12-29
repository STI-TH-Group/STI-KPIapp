// The dialog that chooses the members of a team or an approver group.
import { say } from './lang.js';
import { api, buttons, dialog, esc, onSubmit, toast } from './lib.js';

/** now: ids of the members; path: where the differences are sent; saved: what to do afterwards.
 * primary: only for approver groups, the id of the primary approver or null. */
export async function membersDialog({ title, note, now, path, saved, primary }) {
  const users = await api('/users'), before = new Set(now);
  const people = users.filter((p) => p.isActive || before.has(p.id)).sort((a, b) => before.has(b.id) - before.has(a.id));
  const el = dialog(`<h2>${esc(title)}<br><small>${say('Members', 'สมาชิก')}</small></h2><form class="form">
    <div class="search"><i class="bi bi-search"></i><input type="search" placeholder="${say('Find a name', 'ค้นหาชื่อ')}" aria-label="${say('Find a name', 'ค้นหาชื่อ')}"></div>
    <div class="pick">${people.map((p) => `<label data-name="${esc(`${p.fullName} ${p.username}`.toLowerCase())}"><input type="checkbox" value="${p.id}" ${before.has(p.id) ? 'checked' : ''}><span>${esc(p.fullName)} <small>${esc(p.username)}${p.isActive ? '' : ` · ${say('Disabled', 'ปิดใช้งาน')}`}</small></span></label>`).join('')}</div>
    ${primary === undefined ? '' : `<label>${say('Primary approver', 'ผู้อนุมัติหลัก')}<select name="primary"></select></label>`}<p class="sub">${note}</p>${buttons()}</form>`);
  const search = el.querySelector('[type=search]');
  search.oninput = () => { const t = search.value.trim().toLowerCase(); el.querySelectorAll('.pick label').forEach((l) => { l.hidden = !l.dataset.name.includes(t); }); };
  search.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  // Only people who are ticked can be the primary approver.
  const choice = el.querySelector('[name=primary]'), offer = () => {
    const chosen = choice.value || String(primary ?? ''), ticked = [...el.querySelectorAll('.pick input:checked')].map((i) => people.find((p) => p.id === Number(i.value)));
    choice.innerHTML = `<option value="">${say('Not chosen', 'ยังไม่เลือก')}</option>${ticked.map((p) => `<option value="${p.id}" ${String(p.id) === chosen ? 'selected' : ''}>${esc(p.fullName)}</option>`).join('')}`;
  };
  if (choice) { offer(); el.querySelector('.pick').addEventListener('change', offer); }
  onSubmit(el.querySelector('form'), async () => {
    const ticked = new Set([...el.querySelectorAll('.pick input:checked')].map((i) => Number(i.value)));
    await api(path, { method: 'PUT', body: { add: [...ticked].filter((id) => !before.has(id)), remove: [...before].filter((id) => !ticked.has(id)), ...(choice ? { primary: Number(choice.value) || null } : {}) } });
    el.close(); toast(say('Saved', 'บันทึกแล้ว')); await saved();
  });
}
