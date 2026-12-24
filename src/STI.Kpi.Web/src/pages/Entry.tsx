import { useEffect, useState } from 'react';
import { Head, Ic, Name, Note, NoTeam, pct, Pill, SourceChip, State, TeamSelect, useTeam } from '../components/ui.tsx';
import { achievement, ragOf } from '../features/scoring.ts';
import { api, ApiError, openFile } from '../lib/api.ts';
import { useApp, useLoad } from '../lib/app.tsx';
import type { Entry as E, EntryRow } from '../lib/types.ts';

/** "1,234.5" is a number; "12,5" is not guessed at. */
const parse = (s: string) => { const t = s.trim(); return t === '' ? null : /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t) ? Number(t.replaceAll(',', '')) : NaN; };

export function Entry() {
  const { L, meta, mon, day, unit, N } = useApp();
  const { team } = useTeam();
  const months = meta.periods.filter(p => p.kind === 'month' && p.status !== 'planned');
  const [month, setMonth] = useState(meta.openMonth ?? meta.lastClosed ?? 0);
  const { data, error, fresh } = useLoad<E>(team && month ? `entries?cycle=${meta.cycle}&unit=${team.code}&month=${month}` : null);
  const late = data?.due != null && meta.today > data.due;
  return <>
    <Head eyebrow={`M3 · ${L('รอบ', 'Period')} ${month ? mon(month) : '—'} ${meta.cycle}`} title={L('บันทึกผลรายเดือน', 'Monthly results')} sub={L('กรอกผลภายในวันทำการที่ 5 ของเดือนถัดไป สถานะคำนวณให้อัตโนมัติ ผลสีเหลืองหรือแดงต้องมีความเห็น', 'Enter results by the 5th working day of the next month. Status is calculated for you; amber or red results need a comment.')}>
      {team && <div className="tools"><TeamSelect />
        <select className="sel" aria-label={L('เดือน', 'Month')} value={month} onChange={e => setMonth(Number(e.target.value))}>{months.map(p => <option key={p.seq} value={p.seq}>{mon(p.seq)}</option>)}</select>
        {data && fresh && (data.sent ? <span className="chip ok"><Ic n="check2" />{L('ส่งผลแล้ว', 'Sent')}</span> : data.status === 'open' ? <span className={`chip ${late ? 'late' : 'draft'}`}><Ic n={late ? 'exclamation-circle' : 'clock'} />{late ? L('เลยกำหนด', 'Past due date') : L('ครบกำหนด', 'Due')} {day(data.due)}</span> : <span className="chip"><Ic n="lock" />{L('ปิดแล้ว', 'Closed')}</span>)}</div>}
    </Head>
    {!team ? <NoTeam /> : !month ? <Note icon="calendar3">{L('ยังไม่เปิดงวดเดือนแรกของปีนี้', 'No month of this cycle is open yet.')}</Note> : !data || !fresh ? <State error={error} /> : <>
      {!data.canEnter ? <Note kind="lock" icon="eye">{L('คุณดูได้อย่างเดียว ผู้บันทึกข้อมูลและเจ้าของ KPI ของแต่ละทีมเป็นผู้กรอกผล', "You can only view. Each team's data-entry person and KPI owner enter results.")}</Note>
        : data.sent && data.status === 'open' ? <Note icon="lock">{L('ส่งผลเดือนนี้แล้ว หากต้องแก้ไข ให้ขอเปิดใหม่จาก HR', 'This month has been sent. To change it, ask HR to reopen it.')}</Note> : null}
      <Sheet key={`${data.unit}/${data.month}/${data.editable}`} data={data} />
      <section className="panel"><h2>{L(`สถานะการส่งผล ${mon(month)} ทุกทีม`, `${mon(month)} reporting, all teams`)}</h2><div className="tools">{data.teams.map(t => <span key={t.code} className={`chip ${t.sent ? 'ok' : late ? 'late' : ''}`}>{t.sent && <Ic n="check2" />}{N(unit(t.code))}</span>)}</div></section>
    </>}
  </>;
}

