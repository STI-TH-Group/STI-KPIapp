import { useEffect, useState } from 'react';
import { Dot, Head, Ic, Name, Note, NoTeam, pct, State, TeamSelect, useTeam } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { useApp, useLoad } from '../lib/app.tsx';
import type { Review as R } from '../lib/types.ts';

export function Review() {
  const { L, meta, mon } = useApp();
  const { team } = useTeam();
  // The latest quarter whose three months are closed.
  const [q, setQ] = useState(Math.max(1, Math.floor((meta.lastClosed ?? 0) / 3)));
  const { data: r, error, fresh } = useLoad<R>(team ? `reviews?cycle=${meta.cycle}&unit=${team.code}&quarter=${q}` : null);
  const stage = (s?: string) => (s === 'signed' ? L('ลงนามแล้ว', 'signed') : s === 'sent' ? L('รอผู้ตรวจ', 'with reviewer') : L('ร่าง', 'draft'));
  return <>
    <Head eyebrow={`M4 · M5 · ${L('ไตรมาส', 'Q')}${L(' ', '')}${q} ${L('ปี ', '')}${meta.cycle} (${mon(q * 3 - 2)}–${mon(q * 3)})`} title={L('ทบทวนรายไตรมาส', 'Quarterly review')} sub={L('ผลไตรมาสเติมให้อัตโนมัติ เจ้าของประเมินตนเอง ผู้ตรวจประเมินและลงนาม คะแนนของผู้ตรวจใช้เป็นผลจริง', "Quarter results are filled in for you. The owner self-assesses; the reviewer assesses and signs. The reviewer's score counts.")}>
      {team && <div className="tools"><TeamSelect label={u => (r ? ` · ${stage(r.stages[u.code])}` : '')} /><select className="sel" aria-label={L('ไตรมาส', 'Quarter')} value={q} onChange={e => setQ(Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{L('ไตรมาส ', 'Q')}{n}</option>)}</select></div>}
    </Head>
    {!team ? <NoTeam /> : !r || !fresh ? <State error={error} /> : <Form key={`${team.code}/${q}/${r.stage}`} r={r} team={team.code} q={q} />}
  </>;
}

