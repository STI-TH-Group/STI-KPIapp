// The org chart: a tree from the company down. A box shows the head of the unit; clicking it shows everyone named there.
import { api, dialog, esc } from './lib.js';

const HEAD = 'No head named · ยังไม่ระบุหัวหน้า';
const initial = (name) => esc([...name].find((c) => /[\p{L}]/u.test(c) && !/[เแโใไ]/.test(c)) ?? '?');
const face = (name) => `<span class="org-face">${name ? initial(name) : '<i class="bi bi-person"></i>'}</span>`;

export async function orgPage(main, me) {
  const [{ revision, units }, people] = await Promise.all([api('/teams'), api('/org-people')]), admin = me.perms.administer;
  const open = units.filter((u) => !u.isClosed), under = Map.groupBy(open, (u) => u.parentId), named = Map.groupBy(people, (p) => p.unitId), root = under.get(null)[0];
  const below = (u) => under.get(u.id) ?? [], of = (u) => named.get(u.id) ?? [], headOf = (u) => of(u).find((p) => p.isHead);
  const noHead = open.filter((u) => !headOf(u)), checks = people.filter((p) => p.checkNote);

  const box = (u) => {
    const head = headOf(u), more = of(u).length - (head ? 1 : 0), check = admin && of(u).some((p) => p.checkNote);
    return `<button class="org-box ${u.kind.toLowerCase()} ${head ? '' : 'vacant'}" data-unit="${u.id}" aria-haspopup="dialog">
      <span class="org-unit">${esc(u.nameEn)}${check ? ' <i class="bi bi-exclamation-circle late" title="To confirm · ต้องยืนยัน"></i>' : ''}</span>${u.nameTh === u.nameEn ? '' : `<small class="th">${esc(u.nameTh)}</small>`}
      <span class="org-head">${face(head?.fullName)}<span class="th">${head ? esc(head.fullName) : 'No head · ยังไม่ระบุ'}</span></span>
      ${more || u.headcount ? `<span class="org-foot">${more ? `<span>+${more} named · คน</span>` : '<span></span>'}${u.headcount ? `<span title="People · จำนวนคน"><i class="bi bi-people"></i> ${u.headcount}</span>` : ''}</span>` : ''}</button>`;
  };
  // Units with units below them stand side by side. Units without hang under each other on one line, which keeps the chart narrow.
  const hang = (list) => `<ul class="org-hang">${list.map((u) => `<li>${box(u)}${below(u).length ? hang(below(u)) : ''}</li>`).join('')}</ul>`;
  const branches = (list) => {
    const wide = list.filter((u) => below(u).length), leaves = list.filter((u) => !below(u).length);
    if (!wide.length) return hang(leaves);
    return `<ul class="org-row">${wide.map((u) => `<li>${box(u)}${branches(below(u))}</li>`).join('')}${leaves.length ? `<li class="loose">${hang(leaves)}</li>` : ''}</ul>`;
  };
  const staff = below(root).filter((u) => u.isStaff && !below(u).length), line = below(root).filter((u) => !staff.includes(u));

  main.innerHTML = `<div class="head"><div><h1>Org chart</h1><p class="sub">Choose a box to see everyone named there · <span class="th">เลือกกล่องเพื่อดูรายชื่อทั้งหมดในหน่วยงาน</span></p></div></div>
    <div class="card org"><div class="org-chart"><div class="org-top">${box(root)}${staff.length ? `<div class="org-staff">${staff.map(box).join('')}</div>` : ''}</div>${branches(line)}</div></div>
    <p class="count">${open.length - 1} units · หน่วยงาน, ${new Set(people.map((p) => p.fullName)).size} people named · มีชื่อ, ${noHead.length} without a head · ยังไม่ระบุหัวหน้า. ${esc(revision.sourceDoc ?? '')}</p>
    ${admin && (checks.length || noHead.length) ? `<details class="card org-checks"><summary><b>To confirm · ต้องยืนยัน (${checks.length + noHead.length})</b></summary><ul>${checks.map((p) => `<li><b class="th">${esc(p.fullName)}</b>, ${esc(open.find((u) => u.id === p.unitId)?.nameEn)}: ${esc(p.checkNote)}</li>`).join('')}${noHead.map((u) => `<li>${esc(u.nameEn)}: ${HEAD}</li>`).join('')}</ul></details>` : ''}
    <p class="note-below sub">Names here give no account and no rights. <span class="th">ชื่อในผังนี้ไม่ได้ให้บัญชีผู้ใช้หรือสิทธิ์ใด ๆ</span></p>`;

  main.querySelector('.org').onclick = (event) => {
    const b = event.target.closest('[data-unit]'); if (!b) return;
    const u = open.find((x) => x.id === Number(b.dataset.unit)), parent = open.find((x) => x.id === u.parentId);
    dialog(`<h2>${esc(u.nameEn)}<br><small class="th">${esc([u.nameTh !== u.nameEn && u.nameTh, parent && `under · สังกัด ${parent.nameEn}`, u.headcount && `${u.headcount} people · คน`].filter(Boolean).join(' · '))}</small></h2>
      <div class="org-people">${of(u).map((p) => `<div class="org-person">${face(p.fullName)}<span class="th"><b>${esc(p.fullName)}</b>${p.isHead ? ' <span class="badge ok">Head · หัวหน้า</span>' : ''}${p.title ? `<small>${esc(p.title)}</small>` : ''}${admin && p.checkNote ? `<small class="late"><i class="bi bi-exclamation-circle"></i> ${esc(p.checkNote)}</small>` : ''}${admin ? `<small class="from">${esc(p.sourceDoc)}</small>` : ''}</span></div>`).join('') || '<p class="sub">No name yet · ยังไม่มีชื่อ</p>'}</div>
      <div class="buttons"><button class="btn primary" type="button" data-close>Close · ปิด</button></div>`);
  };
}
