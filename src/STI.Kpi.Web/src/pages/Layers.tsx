import { useState } from 'react';
import { Chart } from '../components/Chart.tsx';
import { Dot, Head, Ic, Name, Note, rowProps, State } from '../components/ui.tsx';
import { useApp, useLoad } from '../lib/app.tsx';
import type { BaseData, BaseKpi } from '../lib/types.ts';

const DEC: Record<string, [string, string]> = { keep: ['คงไว้', 'Keep'], fix: ['ปรับปรุง', 'Fix'], link: ['เชื่อมเป้าหมาย', 'Link to goal'], merge: ['รวม', 'Merge'], retire: ['เลิกใช้เป็น KPI', 'Retire as KPI'], add: ['เพิ่ม', 'Add'] };
const RES: Record<string, [string, string, string]> = { met: ['ผ่านทุกเดือน', 'Met every month', 'good'], mix: ['ผ่านบางเดือน', 'Met some months', 'warn'], miss: ['ไม่ผ่านทุกเดือน', 'Missed every month', 'bad'], none: ['ไม่มีตัวเลข / เป้าไม่ชัด', 'No figure / unclear target', 'none'] };
const goal = (s: string) => (s === 'G' ? 'GOAL' : s);
export function useBase() {
  const { data, error } = useLoad<BaseData>('base-kpis');
  return { data, error, kpis: data?.kpis.map((k): BaseKpi => ({ ...k.detail, dec: k.decision })) ?? [] };
}
const DecChip = ({ d }: { d: string }) => { const { L } = useApp(); return <span className={`chip d-${d}`}>{L(...(DEC[d] ?? [d, d]))}</span>; };
function DecSelect({ b }: { b: BaseKpi }) {
  const { L, act } = useApp();
  return <select className="sel" aria-label={`${L('ข้อเสนอ', 'Proposed')} ${b.c}`} value={b.dec} onClick={e => e.stopPropagation()} onChange={e => act('PUT', `base-kpis/${b.c}/decision`, { decision: e.target.value })}>{Object.entries(DEC).map(([k, v]) => <option key={k} value={k}>{L(...v)}</option>)}</select>;
}
const Strip = ({ b }: { b: BaseKpi }) => { const { mon } = useApp(); return <span className="strip" aria-hidden="true">{b.fl.map((f, i) => <i key={i} className={f} title={`${mon(i + 1)} 2026: ${b.m[i] || '—'}`} />)}</span>; };
const ResPill = ({ b }: { b: BaseKpi }) => { const { L } = useApp(); return <span className={`pill ${RES[b.st][2]}`}>{L(b.sTh, b.sEn)}</span>; };
const Links = ({ b }: { b: BaseKpi }) => (b.lk.length ? <span className="tools">{b.lk.map(s => <span key={s} className="chip s">{goal(s)}</span>)}</span> : <span className="muted">—</span>);

