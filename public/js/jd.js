// Team JDs: the role of a team, its role items R1–R4, its work points, and the KPIs that measure each work point.
import { say } from './lang.js';
import { changesCard, missingName, versionBar } from './approvals.js';
import { named, api, badgeOf, buttons, dialog, empty, esc, onSubmit, toast, values } from './lib.js';

const STATUS = { DRAFT: [say('Draft', 'ร่าง'), 'warn'], SUBMITTED: [say('Submitted', 'ส่งแล้ว'), 'info'], APPROVED: [say('Approved', 'อนุมัติแล้ว'), 'ok'], SUPERSEDED: [say('Superseded', 'มีฉบับใหม่แล้ว'), 'off'] };
const statusBadge = (j) => (j.status ? badgeOf(j.versionNo ? [`${say('Version', 'ฉบับที่')} ${j.versionNo} · ${STATUS[j.status][0]}`, STATUS[j.status][1]] : STATUS[j.status]) : badgeOf([say('No JD yet', 'ยังไม่มี JD'), 'off']));
const both = (th, en) => { const text = say(en, th); return text ? `<p>${esc(text)}</p>` : ''; };
const kpiChip = (k) => `<a class="map-kpi ${k.type === 'GOAL_KPI' ? 'goal' : 'base'}" href="#library/${k.id}">${named(k)}</a>`;

export async function jdPage(main, me, id, tab) {
  if (id && /^\d+$/.test(id)) return teamPage(main, me, id, tab === 'revision');
  const teams = await api('/jds'), sum = (key) => teams.reduce((n, t) => n + t[key], 0), mine = new Set([...me.manages, ...me.teams].map((t) => t.id));
  const card = (t) => `<a class="card jd-team" href="#jd/${t.id}"><span class="jd-top"><b>${esc(say(t.nameEn, t.nameTh))}</b>${statusBadge(t)}</span><small>${esc(t.aboveEn ?? '')}</small>
    ${both(t.roleTh, t.roleEn)}${t.status && !t.roleTh && !t.roleEn ? `<p class="late">${say('Role not written yet', 'ยังไม่ได้เขียนบทบาท')}</p>` : ''}
    ${t.status ? `<small>${t.items ? `R1–R${t.items}` : `<span class="late">${say('No role items', 'ยังไม่มีข้อบทบาท')}</span>`} · ${t.duties} ${say('work points', 'งาน')} · ${t.measured} ${say('with a KPI', 'มี KPI')}</small>` : ''}</a>`;
  main.innerHTML = `<div class="head"><div><h1>${say('Team JD', 'JD ของทีม')}</h1><p class="sub">${say('Each team’s role and work, the reason for its Base KPIs', 'บทบาทและงานของแต่ละทีม ซึ่งเป็นเหตุผลของ KPI พื้นฐาน')}</p></div></div>
    ${teams.length ? `<p class="count">${say(`${teams.filter((x) => x.status).length} of ${teams.length} teams have a JD: ${sum('duties')} work points, ${sum('measured')} with a KPI`, `${teams.filter((x) => x.status).length} จาก ${teams.length} ทีมมี JD: งาน ${sum('duties')} ข้อ มี KPI วัด ${sum('measured')} ข้อ`)}</p><div class="jd-teams">${[...teams].sort((a, b) => mine.has(b.id) - mine.has(a.id)).map(card).join('')}</div>` : empty('bi-person-workspace', say('No team keeps a list yet', 'ยังไม่มีทีม'))}`;
}

// What a new version is compared on: the head, each role item and each work point by its name.
const facts = (jd, codes) => new Map([[say('Role, English', 'บทบาท อังกฤษ'), jd.roleEn], [say('Role, Thai', 'บทบาท ไทย'), jd.roleTh], [say('Main customers, English', 'ลูกค้าหลัก อังกฤษ'), jd.customersEn], [say('Main customers, Thai', 'ลูกค้าหลัก ไทย'), jd.customersTh], [say('Not our job, English', 'ไม่ใช่งานของทีม อังกฤษ'), jd.notOursEn], [say('Not our job, Thai', 'ไม่ใช่งานของทีม ไทย'), jd.notOursTh],
  ...jd.items.map((i) => [`R${i.no}`, [i.textTh, i.textEn].filter(Boolean).join('\n')]),
  ...jd.duties.map((d) => [`${say('Work point', 'งาน')}: ${say(d.nameEn, d.nameTh)}`, [d.nameTh, d.nameEn, d.descriptionTh, d.descriptionEn, d.deliversTh, d.deliversEn, d.frequencyTh, d.frequencyEn, d.noteTh, d.noteEn, d.roles.map((r) => `R${r}`).join(', '), d.kpis.map((k) => codes.get(k)?.code).join(', '), d.isSuggested && say('Suggested', 'ข้อเสนอ')].filter(Boolean).join('\n')])]);
