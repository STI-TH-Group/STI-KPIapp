import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import kLogo from './assets/k-logo.svg';
import stiLogo from './assets/sti-logo.svg';
import { DrawerHost } from './components/Drawers.tsx';
import { Ic, Note } from './components/ui.tsx';
import { api, langNow, token, whenSignedOut } from './lib/api.ts';
import { type App as A, Ctx, type Drawer, formatters } from './lib/app.tsx';
import type { Meta } from './lib/types.ts';
import { Admin } from './pages/Admin.tsx';
import { Board } from './pages/Board.tsx';
import { Entry } from './pages/Entry.tsx';
import { Layers } from './pages/Layers.tsx';
import { Login, type Options, signIn } from './pages/Login.tsx';
import { Mine } from './pages/Mine.tsx';
import { Register } from './pages/Register.tsx';
import { Review } from './pages/Review.tsx';
import { YearEnd } from './pages/YearEnd.tsx';

const VIEWS: Record<string, () => React.ReactNode> = { board: Board, register: Register, entry: Entry, layers: Layers, review: Review, 'year-end': YearEnd, mine: Mine, admin: Admin };
const NAV: ({ grp: [string, string] } | { id: string; i: string; t: [string, string]; tag?: string })[] = [
  { grp: ['ติดตาม', 'Track'] }, { id: 'board', i: 'grid-1x2', t: ['กระดานภาพรวม', 'Company board'] }, { id: 'register', i: 'journal-text', t: ['ทะเบียน KPI', 'KPI register'] }, { id: 'entry', i: 'pencil-square', t: ['บันทึกผลรายเดือน', 'Monthly results'] }, { id: 'layers', i: 'layers', t: ['KPI เป้าหมาย + พื้นฐาน', 'Goal + base KPIs'], tag: '2026' },
  { grp: ['ทบทวน', 'Review'] }, { id: 'review', i: 'clipboard-check', t: ['ทบทวนรายไตรมาส', 'Quarterly review'] }, { id: 'year-end', i: 'award', t: ['ประเมินผลปลายปี', 'Year-end review'] },
  { grp: ['ปี 2028', '2028'] }, { id: 'mine', i: 'person-badge', t: ['KPI ของฉัน', 'My KPIs'], tag: '2028' }, { grp: ['ระบบ', 'System'] }, { id: 'admin', i: 'sliders', t: ['ตั้งค่าและบันทึกระบบ', 'Settings & audit log'] },
];
const BASE = import.meta.env.BASE_URL;
const viewNow = () => { const v = location.pathname.slice(BASE.length).split('/')[0]; return v in VIEWS ? v : 'board'; };

