import { useEffect, useRef, useState } from 'react';
import { openFile } from '../lib/api.ts';
import { type Drawer, useApp, useLoad } from '../lib/app.tsx';
import type { Board, KpiDetail, KpiRow } from '../lib/types.ts';
import { BaseDrawer } from '../pages/Layers.tsx';
import { useDirection } from '../pages/Register.tsx';
import { Chart } from './Chart.tsx';
import { cls, Dot, Ic, Name, Note, Pill, rowProps, SourceChip, State, StatusChip } from './ui.tsx';

export function DrawerHost({ d }: { d: Drawer }) {
  const { L, open } = useApp();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open(null);
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, [tabindex="0"]')], first = f[0], last = f.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); back?.focus?.(); };
  }, [open]);
  const close = <button className="x" type="button" aria-label={L('ปิด', 'Close')} onClick={() => open(null)}><Ic n="x-lg" /></button>;
  return <><div className="scrim" onClick={() => open(null)} /><aside className="drawer" role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
    {d.t === 'kpi' ? <Kpi key={d.id} id={d.id} close={close} /> : d.t === 'team' ? <Team id={d.id} month={d.month} close={close} /> : d.t === 'base' ? <BaseDrawer id={d.id} close={close} /> : <FormLoader id={d.id} close={close} />}
  </aside></>;
}
type P = { id: string; close: React.ReactNode };