async function teamPage(main, me, id, revision = false) {
  const jd = await api(`/jds/${id}${revision ? '?revision=1' : ''}`), missing = [!(jd.roleEn || jd.roleTh) && 'role', !jd.items.length && 'items', !jd.duties.length && 'duties', jd.duties.some((d) => d.isSuggested) && 'suggested'].filter(Boolean), bar = versionBar(jd, 'jd', id, !missing.length), old = jd.revision.isRevision ? await api(`/jds/${id}`) : null, kpi = new Map(jd.kpis.map((k) => [k.id, k])), { items, duties, gaps } = jd, first = (d) => d.roles[0] ?? 0;
  const duty = (d) => { const i = duties.indexOf(d); return `<li class="map-action ${d.kpis.length ? '' : 'gap'}"><div class="duty-name"><span><b>${esc(say(d.nameEn, d.nameTh))}</b> ${d.roles.length > 1 ? d.roles.map((r) => `<span class="badge">R${r}</span>`).join(' ') : ''}${d.isSuggested ? ` <span class="badge info">${say('Suggested, to confirm', 'ข้อเสนอ รอทีมยืนยัน')}</span>` : ''}</span>${jd.canEdit ? `<button class="btn" data-duty="${i}" title="${say('Edit', 'แก้ไข')}" aria-label="Edit work point ${i + 1}"><i class="bi bi-pencil"></i></button>` : ''}</div>
    ${both(d.descriptionTh, d.descriptionEn)}
    ${[[say('Delivers', 'ส่งมอบ'), d.deliversTh, d.deliversEn], [say('How often', 'ความถี่'), d.frequencyTh, d.frequencyEn], [say('Note', 'หมายเหตุ'), d.noteTh, d.noteEn]].filter(([, a, b]) => a || b).map(([label, a, b]) => `<details><summary>${label}</summary>${both(a, b)}</details>`).join('')}
    ${d.kpis.length ? `<div class="map-kpis">${d.kpis.map((k) => kpiChip(kpi.get(k))).join('')}</div>` : `<span class="badge warn">${say('No KPI', 'ยังไม่มี KPI')}</span>`}</li>`; };
  const group = (no, head) => { const list = duties.filter((d) => first(d) === no), also = no ? duties.filter((d) => d.roles.includes(no) && first(d) !== no) : []; return no || list.length ? `<section class="card jd-item">${head}<ul class="plain">${list.map(duty).join('')}</ul>${also.length ? `<p class="sub">${say('Also served by', 'งานอื่นที่เกี่ยวข้อง')}: ${also.map((d) => esc(say(d.nameEn, d.nameTh))).join(', ')}</p>` : ''}${no && !list.length && !also.length ? `<span class="badge warn">${say('No work point yet', 'ยังไม่มีงานรองรับ')}</span>` : ''}</section>` : ''; };
  const side = (title, a, b) => `<section class="card"><h2>${title}</h2>${both(a, b) || `<p><span class="missing">${say('Not written yet', 'ยังไม่ได้ระบุ')}</span></p>`}</section>`;
  main.innerHTML = `<p><a class="back" href="#jd"><i class="bi bi-arrow-left"></i> ${say('Team JD', 'JD ของทีม')}</a></p>
    <div class="head"><div><h1>${esc(say(jd.unit.nameEn, jd.unit.nameTh))}</h1><div class="names">${statusBadge(jd)}</div></div>${jd.canEdit ? `<div class="names"><button class="btn" id="head"><i class="bi bi-pencil"></i>${say('Role and R1–R4', 'บทบาท')}</button><button class="btn primary" id="add"><i class="bi bi-plus-lg"></i>${say('Work point', 'เพิ่มงาน')}</button></div>` : ''}${bar.actions ? `<div class="names">${bar.actions}</div>` : ''}</div>
    ${bar.notes}${jd.canEdit && jd.status && missing.length ? `<p class="notice"><i class="bi bi-exclamation-circle"></i><span>${say('Needed before it can be submitted', 'ต้องกรอกก่อนส่งอนุมัติ')}: ${missing.map((m) => missingName(m)).join(', ')}</span></p>` : ''}
    ${old ? changesCard(compare(facts(old, new Map(old.kpis.map((k) => [k.id, k]))), facts(jd, kpi))) : ''}
    ${jd.status || jd.canEdit ? '' : empty('bi-person-workspace', say('This team has no JD yet', 'ทีมนี้ยังไม่มี JD'))}
    ${jd.status ? `<section class="card map-vision jd-role"><small>${say('Role of the team', 'บทบาทของทีม')}</small>${jd.roleTh || jd.roleEn ? `<p class="lead">${esc(say(jd.roleEn, jd.roleTh))}</p>` : `<p><span class="missing">${say('Not written yet', 'ยังไม่ได้ระบุ')}</span></p>`}</section>
    <div class="cards-2 map-direction">${side(say('Main customers', 'ลูกค้าหลักของทีม'), jd.customersTh, jd.customersEn)}${side(say('Not our job', 'ไม่ใช่งานของทีม'), jd.notOursTh, jd.notOursEn)}</div>
    ${gaps.duties || gaps.kpis.length || gaps.items.length ? `<div class="notice"><i class="bi bi-exclamation-circle"></i><div>${[gaps.duties && `${say(`${gaps.duties} of ${duties.length} work points have no KPI`, `งาน ${gaps.duties} จาก ${duties.length} ข้อยังไม่มี KPI`)}`, gaps.items.length && `${say('No work point for', 'ยังไม่มีงานรองรับข้อ')} ${gaps.items.map((n) => `R${n}`).join(', ')}`].filter(Boolean).map((t) => `<p>${t}</p>`).join('')}${gaps.kpis.length ? `<p>${say('Base KPIs without a work point as their reason', 'KPI พื้นฐานที่ยังไม่ผูกกับงาน')}:</p><div class="map-kpis">${gaps.kpis.map((k) => kpiChip(kpi.get(k))).join('')}</div>` : ''}</div></div>` : ''}
    ${items.length ? '' : `<p class="notice"><i class="bi bi-exclamation-circle"></i><span>${say('Role items R1–R4 are not written yet', 'ยังไม่ได้เขียนข้อบทบาท R1–R4')}</span></p>`}
    ${items.map((i) => group(i.no, `<h2><span class="badge info">R${i.no}</span> ${esc(say(i.textEn, i.textTh))}</h2>`)).join('')}
    ${group(0, `<h2>${say('Not tied to a role item', 'งานที่ไม่ผูกกับข้อบทบาท')}</h2>`)}
    ${bar.history}${jd.sourceDoc ? `<p class="note-below sub">${say('Imported as a draft from', 'นำเข้าเป็นร่างจาก')}: ${esc(jd.sourceDoc)}</p>` : ''}` : ''}`;

  // Every change saves the whole draft, so the server can check that it still fits together.
  const save = async (change, el) => { const { roleEn, roleTh, customersEn, customersTh, notOursEn, notOursTh } = jd; await api(`/jds/${id}`, { method: 'PUT', body: { version: jd.version, roleEn, roleTh, customersEn, customersTh, notOursEn, notOursTh, items, duties, ...change } }); el.close(); toast(say('Saved', 'บันทึกแล้ว')); await teamPage(main, me, id, revision); };
  bar.bind(main, () => teamPage(main, me, id, revision));
  main.querySelector('#head')?.addEventListener('click', () => headDialog(jd, save));
  main.querySelector('#add')?.addEventListener('click', () => dutyDialog(jd, null, save));
  main.querySelectorAll('[data-duty]').forEach((b) => { b.onclick = () => dutyDialog(jd, Number(b.dataset.duty), save); });
}

