// Departments, sections and sub-sections, each under the unit above it.
import { say } from './lang.js';
import { membersDialog } from './members.js';
import { api, buttons, day, dialog, esc, field, liveSearch, onSubmit, today, toast, values } from './lib.js';

const KINDS = { DEPARTMENT: say('Department', 'ฝ่าย/แผนก'), SECTION: say('Section', 'ส่วนงาน'), SUB_SECTION: say('Sub-section', 'ส่วนงานย่อย'), WORK_GROUP: say('Work group', 'กลุ่มงาน'), COMPANY: say('Company', 'บริษัท') };
const folded = new Set();
let find = '';

export async function teamsPage(main, me) {
  const [{ revision, units }, groups] = await Promise.all([api('/teams'), api('/approvers')]), admin = me.perms.administer, reload = () => teamsPage(main, me);
  const under = Map.groupBy(units, (u) => u.parentId), byId = new Map(units.map((u) => [u.id, u])), root = under.get(null)[0];
  const open = units.filter((u) => u.hasRegister && !u.isClosed), withMembers = open.filter((u) => u.members).length;
  const groupOf = (u) => groups.find((g) => g.id === u.approverGroupId), canApprove = (u) => groupOf(u).members.filter((m) => m.isActive).map((m) => m.fullName);
  const waiting = open.filter((u) => !canApprove(u).length).length;
  main.innerHTML = `<div class="head"><div><h1>${say('Teams', 'ทีม')}</h1><p class="sub">${say('Departments, sections and sub-sections', 'ฝ่าย ส่วนงาน และส่วนงานย่อย')}</p></div>
      ${admin ? `<button class="btn primary" id="add"><i class="bi bi-plus-lg"></i>${say('Add unit', 'เพิ่มหน่วยงาน')}</button>` : ''}</div>
    <div class="tools"><div class="search"><i class="bi bi-search"></i><input type="search" id="find" value="${esc(find)}" placeholder="${say('Name or code', 'ชื่อหรือรหัส')}" aria-label="${say('Name or code', 'ชื่อหรือรหัส')}"></div>
      <button class="btn" id="all">${say('Open all', 'เปิดทั้งหมด')}</button><button class="btn" id="none">${say('Close all', 'ปิดทั้งหมด')}</button></div>
    <p class="count">${say(`${open.length} units keep a KPI list, ${withMembers} with members`, `${open.length} หน่วยงานมีรายการ KPI มีสมาชิกแล้ว ${withMembers} หน่วยงาน`)}${waiting ? ` · <b class="late">${say(`${waiting} have nobody who can approve yet`, `ยังไม่มีผู้อนุมัติ ${waiting} หน่วยงาน`)}</b>` : ''}</p>
    <div class="card" id="tree"></div>
    <p class="note-below sub">Source: ${esc(revision.sourceDoc)}, from ${day(revision.effectiveFrom)}</p>`;

  const hits = () => { // with the units above each hit, so it can be found in the tree
    const t = find.trim().toLowerCase(); if (!t) return null;
    const show = new Set();
    for (const u of units) if (`${u.code} ${u.nameEn} ${u.nameTh}`.toLowerCase().includes(t)) for (let p = u; p; p = byId.get(p.parentId)) show.add(p.id);
    return show;
  };
  const line = (u, show) => {
    const kids = (under.get(u.id) ?? []).filter((k) => !show || show.has(k.id)), isOpen = show || !folded.has(u.id);
    return `<li><div class="unit ${u.isClosed ? 'closed' : ''}">
      ${kids.length ? `<button class="fold" data-fold="${u.id}" aria-expanded="${Boolean(isOpen)}" aria-label="${esc(say(u.nameEn, u.nameTh))}"><i class="bi ${isOpen ? 'bi-chevron-down' : 'bi-chevron-right'}"></i></button>` : '<span class="leaf"><i class="bi bi-circle-fill"></i></span>'}
      <div class="what"><b>${esc(say(u.nameEn, u.nameTh))}</b><span class="kind-label">${KINDS[u.kind]}</span>${u.isStaff ? ` <span class="badge">${say('Staff', 'งานสนับสนุน')}</span>` : ''}${u.closedOn ? ` <span class="badge warn">${say('Closed from', 'ปิดตั้งแต่')} ${day(u.closedOn)}</span>` : ''}
        <small>${[u.headTitle && `${say('Head', 'หัวหน้า')}: ${u.headTitle}`, u.headcount && `${u.headcount} ${say('people', 'คน')}`, u.note].filter(Boolean).map(esc).join(' · ')}</small>
        ${u.hasRegister && !u.isClosed ? `<small>${say('Approved by', 'อนุมัติโดย')}: ${esc(groupOf(u).nameEn)}${canApprove(u).length ? ` (${esc(canApprove(u).join(', '))})` : ` <span class="late">${say('no members yet', 'ยังไม่มีสมาชิก')}</span>`}</small>` : ''}</div>
      ${u.hasRegister ? `<span class="badge ${u.members ? 'ok' : 'warn'}"><i class="bi bi-people"></i> ${u.members}</span>` : ''}
      ${admin && u.hasRegister && !u.closedOn ? `<button class="btn" data-members="${u.id}">${say('Members', 'สมาชิก')}</button>` : ''}
      ${admin ? `<button class="btn" data-edit="${u.id}" title="${say('Team profile', 'โปรไฟล์ทีม')}" aria-label="Team profile of ${esc(say(u.nameEn, u.nameTh))}"><i class="bi bi-sliders"></i></button>` : ''}</div>
      ${kids.length && isOpen ? `<ul class="tree">${kids.map((k) => line(k, show)).join('')}</ul>` : ''}</li>`;
  };
  const tree = main.querySelector('#tree');
  const draw = () => {
    const show = hits();
    tree.innerHTML = show && !show.size ? `<p class="sub">${say('Nothing found', 'ไม่พบข้อมูล')}</p>` : `<ul class="tree">${line(root, show)}</ul>`;
  };
  tree.onclick = (event) => {
    const b = event.target.closest('button'); if (!b) return;
    const id = Number(b.dataset.fold ?? b.dataset.members ?? b.dataset.edit);
    if (b.dataset.fold) { if (folded.has(id)) folded.delete(id); else folded.add(id); draw(); tree.querySelector(`[data-fold="${id}"]`)?.focus(); } else if (b.dataset.edit) edit(byId.get(id));
    else members(byId.get(id)).catch((e) => toast(e.message));
  };
  const members = async (u) => membersDialog({ title: u.nameEn, now: await api(`/teams/${u.id}/members`), path: `/teams/${u.id}/members`, saved: reload,
    note: say(`Members keep the KPI plan of this team and submit it to ${esc(groupOf(u).nameEn)}.`, `สมาชิกดูแลแผน KPI ของทีมและส่งให้${esc(groupOf(u).nameTh)}`) });

  // Every place the unit can go: not under itself, nor under a closed unit.
  const places = (u) => {
    const list = [], walk = (p, depth) => { if (p.id === u?.id) return; if (!p.closedOn || p.id === u?.parentId) list.push([p, depth]); (under.get(p.id) ?? []).forEach((k) => walk(k, depth + 1)); };
    walk(root, 0); return list;
  };
  function edit(u) {
    const company = u?.kind === 'COMPANY';
    const el = dialog(`<h2>${u ? `${say('Team profile', 'โปรไฟล์ทีม')}<br><small>${esc(say(u.nameEn, u.nameTh))} (${esc(u.code)})</small>` : say('Add unit', 'เพิ่มหน่วยงาน')}</h2><form class="form two">
      ${u ? '' : field(say('Code, never changes', 'รหัส เปลี่ยนภายหลังไม่ได้'), 'code', '', 'required maxlength="20"')}
      ${company ? '<input type="hidden" name="kind" value="COMPANY">' : `<label>${say('Level', 'ระดับ')}<select name="kind">${Object.entries(KINDS).filter(([k]) => k !== 'COMPANY').map(([k, v]) => `<option value="${k}" ${k === (u?.kind ?? 'SECTION') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`}
      ${field(say('English name', 'ชื่ออังกฤษ'), 'nameEn', u?.nameEn, 'required maxlength="120"')}${field(say('Thai name', 'ชื่อไทย'), 'nameTh', u?.nameTh, 'required maxlength="120"')}
      ${company ? '' : `<label class="wide">${say('Belongs to', 'สังกัด')}<select name="parentId">${places(u).map(([p, d]) => `<option value="${p.id}" ${p.id === (u?.parentId ?? root.id) ? 'selected' : ''}>${'\u00a0\u00a0\u00a0'.repeat(d)}${esc(say(p.nameEn, p.nameTh))}</option>`).join('')}</select></label>`}
      ${field(say('Title of the head, not a name', 'ตำแหน่งหัวหน้า (ไม่ใช่ชื่อ)'), 'headTitle', u?.headTitle, 'maxlength="120"')}${field(say('Headcount', 'จำนวนคน'), 'headcount', u?.headcount, 'inputmode="decimal"')}
      <label class="wide">${say('Note', 'หมายเหตุ')}<input name="note" value="${esc(u?.note)}" maxlength="255" autocomplete="off"></label>
      ${company ? '' : `<label class="check wide"><input type="checkbox" name="hasRegister" ${!u || u.hasRegister ? 'checked' : ''}>${say('Keeps its own KPI list and has members', 'มีรายการ KPI และสมาชิกของตัวเอง')}</label>
      <label class="wide">${say('KPI list approved by', 'กลุ่มผู้อนุมัติรายการ KPI')}<select name="approverGroupId"></select></label>
      <label class="check wide"><input type="checkbox" name="isStaff" ${u?.isStaff ? 'checked' : ''}>${say('Staff function', 'งานสนับสนุน')}</label>`}
      ${buttons(u && !company ? `<span class="left"><button class="btn" type="button" data-move="up" aria-label="${say('Move up', 'เลื่อนขึ้น')}"><i class="bi bi-arrow-up"></i></button> <button class="btn" type="button" data-move="down" aria-label="${say('Move down', 'เลื่อนลง')}"><i class="bi bi-arrow-down"></i></button> <button class="btn" type="button" id="close">${u.closedOn ? say('Open again', 'เปิดอีกครั้ง') : say('Close unit', 'ปิดหน่วยงาน')}</button></span>` : '')}</form>`);
    el.classList.add('large');
    // For a new team, the group that already approves its neighbours is proposed; for a department, Management.
    const form = el.querySelector('form'), approver = form.approverGroupId;
    if (approver) {
      const usual = () => {
        const management = groups.find((g) => g.isManagement).id; if (form.kind.value === 'DEPARTMENT') return management;
        const inside = (p) => (under.get(p.id) ?? []).filter((k) => k.kind !== 'DEPARTMENT').flatMap((k) => [k, ...inside(k)]);
        for (let p = byId.get(Number(form.parentId.value)); p; p = byId.get(p.parentId)) { const near = inside(p).find((k) => k.id !== u?.id && k.approverGroupId); if (near) return near.approverGroupId; if (p.kind === 'DEPARTMENT') break; }
        return '';
      };
      const fill = (chosen) => { approver.innerHTML = `<option value="">${say('Choose', 'เลือก')}</option>${groups.map((g) => `<option value="${g.id}" ${g.id === chosen ? 'selected' : ''}>${esc(say(g.nameEn, g.nameTh))}</option>`).join('')}`; };
      const follow = () => { approver.closest('label').hidden = !form.hasRegister.checked; approver.required = form.hasRegister.checked; };
      fill(u?.approverGroupId ?? usual()); follow();
      form.hasRegister.onchange = follow;
      if (!u) form.kind.onchange = form.parentId.onchange = () => fill(usual());
    }
    const error = el.querySelector('.error'), send = async (path, body) => { try { await api(`/teams/${u.id}/${path}`, { method: 'POST', body: { ...body, version: u.version } }); el.close(); toast(say('Saved', 'บันทึกแล้ว')); await reload(); } catch (e) { error.textContent = e.message; } };
    onSubmit(el.querySelector('form'), async (f) => {
      const body = { ...values(f), hasRegister: f.has('hasRegister'), isStaff: f.has('isStaff'), version: u?.version };
      await api(u ? `/teams/${u.id}` : '/teams', { method: u ? 'PUT' : 'POST', body });
      el.close(); toast(say('Saved', 'บันทึกแล้ว')); await reload();
    });
    el.querySelectorAll('[data-move]').forEach((b) => { b.onclick = () => send('move', { direction: b.dataset.move }); });
    el.querySelector('#close')?.addEventListener('click', () => { if (u.closedOn) send('close', {}); else closeUnit(u, () => el.close()); });
  }
  function closeUnit(u, done) {
    const el = dialog(`<h2>${say('Close', 'ปิดหน่วยงาน')} ${esc(say(u.nameEn, u.nameTh))}</h2><form class="form"><p>${say('The unit and its history stay. From this date its members can’t change its KPIs.', 'หน่วยงานและประวัติยังอยู่ ตั้งแต่วันนี้สมาชิกแก้ KPI ของหน่วยงานไม่ได้')}</p>
      <label>${say('Closed from', 'ปิดตั้งแต่')}<input type="date" name="closedOn" value="${today()}" required></label>${buttons('', say('Close unit', 'ปิดหน่วยงาน'))}</form>`);
    onSubmit(el.querySelector('form'), async (f) => { await api(`/teams/${u.id}/close`, { method: 'POST', body: { closedOn: f.get('closedOn'), version: u.version } }); el.close(); done(); toast(say('Saved', 'บันทึกแล้ว')); await reload(); });
  }

  if (admin) main.querySelector('#add').onclick = () => edit(null);
  main.querySelector('#all').onclick = () => { folded.clear(); draw(); };
  main.querySelector('#none').onclick = () => { units.forEach((u) => { if (u.id !== root.id) folded.add(u.id); }); draw(); };
  liveSearch(main.querySelector('#find'), () => { find = main.querySelector('#find').value; draw(); });
  draw();
}