function Kpi({ id, close }: P) {
  const { L, N, meta, unit, mon, fmt, day, uLabel, act, open, toast } = useApp();
  const { data: d, error } = useLoad<KpiDetail>(`kpis/${id}?cycle=${meta.cycle}`);
  const dir = useDirection();
  const [why, setWhy] = useState<string | null>(null);
  if (!d) return <><header><h2>{id}</h2>{close}</header><div className="body"><State error={error} /></div></>;
  const k = d.kpi, u = unit(k.orgUnit), s = meta.strategies.find(x => x.code === k.strategy);
  const reviewer = u?.level === 'company' ? L('ผู้บริหาร (MD)', 'Executive (MD)') : u?.level === 'division' ? L('สภากลยุทธ์', 'Strategy Council') : `${L('หัวหน้า', 'Head of ')}${N(unit(u?.parent ?? ''))}`;
  const agg = { avg: L('ไตรมาสใช้ค่าเฉลี่ย', 'quarter uses the average'), last: L('ใช้ค่าล่าสุด', 'latest value'), sum: L('ไตรมาสใช้ผลรวม', 'quarter uses the sum') }[k.aggregation];
  return <>
    <header><div><div className="code">{k.code} · {N(u)}</div><h2>{N(k)}</h2><div className="tools" style={{ marginTop: 6 }}>{k.strategy && <span className="chip s">{k.strategy}</span>}{k.layer === 'base' && <span className="chip">{L('พื้นฐาน', 'Base')}</span>}<SourceChip s={k.source} /><StatusChip s={k.status} /></div></div>{close}</header>
    <div className="body">
      {k.status === 'approved' ? (d.months.length ? <Chart label={L('ผลรายเดือนเทียบเป้า', 'Monthly results against target')} bars={d.months.map(m => ({ label: mon(m.month), value: m.value, target: m.target, tone: cls(m.rag) }))} legend={<><span><Dot r="green" title="" /> {L('ผลรายเดือน (สีตามสถานะ)', 'Monthly result (coloured by status)')}</span><span>- - {L('เป้า', 'Target')}</span></>} /> : <Note icon="calendar3">{L('เริ่มเก็บผลตั้งแต่เดือนที่อนุมัติ', 'Results start from the month of approval.')}</Note>)
        : <Note kind="warn" icon="hourglass">{k.status === 'submitted' ? L('KPI นี้รออนุมัติ จะเริ่มเก็บผลหลังอนุมัติ', 'This KPI is waiting for approval. Results start after approval.') : k.status === 'returned' ? L('ส่งกลับให้เจ้าของแก้ไข ดูเหตุผลในประวัติ', 'Returned to the owner; see the reason in the history.') : L('ยังไม่ได้ส่งเพื่ออนุมัติ', 'Not sent for approval yet.')}</Note>}
      <dl className="dl">
        <dt>{L('ทิศทาง', 'Direction')}</dt><dd>{dir(k.direction)}</dd><dt>{L('หน่วย', 'Unit')}</dt><dd>{uLabel(k.unit)}</dd><dt>{L('ค่าฐาน', 'Baseline')}</dt><dd>{fmt(k.baseline)}</dd>
        <dt>{L(`เป้าปี ${meta.cycle}`, `${meta.cycle} target`)}</dt><dd>{k.direction === 'range' ? `${fmt(k.targetLow)}–${fmt(k.targetHigh)}` : k.direction === 'pass' ? L('ผ่าน', 'Pass') : fmt(k.target)}{d.milestones && <span className="muted"> ({L('เป้าสะสมรายเดือน', 'monthly cumulative milestones')})</span>}</dd>
        <dt>{L('น้ำหนักในทีม', 'Weight in team')}</dt><dd>{k.weight ? `${fmt(k.weight)}%` : '—'}</dd><dt>{L('ความถี่', 'Frequency')}</dt><dd>{L('รายเดือน', 'Monthly')} · {agg}</dd><dt>{L('ผู้ตรวจ', 'Reviewer')}</dt><dd>{reviewer}</dd>
        {d.definition && <><dt>{L('นิยาม', 'Definition')}</dt><dd>{d.definition}</dd></>}{d.formula && <><dt>{L('สูตร', 'Formula')}</dt><dd>{d.formula}</dd></>}
        <dt>{L('แหล่งข้อมูล', 'Data source')}</dt><dd>{k.source === 'erp' ? L('อ่านจาก ERP อัตโนมัติ', 'Read from the ERP automatically') : L('กรอกโดยผู้บันทึกข้อมูลของทีม', "Entered by the team's data-entry person")}</dd>
        <dt>{L('เชื่อมกับ', 'Linked to')}</dt><dd><div className="chain">{d.chain.map((c, i) => <span key={c.id}>{i > 0 && <Ic n="chevron-right" />} {i ? <button type="button" className="linkish" onClick={() => open({ t: 'kpi', id: c.code })}>{c.code}</button> : c.code}</span>)}{s && <><Ic n="chevron-right" /><span className="chip s">{s.code} · {N(s)}</span></>}</div></dd>
      </dl>
      {d.months.length > 0 && <div className="tw"><table><thead><tr><th>{L('เดือน', 'Month')}</th><th className="n">{L('ผล', 'Result')}</th><th className="n">{L('เป้า', 'Target')}</th><th>{L('สถานะ', 'Status')}</th></tr></thead><tbody>{d.months.map(m => <tr key={m.month}><td>{mon(m.month)} {meta.cycle}{m.comment && <div className="muted small">{m.comment}</div>}{d.files?.filter(f => f.month === m.month).map(f => <div key={f.id}><button type="button" className="linkish small" onClick={() => openFile(f.id, f.name).catch(e => toast(e.message))}><Ic n="paperclip" /> {f.name}</button></div>)}</td><td className="n">{fmt(m.value)}</td><td className="n">{fmt(m.target)}</td><td><Pill r={m.rag} /></td></tr>)}</tbody></table></div>}
      {d.targets.length > 1 && <section><h3>{L('ประวัติเป้า', 'Target history')}</h3><ul className="hist">{d.targets.map(t => <li key={t.version}><span>{day(t.approvedAt)}</span><span>{L('เป้า', 'Target')} {fmt(t.target)} · {t.approvedBy}</span></li>)}</ul></section>}
      <section><h3>{L('ประวัติ', 'History')}</h3><ul className="hist">{d.history.map((h, i) => <li key={i}><span>{day(h.at)}</span><span>{h.note ?? h.action} · <span className="muted">{h.user}</span></span></li>)}</ul></section>
      {d.canEdit && <button className="btn pri" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => open({ t: 'form', id: k.code })}><Ic n="pencil" />{L('แก้ไข KPI', 'Edit KPI')}</button>}
      {d.canApprove && (why == null ? <div className="tools"><button className="btn go" type="button" onClick={async () => { if (await act('POST', `kpis/${k.id}/approve?cycle=${meta.cycle}`, { updatedAt: k.updatedAt })) open(null); }}><Ic n="check2" />{L('อนุมัติ', 'Approve')}</button><button className="btn" type="button" onClick={() => setWhy('')}>{L('ส่งกลับให้แก้ไข', 'Return for changes')}</button></div>
        : <form className="grid" onSubmit={async e => { e.preventDefault(); if (await act('POST', `kpis/${k.id}/return?cycle=${meta.cycle}`, { comment: why, updatedAt: k.updatedAt })) open(null); }}><label className="f">{L('เหตุผลที่ส่งกลับ', 'Why it is returned')}<textarea className="ta" required autoFocus value={why} onChange={e => setWhy(e.target.value)} /></label><div className="tools"><button className="btn pri" type="submit">{L('ส่งกลับ', 'Return')}</button><button className="btn" type="button" onClick={() => setWhy(null)}>{L('ยกเลิก', 'Cancel')}</button></div></form>)}
    </div>
  </>;
}

