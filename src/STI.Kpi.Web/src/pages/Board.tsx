import { useState } from 'react';
import { Dot, Head, Ic, Note, Pill, State, useRagText } from '../components/ui.tsx';
import { useApp, useLoad } from '../lib/app.tsx';
import type { BaseData, Board as B, BoardKpi } from '../lib/types.ts';

export function Board() {
  const { L, N, meta, unit, open, go, mon, fmt, day, uLabel } = useApp();
  const last = meta.openMonth ?? meta.lastClosed ?? 0;
  const [month, setMonth] = useState(meta.lastClosed ?? meta.openMonth ?? 0);
  const { data: b, error } = useLoad<B>(month ? `boards/company?cycle=${meta.cycle}&month=${month}` : null);
  const base = useLoad<BaseData>('base-kpis').data;
  const text = useRagText();
  const head = (
    <Head eyebrow={L(`รอบปี ${meta.cycle} · เปิดให้ทุกคนดู`, `Cycle ${meta.cycle} · open to all staff`)} title={L('กระดาน KPI บริษัท', 'Company KPI board')} sub={L('ผลรายเดือน เทียบเป้า เขียว เหลือง แดง ตามหัวข้อ 09 ของกลยุทธ์', 'Monthly results against target, green / amber / red, as in Section 09 of the strategy')}>
      {last > 0 && <div className="month-tabs" role="group" aria-label={L('เดือน', 'Month')}>{Array.from({ length: last }, (_, i) => i + 1).map(m => <button key={m} type="button" aria-pressed={m === month} onClick={() => setMonth(m)}>{mon(m)}{m === meta.openMonth ? ' •' : ''}</button>)}</div>}
    </Head>
  );
  if (!month) return <>{head}<Note icon="calendar3">{L('ยังไม่เปิดงวดเดือนแรกของปีนี้ HR เปิดได้ที่ ตั้งค่าและบันทึกระบบ', 'No month of this cycle is open yet. HR opens it in Settings & audit log.')}</Note></>;
  if (!b) return <>{head}<State error={error} /></>;

  const g = meta.strategies.find(s => s.code === 'G');
  const li = (k: BoardKpi, co: boolean) => (
    <li key={k.id} className={co ? 'co' : ''}><button type="button" onClick={() => open({ t: 'kpi', id: k.code })}><Dot r={k.rag} /><span className="lbl">{N(k)}{!co && <em>{N(unit(k.orgUnit))}</em>}</span><span className="num muted">{fmt(k.value)}</span></button></li>
  );
  return <>
    {head}
    {b.status === 'open' && <Note kind="warn" icon="hourglass-split">{L(`เดือน ${mon(month)} ยังเปิดรับข้อมูล ส่งแล้ว ${b.sent} จาก ${b.teamCount} ทีม ครบกำหนดวันที่ ${day(b.due)} (วันทำการที่ 5) ผลที่ยังไม่ส่งแสดงเป็นสีเทา`, `${mon(month)} is still open: ${b.sent} of ${b.teamCount} teams have sent results. Due ${day(b.due)} (5th working day). Missing results show grey.`)}</Note>}
    <div className="grid g5">
      {([['green', b.counts.green], ['amber', b.counts.amber], ['red', b.counts.red], [null, b.counts.none]] as const).map(([r, n]) => <div className="tile" key={String(r)}><span><Dot r={r} />{text(r)}</span><b>{n}</b></div>)}
      <div className="tile"><span><Ic n="send-check" />{L('ทีมที่ส่งผลแล้ว', 'Teams reported')}</span><b>{b.sent}/{b.teamCount}</b></div>
    </div>
    <section className="panel"><h2>GOAL · {N(g)} <small>{L('เป้าหมายรวม 12 เดือน', 'Overall 12-month goal')}</small></h2>
      <div className="goalrow">{b.kpis.filter(k => k.strategy === 'G' && k.orgUnit === 'CO').map(k => (
        <button key={k.id} className="kbox" type="button" onClick={() => open({ t: 'kpi', id: k.code })}><span className="t">{N(k)}</span><span className="v"><b>{fmt(k.value)}</b><small>{L('เป้า', 'Target')} {fmt(k.target)} {uLabel(k.unit)}</small></span><span><Pill r={k.rag} /></span></button>))}</div>
    </section>
    <div className="grid g4">{meta.strategies.filter(s => s.code !== 'G').map(s => {
      const own = b.kpis.filter(k => k.strategy === s.code), co = own.filter(k => k.orgUnit === 'CO'), tk = own.filter(k => k.orgUnit !== 'CO');
      const nb = base?.kpis.filter(x => x.detail.lk.includes(s.code)).length ?? 0;
      return <section className="scol" key={s.code}><header><b>{s.code}</b><div>{N(s)}</div></header>
        <ul>{co.map(k => li(k, true))}{tk.length > 0 && <li className="sep" aria-hidden="true" />}{tk.map(k => li(k, false))}</ul>
        {nb > 0 && <button className="more" type="button" style={{ marginTop: 'auto' }} onClick={() => go('layers')}><Ic n="layers" />{L(`+ KPI พื้นฐานของฝ่ายที่เกี่ยวข้อง ${nb} ตัว (ผลจริง 2026)`, `+ ${nb} related department base KPIs (2026 actuals)`)}</button>}
      </section>;
    })}</div>
    <section className="panel"><h2>{L('ตามทีม', 'By team')} <small>{L('คะแนนถ่วงน้ำหนักของเดือนที่เลือก · กดเพื่อดู KPI ของทีม', 'Weighted score for the selected month · select a team to see its KPIs')}</small></h2>
      <div className="grid g3">{b.teams.map(t => <button className="tcard" type="button" key={t.code} onClick={() => open({ t: 'team', id: t.code, month })}>
        <div className="top"><div><b>{N(unit(t.code))}</b><span>{N(unit(unit(t.code)?.parent ?? ''))}</span></div><div className="score"><b>{t.score == null ? '—' : t.score.toFixed(1)}</b><small>{L('คะแนน /5', 'score /5')}</small></div></div>
        <div className="dots">{b.kpis.filter(k => k.orgUnit === t.code).map(k => <Dot key={k.id} r={k.rag} title={`${N(k)}: ${text(k.rag)}`} />)}</div>
        <div>{t.sent ? <span className="chip ok"><Ic n="check2" />{L('ส่งผลแล้ว', 'Sent')}</span> : t.overdue ? <span className="chip late"><Ic n="exclamation-circle" />{L('เลยกำหนดส่ง', 'Overdue')}</span> : <span className="chip">{L('ยังไม่ส่ง', 'Not sent')}</span>}</div>
      </button>)}</div>
    </section>
  </>;
}
