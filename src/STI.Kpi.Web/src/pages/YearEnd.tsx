import { useEffect, useState } from 'react';
import { Dot, Head, Ic, Name, Note, NoTeam, pct, State, TeamSelect, useTeam } from '../components/ui.tsx';
import { useApp, useLoad } from '../lib/app.tsx';
import type { YearEnd as Y } from '../lib/types.ts';

export function YearEnd() {
  const { L, meta } = useApp();
  const { team } = useTeam();
  const { data, error, fresh } = useLoad<Y>(team ? `year-end?cycle=${meta.cycle}&unit=${team.code}` : null);
  return <>
    <Head eyebrow={`M6 · ${L('ประเมินผลปลายปี', 'Year-end review')} ${meta.cycle}`} title={L('ประเมินผลปลายปี', 'Year-end review')} sub={L('ล็อกผลทั้งปี ให้คะแนนสุดท้าย ลงนามสามระดับ และตัดสินใจว่า KPI แต่ละตัวจะคงไว้ ปรับ หรือยกเลิกในปีถัดไป', "Lock the year's results, give final scores, sign at three levels, and decide whether each KPI is kept, changed or retired next year.")}>{team && <TeamSelect />}</Head>
    {!team ? <NoTeam /> : !data || !fresh ? <State error={error} /> : <Form key={`${team.code}/${data.signed}`} y={data} team={team.code} />}
  </>;
}
function Form({ y, team }: { y: Y; team: string }) {
  const { L, N, meta, fmt, act, setDirty } = useApp();
  const [note, setNote] = useState(y.note ?? ''), [dec, setDec] = useState<Record<number, string>>(() => Object.fromEntries(y.rows.map(r => [r.id, r.decision])));
  useEffect(() => () => setDirty(false), [setDirty]);
  const body = { unit: team, note, decisions: dec };
  const run = async (m: string, u: string) => { if (await act(m, `${u}?cycle=${meta.cycle}`, body)) setDirty(false); };
  const signers = [L('เจ้าของ KPI', 'KPI owner'), L('ผู้ตรวจ (สภากลยุทธ์)', 'Reviewer (Council)'), L('ผู้บริหาร (MD)', 'Executive (MD)')];
  return <>
    {y.preview && <Note kind="warn" icon="eye">{y.ready ? L(`ตัวอย่างหน้าจอ: รอบจริงเปิดเดือน ม.ค. ${meta.cycle + 1} ตัวเลขด้านล่างใช้ผลสะสมเท่าที่มี เพื่อแสดงหน้าจอเท่านั้น`, `Screen preview: the real review opens in January ${meta.cycle + 1}. The figures use the results so far, only to show the screen.`) : L('เปิดให้ประเมินเมื่อปิดครบทั้ง 12 เดือน ตัวเลขด้านล่างเป็นผลสะสมเท่าที่มี', 'Opens once all 12 months are closed. The figures are the results so far.')}</Note>}
    <section className="panel"><h2>{L('สรุปสำหรับผู้บริหาร: คะแนนเฉลี่ยตามกลยุทธ์', 'Summary for the MD: average score by strategy')}</h2><div className="grid" style={{ gap: 10 }}>{y.strategies.map(s => <div className="hbar" key={s.code}><span><b>{s.code}</b> {N(meta.strategies.find(x => x.code === s.code))}</span><span className="track"><i style={{ width: `${((s.score ?? 0) / 5) * 100}%`, background: `var(--${(s.score ?? 0) >= 4 ? 'good' : (s.score ?? 0) >= 3 ? 'warn' : 'bad'}-dot)` }} /></span><b className="num">{s.score == null ? '—' : s.score.toFixed(1)}</b></div>)}</div></section>
    <div className="tw"><table>
      <thead><tr><th>KPI</th><th className="n">{L('ผลทั้งปี', 'Year result')}</th><th className="n">{L('เป้า', 'Target')}</th><th className="n">{L('ความสำเร็จ', 'Achieved')}</th><th className="n">{L('คะแนน', 'Score')}</th><th>{L('ปีถัดไป', 'Next year')}</th></tr></thead>
      <tbody>{y.rows.map(k => <tr key={k.id}><td className="kname"><Name o={k} sub={k.code} /></td><td className="n">{fmt(k.value)}</td><td className="n">{fmt(k.target)}</td><td className="n">{pct(k.achievement)} <Dot r={k.rag} /></td><td className="n">{k.score ?? '—'}</td>
        <td><select className="sel" aria-label={`${L('ปีถัดไป', 'Next year')} ${k.code}`} value={dec[k.id]} disabled={!y.canEdit} onChange={e => { setDec({ ...dec, [k.id]: e.target.value }); setDirty(true); }}><option value="keep">{L('คงไว้', 'Keep')}</option><option value="change">{L('ปรับเป้า', 'Change target')}</option><option value="retire">{L('ยกเลิก (ไม่ได้ใช้ตัดสินใจ)', 'Retire (not used)')}</option></select></td></tr>)}</tbody>
    </table></div>
    <div className="grid side">
      <label className="f">{L('บทเรียนของปี และสิ่งที่จะทำต่างไปในปีหน้า', 'Lessons from the year, and what we will do differently')}<textarea className="ta" value={note} disabled={!y.canEdit} onChange={e => { setNote(e.target.value); setDirty(true); }} /></label>
      <section className="panel"><div className="muted small">{L('คะแนนสุดท้ายของทีม', 'Final team score')}</div><div className="bigscore"><b>{y.score == null ? '—' : y.score.toFixed(2)}</b><span>/ 5</span></div></section>
    </div>
    <section className="panel"><h2>{L('การลงนาม', 'Sign-off')}</h2><ol className="steps" style={{ margin: '0 0 12px', padding: 0 }}>{signers.map((s, i) => <li key={s} className={i < y.signed ? 'done' : i === y.signed ? 'now' : ''}>{s}{y.signers[i] ? ` · ${y.signers[i]}` : ''}</li>)}</ol>
      <div className="tools">{y.canEdit && <button className="btn" type="button" onClick={() => run('PUT', 'year-end')}>{L('บันทึกร่าง', 'Save draft')}</button>}
        {y.signed === 3 ? <span className="chip ok"><Ic n="lock" />{L(`ลงนามครบ ผลปี ${meta.cycle} ของทีมถูกล็อก`, `Fully signed. The team's ${meta.cycle} results are locked.`)}</span>
          : y.canSign ? <button className="btn go" type="button" onClick={() => run('POST', 'year-end/sign')}><Ic n="pen" />{L('ลงนามในฐานะ', 'Sign as')} {signers[y.signed]}</button>
          : <span className="muted small">{y.ready ? <>{L('รอ', 'Waiting for')} {signers[y.signed]} {L('ลงนาม', 'to sign')}</> : L('ยังไม่เปิดให้ลงนาม', 'Not open for signing yet')}</span>}</div>
    </section>
  </>;
}