function Team({ id, month, close }: P & { month: number }) {
  const { L, N, meta, unit, mon, fmt, open, go, setTeam } = useApp();
  const { data, error } = useLoad<Board>(`boards/company?cycle=${meta.cycle}&month=${month}`);
  const u = unit(id), jump = (v: string) => { setTeam(id); open(null); go(v); };
  return <><header><div><div className="code">{N(unit(u?.parent ?? ''))}</div><h2>{N(u)}</h2></div>{close}</header><div className="body">
    {!data ? <State error={error} /> : <div className="tw"><table><thead><tr><th>KPI</th><th className="n">{mon(month)}</th><th className="n">{L('เป้า', 'Target')}</th><th>{L('สถานะ', 'Status')}</th></tr></thead><tbody>{data.kpis.filter(k => k.orgUnit === id).map(k => <tr key={k.id} {...rowProps(() => open({ t: 'kpi', id: k.code }))}><td className="kname"><Name o={k} sub={`${k.code} · ${k.strategy ?? '—'}`} /></td><td className="n">{fmt(k.value)}</td><td className="n">{fmt(k.target)}</td><td><Pill r={k.rag} /></td></tr>)}</tbody></table></div>}
    {u?.canRead && <div className="tools"><button className="btn" type="button" onClick={() => jump('entry')}><Ic n="pencil-square" />{L('บันทึกผลรายเดือน', 'Monthly results')}</button><button className="btn" type="button" onClick={() => jump('review')}><Ic n="clipboard-check" />{L('ทบทวนรายไตรมาส', 'Quarterly review')}</button></div>}
  </div></>;
}

