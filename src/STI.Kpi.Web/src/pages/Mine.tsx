import { Head, Ic, Note, Pill } from '../components/ui.tsx';
import { achievement, ragOf } from '../features/scoring.ts';
import { useApp } from '../lib/app.tsx';

const ITEMS = [
  { th: '%NG ของเครื่องที่รับผิดชอบ (เครื่อง 7–9)', en: '%NG on my machines (7–9)', from: 'INJ-02', u: ['%', '%'], t: 1.5, v: 1.4, dir: 'down' },
  { th: 'เวลาเปลี่ยนแม่พิมพ์เฉลี่ย', en: 'My average mould changeover', from: 'INJ-03', u: ['นาที', 'min'], t: 45, v: 49, dir: 'down' },
  { th: 'ข้อเสนอ kaizen ที่นำไปใช้จริง', en: 'Kaizen ideas put into practice', from: 'S3-01', u: ['เรื่อง/ไตรมาส', 'per quarter'], t: 1, v: 1, dir: 'up' },
  { th: 'ระดับทักษะตาม skill matrix: การตั้งค่าเครื่องฉีด', en: 'Skill matrix level: injection machine set-up', from: 'S3-01', u: ['ระดับ', 'level'], t: 4, v: 3, dir: 'up' },
];
const SKILLS: [string, string, number, number][] = [['การตั้งค่าเครื่องฉีด', 'Injection machine set-up', 3, 4], ['การเปลี่ยนแม่พิมพ์แบบ SMED', 'SMED mould change', 2, 3], ['การแก้ปัญหาด้วย why-why', 'Why-why problem solving', 2, 3], ['ค่านิยม STI (หลักสูตรภาคบังคับ)', 'STI core values (mandatory course)', 4, 4]];

/** Phase 2028: a fixed preview of the screen. Nothing here is read from or saved to the database. */
export function Mine() {
  const { L, N, meta, fmt } = useApp();
  return <>
    <Head eyebrow={`M9 · ${L('ตัวอย่างสำหรับปี 2028', 'Preview for 2028')}`} title={L('KPI ของฉัน', 'My KPIs')} sub={L('KPI รายบุคคลส่งต่อมาจาก KPI ของทีม และเชื่อมกับแผนพัฒนาตาม skill matrix (S3)', "Individual KPIs cascade from the team's KPIs and link to the skill-matrix development plan (S3).")}><span className="chip"><Ic n="shield-lock" />{L('ปี 2028 จะเห็นได้เฉพาะเจ้าตัว หัวหน้าสายงาน HR และ MD', 'In 2028: visible only to the employee, their manager line, HR and the MD')}</span></Head>
    <Note kind="warn" icon="person-badge">{L('ตัวอย่างหน้าจอเท่านั้น: พนักงานและตัวเลขเป็นข้อมูลสมมติ ยังไม่มีการบันทึกข้อมูลรายบุคคล', 'Screen preview only: the employee and the figures are made up. No personal data is stored yet.')}</Note>
    <div className="grid g2">{ITEMS.map(it => <section className="panel" key={it.en}><div className="tools" style={{ justifyContent: 'space-between' }}><b>{N(it)}</b><Pill r={ragOf(achievement(it.dir, it.v, it.t, null, null, meta.rules), meta.rules)} /></div><div className="bigscore" style={{ margin: '8px 0 4px' }}><b>{fmt(it.v)}</b><span>{L(it.u[0], it.u[1])} · {L('เป้า', 'target')} {fmt(it.t)}</span></div><div className="chain"><Ic n="arrow-return-right" />{L('มาจาก', 'From')} <span className="chip s">{it.from}</span></div></section>)}</div>
    <section className="panel"><h2>{L('แผนพัฒนาของฉัน', 'My development plan')} <small>skill matrix</small></h2><div className="grid" style={{ gap: 10 }}>{SKILLS.map(([th, en, c, t]) => <div className="hbar" key={en}><span>{L(th, en)}</span><span className="track"><i style={{ width: `${(c / 4) * 100}%`, background: c >= t ? 'var(--good-dot)' : 'var(--cyan)' }} /></span><b className="num">{c}/{t}</b></div>)}</div></section>
  </>;
}
