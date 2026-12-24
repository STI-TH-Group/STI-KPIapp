import { useEffect, useState } from 'react';
import { Head, Ic, Name, rowProps, SourceChip, State, StatusChip } from '../components/ui.tsx';
import { useApp, useLoad } from '../lib/app.tsx';
import type { KpiRow } from '../lib/types.ts';

export function useDirection() {
  const { L } = useApp();
  return (d: string) => ({ up: L('ยิ่งสูงยิ่งดี', 'Higher is better'), down: L('ยิ่งต่ำยิ่งดี', 'Lower is better'), range: L('ต้องอยู่ในช่วง', 'Within a range'), pass: L('ผ่าน / ไม่ผ่าน', 'Pass / fail') }[d] ?? d);
}

export function Register() {
  const { L, N, meta, unit, open, act, fmt, uLabel } = useApp();
  const [f, setF] = useState({ q: '', unit: '', strategy: '', layer: '', page: 1 }), [q, setQ] = useState('');
  const dir = useDirection();
  useEffect(() => { const t = setTimeout(() => setF(x => (x.q === q ? x : { ...x, q, page: 1 })), 250); return () => clearTimeout(t); }, [q]);
  const { data, page, error } = useLoad<KpiRow[]>(`kpis?cycle=${meta.cycle}&search=${encodeURIComponent(f.q)}&unit=${f.unit}&strategy=${f.strategy}&layer=${f.layer}&page=${f.page}&pageSize=50`);
  const pend = useLoad<KpiRow[]>(meta.pending ? `kpis?cycle=${meta.cycle}&status=submitted&pageSize=200` : null).data?.filter(k => unit(k.orgUnit)?.canReview) ?? [];
  return <>
    <Head eyebrow="M1 · M2" title={L('ทะเบียน KPI', 'KPI register')} sub={L('KPI ทุกตัวมีนิยามเดียว เจ้าของคนเดียว และต้องเชื่อมกับเป้าหมายรวมหรือกลยุทธ์ S1–S4', 'Every KPI has one definition, one owner and a link to the overall goal or S1–S4')}>
      {meta.units.some(u => u.owns) && <button className="btn pri" type="button" onClick={() => open({ t: 'form' })}><Ic n="plus-lg" />{L('เสนอ KPI ใหม่', 'Propose a KPI')}</button>}
    </Head>
    {pend.length > 0 && meta.pending > 0 && <section className="panel"><h2><Ic n="inbox" />{L('รออนุมัติ', 'Waiting for approval')} <small>{pend.length} {L('รายการ', 'item(s)')}</small></h2>
      {pend.map(k => <div key={k.id} className="tools" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', padding: '10px 0' }}>
        <div className="kname"><Name o={{ th: `${k.code} · ${k.th}`, en: `${k.code} · ${k.en}` }} sub={N(unit(k.orgUnit))} /></div>
        <div className="tools"><button className="btn" type="button" onClick={() => open({ t: 'kpi', id: k.code })}>{L('ดูรายละเอียด', 'Open')}</button><button className="btn go" type="button" onClick={() => act('POST', `kpis/${k.id}/approve?cycle=${meta.cycle}`, { updatedAt: k.updatedAt })}><Ic n="check2" />{L('อนุมัติ', 'Approve')}</button></div>
      </div>)}</section>}
    <div className="tools">
      <input className="inp" type="search" aria-label={L('ค้นหา', 'Search')} placeholder={L('ค้นหาชื่อหรือรหัส KPI', 'Search KPI name or code')} value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 220 }} />
      <select className="sel" aria-label={L('หน่วยงาน', 'Unit')} value={f.unit} onChange={e => setF({ ...f, unit: e.target.value, page: 1 })}><option value="">{L('ทุกหน่วยงาน', 'All units')}</option>{meta.units.map(u => <option key={u.code} value={u.code}>{u.level === 'team' ? '— ' : ''}{N(u)}</option>)}</select>
      <select className="sel" aria-label={L('กลยุทธ์', 'Strategy')} value={f.strategy} onChange={e => setF({ ...f, strategy: e.target.value, page: 1 })}><option value="">{L('ทุกกลยุทธ์', 'All strategies')}</option>{meta.strategies.map(s => <option key={s.code} value={s.code}>{s.code} · {N(s)}</option>)}</select>
      <select className="sel" aria-label={L('ประเภท', 'Layer')} value={f.layer} onChange={e => setF({ ...f, layer: e.target.value, page: 1 })}><option value="">{L('เป้าหมาย + พื้นฐาน', 'Goal + base')}</option><option value="goal">{L('เป้าหมาย', 'Goal')}</option><option value="base">{L('พื้นฐาน', 'Base')}</option></select>
      {page && <span className="muted">{page.total} KPI</span>}
    </div>
    {!data ? <State error={error} /> : <div className="tw"><table>
      <thead><tr><th>{L('รหัส', 'Code')}</th><th>KPI</th><th>{L('หน่วยงาน', 'Unit')}</th><th>{L('เชื่อมกับ', 'Linked to')}</th><th className="n">{L('ค่าฐาน', 'Baseline')}</th><th className="n">{L('เป้า', 'Target')}</th><th>{L('แหล่งข้อมูล', 'Source')}</th><th>{L('สถานะ', 'Status')}</th></tr></thead>
      <tbody>{data.map(k => <tr key={k.id} {...rowProps(() => open({ t: 'kpi', id: k.code }))}>
        <td className="code">{k.code}{k.layer === 'base' && <> <span className="chip">{L('พื้นฐาน', 'Base')}</span></>}</td><td className="kname"><Name o={k} sub={`${dir(k.direction)} · ${uLabel(k.unit)}`} /></td><td>{N(unit(k.orgUnit))}</td>
        <td>{k.strategy ? <span className="chip s">{k.strategy}</span> : <span className="muted">—</span>} {k.parentCode && <span className="muted">{k.parentCode}</span>}</td>
        <td className="n">{fmt(k.baseline)}</td><td className="n">{k.direction === 'range' ? `${fmt(k.targetLow)}–${fmt(k.targetHigh)}` : fmt(k.target)}</td><td><SourceChip s={k.source} /></td><td><StatusChip s={k.status} /></td>
      </tr>)}{!data.length && <tr><td colSpan={8} className="muted">{L('ไม่พบ KPI ตามเงื่อนไข', 'No KPI matches these filters')}</td></tr>}</tbody>
    </table></div>}
    {page && <Pager page={page} go={p => setF({ ...f, page: p })} />}
  </>;
}
export function Pager({ page, go }: { page: { page: number; pageSize: number; total: number }; go: (p: number) => void }) {
  const { L } = useApp(), n = Math.ceil(page.total / page.pageSize);
  return n < 2 ? null : <div className="tools" style={{ justifyContent: 'center' }}><button className="btn" type="button" disabled={page.page <= 1} onClick={() => go(page.page - 1)}>{L('ก่อนหน้า', 'Previous')}</button><span className="muted">{page.page} / {n}</span><button className="btn" type="button" disabled={page.page >= n} onClick={() => go(page.page + 1)}>{L('ถัดไป', 'Next')}</button></div>;
}