const compare = (a, b) => [...new Set([...a.keys(), ...b.keys()])].map((k) => [k, a.get(k), b.get(k)]);
const area = (label, name, value, rows = 3) => `<label>${label}<textarea name="${name}" rows="${rows}" maxlength="6000">${esc(value)}</textarea></label>`;
const pair = (en, th, name, d, rows) => area(say(`${en}, English`, `${th} อังกฤษ`), `${name}En`, d?.[`${name}En`], rows) + area(say(`${en}, Thai`, `${th} ไทย`), `${name}Th`, d?.[`${name}Th`], rows);

function headDialog(jd, save) {
  const top = Math.max(4, ...jd.items.map((i) => i.no)), item = (no) => jd.items.find((i) => i.no === no);
  const el = dialog(`<h2>${say('Role and R1–R4', 'บทบาทและข้อบทบาท')}<br><small>${esc(say(jd.unit.nameEn, jd.unit.nameTh))}</small></h2><form class="form two">${pair('Role of the team', 'บทบาทของทีม', 'role', jd, 4)}
    ${Array.from({ length: top }, (_, i) => i + 1).map((no) => area(`R${no}, ${say('English', 'อังกฤษ')}`, `r${no}En`, item(no)?.textEn, 2) + area(`R${no}, ${say('Thai', 'ไทย')}`, `r${no}Th`, item(no)?.textTh, 2)).join('')}
    ${pair('Main customers', 'ลูกค้าหลัก', 'customers', jd)}${pair('Not our job', 'ไม่ใช่งานของทีม', 'notOurs', jd)}${buttons()}</form>`);
  el.classList.add('large');
  onSubmit(el.querySelector('form'), async (f) => {
    const v = values(f), items = Array.from({ length: top }, (_, i) => ({ no: i + 1, textEn: v[`r${i + 1}En`].trim(), textTh: v[`r${i + 1}Th`].trim() })).filter((i) => i.textEn || i.textTh), left = new Set(items.map((i) => i.no));
    await save({ roleEn: v.roleEn, roleTh: v.roleTh, customersEn: v.customersEn, customersTh: v.customersTh, notOursEn: v.notOursEn, notOursTh: v.notOursTh, items, duties: jd.duties.map((d) => ({ ...d, roles: d.roles.filter((r) => left.has(r)) })) }, el);
  });
}