type Draft = Record<number, { v: string; c: string }>;
function Sheet({ data }: { data: E }) {
  const { L, N, meta, mon, fmt, uLabel, act, toast, refresh, setDirty } = useApp();
  const init = () => Object.fromEntries(data.rows.map(r => [r.id, { v: r.value == null ? '' : String(r.value), c: r.comment ?? '' }])) as Draft;
  const [d, setD] = useState<Draft>(init), [bad, setBad] = useState<Set<string>>(new Set()), [errs, setErrs] = useState<string[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => () => setDirty(false), [setDirty]);
  const set = (id: number, p: Partial<{ v: string; c: string }>) => { setD(x => ({ ...x, [id]: { ...x[id], ...p } })); setDirty(true); };
  const value = (r: EntryRow) => (r.source === 'erp' ? r.value : parse(d[r.id].v));
  const send = async (submit: boolean) => {
    const wrong = data.rows.filter(r => Number.isNaN(value(r)));
    if (wrong.length) { setBad(new Set(wrong.map(r => `${r.code}.value`))); setErrs(wrong.map(r => `${N(r)}: ${L('ใส่เป็นตัวเลข', 'enter a number')}`)); return; }
    setBusy(true);
    try {
      const r = await api('PUT', `entries?cycle=${meta.cycle}`, { unit: data.unit, month: data.month, submit, items: data.rows.filter(x => x.editable).map(x => ({ kpiId: x.id, value: x.source === 'erp' ? null : value(x), comment: d[x.id].c })) });
      setErrs([]); setBad(new Set()); setDirty(false); toast(r.message ?? ''); refresh();
    } catch (e) {
      const x = e instanceof ApiError && e.status === 400 ? (e.data as Record<string, string> | null) : null;
      setBad(new Set(Object.keys(x ?? {}))); setErrs(x ? Object.values(x) : [(e as Error).message]);
    } finally { setBusy(false); }
  };
  const attach = async (r: EntryRow, f?: File) => {
    if (!f) return;
    const b = new FormData(); b.set('kpiId', String(r.id)); b.set('month', String(data.month)); b.set('file', f);
    await act('POST', `attachments?cycle=${meta.cycle}`, b);
  };
  return <>
    <div className="tw"><table>
      <thead><tr><th>KPI</th><th className="n">{L('เป้า', 'Target')}</th><th className="n">{data.month > 1 ? mon(data.month - 1) : '—'}</th><th className="n">{L('ผล', 'Result')} {mon(data.month)}</th><th className="n">{L('ความสำเร็จ', 'Achieved')}</th><th>{L('สถานะ', 'Status')}</th><th>{L('ความเห็น', 'Comment')}</th><th>{L('หลักฐาน', 'Evidence')}</th></tr></thead>
      <tbody>{data.rows.map(r => {
        const v = value(r), a = achievement(r.direction, v, r.target, r.targetLow, r.targetHigh, meta.rules), g = ragOf(a, meta.rules);
        return <tr key={r.id}>
          <td className="kname"><Name o={r} sub={`${r.code} · ${uLabel(r.unit)}${r.hasMilestones ? ` · ${L('เป้าสะสม', 'cumulative target')}` : ''}`} /></td>
          <td className="n">{r.direction === 'range' ? `${fmt(r.targetLow)}–${fmt(r.targetHigh)}` : r.direction === 'pass' ? L('ผ่าน', 'Pass') : fmt(r.target)}</td><td className="n muted">{fmt(r.previous)}</td>
          <td className="n">{r.source === 'erp' ? <><span className="num">{fmt(r.value)}</span> <SourceChip s="erp" /></>
            : r.direction === 'pass' ? <select className={`sel ${bad.has(`${r.code}.value`) ? 'err' : ''}`} aria-label={N(r)} value={d[r.id].v} disabled={!r.editable} onChange={e => set(r.id, { v: e.target.value })}><option value="">—</option><option value="1">{L('ผ่าน', 'Pass')}</option><option value="0">{L('ไม่ผ่าน', 'Fail')}</option></select>
            : <input className={`inp num ${bad.has(`${r.code}.value`) || Number.isNaN(v) ? 'err' : ''}`} aria-label={N(r)} inputMode="decimal" value={d[r.id].v} disabled={!r.editable} onChange={e => set(r.id, { v: e.target.value })} style={{ width: 96, textAlign: 'right' }} />}</td>
          <td className="n">{pct(a)}</td><td><Pill r={g} /></td>
          <td><input className={`inp ${bad.has(`${r.code}.comment`) ? 'err' : ''}`} aria-label={`${L('ความเห็น', 'Comment')} ${N(r)}`} placeholder={!r.editable ? '' : g === 'amber' || g === 'red' ? L('จำเป็น: สาเหตุและสิ่งที่จะทำ', 'Required: cause and next step') : L('ไม่บังคับ', 'Optional')} value={d[r.id].c} title={d[r.id].c} disabled={!r.editable} onChange={e => set(r.id, { c: e.target.value })} style={{ width: '100%', minWidth: 180 }} /></td>
          <td><div className="tools">{r.files.map(f => <span key={f.id} className="chip"><button type="button" className="linkish" title={f.name} onClick={() => openFile(f.id, f.name).catch(e => toast(e.message))}>{f.name.length > 18 ? `${f.name.slice(0, 16)}…` : f.name}</button>{r.editable && <button type="button" className="linkish" aria-label={`${L('เอาไฟล์ออก', 'Remove file')} ${f.name}`} onClick={() => act('DELETE', `attachments/${f.id}`)}><Ic n="x" /></button>}</span>)}
            {r.editable && <label className="btn ghost attach" title="PDF, JPG, PNG, XLSX ≤ 10 MB"><Ic n="paperclip" />{L('แนบ', 'Attach')}<input type="file" className="sr" accept=".pdf,.jpg,.jpeg,.png,.xlsx" aria-label={`${L('แนบหลักฐาน', 'Attach evidence')} ${N(r)}`} onChange={e => { void attach(r, e.target.files?.[0]); e.target.value = ''; }} /></label>}</div></td>
        </tr>;
      })}{!data.rows.length && <tr><td colSpan={8} className="muted">{L('หน่วยงานนี้ยังไม่มี KPI ที่เก็บผลในเดือนนี้', 'This unit has no KPI collecting results in this month.')}</td></tr>}</tbody>
    </table></div>
    {errs.length > 0 && <Note kind="warn" icon="exclamation-triangle"><b>{L('ยังไม่สำเร็จ', 'Not done yet')}</b>{errs.map(e => <div key={e}>{e}</div>)}</Note>}
    {data.editable && <div className="tools" style={{ justifyContent: 'flex-end' }}><button className="btn" type="button" disabled={busy} onClick={() => send(false)}>{L('บันทึกร่าง', 'Save draft')}</button><button className="btn pri" type="button" disabled={busy} onClick={() => send(true)}><Ic n="send" />{L('ส่งผลเดือนนี้', 'Send this month')}</button></div>}
  </>;
}
