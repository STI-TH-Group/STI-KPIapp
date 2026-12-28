import { approvalsPage } from './approvals.js';
import { approversPage } from './approvers.js';
import { boardPage } from './board.js';
import { firstPasswordPage, noAccountPage, passwordDialog, signInPage } from './account.js';
import { feedbackDialog, feedbackPage } from './feedback.js';
import { homePage } from './home.js';
import { canInstall, install } from './install.js';
import { api, esc, toast } from './lib.js';
import { jdPage } from './jd.js';
import { libraryPage } from './library.js';
import { listsPage } from './lists.js';
import { orgPage } from './org.js';
import { resultsPage } from './results.js';
import { strategyPage } from './strategy.js';
import { teamsPage } from './teams.js';
import { usersPage } from './users.js';

const root = document.getElementById('app');
const collapseKey = 'sti-k-collapsed';
const PAGES = [
  // Looking: where a team and the company stand.
  { group: 'Overview · ภาพรวม' },
  { id: 'home', icon: 'bi-speedometer2', en: 'My team', th: 'ทีมของฉัน', render: homePage },
  { id: 'board', icon: 'bi-building', en: 'Company board', th: 'ภาพรวมบริษัท', bottom: false, render: boardPage },
  // Doing, in the order it happens: plan, enter results, approve.
  { group: 'Monthly work · งานประจำเดือน' },
  { id: 'lists', icon: 'bi-calendar3', en: 'KPI plan', th: 'แผน KPI รายเดือน', short: 'Plan', render: listsPage },
  { id: 'results', icon: 'bi-graph-up-arrow', en: 'Results', th: 'ผลลัพธ์', render: resultsPage },
  { id: 'approvals', icon: 'bi-check2-square', en: 'Approvals', th: 'ส่งและอนุมัติ', perm: 'revisions', render: approvalsPage },
  // Where the KPIs come from.
  { group: 'KPI library · คลัง KPI' },
  { id: 'strategy', icon: 'bi-signpost-split', en: 'Strategy map', th: 'ผังกลยุทธ์', bottom: false, render: strategyPage },
  { id: 'library', icon: 'bi-collection', en: 'KPI library', th: 'คลัง KPI', short: 'Library', render: libraryPage },
  // Who is who.
  { group: 'Organisation · องค์กร' },
  { id: 'org', icon: 'bi-diagram-2', en: 'Org chart', th: 'ผังองค์กร', bottom: false, render: orgPage },
  { id: 'teams', icon: 'bi-diagram-3', en: 'Teams', th: 'ฝ่าย ส่วนงาน และทีม', bottom: false, render: teamsPage },
  { id: 'jd', icon: 'bi-person-workspace', en: 'Team JD', th: 'JD ของทีม', bottom: false, render: jdPage },
  { id: 'approvers', icon: 'bi-patch-check', en: 'Approver groups', th: 'กลุ่มผู้อนุมัติ', bottom: false, render: approversPage },
  { group: 'System · ระบบ', perm: 'administer' },
  { id: 'users', icon: 'bi-people', en: 'Users', th: 'ผู้ใช้และสิทธิ์', perm: 'administer', bottom: false, render: usersPage },
  { id: 'feedback', icon: 'bi-chat-square-text', en: 'Feedback', th: 'ความคิดเห็นจากผู้ใช้', perm: 'administer', bottom: false, render: feedbackPage },
];
const roleOf = (u) => [u.isAdmin && 'Administrator · ผู้ดูแลระบบ', ...u.approverGroups.map((g) => esc(g.nameEn)), ...u.teams.map((t) => esc(t.nameEn))].filter(Boolean).slice(0, 3).join('<br>') || 'Reader · ผู้อ่าน';
let me = null, info = { version: '', environmentName: '' };

const visible = () => PAGES.filter((p) => !p.perm || me.perms[p.perm]);

async function showPage() {
  if (!me || !root.querySelector('main')) return;
  const [name, id, tab, more] = location.hash.slice(1).split('/');
  const page = visible().find((p) => p.id && p.id === name) ?? visible().find((p) => p.id);
  document.body.classList.remove('menu-open');
  document.title = `${page.en} · STI K`;
  root.querySelector('.crumb').innerHTML = `STI K › <b>${esc(page.en)}</b> <span class="th">${esc(page.th)}</span>`;
  root.querySelectorAll('.menu a, .bottombar a').forEach((a) => a.classList.toggle('on', a.hash === `#${page.id}`));
  // A fresh element per visit, so a slow answer for the previous page can't draw over this one.
  const main = document.createElement('main');
  root.querySelector('main').replaceWith(main);
  scrollTo(0, 0);
  try { await page.render(main, me, id, tab, more); } catch (e) { main.innerHTML = `<div class="card error" role="alert">${esc(e.message)}</div>`; }
}

function accountMenu(open, focus) {
  const menu = root.querySelector('#account-menu'), button = root.querySelector('#account');
  if (!menu || menu.hidden === !open) return;
  root.querySelector('#install').hidden = !canInstall();
  menu.hidden = !open; button.setAttribute('aria-expanded', String(open));
  if (focus) (open ? menu.querySelector('[role=menuitem]:not([hidden])') : button).focus({ focusVisible: false });
}

function menuKeys(event) {
  const items = [...root.querySelectorAll('#account-menu [role=menuitem]:not([hidden])')], at = items.indexOf(document.activeElement);
  if (event.key === 'Escape') accountMenu(false, true);
  else if (event.key === 'Tab') accountMenu(false);
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (at < 0) accountMenu(true, true); else items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  }
}