function dutyDialog(jd, index, save) {
  const d = index === null ? null : jd.duties[index], tick = (name, value, on, html) => `<label><input type="checkbox" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${html}</span></label>`;
  const el = dialog(`<h2>${d ? say('Work point', 'งานของทีม') : say('New work point', 'เพิ่มงานของทีม')}<br><small>${esc(say(jd.unit.nameEn, jd.unit.nameTh))}</small></h2><form class="form two">${area(say('Name, English', 'ชื่องาน อังกฤษ'), 'nameEn', d?.nameEn, 1)}${area(say('Name, Thai', 'ชื่องาน ไทย'), 'nameTh', d?.nameTh, 1)}
    <fieldset class="wide"><legend>${say('Role items it serves', 'ข้อบทบาทที่เกี่ยวข้อง')}</legend><div class="pick">${jd.items.map((i) => tick('roles', i.no, d?.roles.includes(i.no), `<b>R${i.no}</b> ${esc(say(i.textEn, i.textTh))}`)).join('') || `<p class="sub">${say('Write R1–R4 first', 'กรุณาเขียน R1–R4 ก่อน')}</p>`}</div></fieldset>
    ${pair('Description', 'รายละเอียด', 'description', d)}${pair('Delivers', 'ส่งมอบ', 'delivers', d, 2)}${pair('How often', 'ความถี่', 'frequency', d, 1)}
    <fieldset class="wide"><legend>${say('KPIs that measure it', 'KPI ที่วัดงานนี้')}</legend><div class="pick">${jd.kpis.map((k) => tick('kpis', k.id, d?.kpis.includes(k.id), `${named(k)} <small>${say(...(k.type === 'GOAL_KPI' ? ['Goal KPI', 'KPI ตามเป้าหมาย'] : ['Base KPI', 'KPI พื้นฐาน']))}</small>`)).join('') || `<p class="sub">${say('No KPI registered for this team yet', 'ยังไม่มี KPI ของทีมในคลัง')}</p>`}</div></fieldset>
    ${pair('Note, such as why it needs no KPI', 'หมายเหตุ เช่น เหตุผลที่ไม่ต้องมี KPI', 'note', d, 2)}
    ${d?.isSuggested ? `<label class="wide check"><input type="checkbox" name="confirmed" value="1"> <span>${say('The team confirms this work point', 'ทีมยืนยันงานข้อนี้')}</span></label>` : ''}
    ${buttons(d ? `<button class="btn" type="button" id="remove"><i class="bi bi-trash"></i>${say('Remove', 'ลบ')}</button>` : '')}</form>`);
  el.classList.add('large');
  onSubmit(el.querySelector('form'), async (f) => {
    const { roles: _r, kpis: _k, confirmed, ...text } = values(f), next = { ...text, roles: f.getAll('roles').map(Number), kpis: f.getAll('kpis').map(Number), isSuggested: Boolean(d?.isSuggested) && !confirmed };
    await save({ duties: d ? jd.duties.map((x, i) => (i === index ? next : x)) : [...jd.duties, next] }, el);
  });
  const remove = el.querySelector('#remove');
  if (remove) remove.onclick = async () => { // asks once more, on the button itself
    if (!remove.dataset.sure) { remove.dataset.sure = 1; remove.innerHTML = say('Remove for sure?', 'ยืนยันลบ'); return; }
    try { await save({ duties: jd.duties.filter((_, i) => i !== index) }, el); } catch (e) { el.querySelector('.error').textContent = e.message; }
  };
}
