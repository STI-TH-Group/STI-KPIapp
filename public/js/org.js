// The org chart: a tree from the company down. A box shows the head of the unit; clicking it shows everyone named there.
import { say } from './lang.js';
import { api, dialog, esc } from './lib.js';

const HEAD = say('No head named', 'ยังไม่ระบุหัวหน้า');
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
      <span class="org-unit">${esc(say(u.nameEn, u.nameTh))}${check ? ` <i class="bi bi-exclamation-circle late" title="${say('To confirm', 'ต้องยืนยัน')}"></i>` : ''}</span>
      <span class="org-head">${face(head?.fullName)}<span class="th">${head ? esc(head.fullName) : say('No head', 'ยังไม่ระบุ')}</span></span>
      ${more || u.headcount ? `<span class="org-foot">${more ? `<span>+${more} ${say('named', 'คน')}</span>` : '<span></span>'}${u.headcount ? `<span title="${say('People', 'จำนวนคน')}"><i class="bi bi-people"></i> ${u.headcount}</span>` : ''}</span>` : ''}</button>`;
  };
  // Units with units below them stand side by side. Units without hang under each other on one line, which keeps the chart narrow.
  const hang = (list) => `<ul class="org-hang">${list.map((u) => `<li>${box(u)}${below(u).length ? hang(below(u)) : ''}</li>`).join('')}</ul>`;
  const branches = (list) => {
    const wide = list.filter((u) => below(u).length), leaves = list.filter((u) => !below(u).length);
    if (!wide.length) return hang(leaves);
    return `<ul class="org-row">${wide.map((u) => `<li>${box(u)}${branches(below(u))}</li>`).join('')}${leaves.length ? `<li class="loose">${hang(leaves)}</li>` : ''}</ul>`;
  };
  const staff = below(root).filter((u) => u.isStaff && !below(u).length), line = below(root).filter((u) => !staff.includes(u));

  main.innerHTML = `<div class="head"><div><h1>${say('Org chart', 'ผังองค์กร')}</h1><p class="sub">${say('Choose a box to see everyone named there', 'เลือกกล่องเพื่อดูรายชื่อทั้งหมดในหน่วยงาน')}</p></div></div>
    <div class="card org"><div class="org-chart"><div class="org-top">${box(root)}${staff.length ? `<div class="org-staff">${staff.map(box).join('')}</div>` : ''}</div>${branches(line)}</div></div>
    <p class="count">${open.length - 1} ${say('units,', 'หน่วยงาน')} ${new Set(people.map((p) => p.fullName)).size} ${say('people named,', 'คนมีชื่อ')} ${noHead.length} ${say('without a head.', 'หน่วยงานยังไม่ระบุหัวหน้า')} ${esc(revision.sourceDoc ?? '')}</p>
    ${admin && (checks.length || noHead.length) ? `<details class="card org-checks"><summary><b>${say('To confirm', 'ต้องยืนยัน')} (${checks.length + noHead.length})</b></summary><ul>${checks.map((p) => `<li><b class="th">${esc(p.fullName)}</b>, ${esc(open.find((u) => u.id === p.unitId)?.nameEn)}: ${esc(p.checkNote)}</li>`).join('')}${noHead.map((u) => `<li>${esc(say(u.nameEn, u.nameTh))}: ${HEAD}</li>`).join('')}</ul></details>` : ''}
    <p class="note-below sub">${say('Names here give no account and no rights.', 'ชื่อในผังนี้ไม่ได้ให้บัญชีผู้ใช้หรือสิทธิ์ใด ๆ')}</p>`;

  main.querySelector('.org').onclick = (event) => {
    const b = event.target.closest('[data-unit]'); if (!b) return;
    const u = open.find((x) => x.id === Number(b.dataset.unit)), parent = open.find((x) => x.id === u.parentId);
    dialog(`<h2>${esc(say(u.nameEn, u.nameTh))}<br><small class="th">${esc([parent && `${say('under', 'สังกัด')} ${say(parent.nameEn, parent.nameTh)}`, u.headcount && `${u.headcount} ${say('people', 'คน')}`].filter(Boolean).join(' · '))}</small></h2>
      <div class="org-people">${of(u).map((p) => `<div class="org-person">${face(p.fullName)}<span class="th"><b>${esc(p.fullName)}</b>${p.isHead ? ` <span class="badge ok">${say('Head', 'หัวหน้า')}</span>` : ''}${p.title ? `<small>${esc(p.title)}</small>` : ''}${admin && p.checkNote ? `<small class="late"><i class="bi bi-exclamation-circle"></i> ${esc(p.checkNote)}</small>` : ''}${admin ? `<small class="from">${esc(p.sourceDoc)}</small>` : ''}</span></div>`).join('') || `<p class="sub">${say('No name yet', 'ยังไม่มีชื่อ')}</p>`}</div>
      <div class="buttons"><button class="btn primary" type="button" data-close>${say('Close', 'ปิด')}</button></div>`);
  };
}