export function Layers() {
  const { L, N, meta, open } = useApp();
  const { data, error, kpis: ks } = useBase();
  const [tab, setTab] = useState<'strat' | 'dept'>('strat'), [f, setF] = useState({ q: '', dept: '', link: '', st: '', dec: '' });
  if (!data) return <State error={error} />;
  const n = (s: string) => ks.filter(b => b.st === s).length, linked = ks.filter(b => b.lk.length).length, unl = ks.filter(b => !b.lk.length);
  const dept = (id: string) => data.depts.find(d => d.id === id);
  const item = (b: BaseKpi) => <button key={b.c} className="bk" type="button" onClick={() => open({ t: 'base', id: b.c })}><span className="lbl"><b>{N(b)}</b><em>{b.c} · {L(dept(b.d)?.sth ?? b.d, dept(b.d)?.sen ?? b.d)}</em></span><span className="meta"><Strip b={b} /><DecChip d={b.dec} /></span></button>;
  const q = f.q.trim().toLowerCase();
  const rows = ks.filter(b => (!f.dept || b.d === f.dept) && (!f.link || (f.link === 'NONE' ? !b.lk.length : b.lk.includes(f.link))) && (!f.st || b.st === f.st) && (!f.dec || b.dec === f.dec) && (!q || `${b.c} ${b.th} ${b.en}`.toLowerCase().includes(q)));
  const sel = (k: 'dept' | 'link' | 'st' | 'dec', label: string, opts: [string, string][]) => <select className="sel" aria-label={label} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{label}</option>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
  const legend = <div className="legend">{[['g', L('ผ่านเป้า', 'Met')], ['b', L('ไม่ผ่าน', 'Missed')], ['p', L('PASS อย่างเดียว / เป้าไม่ชัด', 'PASS only / unclear target')], ['', L('ไม่มีผล', 'No result')]].map(([c, t]) => <span key={t}><span className="strip"><i className={c} /></span> {t}</span>)}<span>{L('ม.ค.–ธ.ค. 2026', 'Jan–Dec 2026')}</span></div>;
  const strats = meta.strategies.length ? meta.strategies : [];
  return <>
    <Head eyebrow={L('ทบทวน KPI พื้นฐาน', 'Base KPI review')} title={L('KPI เป้าหมาย + KPI พื้นฐานของฝ่าย', 'Goal KPIs + department base KPIs')} sub={L('KPI เป้าหมายจากกลยุทธ์ v3 วางคู่กับ KPI ที่แต่ละฝ่ายใช้อยู่ในปี 2026', 'The v3 goal KPIs side by side with the KPIs each department uses in 2026')}>
      <div className="month-tabs" role="group" aria-label={L('มุมมอง', 'View')}><button type="button" aria-pressed={tab === 'strat'} onClick={() => setTab('strat')}>{L('ตามเป้าหมาย / กลยุทธ์', 'By goal / strategy')}</button><button type="button" aria-pressed={tab === 'dept'} onClick={() => setTab('dept')}>{L('ตามฝ่าย', 'By department')}</button></div>
    </Head>
    <Note icon="database-check">{L('KPI พื้นฐานในหน้านี้เป็นข้อมูลจริง: KPI 60 ตัวของ 13 ฝ่าย จากทะเบียน S-DC-01 และรายงาน QMS KPI 2026 (ข้อมูลถึง 29 ต.ค. 2026) ส่วน KPI เป้าหมายเป็นตัวอย่างใน v3 ที่ยังไม่มีค่าฐานและเป้า ข้อเสนอเป็นจุดเริ่มต้นให้แต่ละฝ่ายยืนยันหรือเปลี่ยน', 'The base KPIs here are real data: 60 KPIs from 13 departments, from the S-DC-01 register and the QMS KPI 2026 report (as of 29 Oct 2026). The goal KPIs are the v3 samples, still without baselines or targets. Proposed decisions are a starting point for each division to confirm or change.')}</Note>
    <div className="grid g5">
      <div className="tile"><span><Ic n="bullseye" />{L('KPI เป้าหมาย (v3)', 'Goal KPIs (v3)')}</span><b>{data.goals.length}</b></div>
      <div className="tile"><span><Ic n="building" />{L('KPI พื้นฐาน 2026', 'Base KPIs 2026')}</span><b>{ks.length}</b><span>{data.depts.length} {L('ฝ่าย', 'departments')}</span></div>
      <div className="tile"><span><Ic n="link-45deg" />{L('เชื่อมกับ v3 ได้', 'Link to v3')}</span><b>{linked}</b><span>{L('ไม่เชื่อม', 'not linked')} {ks.length - linked}</span></div>
      <div className="tile"><span><Dot r="green" title="" />{L('ผ่านทุกเดือน', 'Met every month')}</span><b>{n('met')}</b><span>{L('บางเดือน', 'some months')} {n('mix')}</span></div>
      <div className="tile"><span><Dot r="red" title="" />{L('ไม่ผ่านทุกเดือน / ไม่มีตัวเลข', 'Missed every month / no figure')}</span><b>{n('miss') + n('none')}</b><span>{L('ไม่ผ่าน', 'missed')} {n('miss')} · {L('ไม่มีตัวเลข', 'no figure')} {n('none')}</span></div>
    </div>
    <div className="tools"><span className="muted">{L('ข้อเสนอเบื้องต้น:', 'Proposed so far:')}</span>{Object.keys(DEC).map(k => [k, ks.filter(b => b.dec === k).length] as const).filter(x => x[1]).map(([k, c]) => <span key={k} className={`chip d-${k}`}>{L(...DEC[k])} {c}</span>)}</div>
    {legend}
    {tab === 'strat' ? <>
      {strats.map(s => { const gs = data.goals.filter(g => g.s === s.code), bs = ks.filter(b => b.lk.includes(s.code)); return <section className="layer" key={s.code}>
        <header><b>{goal(s.code)}</b><span>{N(s)}</span><small>{L(`KPI เป้าหมาย ${gs.length} · KPI พื้นฐานที่เกี่ยวข้อง ${bs.length}`, `${gs.length} goal KPIs · ${bs.length} related base KPIs`)}</small></header>
        <div className="lcol"><h3><Ic n="bullseye" />{L('KPI เป้าหมาย (v3 · สภากลยุทธ์กำลังสรุป)', 'Goal KPIs (v3 · Council to settle)')}</h3><ul className="gk">{gs.map(g => <li key={g.en}><span className="t">{N(g)}</span><span className="tg">{L(g.tTh, g.tEn)}</span><span className="by">{g.by.length ? <><Ic n="arrow-return-right" />{L('วัดอยู่แล้ว:', 'Already measured by:')} {g.by.map(c => <button key={c} className="chip" type="button" onClick={() => open({ t: 'base', id: c })}>{c}</button>)}</> : <span className="chip draft">{L('ยังไม่มี KPI ฝ่ายวัด ต้องเก็บข้อมูลใหม่', 'No department KPI yet: new data needed')}</span>}</span></li>)}</ul></div>
        <div className="lcol"><h3><Ic n="building" />{L('KPI พื้นฐานของฝ่ายที่เกี่ยวข้อง', 'Related department base KPIs')} <span className="real">{L('ผลจริง 2026', '2026 actuals')}</span></h3>{bs.map(item)}{!bs.length && <p className="muted">{L('ยังไม่มี KPI ของฝ่ายใดวัดเรื่องนี้', 'No department KPI measures this yet')}</p>}</div>
      </section>; })}
      <section className="panel"><h2><Ic n="gear" />{L('KPI พื้นฐานที่ไม่เชื่อมกับเป้าหมาย v3', 'Base KPIs not linked to a v3 goal')} <small>{L(`${unl.length} ตัว · งานประจำและข้อกำหนด ISO / IATF ยังวัดต่อในระบบ แต่ไม่นับในคะแนนกลยุทธ์`, `${unl.length} KPIs · day-to-day work and ISO / IATF requirements: still tracked, not counted in strategy scores`)}</small></h2><div className="grid g3">{data.depts.filter(d => unl.some(b => b.d === d.id)).map(d => <div key={d.id}><div className="kname"><b>{N(d)}</b></div>{unl.filter(b => b.d === d.id).map(item)}</div>)}</div></section>
      <section className="panel"><h2><Ic n="exclamation-triangle" />{L('ฝ่ายที่ยังไม่มี KPI พื้นฐาน', 'Divisions with no base KPI yet')} <small>{L('ไม่อยู่ในทะเบียน S-DC-01', 'Not in the S-DC-01 register')}</small></h2><div className="tools">{data.gaps.map(g => <span key={g[1]} className="chip late">{L(g[0], g[1])} · {goal(g[2])}</span>)}</div></section>
    </> : <>
      <div className="tools"><input className="inp" type="search" aria-label={L('ค้นหา', 'Search')} placeholder={L('ค้นหาชื่อหรือรหัส KPI', 'Search KPI name or code')} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        {sel('dept', L('ทุกฝ่าย', 'All departments'), data.depts.map(d => [d.id, N(d)]))}{sel('link', L('เชื่อม v3: ทั้งหมด', 'v3 link: all'), [...strats.map((s): [string, string] => [s.code, `${goal(s.code)} · ${N(s)}`]), ['NONE', L('ไม่เชื่อม', 'Not linked')]])}
        {sel('st', L('ผล 2026: ทั้งหมด', '2026 result: all'), Object.entries(RES).map(([k, v]) => [k, L(v[0], v[1])]))}{sel('dec', L('ข้อเสนอ: ทั้งหมด', 'Proposed: all'), Object.entries(DEC).map(([k, v]) => [k, L(...v)]))}<span className="muted">{rows.length} KPI</span></div>
      {data.depts.filter(d => rows.some(b => b.d === d.id)).map(d => { const rs = rows.filter(b => b.d === d.id); return <div key={d.id} className="grid"><h3 className="dept-h">{N(d)} <small>{rs.length} KPI</small></h3><div className="tw"><table>
        <thead><tr><th>{L('รหัส', 'Code')}</th><th>KPI</th><th>{L('เป้า 2026', '2026 target')}</th><th>{L('ผลรายเดือน 2026', '2026 by month')}</th><th>{L('ผล 2026', '2026 result')}</th><th>{L('เชื่อม v3', 'v3 link')}</th><th>{L('ข้อเสนอ', 'Proposed')}</th></tr></thead>
        <tbody>{rs.map(b => <tr key={b.c} {...rowProps(() => open({ t: 'base', id: b.c }))}><td className="code">{b.c}</td><td className="kname"><Name o={b} sub={L(b.en, '')} /></td><td>{L(b.tTh, b.tEn)}</td><td><Strip b={b} /></td><td><ResPill b={b} /></td><td><Links b={b} /></td><td>{meta.me.canDecideBase ? <DecSelect b={b} /> : <DecChip d={b.dec} />}</td></tr>)}</tbody>
      </table></div></div>; })}
      {!rows.length && <p className="muted">{L('ไม่พบ KPI ตามเงื่อนไข', 'No KPI matches these filters')}</p>}
    </>}
  </>;
}

