import type { ReactNode } from 'react';
import type { Rag } from '../features/scoring.ts';
import { useApp } from '../lib/app.tsx';
import type { Unit } from '../lib/types.ts';

export const Ic = ({ n }: { n: string }) => <i className={`bi bi-${n}`} aria-hidden="true" />;
export const cls = (r: Rag | null) => (r === 'green' ? 'good' : r === 'amber' ? 'warn' : r === 'red' ? 'bad' : 'none');
export const pct = (a: number | null) => (a == null ? '—' : `${Math.round(a)}%`);
export function useRagText() {
  const { L } = useApp();
  return (r: Rag | null) => (r === 'green' ? L('ตามเป้า', 'On track') : r === 'amber' ? L('เฝ้าระวัง', 'Watch') : r === 'red' ? L('ต่ำกว่าเป้า', 'Off track') : L('ยังไม่มีผล', 'No result'));
}
export const Pill = ({ r }: { r: Rag | null }) => { const t = useRagText(); return <span className={`pill ${cls(r)}`}>{t(r)}</span>; };
export const Dot = ({ r, title }: { r: Rag | null; title?: string }) => { const t = useRagText(); return <span className={`dot ${cls(r)}`} role="img" aria-label={title ?? t(r)} title={title ?? t(r)} />; };
export const Note = ({ kind = '', icon, children }: { kind?: string; icon: string; children: ReactNode }) => <div className={`note ${kind}`} role={kind === 'err' ? 'alert' : undefined}><Ic n={icon} /><div>{children}</div></div>;
export const Head = ({ eyebrow, title, sub, children }: { eyebrow: ReactNode; title: string; sub?: string; children?: ReactNode }) => (
  <div className="phead"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children}</div>
);
export const Name = ({ o, sub }: { o: { th: string; en: string }; sub?: ReactNode }) => { const { N } = useApp(); return <><b>{N(o)}</b>{sub && <span>{sub}</span>}</>; };
export function State({ error, children }: { error: string | null; children?: ReactNode }) {
  const { L, refresh } = useApp();
  return error ? <Note kind="warn" icon="exclamation-triangle">{error} <button className="btn sm" type="button" onClick={refresh}>{L('ลองใหม่', 'Try again')}</button></Note> : <p className="muted">{children ?? L('กำลังโหลด…', 'Loading…')}</p>;
}
export const SourceChip = ({ s }: { s: string }) => { const { L } = useApp(); return s === 'erp' ? <span className="chip erp"><Ic n="database" />ERP</span> : <span className="chip">{s === 'excel' ? 'Excel' : L('กรอกเอง', 'Manual')}</span>; };
export function StatusChip({ s }: { s: string }) {
  const { L } = useApp();
  const m: Record<string, [string, string]> = { approved: ['ok', L('อนุมัติแล้ว', 'Approved')], submitted: ['draft', L('รออนุมัติ', 'Pending')], returned: ['late', L('ส่งกลับให้แก้ไข', 'Returned')], draft: ['', L('ร่าง', 'Draft')], retired: ['', L('ยกเลิกแล้ว', 'Retired')] };
  return <span className={`chip ${m[s]?.[0] ?? ''}`}>{m[s]?.[1] ?? s}</span>;
}
/** Units this person may open that have KPIs, with their choice kept between pages. */
export function useTeam(): { list: Unit[]; team: Unit | undefined } {
  const { meta, team } = useApp();
  const list = meta.units.filter(u => u.canRead && u.hasKpis);
  const teams = list.filter(u => u.level === 'team');
  return { list: [...teams, ...list.filter(u => u.level !== 'team')], team: list.find(u => u.code === team) ?? list.find(u => u.owns || u.canEnter) ?? teams[0] ?? list[0] };
}
export function TeamSelect({ label }: { label?: (u: Unit) => string }) {
  const { L, N, setTeam } = useApp();
  const { list, team } = useTeam();
  return <select className="sel" aria-label={L('ทีม', 'Team')} value={team?.code ?? ''} disabled={list.length < 2} onChange={e => setTeam(e.target.value)}>{list.map(u => <option key={u.code} value={u.code}>{N(u)}{label?.(u)}</option>)}</select>;
}
export function NoTeam() {
  const { L } = useApp();
  return <Note kind="lock" icon="lock">{L('คุณยังไม่ได้รับมอบหมายทีมใด รายละเอียดของทีมเห็นได้เฉพาะเจ้าของ ผู้บันทึก และผู้ตรวจ ส่วนกระดานภาพรวมเปิดให้ทุกคนดู', 'You are not assigned to a team. Team details are for its owner, data-entry people and reviewers; the company board is open to everyone.')}</Note>;
}
export const rowProps = (f: () => void) => ({ className: 'click', tabIndex: 0, onClick: f, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) f(); } });
