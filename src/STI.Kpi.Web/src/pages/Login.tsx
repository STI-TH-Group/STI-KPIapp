import { useEffect, useState } from 'react';
import { Ic, Note } from '../components/ui.tsx';
import { api, token } from '../lib/api.ts';

type Dev = { username: string; th: string; en: string };
export type Options = { mode: string; devUsers: Dev[] | null };
export const signIn = async (path: string, body: unknown) => token.set((await api<{ token: string }>('POST', `auth/${path}`, body)).data.token);

export function Login({ L, lang, options, done }: { L: (t: string, e: string) => string; lang: string; options: Options | null; done: () => void }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => setErr(''), [lang]);
  const run = async (path: string, body: unknown) => { setBusy(true); try { await signIn(path, body); done(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return <main className="login"><section className="panel">
    <h1>{L('ระบบติดตาม KPI', 'KPI tracking')}</h1>
    {options?.devUsers && <><Note kind="warn" icon="tools">{L('โหมดพัฒนา: เลือกมุมมองเพื่อทดลอง ไม่ต้องใช้รหัสผ่าน ข้อมูลเป็นตัวอย่าง', 'Development mode: choose a role to try. No password; sample data.')}</Note><div className="grid" style={{ gap: 8 }}>{options.devUsers.map(x => <button key={x.username} className="btn" type="button" disabled={busy} onClick={() => run('dev-login', { username: x.username })}><Ic n="person" />{lang === 'en' ? x.en : x.th}</button>)}</div></>}
    <form className="grid" onSubmit={e => { e.preventDefault(); void run('local-login', { username: u, password: p }); }}><h2>{L('ผู้ดูแลระบบ (บัญชีในระบบ)', 'Administrator (local account)')}</h2>
      <label className="f">{L('ชื่อผู้ใช้', 'Username')}<input className="inp" required autoComplete="username" value={u} onChange={e => setU(e.target.value)} /></label><label className="f">{L('รหัสผ่าน', 'Password')}<input className="inp" type="password" required autoComplete="current-password" value={p} onChange={e => setP(e.target.value)} /></label>
      <button className={`btn ${options?.devUsers ? '' : 'pri'}`} type="submit" disabled={busy}>{L('เข้าสู่ระบบ', 'Sign in')}</button></form>
    {err && <Note kind="warn" icon="exclamation-triangle">{err}</Note>}
  </section></main>;
}