export function BaseDrawer({ id, close }: { id: string; close: React.ReactNode }) {
  const { L, N, meta, mon, fmt, lang } = useApp();
  const { data, error, kpis } = useBase();
  const b = kpis.find(k => k.c === id);
  if (!data || !b) return <><header><h2>{id}</h2>{close}</header><div className="body"><State error={error} /></div></>;
  const goals = data.goals.filter(g => g.by.includes(b.c)), t = Array.isArray(b.rule) ? b.rule[1] : null, tone: Record<string, string> = { g: 'good', b: 'bad' };
  return <>
    <header><div><div className="code">{b.c} · {N(data.depts.find(d => d.id === b.d))}</div><h2>{N(b)}</h2><div className="tools" style={{ marginTop: 6 }}><span className="real">{L('ข้อมูลจริง 2026', '2026 actuals')}</span><Links b={b} /><ResPill b={b} /><DecChip d={b.dec} /></div></div>{close}</header>
    <div className="body">
      {b.v.some(v => v != null) ? <Chart label={L('ผลรายเดือน 2026 เทียบเป้า', '2026 monthly results against target')} bars={b.v.map((v, i) => ({ label: mon(i + 1), value: v, target: t, tone: tone[b.fl[i]] ?? 'none' }))} legend={<><span><Dot r="green" title="" /> {L('ผ่าน', 'Met')}</span><span><Dot r="red" title="" /> {L('ไม่ผ่าน', 'Missed')}</span>{Array.isArray(b.rule) && <span>- - {L('เป้า', 'Target')} {b.rule[0].replace('<=', '≤').replace('>=', '≥')} {fmt(b.rule[1])}</span>}</>} />
        : <Note kind="lock" icon="slash-circle">{b.rule === 'pass' ? L('รายงานเป็น PASS อย่างเดียว ไม่มีตัวเลขให้แสดงเป็นกราฟ', 'Reported as PASS only: no figure to chart.') : L('ยังไม่มีผลปี 2026', 'No 2026 result yet.')}</Note>}
      <dl className="dl">
        <dt>{L('ชื่อตามทะเบียน', 'As registered')}</dt><dd>{b.th}</dd><dt>{L('เป้า 2026', '2026 target')}</dt><dd>{L(b.tTh, b.tEn)}</dd><dt>{L('วิธีวัด', 'How measured')}</dt><dd>{b.how || '—'}</dd>
        <dt>{L('ความถี่', 'Frequency')}</dt><dd>{b.f.split(' / ')[lang === 'en' ? 1 : 0] || b.f || '—'}</dd><dt>{L('ใช้ตั้งแต่', 'In use since')}</dt><dd>{/^\d+$/.test(b.since) ? b.since : L('ทะเบียน EMS', 'EMS register')}</dd><dt>{L('ผล 2025', '2025 result')}</dt><dd>{b.b25 || '—'}</dd>
        <dt>{L('เชื่อมกับ v3', 'v3 link')}</dt><dd>{b.lk.length ? <div className="chain">{b.lk.map(s => <span key={s} className="chip s">{goal(s)} · {N(meta.strategies.find(x => x.code === s))}</span>)}</div> : L('ไม่เชื่อม: งานประจำหรือข้อกำหนด ISO / IATF', 'Not linked: day-to-day work or an ISO / IATF requirement')}{goals.length > 0 && <div style={{ marginTop: 6 }}>{L('วัดเรื่องเดียวกับ KPI เป้าหมาย:', 'Measures the same as goal KPI:')} <b>{goals.map(N).join(', ')}</b></div>}</dd>
        <dt>{L('ข้อสังเกต', 'Observation')}</dt><dd lang="en">{b.obs || '—'}</dd><dt>{L('ข้อเสนอ', 'Proposed')}</dt><dd>{meta.me.canDecideBase ? <DecSelect b={b} /> : <DecChip d={b.dec} />}{b.dec !== b.dec0 && <span className="muted"> ({L('เดิม', 'was')} {L(...(DEC[b.dec0] ?? ['—', '—']))})</span>}</dd>
      </dl>
      <div className="tw"><table><thead><tr><th>{L('เดือน', 'Month')}</th><th className="n">{L('ผล', 'Result')}</th><th>{L('เทียบเป้า', 'Against target')}</th></tr></thead><tbody>{b.m.map((x, i) => <tr key={i}><td>{mon(i + 1)} 2026</td><td className="n">{b.v[i] != null ? fmt(b.v[i]) : x || '—'}</td><td>{b.fl[i] === 'g' ? <span className="pill good">{L('ผ่าน', 'Met')}</span> : b.fl[i] === 'b' ? <span className="pill bad">{L('ไม่ผ่าน', 'Missed')}</span> : b.fl[i] === 'p' ? <span className="chip">PASS</span> : b.fl[i] === 'u' ? <span className="chip">{L('เป้าไม่ชัด', 'Target unclear')}</span> : <span className="muted">{L('ไม่มีผล', 'No result')}</span>}</td></tr>)}</tbody></table></div>
    </div>
  </>;
}
