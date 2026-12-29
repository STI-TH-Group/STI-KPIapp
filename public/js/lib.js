import { LOCALE, said, say } from './lang.js';
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, redirect: 'manual', headers: { 'X-Requested-With': 'sti-k', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error(say('Can’t reach the server', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')); }
  // From outside, Cloudflare sends an expired visit to its own sign-in page.
  if (response.type === 'opaqueredirect') { location.reload(); return new Promise(() => {}); }
  const result = await response.json().catch(() => ({ message: `Error ${response.status}` }));
  if (response.ok) return result.data;
  if (result.code === 'SIGN_IN' && !path.startsWith('/auth/me')) window.dispatchEvent(new Event('signed-out'));
  throw Object.assign(new Error(said(result.message)), { code: result.code });
}

export function toast(message) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: message });
  el.setAttribute('role', 'status');
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

export function dialog(html) {
  const el = document.createElement('dialog');
  el.innerHTML = html;
  el.addEventListener('close', () => el.remove());
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close], a[href^="#"]')) el.close(); /* a link leads to another page */ });
  document.body.append(el);
  el.showModal();
  return el;
}

// Sends a form once, shows the server's message on failure.
export function onSubmit(form, send) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]'), error = form.querySelector('.error');
    button.disabled = true; error.textContent = '';
    try { await send(new FormData(form)); } catch (e) { error.textContent = e.message; } finally { button.disabled = false; }
  });
}

export const PAGE_SIZE = 10;
/** For lists that arrive whole: the same answer as a paged request. */
export const pageOf = (rows, page) => {
  const p = Math.min(Math.max(page, 1), Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  return { rows: rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), total: rows.length, page: p, size: PAGE_SIZE };
};

/**
 * A list in pages of 10. fetchPage(page) returns { rows, total, page, size }; draw(rows) returns the HTML; ready(rows) connects buttons.
 * Returns a function that shows a page. Answers that arrive late are ignored.
 */
export function pagedList(el, { fetchPage, draw, ready, empty, unit }) {
  let run = 0;
  return async function show(page = 1, scroll = false) {
    const mine = run += 1;
    let d;
    try { d = await fetchPage(page); } catch (e) { if (mine === run) el.innerHTML = `<div class="card error" role="alert">${esc(e.message)}</div>`; return; }
    if (mine !== run) return;
    if (!d.total) { el.innerHTML = empty(); return; }
    const from = (d.page - 1) * d.size + 1, pages = Math.ceil(d.total / d.size), n = (v) => v.toLocaleString('en-US');
    el.innerHTML = `<p class="count">${d.total > d.size ? `${n(from)}–${n(from + d.rows.length - 1)} ${say('of', 'จาก')} ` : ''}${n(d.total)} ${unit}</p>${draw(d.rows)}${pages > 1 ? `<nav class="pager" aria-label="${say('Pages', 'หน้า')}">
      <button class="btn" data-page="${d.page - 1}" ${d.page === 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i>${say('Previous', 'ก่อนหน้า')}</button><span>${say('Page', 'หน้า')} ${n(d.page)} / ${n(pages)}</span>
      <button class="btn" data-page="${d.page + 1}" ${d.page === pages ? 'disabled' : ''}>${say('Next', 'ถัดไป')}<i class="bi bi-chevron-right"></i></button></nav>` : ''}`;
    el.querySelectorAll('[data-page]').forEach((b) => { b.onclick = () => show(Number(b.dataset.page), true); });
    ready?.(d.rows, d.page);
    if (scroll) el.scrollIntoView({ block: 'start' });
  };
}

export const day = (v) => (v ? new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: '2-digit' }) : '–');

// Calls load once typing stops.
export function liveSearch(input, load) {
  let timer;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 250); });
}

/* ── Building blocks of every form and page ── */
export const field = (label, name, value, extra = '') => `<label>${label}<input name="${name}" value="${esc(value)}" autocomplete="off" ${extra}></label>`;
export const options = (list, chosen, empty) => `<option value="">${empty}</option>${list.map((o) => `<option value="${o.id}" ${o.id === chosen ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}`;
export const buttons = (left = '', yes = say('Save', 'บันทึก')) => `<p class="error wide" role="alert"></p><div class="buttons wide">${left}<button class="btn" type="button" data-close>${say('Cancel', 'ยกเลิก')}</button><button class="btn primary" type="submit">${yes}</button></div>`;
export const values = (form) => Object.fromEntries(form.entries());
export const empty = (icon, text) => `<div class="card empty"><i class="bi ${icon}"></i><b>${text}</b></div>`;
/** An entry of the library: its name, with the code the system gave it as a small label. */
export const codeTag = (code) => `<span class="code">${esc(code)}</span>`;
export const named = (x) => `${esc(say(x.nameEn, x.nameTh))} ${codeTag(x.code)}`;
export const table = (heads, rows) => `<div class="table"><table class="cards"><thead><tr>${heads.map(([t, c]) => `<th class="${c ?? ''}">${t}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
export const selectOf = (label, name, map, chosen) => `<label>${label}<select name="${name}">${Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === chosen ? 'selected' : ''}>${Array.isArray(v) ? v[0] : v}</option>`).join('')}</select></label>`;
export const badgeOf = ([text, kind]) => `<span class="badge ${kind}">${text}</span>`;
export const number = (v) => (v ?? 0).toLocaleString('en-US');
/** Today on this device, as 2026-12-24. */
export const today = () => new Date().toLocaleDateString('sv-SE');
/** The only team of a person who approves for nobody: KPI plan and Results open on it. */
export const ownTeam = (me) => { const all = new Map([...me.teams, ...me.manages].map((t) => [t.id, t])); return all.size === 1 && !me.approverGroups.length ? [...all.keys()][0] : null; };
