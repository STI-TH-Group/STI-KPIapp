export class ApiError extends Error {
  constructor(public status: number, message: string, public data: unknown) { super(message); }
}
const KEY = 'sti-kpi-token';
export const token = {
  get: () => sessionStorage.getItem(KEY),
  set: (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY)),
};
export const langNow = () => (localStorage.getItem('sti-kpi-lang') === 'en' ? 'en' : 'th');
let onSignedOut = () => {};
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };

async function send(method: string, url: string, body?: unknown): Promise<Response> {
  const form = body instanceof FormData, t = token.get();
  let r: Response;
  try {
    r = await fetch(`${import.meta.env.BASE_URL}api/${url}`, {
      method, body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: { 'Accept-Language': langNow(), ...(t && { Authorization: `Bearer ${t}` }), ...(body !== undefined && !form && { 'Content-Type': 'application/json' }) },
    });
  } catch { throw new ApiError(0, langNow() === 'en' ? 'The server cannot be reached.' : 'ติดต่อเครื่องแม่ข่ายไม่ได้', null); }
  if (r.status === 401 && t) { token.set(null); onSignedOut(); }
  return r;
}
export type Reply<T> = { data: T; message: string | null; pagination?: { page: number; pageSize: number; total: number } };
export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<Reply<T>> {
  const r = await send(method, url, body);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new ApiError(r.status, j?.message ?? (langNow() === 'en' ? 'Something went wrong.' : 'ระบบขัดข้อง'), j?.data);
  return j;
}
export async function openFile(id: number, name: string) {
  const r = await send('GET', `attachments/${id}`);
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? 'Error', null);
  const u = URL.createObjectURL(await r.blob()), a = document.createElement('a');
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10_000);
}