function Form({ r, team, q }: { r: R; team: string; q: number }) {
  const { L, meta, fmt, day, act, toast, refresh, setDirty } = useApp();
  const mine = r.ownerCan ? 'self' : r.reviewerCan ? 'reviewer' : null;
  const [scores, setScores] = useState<Record<number, number | null>>(() => Object.fromEntries(mine ? r.rows.map(k => [k.id, k[mine]]) : []));
  const [hi, setHi] = useState(r.highlights ?? ''), [iss, setIss] = useState(r.issues ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [a, setA] = useState({ action: '', ownerName: '', dueOn: '' }), [c, setC] = useState({ kpiId: '', toTarget: '', reason: '' });
  useEffect(() => () => setDirty(false), [setDirty]);
  const send = async (step: string) => {
    setBusy(true);
    try { const x = await api('PUT', `reviews?cycle=${meta.cycle}`, { unit: team, quarter: q, highlights: hi, issues: iss, scores, step }); setErr(''); setDirty(false); toast(x.message ?? ''); refresh(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const live = (k: R['rows'][number]) => (mine === 'reviewer' ? scores[k.id] : k.reviewer) ?? (mine === 'self' ? scores[k.id] : k.self) ?? k.system;
  const w = r.rows.filter(k => live(k) != null && k.weight > 0), sum = w.reduce((s, k) => s + k.weight, 0), total = mine ? (sum ? w.reduce((s, k) => s + k.weight * live(k)!, 0) / sum : null) : r.score;
  const cell = (k: R['rows'][number], kind: 'self' | 'reviewer') => mine === kind
    ? <select className="sel" aria-label={`${kind === 'self' ? L('ตนเอง', 'Self') : L('ผู้ตรวจ', 'Reviewer')} ${k.code}`} value={scores[k.id] ?? ''} onChange={e => { setScores({ ...scores, [k.id]: e.target.value ? Number(e.target.value) : null }); setDirty(true); }}><option value="">—</option>{[5, 4, 3, 2, 1].map(s => <option key={s}>{s}</option>)}</select>
    : (k[kind] ?? '—');
  const at = { draft: 0, sent: 1, signed: 3 }[r.stage];
  return <>
    {!r.ready && <Note kind="lock" icon="calendar3">{L('ไตรมาสนี้ยังปิดไม่ครบทุกเดือน ตัวเลขด้านล่างเป็นผลเท่าที่มี เริ่มทบทวนได้เมื่อปิดครบ', 'Not every month of this quarter is closed. The figures are what exists so far; the review starts once all three are closed.')}</Note>}
    <section className="panel"><ol className="steps" style={{ margin: 0, padding: 0 }}>{[L('เจ้าของประเมินตนเอง', 'Owner self-assessment'), L('ผู้ตรวจประเมินและลงนาม', 'Reviewer assessment and sign-off'), L('เสร็จสิ้น', 'Complete')].map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>{s}</li>)}</ol></section>
    <div className="grid side">
      <div className="tw"><table>
        <thead><tr><th>KPI</th><th className="n">{L(`ผล Q${q}`, `Q${q} result`)}</th><th className="n">{L('เป้า', 'Target')}</th><th className="n">{L('ความสำเร็จ', 'Achieved')}</th><th className="n">{L('คะแนนระบบ', 'System')}</th><th>{L('ตนเอง', 'Self')}</th><th>{L('ผู้ตรวจ', 'Reviewer')}</th><th className="n">{L('น้ำหนัก', 'Weight')}</th></tr></thead>
        <tbody>{r.rows.map(k => <tr key={k.id}><td className="kname"><Name o={k} sub={k.code} /></td><td className="n">{fmt(k.value)}</td><td className="n">{fmt(k.target)}</td><td className="n">{pct(k.achievement)} <Dot r={k.rag} /></td><td className="n">{k.system ?? '—'}</td><td>{cell(k, 'self')}</td><td>{cell(k, 'reviewer')}</td><td className="n">{fmt(k.weight)}%</td></tr>)}</tbody>
      </table></div>
      <section className="panel"><div className="muted small">{L('คะแนนทีม (ถ่วงน้ำหนัก)', 'Team score (weighted)')}</div><div className="bigscore"><b>{total == null ? '—' : total.toFixed(2)}</b><span>/ 5</span></div><p className="muted small">{L('ใช้คะแนนผู้ตรวจ ถ้ายังไม่มีใช้คะแนนตนเอง แล้วจึงใช้คะแนนระบบ', 'Uses the reviewer score, then the self score, then the system score.')}</p></section>
    </div>
    <div className="grid g2">
      <label className="f">{L('จุดเด่นของไตรมาส', 'Highlights')}<textarea className="ta" value={hi} disabled={!r.ownerCan} onChange={e => { setHi(e.target.value); setDirty(true); }} /></label>
      <label className="f">{L('ปัญหาและสาเหตุ', 'Issues and causes')}<textarea className="ta" value={iss} disabled={!r.ownerCan} onChange={e => { setIss(e.target.value); setDirty(true); }} /></label>
    </div>
    <section className="panel"><h2>{L('แผนการแก้ไข', 'Actions')} <small>{L('รายการที่ยังไม่เสร็จติดตามต่อในไตรมาสถัดไป', 'open items carry into the next quarter')}</small></h2>
      {r.actions.length ? <div className="tw" style={{ marginBottom: 12 }}><table><thead><tr><th>{L('สิ่งที่จะทำ', 'Action')}</th><th>{L('ผู้รับผิดชอบ', 'Owner')}</th><th>{L('กำหนดเสร็จ', 'Due')}</th><th>{L('สถานะ', 'Status')}</th></tr></thead>
        <tbody>{r.actions.map(x => <tr key={x.id}><td>{x.action}{x.quarter !== q && <> <span className="chip">{L(`จากไตรมาส ${x.quarter}`, `from Q${x.quarter}`)}</span></>}</td><td>{x.ownerName || '—'}</td><td>{day(x.dueOn)}</td>
          <td><span className="tools">{x.status === 'done' ? <span className="chip ok">{L('เสร็จแล้ว', 'Done')}</span> : x.dueOn && x.dueOn < meta.today ? <span className="chip late">{L('เลยกำหนด', 'Overdue')}</span> : <span className="chip">{L('กำลังทำ', 'Open')}</span>}
            {r.canCloseAction && <button className="btn sm" type="button" onClick={() => act('PUT', `reviews/actions/${x.id}`, { status: x.status === 'done' ? 'open' : 'done' })}>{x.status === 'done' ? L('เปิดใหม่', 'Reopen') : L('ทำเสร็จแล้ว', 'Mark done')}</button>}</span></td></tr>)}</tbody></table></div>
        : <p className="muted">{L('ยังไม่มีแผนการแก้ไข', 'No actions yet.')}</p>}
      {r.canAddAction && <form className="rowform" onSubmit={async e => { e.preventDefault(); if (await act('POST', `reviews/actions?cycle=${meta.cycle}`, { unit: team, quarter: q, ...a, dueOn: a.dueOn || null })) setA({ action: '', ownerName: '', dueOn: '' }); }}>
        <label className="f">{L('สิ่งที่จะทำ', 'Action')}<input className="inp" required value={a.action} onChange={e => setA({ ...a, action: e.target.value })} /></label><label className="f">{L('ผู้รับผิดชอบ', 'Owner')}<input className="inp" maxLength={100} value={a.ownerName} onChange={e => setA({ ...a, ownerName: e.target.value })} /></label>
        <label className="f">{L('กำหนดเสร็จ', 'Due')}<input className="inp" type="date" value={a.dueOn} onChange={e => setA({ ...a, dueOn: e.target.value })} /></label><button className="btn" type="submit"><Ic n="plus" />{L('เพิ่ม', 'Add')}</button></form>}
    </section>
    <section className="panel"><h2>{L('คำขอปรับเป้า', 'Target-change requests')}</h2>
      {r.changes.map(x => <div key={x.id} className="tools" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', padding: '10px 0' }}>
        <div className="kname"><b>{x.kpi}: {fmt(x.fromTarget)} → {fmt(x.toTarget)}</b><span>{x.reason}</span></div>
        <div className="tools">{x.status === 'pending' ? <span className="chip draft">{L('รออนุมัติ', 'Pending')}</span> : x.status === 'approved' ? <span className="chip ok">{L('อนุมัติแล้ว เก็บเป้าเดิมไว้ในประวัติ', 'Approved; original target kept in history')}</span> : <span className="chip late">{L('ไม่อนุมัติ', 'Rejected')}</span>}
          {x.canDecide && <><button className="btn go" type="button" onClick={() => act('POST', `reviews/change-requests/${x.id}/decide?cycle=${meta.cycle}`, { approve: true, quarter: q })}>{L('อนุมัติ', 'Approve')}</button><button className="btn" type="button" onClick={() => act('POST', `reviews/change-requests/${x.id}/decide?cycle=${meta.cycle}`, { approve: false, quarter: q })}>{L('ไม่อนุมัติ', 'Reject')}</button></>}</div></div>)}
      {!r.changes.length && <p className="muted">{L('ไม่มีคำขอ', 'No requests.')}</p>}
      {r.canRequestChange && <form className="rowform" onSubmit={async e => { e.preventDefault(); if (await act('POST', `reviews/change-requests?cycle=${meta.cycle}`, { kpiId: Number(c.kpiId), toTarget: Number(c.toTarget), reason: c.reason })) setC({ kpiId: '', toTarget: '', reason: '' }); }}>
        <label className="f">{L('เหตุผลที่ขอปรับเป้า', 'Reason for the change')}<input className="inp" required value={c.reason} onChange={e => setC({ ...c, reason: e.target.value })} /></label>
        <label className="f">KPI<select className="sel" required value={c.kpiId} onChange={e => setC({ ...c, kpiId: e.target.value })}><option value="">{L('— เลือก —', '— Choose —')}</option>{r.rows.map(k => <option key={k.id} value={k.id}>{k.code}</option>)}</select></label>
        <label className="f">{L('เป้าใหม่', 'New target')}<input className="inp" type="number" step="any" min="0" required value={c.toTarget} onChange={e => setC({ ...c, toTarget: e.target.value })} /></label><button className="btn" type="submit"><Ic n="send" />{L('ขอปรับเป้า', 'Request')}</button></form>}
    </section>
    {err && <Note kind="warn" icon="exclamation-triangle">{err}</Note>}
    <div className="tools" style={{ justifyContent: 'flex-end' }}>
      {mine && <button className="btn" type="button" disabled={busy} onClick={() => send('save')}>{L('บันทึกร่าง', 'Save draft')}</button>}
      {r.ownerCan && <button className="btn pri" type="button" disabled={busy} onClick={() => send('send')}><Ic n="send" />{L('ส่งให้ผู้ตรวจ', 'Send to reviewer')}</button>}
      {r.reviewerCan && <><button className="btn" type="button" disabled={busy} onClick={() => send('return')}>{L('ส่งกลับให้แก้ไข', 'Return for changes')}</button><button className="btn go" type="button" disabled={busy} onClick={() => send('sign')}><Ic n="pen" />{L('ลงนามรับรองผลไตรมาส', 'Sign off the quarter')}</button></>}
      {r.stage === 'signed' && <span className="chip ok"><Ic n="patch-check" />{L('ลงนามแล้ว ผลไตรมาสถูกล็อก', 'Signed; quarter results locked')}</span>}
      {r.ready && !mine && r.stage !== 'signed' && <span className="muted small">{r.stage === 'draft' ? L('รอเจ้าของ KPI ของทีมประเมินตนเอง', "Waiting for the team's KPI owner to self-assess") : L('รอผู้ตรวจประเมินและลงนาม', 'Waiting for the reviewer to assess and sign')}</span>}
    </div>
  </>;
}
