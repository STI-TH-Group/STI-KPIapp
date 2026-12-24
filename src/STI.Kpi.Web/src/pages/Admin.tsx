import { useState } from 'react';
import { Head, Ic, Note, State } from '../components/ui.tsx';
import { useApp, useLoad } from '../lib/app.tsx';
import type { Period } from '../lib/types.ts';
import { Pager } from './Register.tsx';

type Assign = { roles: { id: number; user: string; role: string; unit: string }[]; entry: { id: number; user: string; kpi: string }[]; kpis: { id: number; code: string; unit: string }[] };
type Log = { at: string; user: string | null; action: string; note: string | null };

export function Admin() {
  const { L, meta } = useApp();
  return <>
    <Head eyebrow="M8" title={L('ตั้งค่าและบันทึกระบบ', 'Settings & audit log')} sub={L('รอบปี กติกาการให้คะแนน หน่วยงาน การมอบหมาย และบันทึกการเปลี่ยนแปลงทุกครั้ง', 'Cycle periods, scoring rules, units, assignments, and a log of every change')} />
    {!meta.me.isAdmin && <Note kind="lock" icon="lock">{L('แก้ไขได้เฉพาะ HR / ผู้ดูแลระบบ', 'Only HR / KPI admin can change settings.')}</Note>}
    <Periods />
    <div className="grid g2"><RulesPanel key={JSON.stringify(meta.rules)} /><Bands /></div>
    {meta.me.isAdmin && <><Units /><Assignments /><Audit /></>}
  </>;
}
function Periods() {
  const { L, meta, mon, act, day } = useApp();
  const [y, setY] = useState(String(meta.cycle + 1));
  const months = meta.periods.filter(p => p.kind === 'month'), on = meta.me.isAdmin;
  const st = { locked: L('ล็อกแล้ว', 'Locked'), closed: L('ปิดแล้ว', 'Closed'), open: L('เปิดรับข้อมูล', 'Open'), planned: L('ยังไม่เปิด', 'Not open') };
  const set = (p: Period, status: string) => {
    if (status === 'locked' && !confirm(L(`ล็อกเดือน ${mon(p.seq)} แล้วเปิดใหม่ไม่ได้ ต้องการล็อกใช่ไหม`, `${mon(p.seq)} cannot be reopened once locked. Lock it?`))) return;
    void act('PUT', `admin/periods/${p.id}`, { status });
  };
  return <section className="panel"><h2>{L('รอบปี', 'Cycle')} {meta.cycle}</h2>
    {!months.length ? <p className="muted">{L('ยังไม่ได้สร้างงวดของปีนี้', 'The periods of this cycle have not been created.')}</p> : <div className="tw"><table><thead><tr><th>{L('เดือน', 'Month')}</th><th>{L('สถานะ', 'Status')}</th><th>{L('ครบกำหนดส่ง', 'Results due')}</th>{on && <th>{L('เปลี่ยนเป็น', 'Change to')}</th>}</tr></thead>
      <tbody>{months.map(p => <tr key={p.id}><td>{mon(p.seq)}</td><td><span className={`chip ${p.status === 'open' ? 'ok' : ''}`}>{p.status === 'locked' && <Ic n="lock" />}{st[p.status]}</span></td>
        <td>{on && p.status !== 'locked' ? <input className="inp" type="date" aria-label={`${L('ครบกำหนดส่ง', 'Results due')} ${mon(p.seq)}`} defaultValue={p.due ?? ''} key={p.due} onBlur={e => { if (e.target.value && e.target.value !== p.due) void act('PUT', `admin/periods/${p.id}`, { due: e.target.value }); }} /> : day(p.due)}</td>
        {on && <td><div className="tools">{p.status === 'planned' && <button className="btn sm" type="button" onClick={() => set(p, 'open')}>{L('เปิดรับข้อมูล', 'Open')}</button>}{p.status === 'open' && <button className="btn sm" type="button" onClick={() => set(p, 'closed')}>{L('ปิดเดือน', 'Close')}</button>}{p.status === 'closed' && <><button className="btn sm" type="button" onClick={() => set(p, 'open')}>{L('เปิดใหม่', 'Reopen')}</button><button className="btn sm" type="button" onClick={() => set(p, 'locked')}>{L('ล็อก', 'Lock')}</button></>}</div></td>}</tr>)}</tbody></table></div>}
    {on && <form className="tools" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); void act('POST', 'admin/cycles', { year: months.length ? Number(y) : meta.cycle }); }}>{months.length > 0 && <input className="inp" type="number" min={2027} max={2100} aria-label={L('ปี', 'Year')} value={y} onChange={e => setY(e.target.value)} style={{ width: 100 }} />}<button className="btn" type="submit"><Ic n="calendar-plus" />{months.length ? L('สร้างรอบปีใหม่', 'Create a new cycle') : L('สร้างงวดของปีนี้', 'Create the periods')}</button><span className="muted small">{L('วันครบกำหนดนับ จันทร์–ศุกร์ ถ้าตรงวันหยุดให้แก้วันที่ในตาราง', 'Due dates count Monday to Friday; correct them in the table for public holidays.')}</span></form>}
    {on && <Reopen />}
  </section>;
}
function Reopen() {
  const { L, N, meta, mon, act } = useApp();
  const [u, setU] = useState('');
  return meta.openMonth == null ? null : <form className="tools" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); void act('POST', `admin/reopen-entry?cycle=${meta.cycle}`, { unit: u, month: meta.openMonth }); }}><span>{L(`ให้ทีมแก้ผลเดือน ${mon(meta.openMonth)} ที่ส่งแล้ว:`, `Let a team change the ${mon(meta.openMonth)} results it sent:`)}</span><select className="sel" required aria-label={L('ทีม', 'Team')} value={u} onChange={e => setU(e.target.value)}><option value="">{L('— เลือก —', '— Choose —')}</option>{meta.units.filter(x => x.hasKpis).map(x => <option key={x.code} value={x.code}>{N(x)}</option>)}</select><button className="btn" type="submit">{L('เปิดใหม่', 'Reopen')}</button></form>;
}
function RulesPanel() {
  const { L, meta, act } = useApp();
  const [r, setR] = useState({ green: String(meta.rules.green), amber: String(meta.rules.amber), cap: String(meta.rules.cap) }), on = meta.me.isAdmin;
  const f = (k: 'green' | 'amber' | 'cap', t: string) => <label className="f">{t}<input className="inp" type="number" step="any" required value={r[k]} disabled={!on} onChange={e => setR({ ...r, [k]: e.target.value })} /></label>;
  return <section className="panel"><h2>{L('กติกาสถานะ (เขียว เหลือง แดง)', 'Status rules (green, amber, red)')}</h2>
    <form onSubmit={e => { e.preventDefault(); void act('PUT', `admin/rules?cycle=${meta.cycle}`, { green: Number(r.green), amber: Number(r.amber), cap: Number(r.cap) }); }}><div className="grid g3">{f('green', L('เขียว ตั้งแต่ (%)', 'Green from (%)'))}{f('amber', L('เหลือง ตั้งแต่ (%)', 'Amber from (%)'))}{f('cap', L('เพดานความสำเร็จ (%)', 'Achievement cap (%)'))}</div>
      <p className="muted small">{L('บันทึกแล้วคำนวณใหม่ทุกเดือนที่ยังไม่ล็อก เดือนที่ล็อกแล้วคงเดิม ยิ่งสูงยิ่งดี: ผล ÷ เป้า · ยิ่งต่ำยิ่งดี: เป้า ÷ ผล', 'Saving recalculates every month that is not locked; locked months stay as they are. Higher is better: result ÷ target · lower is better: target ÷ result.')}</p>{on && <button className="btn pri" type="submit">{L('บันทึกกติกา', 'Save rules')}</button>}</form></section>;
}
function Bands() {
  const { L, meta } = useApp(), b = [...meta.rules.bands].sort((x, y) => y.minAchievement - x.minAchievement);
  return <section className="panel"><h2>{L('คะแนน 1–5', 'Scores 1–5')}</h2><div className="tw"><table><thead><tr><th>{L('ความสำเร็จ', 'Achieved')}</th><th className="n">{L('คะแนน', 'Score')}</th></tr></thead><tbody>{b.map(x => <tr key={x.score}><td>≥ {x.minAchievement}%</td><td className="n">{x.score}</td></tr>)}<tr><td>&lt; {b.at(-1)?.minAchievement}%</td><td className="n">1</td></tr></tbody></table></div></section>;
}
function Units() {
  const { L, N, meta, act, unit } = useApp();
  const [f, setF] = useState({ code: '', nameTh: '', nameEn: '', parent: '' });
  const lv = { company: L('บริษัท', 'Company'), division: L('ฝ่าย', 'Division'), team: L('ทีม', 'Team') };
  return <section className="panel"><h2>{L('หน่วยงาน', 'Units')} <small>{meta.units.length}</small></h2>
    <div className="tools" style={{ marginBottom: 12 }}>{meta.units.map(u => <span key={u.code} className="chip" title={`${lv[u.level]}${u.parent ? ` · ${N(unit(u.parent))}` : ''}`}>{u.code} · {N(u)}</span>)}</div>
    <form className="rowform" onSubmit={async e => { e.preventDefault(); if (await act('POST', 'admin/org-units', f)) setF({ code: '', nameTh: '', nameEn: '', parent: f.parent }); }}>
      <label className="f">{L('ชื่อไทย / อังกฤษ', 'Thai / English name')}<span className="grid g2"><input className="inp" required placeholder={L('ไทย', 'Thai')} aria-label={L('ชื่อไทย', 'Thai name')} value={f.nameTh} onChange={e => setF({ ...f, nameTh: e.target.value })} /><input className="inp" required placeholder={L('อังกฤษ', 'English')} aria-label={L('ชื่ออังกฤษ', 'English name')} value={f.nameEn} onChange={e => setF({ ...f, nameEn: e.target.value })} /></span></label>
      <label className="f">{L('รหัส', 'Code')}<input className="inp" required maxLength={10} value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
      <label className="f">{L('อยู่ภายใต้', 'Under')}<select className="sel" required={meta.units.length > 0} value={f.parent} onChange={e => setF({ ...f, parent: e.target.value })}><option value="">{L('— เลือก —', '— Choose —')}</option>{meta.units.filter(u => u.level !== 'team').map(u => <option key={u.code} value={u.code}>{N(u)}</option>)}</select></label><button className="btn" type="submit"><Ic n="plus" />{L('เพิ่ม', 'Add')}</button></form></section>;
}
function Assignments() {
  const { L, N, meta, act, unit } = useApp();
  const { data, error } = useLoad<Assign>(`admin/assignments?cycle=${meta.cycle}`);
  const [f, setF] = useState({ username: '', role: 'owner', unit: '', kpiId: '' });
  const role: Record<string, string> = { owner: L('เจ้าของ KPI', 'KPI owner'), reviewer: L('ผู้ตรวจ', 'Reviewer'), member: L('สมาชิก (ดูได้)', 'Member (can view)'), entry: L('ผู้บันทึกข้อมูล', 'Data entry') };
  const x = (kind: string, id: number, what: string) => <button className="linkish" type="button" aria-label={`${L('ยกเลิก', 'Remove')} ${what}`} onClick={() => { if (confirm(`${L('ยกเลิก', 'Remove')} ${what}?`)) void act('DELETE', `admin/assignments/${kind}/${id}`); }}><Ic n="x-lg" /></button>;
  return <section className="panel"><h2>{L('การมอบหมาย', 'Assignments')} <small>{L('ใครเป็นเจ้าของ ผู้ตรวจ หรือผู้บันทึกของหน่วยงานไหน', 'who owns, reviews or enters results for which unit')}</small></h2>
    {!data ? <State error={error} /> : <>
      <div className="tw" style={{ marginBottom: 12 }}><table><thead><tr><th>{L('ชื่อผู้ใช้', 'Username')}</th><th>{L('บทบาท', 'Role')}</th><th>{L('หน่วยงาน / KPI', 'Unit / KPI')}</th><th /></tr></thead><tbody>
        {data.roles.map(r => <tr key={`r${r.id}`}><td>{r.user}</td><td>{role[r.role] ?? r.role}</td><td>{N(unit(r.unit))}</td><td className="n">{x('role', r.id, `${r.user} · ${r.unit}`)}</td></tr>)}{data.entry.map(r => <tr key={`e${r.id}`}><td>{r.user}</td><td>{role.entry}</td><td className="code">{r.kpi}</td><td className="n">{x('entry', r.id, `${r.user} · ${r.kpi}`)}</td></tr>)}
        {!data.roles.length && !data.entry.length && <tr><td colSpan={4} className="muted">{L('ยังไม่มีการมอบหมาย', 'No assignments yet.')}</td></tr>}</tbody></table></div>
      <form className="tools" onSubmit={async e => { e.preventDefault(); if (await act('POST', `admin/assignments?cycle=${meta.cycle}`, { ...f, kpiId: f.role === 'entry' && f.kpiId ? Number(f.kpiId) : null })) setF({ ...f, username: '' }); }}>
        <input className="inp" required placeholder={L('ชื่อผู้ใช้ AD', 'AD username')} aria-label={L('ชื่อผู้ใช้ AD', 'AD username')} value={f.username} onChange={e => setF({ ...f, username: e.target.value })} />
        <select className="sel" aria-label={L('บทบาท', 'Role')} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{Object.entries(role).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="sel" required aria-label={L('หน่วยงาน', 'Unit')} value={f.unit} onChange={e => setF({ ...f, unit: e.target.value, kpiId: '' })}><option value="">{L('— หน่วยงาน —', '— Unit —')}</option>{meta.units.map(u => <option key={u.code} value={u.code}>{N(u)}</option>)}</select>
        {f.role === 'entry' && <select className="sel" aria-label="KPI" value={f.kpiId} onChange={e => setF({ ...f, kpiId: e.target.value })}><option value="">{L('ทุก KPI ของหน่วยงาน', 'Every KPI of the unit')}</option>{data.kpis.filter(k => k.unit === f.unit).map(k => <option key={k.id} value={k.id}>{k.code}</option>)}</select>}
        <button className="btn" type="submit"><Ic n="plus" />{L('มอบหมาย', 'Assign')}</button></form></>}
  </section>;
}
function Audit() {
  const { L, day } = useApp();
  const [p, setP] = useState(1), [q, setQ] = useState('');
  const { data, page, error } = useLoad<Log[]>(`admin/audit?page=${p}&search=${encodeURIComponent(q)}`);
  return <section className="panel"><h2>{L('บันทึกการเปลี่ยนแปลง', 'Audit log')} <small>{L('ทุกการสร้าง แก้ไข อนุมัติ และลงนาม', 'every create, change, approval and sign-off')}</small></h2>
    <input className="inp" type="search" aria-label={L('ค้นหา', 'Search')} placeholder={L('ค้นหาชื่อผู้ใช้หรือรายการ', 'Search user or entry')} value={q} onChange={e => { setQ(e.target.value); setP(1); }} style={{ marginBottom: 12 }} />
    {!data ? <State error={error} /> : <ul className="hist">{data.map((l, i) => <li key={i}><span>{day(l.at)} {l.at.slice(11, 16)}</span><span><b>{l.user ?? '—'}</b> · {l.note ?? l.action}</span></li>)}</ul>}{page && <Pager page={page} go={setP} />}</section>;
}
