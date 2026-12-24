import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Reply } from './api.ts';
import type { Meta, Named, Unit } from './types.ts';

export type Drawer = { t: 'kpi'; id: string } | { t: 'team'; id: string; month: number } | { t: 'base'; id: string } | { t: 'form'; id?: string };
export type App = {
  lang: 'th' | 'en'; L: (th: string, en: string) => string; N: (o?: Named | null) => string;
  meta: Meta; unit: (code: string) => Unit | undefined; view: string; go: (view: string) => void; setDirty: (d: boolean) => void;
  team: string | null; setTeam: (c: string) => void; open: (d: Drawer | null) => void; toast: (m: string) => void;
  /** Changes after every successful write, so open pages load again. */
  version: number; refresh: () => void;
  /** Runs a write; shows the message; returns false after showing the error. */
  act: (method: string, url: string, body?: unknown) => Promise<boolean>;
  fmt: (v: number | null | undefined) => string; mon: (m: number) => string; day: (iso: string | null | undefined) => string; uLabel: (u: string) => string;
};
export const Ctx = createContext<App>(null!);
export const useApp = () => useContext(Ctx);

export const MONTHS = {
  th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const U_EN: Record<string, string> = { 'ล้านบาท/เดือน': 'THB m / month', 'ล้านบาท': 'THB m', 'ดัชนี': 'index', 'ชิ้น/คน/วัน': 'parts / person / day', 'ราย': 'customers', 'นาที': 'min', 'ชม./เดือน': 'h / month', 'ครั้ง/เดือน': 'per month', 'ฉบับ/เดือน': 'per month' };
export const formatters = (lang: 'th' | 'en') => ({
  fmt: (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : (Math.abs(v) >= 100 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100).toLocaleString(lang === 'en' ? 'en-GB' : 'th-TH')),
  mon: (m: number) => MONTHS[lang][m - 1],
  day: (iso: string | null | undefined) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[lang][Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '—'),
  uLabel: (u: string) => (lang === 'en' ? (U_EN[u] ?? u) : u),
});

/** Loads a URL again when it or the app version changes. The old data stays on screen meanwhile; late answers are dropped. */
export function useLoad<T>(url: string | null) {
  const { version, lang } = useApp();
  const [s, set] = useState<{ url: string | null; reply: Reply<T> | null; error: string | null; status: number }>({ url: null, reply: null, error: null, status: 0 });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    if (!url) return;
    try { const reply = await api<T>('GET', url); if (n === seq.current) set({ url, reply, error: null, status: 200 }); }
    catch (e) { if (n === seq.current) set({ url, reply: null, error: (e as Error).message, status: e instanceof ApiError ? e.status : 0 }); }
  }, [url]);
  useEffect(() => { void load(); return () => { seq.current++; }; }, [load, version, lang]);
  return { data: s.reply?.data ?? null, page: s.reply?.pagination, error: s.error, status: s.status, fresh: s.url === url };
}