function shell() {
  root.innerHTML = `<div class="shell"><aside class="side">
      <div class="brand"><img class="sti" src="/brand/STI-Logo-v2-white.svg" alt="STI Precision"><span class="divider"></span><img src="/brand/K-mark-white.svg" alt="STI K"><span class="tagline"><i>STI K · KPI</i>ระบบติดตาม KPI</span></div>
      <nav class="menu">${visible().map((p) => (p.group ? `<div class="group">${esc(p.group)}</div>` : `<a href="#${p.id}" title="${esc(p.en)}"><i class="bi ${p.icon}"></i><span>${esc(p.en)}<small>${esc(p.th)}</small></span></a>`)).join('')}</nav>
      <div class="side-foot"><b>${esc(me.fullName)}</b><br>${roleOf(me)}<br>v${esc(info.version)}</div></aside>
    <div class="pane"><header class="topbar">
      <button class="icon-btn" id="toggle" aria-label="Menu · เมนู"><i class="bi bi-list"></i></button>
      <span class="mobile-brand"><img src="/brand/STI-Logo-v2-white.svg" alt="STI"><span class="divider"></span><img src="/brand/K-mark-white.svg" alt="STI K"></span>
      <div class="crumb"></div>
      ${info.environmentName ? `<span class="chip env">${esc(info.environmentName)}</span>` : ''}
      <span class="chip">${new Date().toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
      <button class="chip feedback-chip" data-feedback><i class="bi bi-chat-square-text"></i> Feedback</button>
      <button class="icon-btn" id="theme" aria-label="Light or dark · สว่าง/มืด" title="Light or dark · สว่าง/มืด"><i class="bi bi-circle-half"></i></button>
      <div class="account"><button class="account-btn" id="account" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu" aria-label="Account · บัญชีผู้ใช้: ${esc(me.fullName)}"><i class="bi bi-person-circle"></i><span>${esc(me.fullName)}</span><i class="bi bi-chevron-down"></i></button>
        <div class="account-menu" id="account-menu" role="menu" hidden><div class="who"><b>${esc(me.fullName)}</b>${roleOf(me)}</div>
          <button role="menuitem" id="install" hidden><i class="bi bi-phone"></i>Install app · ติดตั้งแอป</button>${me.viaAccess ? '' : '<button role="menuitem" id="password"><i class="bi bi-key"></i>Change password · เปลี่ยนรหัสผ่าน</button>'}<button role="menuitem" data-feedback><i class="bi bi-chat-square-text"></i>Feedback · ความคิดเห็น</button><hr>
          <button role="menuitem" id="logout"><i class="bi bi-box-arrow-right"></i>Sign out · ออกจากระบบ</button></div></div>
    </header><main></main>
      <nav class="bottombar" aria-label="Main pages · หน้าหลัก">${visible().filter((p) => p.id && p.bottom !== false).map((p) => `<a href="#${p.id}"><i class="bi ${p.icon}"></i>${p.short ?? p.en}</a>`).join('')}</nav></div></div>`;
  document.body.classList.toggle('collapsed', localStorage.getItem(collapseKey) === '1');
  root.querySelector('#toggle').onclick = () => {
    if (matchMedia('(max-width: 860px)').matches) document.body.classList.toggle('menu-open');
    else localStorage.setItem(collapseKey, document.body.classList.toggle('collapsed') ? '1' : '0');
  };
  root.querySelector('.side').onclick = (e) => { if (e.target.closest('a')) document.body.classList.remove('menu-open'); };
  root.querySelector('.pane').addEventListener('click', (e) => { if (!e.target.closest('#toggle')) document.body.classList.remove('menu-open'); });
  root.querySelector('#theme').onclick = () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme; localStorage.setItem('sti-k-theme', theme);
  };
  root.querySelectorAll('[data-feedback]').forEach((b) => { b.onclick = () => { accountMenu(false); feedbackDialog([root.querySelector('.crumb b').textContent, root.querySelector('main h1')?.textContent].filter((x, i, all) => x && all.indexOf(x) === i).join(' › ')); }; });
  root.querySelector('#install').onclick = () => { accountMenu(false); install(); };
  root.querySelector('#account').onclick = () => accountMenu(root.querySelector('#account-menu').hidden, true);
  root.querySelector('.account').addEventListener('keydown', menuKeys);
  root.querySelector('#password')?.addEventListener('click', () => { accountMenu(false); passwordDialog(); });
  root.querySelector('#logout').onclick = async () => { if (me.viaAccess) { location.href = '/cdn-cgi/access/logout'; return; } try { await api('/auth/logout', { method: 'POST' }); start(null); } catch (e) { toast(e.message); } };
  showPage();
}

function start(user) {
  me = user;
  document.body.classList.remove('collapsed', 'menu-open');
  if (!me) signInPage(root, start);
  else if (me.mustChangePassword) firstPasswordPage(root, me, () => start({ ...me, mustChangePassword: false }));
  else shell();
}

document.addEventListener('click', (e) => { if (!e.target.closest('.account')) accountMenu(false); });
window.addEventListener('hashchange', showPage);
window.addEventListener('signed-out', () => { document.querySelectorAll('dialog').forEach((d) => d.close()); start(null); });

try { info = await api('/app-info'); } catch { /* the version is only shown */ }
let user = null, refused = null;
try { user = await api('/auth/me'); } catch (e) { if (e.code === 'NO_ACCOUNT') refused = e.message; /* otherwise: not signed in */ }
if (refused) noAccountPage(root, refused); else start(user);