function FormLoader({ id, close }: { id?: string; close: React.ReactNode }) {
  const { meta } = useApp();
  const co = useLoad<KpiRow[]>(`kpis?cycle=${meta.cycle}&status=approved&pageSize=200`), d = useLoad<KpiDetail>(id ? `kpis/${id}?cycle=${meta.cycle}` : null);
  return !co.data || (id && !d.data) ? <><header><h2>KPI</h2>{close}</header><div className="body"><State error={co.error ?? d.error} /></div></> : <KpiForm all={co.data} d={d.data} close={close} />;
}
function KpiForm({ all, d, close }: { all: KpiRow[]; d: KpiDetail | null; close: React.ReactNode }) {
  const { L, N, meta, unit, act, open } = useApp();
  const own = meta.units.filter(u => u.owns), k = d?.kpi;
  const s = (v: number | null | undefined) => (v == null ? '' : String(v));
  const [f, setF] = useState({ orgUnit: k?.orgUnit ?? own[0]?.code ?? '', nameTh: k?.th ?? '', nameEn: k?.en ?? '', definition: d?.definition ?? '', formula: d?.formula ?? '', unit: k?.unit ?? '', direction: k?.direction ?? 'up', aggregation: k?.aggregation ?? 'avg', source: k?.source ?? 'manual', layer: k?.layer ?? 'goal',
    link: d?.parentKpiId ? `k${d.parentKpiId}` : k?.strategy ? `s${k.strategy}` : '', baseline: s(k?.baseline), target: s(k?.target), targetLow: s(k?.targetLow), targetHigh: s(k?.targetHigh), weight: s(k?.weight ?? 0) });
  const [busy, setBusy] = useState(false);
  const cur = useLoad<{ total: number; count: number }>(f.orgUnit ? `kpis/split?cycle=${meta.cycle}&unit=${f.orgUnit}` : null).data;
  const on = (p: keyof typeof f) => ({ value: f[p], onChange: (e: { target: { value: string } }) => setF({ ...f, [p]: e.target.value }) });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const save = (submit: boolean) => async () => {
    setBusy(true);
    const body = { ...f, baseline: num(f.baseline), target: num(f.target), targetLow: num(f.targetLow), targetHigh: num(f.targetHigh), weight: num(f.weight), milestones: d?.milestones ?? null, strategy: f.link.startsWith('s') ? f.link.slice(1) : null, parentKpiId: f.link.startsWith('k') ? Number(f.link.slice(1)) : null, submit, updatedAt: k?.updatedAt };
    if (await act(k ? 'PUT' : 'POST', `kpis${k ? `/${k.id}` : ''}?cycle=${meta.cycle}`, body)) open(null);
    setBusy(false);
  };
  const total = (cur?.total ?? 0) - (k?.weight ?? 0) + (num(f.weight) ?? 0), count = (cur?.count ?? 0) + (k ? 0 : 1);
  return <>
    <header><div><div className="code">{k ? k.code : N(unit(f.orgUnit))}</div><h2>{k ? L('แก้ไข KPI', 'Edit KPI') : L('เสนอ KPI ใหม่', 'Propose a KPI')}</h2></div>{close}</header>
    <form className="body" onSubmit={e => { e.preventDefault(); void save(true)(); }}>
      {!k && own.length > 1 && <label className="f">{L('หน่วยงาน', 'Unit')}<select className="sel" {...on('orgUnit')}>{own.map(u => <option key={u.code} value={u.code}>{N(u)}</option>)}</select></label>}
      <label className="f">{L('ชื่อ KPI (ไทย)', 'KPI name (Thai)')}<input className="inp" required maxLength={300} {...on('nameTh')} /></label><label className="f">{L('ชื่อ KPI (อังกฤษ)', 'KPI name (English)')}<input className="inp" maxLength={300} {...on('nameEn')} /></label>
      <label className="f">{L('นิยาม: วัดอะไร นับอย่างไร', 'Definition: what is measured and how')}<textarea className="ta" {...on('definition')} /></label><label className="f">{L('สูตรคำนวณ', 'Formula')}<input className="inp" {...on('formula')} /></label>
      <div className="grid g3"><label className="f">{L('หน่วยวัด', 'Unit of measure')}<input className="inp" placeholder="%" maxLength={30} {...on('unit')} /></label>
        <label className="f">{L('ทิศทาง', 'Direction')}<select className="sel" {...on('direction')}><option value="up">{L('ยิ่งสูงยิ่งดี', 'Higher is better')}</option><option value="down">{L('ยิ่งต่ำยิ่งดี', 'Lower is better')}</option><option value="range">{L('ต้องอยู่ในช่วง', 'Within a range')}</option><option value="pass">{L('ผ่าน / ไม่ผ่าน', 'Pass / fail')}</option></select></label>
        <label className="f">{L('ผลไตรมาสใช้', 'Quarter uses')}<select className="sel" {...on('aggregation')}><option value="avg">{L('ค่าเฉลี่ย', 'Average')}</option><option value="last">{L('ค่าล่าสุด', 'Latest value')}</option><option value="sum">{L('ผลรวม', 'Sum')}</option></select></label></div>
      <div className="grid g3"><label className="f">{L('ค่าฐาน', 'Baseline')}<input className="inp" type="number" step="any" required={f.direction === 'up' || f.direction === 'down'} {...on('baseline')} /></label>
        {f.direction === 'range' ? <label className="f">{L('เป้า ต่ำสุด–สูงสุด', 'Target low–high')}<span className="grid g2"><input className="inp" type="number" step="any" required aria-label={L('ต่ำสุด', 'Low')} {...on('targetLow')} /><input className="inp" type="number" step="any" required aria-label={L('สูงสุด', 'High')} {...on('targetHigh')} /></span></label> : f.direction !== 'pass' && <label className="f">{L('เป้ารายเดือน', 'Monthly target')}<input className="inp" type="number" step="any" min="0" required {...on('target')} /></label>}
        <label className="f">{L('น้ำหนัก %', 'Weight %')}<input className="inp" type="number" step="any" min="0" max="100" {...on('weight')} /></label></div>
      <label className="f">{L('ประเภท', 'Layer')}<select className="sel" {...on('layer')}><option value="goal">{L('KPI เป้าหมาย (ต้องเชื่อมกับกลยุทธ์)', 'Goal KPI (must link to a strategy)')}</option><option value="base">{L('KPI พื้นฐาน (งานประจำ / ISO)', 'Base KPI (day-to-day / ISO)')}</option></select></label>
      <label className="f">{L('เชื่อมกับ KPI บริษัทหรือกลยุทธ์', 'Linked to a company KPI or strategy')}{f.layer === 'goal' && L(' (จำเป็น)', ' (required)')}<select className="sel" required={f.layer === 'goal'} {...on('link')}><option value="">{L('— เลือก —', '— Choose —')}</option>{meta.strategies.map(x => <optgroup key={x.code} label={`${x.code} · ${N(x)}`}><option value={`s${x.code}`}>{x.code} · {L('เชื่อมกับกลยุทธ์โดยตรง', 'the strategy itself')}</option>{all.filter(p => p.strategy === x.code && unit(p.orgUnit)?.level !== 'team' && p.id !== k?.id).map(p => <option key={p.id} value={`k${p.id}`}>{p.code} · {N(p)}</option>)}</optgroup>)}</select></label>
      <label className="f">{L('แหล่งข้อมูล', 'Data source')}<select className="sel" {...on('source')}><option value="manual">{L('กรอกเอง', 'Manual')}</option><option value="erp">ERP</option></select></label>
      {f.source === 'erp' && <Note kind="warn" icon="database">{L('ระบบยังไม่ได้ต่อกับ ERP ถ้าเลือกแบบนี้ ผลจะว่างจนกว่าจะเชื่อมเสร็จ', 'The ERP link is not built yet: results stay empty until it is.')}</Note>}
      {cur && (total > 100 || count > 8) && <Note kind="warn" icon="info-circle">{total > 100 && L(`น้ำหนักรวมของหน่วยงานจะเป็น ${total}% `, `The unit's total weight will be ${total}%. `)}{count > 8 && L(`หน่วยงานจะมี KPI ${count} ตัว ควรไม่เกิน 8 `, `The unit will have ${count} KPIs; 8 or fewer is better. `)}{L('ยังส่งได้', 'You can still send it.')}</Note>}
      <Note icon="info-circle">{L('KPI เป้าหมายที่ไม่เชื่อมกับเป้าหมายรวมหรือกลยุทธ์ อนุมัติไม่ได้', 'A Goal KPI with no link to the goal or a strategy cannot be approved.')}</Note>
      <div className="tools" style={{ justifyContent: 'flex-end' }}><button className="btn" type="button" disabled={busy} onClick={save(false)}>{L('บันทึกร่าง', 'Save draft')}</button><button className="btn pri" type="submit" disabled={busy}><Ic n="send" />{L('ส่งเพื่ออนุมัติ', 'Send for approval')}</button></div>
    </form>
  </>;
}