export function App() {
  const [lang, setLang] = useState<'th' | 'en'>(langNow), [options, setOptions] = useState<Options | null>(null), [signed, setSigned] = useState(!!token.get());
  const [meta, setMeta] = useState<Meta | null>(null), [err, setErr] = useState(''), [view, setView] = useState(viewNow), [team, setTeam] = useState<string | null>(null);
  const [drawer, open] = useState<Drawer | null>(null), [msg, setMsg] = useState<{ t: string; bad: boolean } | null>(null), [version, setVersion] = useState(0);
  const dirty = useRef(false), bar = useRef<HTMLElement>(null), shown = useRef(view);
  const L = useCallback((th: string, en: string) => (lang === 'en' ? en : th), [lang]);
  const leave = useCallback(() => !dirty.current || confirm(L('มีข้อมูลที่ยังไม่ได้บันทึก ออกจากหน้านี้ใช่ไหม', 'You have unsaved changes. Leave this page?')), [L]);
  const refresh = useCallback(() => setVersion(v => v + 1), []);
  const setDirty = useCallback((d: boolean) => { dirty.current = d; }, []);

  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('sti-kpi-lang', lang); }, [lang]);
  useEffect(() => { whenSignedOut(() => { setSigned(false); setMeta(null); open(null); }); api<Options>('GET', 'auth/options').then(r => setOptions(r.data), e => setErr(e.message)); }, []);
  useEffect(() => {
    if (!signed) return;
    let on = true;
    api<Meta>('GET', 'meta').then(r => { if (on) { setMeta(r.data); setErr(''); } }, e => { if (on && token.get()) setErr(e.message); });
    return () => { on = false; };
  }, [signed, version]);
  useEffect(() => {
    const pop = () => { if (viewNow() === shown.current) return; if (leave()) { dirty.current = false; shown.current = viewNow(); setView(viewNow()); open(null); } else history.pushState(null, '', BASE + shown.current); };
    const out = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener('popstate', pop); addEventListener('beforeunload', out);
    return () => { removeEventListener('popstate', pop); removeEventListener('beforeunload', out); };
  }, [leave]);
  useEffect(() => {
    const o = new ResizeObserver(() => document.documentElement.style.setProperty('--tbh', `${bar.current?.offsetHeight ?? 56}px`));
    if (bar.current) o.observe(bar.current);
    return () => o.disconnect();
  }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.bad ? 7000 : 3200); return () => clearTimeout(t); }, [msg]);

  const app = useMemo((): A | null => meta && {
    lang, L, meta, view, team, version, refresh, setDirty, open, ...formatters(lang), N: o => (o ? (lang === 'en' ? o.en : o.th) : ''), unit: c => meta.units.find(u => u.code === c), toast: t => setMsg({ t, bad: false }),
    setTeam: c => { if (leave()) { dirty.current = false; setTeam(c); } },
    go: v => { if (v === shown.current || !leave()) return; dirty.current = false; shown.current = v; history.pushState(null, '', BASE + v); setView(v); open(null); scrollTo(0, 0); },
    act: async (method, url, body) => { try { const r = await api(method, url, body); if (r.message) setMsg({ t: r.message, bad: false }); refresh(); return true; } catch (e) { setMsg({ t: (e as Error).message, bad: true }); return false; } },
  }, [lang, L, meta, view, team, version, refresh, setDirty, leave]);

  const signOut = async () => { if (!leave()) return; dirty.current = false; await api('POST', 'auth/logout').catch(() => {}); token.set(null); setSigned(false); setMeta(null); open(null); };
  const switchTo = async (u: string) => { if (!leave()) return; dirty.current = false; await api('POST', 'auth/logout').catch(() => {}); open(null); setTeam(null); setMeta(null); try { await signIn('dev-login', { username: u }); refresh(); } catch (e) { setMsg({ t: (e as Error).message, bad: true }); } };
  // The local administrator only has the settings page.
  const nav = NAV.filter(n => !meta?.me.isLocal || 'grp' in n && n.grp[1] === 'System' || 'id' in n && n.id === 'admin');
  const active = meta?.me.isLocal ? 'admin' : view, View = VIEWS[active];
  const badge = (id: string) => (id === 'register' ? meta!.pending : id === 'entry' ? meta!.late : 0);
  return <>
    <header className="topbar" ref={bar}>
      <div className="brand"><img src={stiLogo} alt="STI Precision" /><div className="slogan">PRECISION YOU CAN TRUST<span lang="th">ความแม่นยำที่คุณวางใจ</span></div><div className="appname"><img src={kLogo} alt="STI K · KPI" /><span>{L('ระบบติดตาม KPI', 'KPI tracking')}</span></div></div>
      <div className="tb-right">
        {app?.meta.isDemo && <span className="demo-chip"><Ic n="calendar3" />{L(`วันที่จำลอง ${app.day(app.meta.today)} · ข้อมูลตัวอย่าง`, `Demo date ${app.day(app.meta.today)} · sample data`)}</span>}
        {meta && (options?.devUsers && meta.me.authType === 'DEV' ? <select className="tb-select" aria-label={L('มุมมอง', 'View as')} value={meta.me.username} onChange={e => switchTo(e.target.value)}>{options.devUsers.map(u => <option key={u.username} value={u.username}>{L('มุมมอง: ', 'View as: ')}{lang === 'en' ? u.en : u.th}</option>)}</select> : <span className="demo-chip"><Ic n="person" />{meta.me.fullName}</span>)}
        <div className="lang" role="group" aria-label="Language">{(['th', 'en'] as const).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'th' ? 'ไทย' : 'EN'}</button>)}</div>
        {meta && <button className="tb-select" type="button" onClick={signOut} title={L('ออกจากระบบ', 'Sign out')} aria-label={L('ออกจากระบบ', 'Sign out')}><Ic n="box-arrow-right" /></button>}
      </div>
    </header>
    {!signed ? <Login L={L} lang={lang} options={options} done={() => { setSigned(true); refresh(); }} /> : !app ? <main className="login">{err ? <Note kind="warn" icon="exclamation-triangle">{err}</Note> : <p className="muted">{L('กำลังโหลด…', 'Loading…')}</p>}</main> : <Ctx value={app}>
      <div className="shell">
        <nav className="rail" aria-label={L('เมนู', 'Modules')}>{nav.map(n => 'grp' in n ? <div className="grp" key={n.grp[1]}>{L(...n.grp)}</div> : <button key={n.id} className="nav" type="button" aria-current={active === n.id ? 'page' : undefined} onClick={() => app.go(n.id)}><Ic n={n.i} /><span>{L(...n.t)}</span>{badge(n.id) > 0 && <span className="badge">{badge(n.id)}</span>}{n.tag && <span className="tag28">{n.tag}</span>}</button>)}
          {app.meta.isDemo && <div className="rail-foot">{L('เครื่องพัฒนา ข้อมูลผลงานทั้งหมดเป็นตัวอย่าง ไม่ใช่ตัวเลขจริงของบริษัท', 'Development computer. All result data are examples, not company figures.')}</div>}</nav>
        <main className="work"><div className="work-in" key={`${active}/${app.meta.me.username}`}><View /></div></main>
      </div>
      {drawer && <DrawerHost d={drawer} />}
    </Ctx>}
    <div aria-live="polite">{msg && <div className={`toast ${msg.bad ? 'bad' : ''}`}><Ic n={msg.bad ? 'exclamation-triangle-fill' : 'check-circle-fill'} />{msg.t}</div>}</div>
  </>;
}
