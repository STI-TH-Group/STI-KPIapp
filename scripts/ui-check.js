// Walks the real screens in the installed Chrome on the TEST database (which it clears): first sign-in, every menu
// page per role, adding a user, phone width, light and dark. Usage: npm run test:ui [-- screenshot folder]
import { generateKeyPairSync, sign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright-core';
import { createApp } from '../src/app.js';
import { appConfig, dbConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate, reset } from '../src/migrate.js';
import { hashPassword } from '../src/password.js';

const env = process.env, out = process.argv[2], PASSWORD = 'screen check 42';
const database = dbConfig(env, { user: env.TEST_DB_USER, password: env.TEST_DB_PASSWORD, database: env.TEST_UI_DB_NAME ?? env.TEST_DB_NAME }); // its own database, so it can run beside npm test
await reset(database); await migrate(database, () => {});
const pool = createPool(database), hash = await hashPassword(PASSWORD);
const add = (username, extra = {}, change = 0) => pool.query('INSERT INTO app_user SET ?', [{ username, full_name: `ทดสอบ ${username}`, password_hash: hash, must_change_password: change, ...extra }]);
await Promise.all([add('boss', { is_admin: 1, edit_goal_kpi: 1 }), add('somchai', { edit_base_kpi: 1 }), add('reader'), add('md'), add('newbie', {}, 1)]);
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), invitation = (email) => { const part = (v) => Buffer.from(JSON.stringify(v)).toString('base64url'), text = `${part({ alg: 'RS256', kid: 'k' })}.${part({ email, aud: ['a'], iss: 'https://test.cloudflareaccess.com', exp: 9e9 })}`; return `${text}.${sign('RSA-SHA256', Buffer.from(text), keys.privateKey).toString('base64url')}`; };
await add('guest', {}, 1); await pool.query("UPDATE app_user SET email = 'guest@example.com', remote_access = 1 WHERE username = 'guest'");
const server = createApp({ pool, config: { ...appConfig({ ENVIRONMENT_NAME: 'Test' }), access: { team: 'test.cloudflareaccess.com', aud: 'a', load: async () => [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k' }] } }, log: { error() {} } }).listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
if (out) await mkdir(out, { recursive: true });
// Somchai is in one team and approves for Production.
await pool.query("INSERT INTO team_member (unit_id, user_id) SELECT o.id, u.id FROM org_unit o, app_user u WHERE o.code = 'NP-TAPC' AND u.username = 'somchai'");
await pool.query("INSERT INTO approver_member (group_id, user_id) SELECT g.id, u.id FROM approver_group g, app_user u WHERE g.name_en = 'Production management' AND u.username = 'somchai'");
await pool.query("INSERT INTO approver_member (group_id, user_id) SELECT g.id, u.id FROM approver_group g, app_user u WHERE g.is_management = 1 AND u.username = 'md'");
await pool.query("INSERT INTO unit_person (unit_id, full_name, title, source_doc, check_note, is_head) SELECT id, 'สมหญิง ทดสอบ', 'หัวหน้างาน', 'Test chart', 'Test check', 1 FROM org_unit WHERE code IN ('NP', 'NP-TAPC', 'QC')");
// A small library, loaded the way the real one is.
const loaded = spawnSync(process.execPath, ['scripts/import-library.js', 'test/library-sample.json'], { env: { ...env, DB_USER: env.TEST_DB_USER, DB_PASSWORD: env.TEST_DB_PASSWORD, DB_NAME: database.database }, encoding: 'utf8' }); if (loaded.status) throw new Error(loaded.stderr);
// A team in February 2027 with an approved list for January: its management, a member, and a second approver.
await Promise.all([add('lead', { edit_base_kpi: 1 }), add('worker'), add('second')]);
await pool.query("INSERT INTO team_member (unit_id, user_id) SELECT o.id, u.id FROM org_unit o, app_user u WHERE o.code = 'HR' AND u.username IN ('lead', 'worker')");
await pool.query("INSERT INTO approver_member (group_id, user_id) SELECT p.approver_group_id, u.id FROM org_placement p JOIN org_unit o ON o.id = p.unit_id, app_user u WHERE o.code = 'HR' AND u.username = 'second'");
await pool.query("INSERT INTO kpi_register (unit_id, year_no) SELECT id, 2027 FROM org_unit WHERE code = 'HR'"); await pool.query("INSERT INTO kpi_list (register_id, version_no, status_code) SELECT r.id, 1, 'APPROVED' FROM kpi_register r JOIN org_unit o ON o.id = r.unit_id WHERE o.code = 'HR'");
await pool.query("INSERT INTO kpi_list_item (list_id, month_no, library_id, target_type, target_value, report_text, weight, owner_title) SELECT v.id, m.n, l.id, IF(l.code = 'S-K1', 'NUMBER', 'REPORT'), IF(l.code = 'S-K1', 2.5, NULL), IF(l.code = 'S-K1', NULL, 'Baseline report'), IF(l.code = 'S-K1', 60, 40), 'Supervisor' FROM kpi_list v JOIN kpi_register r ON r.id = v.register_id JOIN org_unit o ON o.id = r.unit_id JOIN kpi_library l ON l.code IN ('S-K1', 'B-K1') JOIN (SELECT 1 AS n UNION SELECT 2) m WHERE o.code = 'HR' AND v.status_code = 'APPROVED'");
const february = createApp({ pool, config: { ...appConfig({ ENVIRONMENT_NAME: 'Test' }), today: () => '2027-02-03' }, log: { error: console.error, warn() {}, info() {} } }).listen(0), later = `http://127.0.0.1:${february.address().port}`;
const browser = await chromium.launch({ channel: 'chrome' }), problems = []; let screens = 0;

async function session(name, { width = 1366, height = 800, theme = 'dark', lang = 'en', refusals = /401/, userAgent } = {}, steps) {
  const context = await browser.newContext({ viewport: { width, height }, userAgent }), page = await context.newPage(); let at = 'sign-in';
  page.setDefaultTimeout(8000);
  await context.addInitScript(([t, l]) => { if (!localStorage.getItem('sti-k-theme')) localStorage.setItem('sti-k-theme', t); if (!localStorage.getItem('sti-k-lang')) localStorage.setItem('sti-k-lang', l); }, [theme, lang]);
  const bad = (m) => problems.push(`${name} ${at}: ${m}`);
  page.on('pageerror', (e) => bad(`script error ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !refusals.test(m.text())) bad(`console ${m.text()}`); });
  const look = async (label) => {
    at = label; await page.waitForLoadState('networkidle'); await page.evaluate(() => document.fonts.ready); screens += 1;
    const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, text: document.body.innerText, images: [...document.images].filter((i) => !i.naturalWidth).length }));
    const off = await page.evaluate(() => {
      const bar = document.querySelector('.topbar')?.getBoundingClientRect(); if (!bar) return [];
      return [...document.querySelectorAll('main > .head, main > .card, main > .tabs, main > .stages, main > .tab, #list > .board, #view > .cal, #view > .cal-days > .card, .tab > .card, .tab > .columns, .tab > .tiles, #list > .table')].map((x) => x.getBoundingClientRect()).filter((b) => b.width && (Math.abs(b.left - bar.left) > 1 || Math.abs(b.right - bar.right) > 1)).map((b) => `${Math.round(b.left - bar.left)}/${Math.round(bar.right - b.right)}px`);
    });
    if (off.length) bad(`content not in line with the top bar: ${off[0]}`);
    const wide = await page.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.scrollWidth - d.clientWidth : 0; }); if (wide > 1) bad(`dialog ${wide}px too wide`);
    if (r.over > 0) bad(`${r.over}px too wide`); if (/undefined|NaN|\[object/.test(r.text)) bad('broken text'); if (r.images) bad('missing picture');
    const twice = r.text.split('\n').find((x) => /[A-Za-z)] · [\u0E00-\u0E7F]/.test(x)); if (twice) bad(`both languages: ${twice.slice(0, 90)}`);
    if (out) await page.screenshot({ path: `${out}/${name}-${label}.png` });
  };
  const signIn = async (user, password = PASSWORD) => { await page.fill('[name=username]', user); await page.fill('[name=password]', password); await page.click('[type=submit]'); };
  try { await page.goto(base); await look('sign-in');
    if (await page.$eval('.signin-card', (el) => getComputedStyle(el).backgroundColor) !== 'rgb(36, 58, 115)') bad('the sign-in card should always be dark'); await steps({ page, look, signIn }); } catch (e) { bad(`stopped: ${e.message.split('\n')[0]}`); if (out) await page.screenshot({ path: `${out}/${name}-stopped.png` }); }
  await context.close();
}
const everyPage = (user, count) => async ({ page, look, signIn }) => {
  await signIn(user); await page.waitForSelector('main h1');
  const ids = await page.$$eval('.menu a', (a) => a.map((x) => x.hash.slice(1)));
  if (ids.length !== count) throw new Error(`${ids.length} menu pages, expected ${count}`);
  for (const id of ids) { await page.evaluate((x) => { location.hash = x; }, id); await page.waitForSelector(`.menu a.on[href="#${id}"]`, { state: 'attached' }); await page.waitForSelector('main h1'); await look(id); }
};
await Promise.all([
  session('admin', {}, async (s) => {
    await everyPage('boss', 13)(s); await s.page.click('.menu a[href="#users"]'); await s.page.waitForSelector('main h1:has-text("Users")'); await s.page.waitForSelector('tr:has-text("newbie"):has-text("New password due")'); if (await s.page.$('tr:has-text("guest"):has-text("New password due")')) throw new Error('an invited person needs no password'); await s.look('users-status');
    const { page, look, signIn } = s;
    await page.click('#add'); await page.fill('dialog [name=username]', 'malee'); await page.fill('dialog [name=fullName]', 'มาลี ทดสอบ'); await look('add-user');
    await page.click('dialog [type=submit]'); const password = await page.innerText('.secret'); await page.click('dialog [data-close]');
    await page.waitForSelector('td:has-text("มาลี ทดสอบ")');
    await page.click('#toggle'); await look('collapsed');
    if (await page.isVisible('#logout')) throw new Error('account menu should start closed');
    await page.click('#account'); await look('account'); await page.keyboard.press('Escape'); if (await page.isVisible('#logout')) throw new Error('Escape should close the menu');
    await page.click('#account'); await page.click('#password'); await page.waitForSelector('dialog [name=current]'); await page.click('dialog [data-close]');
    await page.click('#account'); await page.click('#logout');
    await signIn('malee', password); await page.waitForSelector('[name=next]'); await look('first-password');
    await page.fill('[name=current]', password); await page.fill('[name=next]', PASSWORD); await page.fill('[name=again]', PASSWORD); await page.click('[type=submit]');
    await page.waitForSelector('main h1');
  }),
  session('sales', { theme: 'light' }, everyPage('somchai', 11)),
  session('light', { theme: 'light' }, async (s) => {
    await everyPage('boss', 13)(s); await s.page.click('#account'); await s.look('account'); await s.page.keyboard.press('Escape');
    await s.page.click('#theme'); await s.page.reload(); await s.page.waitForSelector('main h1');
    if (await s.page.evaluate(() => document.documentElement.dataset.theme) !== 'dark') throw new Error('the chosen theme should be kept');
  }),
  session('light-phone', { width: 390, height: 844, theme: 'light' }, everyPage('somchai', 11)),
  session('phone', { width: 390, height: 844 }, async (s) => { await everyPage('boss', 13)(s); await s.page.click('#account'); await s.look('account'); await s.page.mouse.click(4, 600); if (await s.page.isVisible('#logout')) throw new Error('a click elsewhere should close the menu'); await s.page.click('#toggle'); await s.look('menu'); await s.page.mouse.click(380, 600);
    for (const id of ['approvals', 'lists', 'library', 'home']) { await s.page.click(`.bottombar a[href="#${id}"]`); await s.page.waitForSelector(`.bottombar a.on[href="#${id}"]`); }
    if (await s.page.$$eval('.bottombar a', (all) => all.some((a) => a.scrollWidth > a.clientWidth))) throw new Error('a name in the bottom bar is cut off');
    await s.page.goto(`${base}/#teams`); await s.page.waitForSelector('.unit'); await s.page.evaluate(() => scrollTo(0, document.body.scrollHeight)); if (await s.page.evaluate(() => document.querySelector('.note-below').getBoundingClientRect().bottom > document.querySelector('.bottombar').getBoundingClientRect().top)) throw new Error('the bottom bar covers the end of the page'); await s.look('page-end');
  }),
  session('app', { width: 390, height: 844, refusals: /401|ERR_/ }, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await page.context().newCDPSession(page), { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors'), wrong = installabilityErrors.filter((x) => x.errorId !== 'in-incognito'); if (wrong.length) throw new Error(`can't be installed: ${JSON.stringify(wrong)}`);
    await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt'))); await page.click('#account'); await page.waitForSelector('#install:visible'); if (await page.$eval('#account-menu [role=menuitem]:not([hidden])', (b) => b.id) !== 'install') throw new Error('Install app should come first in the menu'); await look('install'); await page.keyboard.press('Escape');
    await page.context().setOffline(true); await page.reload(); await page.waitForSelector('text=Can’t reach the server'); if (await page.$eval('body', (b) => getComputedStyle(b).backgroundColor) !== 'rgb(18, 32, 63)') throw new Error('the offline page has no style'); if (out) await page.screenshot({ path: `${out}/app-offline.png` });
    const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat().sort().join()); if (kept !== '/css/offline.css,/offline.html') throw new Error(`stored on the phone: ${kept}`);
    await page.context().setOffline(false); await page.click('a'); await page.waitForSelector('main h1');
  }),
  // An iPhone has no prompt: the menu shows the steps instead.
  session('iphone', { width: 390, height: 844, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.click('#account'); await page.click('#install'); await page.waitForSelector('dialog .steps li:nth-child(3)'); await look('install-steps');
  }),
  session('teams', { theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('boss'); await page.waitForSelector('main h1'); await page.goto(`${base}/#teams`); await page.waitForSelector('.unit'); const unit = (name) => page.locator('.unit', { hasText: name }).last();
    if (await page.locator('.unit').count() !== 36) throw new Error('36 units expected');
    await page.click('#none'); if (await page.locator('.unit').count() > 25) throw new Error('Close all should fold the tree'); await page.click('#all');
    await page.fill('#find', 'NP-TAPC'); await page.waitForFunction(() => document.querySelectorAll('.unit').length < 6); await look('search'); await page.fill('#find', ''); await page.waitForFunction(() => document.querySelectorAll('.unit').length === 36);
    // A new section takes the group of its neighbours; a department, Management.
    const chosen = () => page.$eval('dialog [name=approverGroupId]', (s) => s.selectedOptions[0].textContent);
    await page.click('#add'); await page.selectOption('dialog [name=kind]', 'DEPARTMENT'); if (!(await chosen()).startsWith('Management')) throw new Error(`a department should go to Management, not ${await chosen()}`);
    await page.selectOption('dialog [name=kind]', 'SECTION'); await page.selectOption('dialog [name=parentId]', { label: await page.$$eval('dialog [name=parentId] option', (all) => all.find((o) => o.textContent.trim() === 'Production').textContent) }); if (!(await chosen()).startsWith('Production management')) throw new Error(`a section of Production: ${await chosen()}`);
    await page.fill('dialog [name=code]', 'PD-NEW'); await page.fill('dialog [name=nameEn]', 'New section'); await page.fill('dialog [name=nameTh]', 'ส่วนงานใหม่'); await look('add'); await page.click('dialog [type=submit]'); await page.waitForSelector('.unit:has-text("New section")');
    await unit('New section').getByRole('button', { name: 'Members' }).click(); await page.waitForSelector('dialog .pick'); await page.fill('dialog [type=search]', 'reader'); if (await page.locator('dialog .pick label:visible').count() !== 1) throw new Error('finding a name should leave one');
    await page.check('dialog .pick label:visible input'); await look('members'); await page.click('dialog [type=submit]'); await page.waitForSelector('.unit:has-text("New section") .badge.ok');
    await unit('New section').getByRole('button', { name: /profile/ }).click(); await page.waitForSelector('dialog #close'); await look('profile'); await page.uncheck('dialog [name=hasRegister]'); if (await page.isVisible('dialog [name=approverGroupId]')) throw new Error('no list, no approver');
    await page.click('dialog #close'); await page.waitForSelector('dialog [name=closedOn]'); await look('close'); await page.locator('dialog').last().locator('[type=submit]').click(); await page.waitForSelector('.unit.closed:has-text("New section")'); if (await page.locator('dialog').count()) throw new Error('both dialogs should close');
  }),
  session('approvers', {}, async ({ page, look, signIn }) => {
    await signIn('boss'); await page.waitForSelector('main h1'); await page.goto(`${base}/#approvers`); await page.waitForSelector('[data-members]'); await page.click('#add'); await page.fill('dialog [name=nameEn]', 'Office management'); await page.fill('dialog [name=nameTh]', 'กลุ่มบริหารสำนักงาน'); await look('add'); await page.click('dialog [type=submit]');
    await page.waitForSelector('section:has-text("Office management")'); await page.locator('section', { hasText: 'Office management' }).locator('[data-members]').click(); await page.waitForSelector('dialog .pick'); await page.check('dialog .pick label:has-text("exec"), dialog .pick label:has-text("boss")'); await page.selectOption('dialog [name=primary]', { index: 1 }); await look('primary'); await page.click('dialog [type=submit]'); await page.waitForSelector('section:has-text("Office management") .badge.ok:has-text("Primary")'); if (!(await page.locator('section', { hasText: 'Office management' }).innerText()).includes('Delegate missing')) throw new Error('one person is not enough'); await look('members');
  }),
  session('thai', { lang: 'th' }, async (s) => { await everyPage('boss', 13)(s); if (await s.page.innerText('.menu a.on') !== 'ความคิดเห็นจากผู้ใช้') throw new Error('the menu should be Thai'); await s.page.click('.topbar [data-lang=en]'); await s.page.waitForSelector('main h1:has-text("Feedback")'); }),
  session('thai-phone', { width: 390, height: 844, theme: 'light', lang: 'th' }, everyPage('somchai', 11)),
  session('library', { theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.goto(`${base}/#library/goals`); await page.waitForSelector('.kind-strategy'); if (await page.$('.kind-goal_kpi, #add')) throw new Error('this tab holds Goals and strategies'); await look('goals'); await page.click('.tabs a[href="#library/base"]'); await page.waitForSelector('.lib-group[open] tbody tr:has-text("B-K1"), .lib-group:has-text("No KPI yet")', { state: 'attached' }); if (await page.locator('tbody tr', { hasText: 'S-K1' }).count()) throw new Error('Base KPIs have their own tab'); await page.fill('[name=q]', 'B-K1'); await page.waitForSelector('.lib-group[open] tbody tr:has-text("B-K1")'); await look('found'); await page.fill('[name=q]', ''); await look('filtered');
    await page.click('#add'); await page.fill('dialog [name=nameEn]', 'Sample'); await page.waitForSelector('dialog .similar:visible li'); if (await page.$('dialog [name=code]')) throw new Error('the system gives the code'); await page.fill('dialog [name=nameEn]', 'Sorting time'); await page.fill('dialog [name=nameTh]', 'เวลาคัดแยก'); await look('register'); if (await page.isVisible('dialog [name=goalFigure]')) throw new Error('a Base KPI has no company figure');
    await page.click('dialog [type=submit]'); await page.waitForSelector('h1:has-text("Sorting time")'); await look('new-entry'); await page.click('#edit'); await page.fill('dialog [name=unit]', 'minutes'); await page.click('dialog [type=submit]'); await page.waitForSelector('dd:has-text("minutes")');
    await page.waitForSelector('.code:has-text("BK-0")'); await page.goto(`${base}/#library`); await page.waitForSelector('.lib-group'); await look('strategies'); await page.click('.lib-group:has(.code:text-is("S1")) > summary'); await page.waitForSelector('.lib-group[open] tbody tr:has-text("S-K1")'); await page.fill('[name=q]', 'S-K1'); await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1); await page.click('tbody a'); await page.waitForSelector('.trail'); await look('goal-kpi'); if (await page.$('#edit')) throw new Error('a Goal KPI is for the Strategy team');
  }),
  session('jd', { theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.goto(`${base}/#jd`); await page.click('.jd-team:has-text("TAP-C")'); await page.waitForSelector('.jd-item'); await look('team');
    await page.click('[data-duty="0"]'); await look('work-point'); await page.fill('dialog [name=nameEn]', 'Changed work'); await page.click('dialog [type=submit]'); await page.waitForSelector('.duty-name:has-text("Changed work")');
    await page.click('#add'); await page.fill('dialog [name=nameTh]', 'งานใหม่'); await page.check('dialog [name=roles][value="2"]'); await page.click('dialog [type=submit]'); await page.waitForSelector('.duty-name:has-text("งานใหม่")');
    await page.click('[data-duty="2"]'); await page.click('dialog #remove'); await page.click('dialog #remove'); await page.waitForFunction(() => !document.querySelector('main').innerText.includes('งานใหม่'));
    await page.click('#head'); await look('role'); await page.fill('dialog [name=r3Th]', 'ข้อบทบาทที่สาม'); await page.click('dialog [type=submit]'); await page.waitForSelector('.jd-item:has-text("ข้อบทบาทที่สาม")'); await page.click('.map-kpis a:has-text("B-K1")'); await page.waitForSelector('h2:has-text("Work it measures")'); await look('kpi');
  }),
  session('jd-phone', { width: 390, height: 844 }, async ({ page, look, signIn }) => {
    await signIn('boss'); await page.waitForSelector('main h1'); await page.goto(`${base}/#jd`); await page.waitForSelector('.jd-team'); await look('teams'); await page.click('.jd-team:has-text("TAP-C")'); await page.waitForSelector('.jd-item'); if (await page.$('#add, #head, [data-duty]')) throw new Error('a reader can’t change a JD'); await look('team');
  }),
  // A month planned by a team: figures, a new KPI, copy, and the same on a phone.
  session('lists', { theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.goto(`${base}/#lists`); await page.waitForSelector('.in-year'); await look('all'); await page.click('tr:has-text("TAP-C") a'); await page.waitForSelector('.months'); await look('team');
    await page.click('[data-kpi]:has-text("S-K1")'); await look('kpi'); await page.fill('dialog [name=weight]', '40'); await page.fill('dialog [name=owner]', 'Supervisor'); await page.click('dialog [type=submit]'); await page.waitForSelector('td:has-text("Supervisor")'); await page.waitForSelector('.balance.ok:has-text("100 / 100")');
    await page.click('.months [data-month="4"]'); await page.waitForSelector('main h2:has-text("Apr")'); await page.click('#copy'); await look('copy'); await page.click('dialog [type=submit]'); await page.waitForSelector('.month tbody tr:nth-child(2)'); await page.click('#add'); await page.fill('dialog [name=q]', 'B-K2'); await page.waitForSelector('dialog details[open] [data-pick]'); await look('add'); await page.click('[data-pick]'); await page.selectOption('dialog [name=targetType]', 'REPORT'); await page.fill('dialog [name=report]', 'Baseline'); await page.fill('dialog [name=weight]', '20'); await page.click('dialog [type=submit]'); await page.waitForSelector('.month tbody tr:nth-child(3)'); await look('april'); await page.waitForSelector('.balance.over:has-text("20 too much")'); if (await page.isEnabled('[data-step=submit]')) throw new Error('over 100 can’t be submitted'); await look('over'); await page.click('#weights'); await page.fill('dialog [type=range] >> nth=0', '90'); if (await page.inputValue('dialog [name=w] >> nth=0') !== '90') throw new Error('the slider sets the number'); await page.waitForSelector('dialog .balance.over'); await look('weights-over'); await page.click('#even'); await page.waitForSelector('dialog .balance.ok'); await look('weights'); await page.click('dialog [type=submit]'); await page.waitForSelector('.month .balance.ok');
    await page.setViewportSize({ width: 390, height: 844 }); await look('phone'); await page.click('#weights'); await look('phone-weights'); await page.click('dialog [data-close]'); await page.click('[data-kpi]'); await look('phone-kpi'); await page.click('dialog [data-close]'); await page.goto(`${base}/#lists`); await page.waitForSelector('.in-year'); await look('phone-all');
  }),
  // A team member sees the KPIs of the month on the first page.
  session('month', {}, async ({ page, look, signIn }) => {
    await signIn('somchai'); await page.waitForSelector('.team-month tbody tr:has-text("S-K1")'); await look('home'); await page.click('.team-month td summary'); await look('measured'); const title = await page.innerText('.month-bar h2');
    await page.click('[data-to] >> nth=1'); await page.waitForFunction((t) => document.querySelector('.month-bar h2').innerText !== t, title); await look('next'); await page.setViewportSize({ width: 390, height: 844 }); await look('phone'); await page.click('[data-to] >> nth=0'); await page.waitForFunction((t) => document.querySelector('.month-bar h2').innerText === t, title); await page.click('.team-month a:has-text("KPI plan of the year")'); await page.waitForSelector('.months .on'); if (!title.includes(await page.innerText('.months .on b'))) throw new Error('the year should open on the same month');
  }),
  // The management enters January, a member only follows it, a second person confirms.
  session('results', {}, async ({ page, look, signIn }) => {
    const enter = async (user) => { await page.context().clearCookies(); await page.goto(later); await page.reload(); await signIn(user); await page.waitForSelector('main h1'); }, open = async () => { await page.click('.menu a[href="#results"]'); await page.click('[data-to] >> nth=0'); await page.waitForSelector('.month-bar h2:has-text("Jan 2027")'); };
    await enter('worker'); await page.waitForSelector('.team-month:has-text("No result yet")'); await look('member'); await page.click('a:has-text("Open the results")'); await page.waitForSelector('.score-card'); if (await page.$('[data-log], [data-step]')) throw new Error('a member only reads');
    await enter('lead'); await page.waitForSelector('.todo .urgent:has-text("Jan 2027")'); await look('todo'); await page.click('.menu a[href="#results"]'); await page.waitForSelector('h1:has-text("Human Resources, Feb 2027")'); await page.click('.month-bar a'); await page.waitForSelector('main h1:text-is("Results")'); await page.click('[data-to] >> nth=0'); await page.waitForSelector('.month-bar h2:has-text("Jan 2027")'); await look('teams'); await page.click('tr:has-text("Human") a'); await page.waitForSelector('[data-log]'); await look('empty');
    await page.click('tr:has-text("S-K1") [data-log]'); await look('form'); await page.fill('dialog [name=value]', '2.7'); await page.click('dialog [data-next]'); await page.waitForSelector('dialog [name=delivered]'); await page.waitForSelector('.badge.partial'); await page.selectOption('dialog [name=delivered]', 'yes'); await page.fill('dialog [name=evidence]', 'DOC-1'); await look('form-report'); await page.click('dialog [type=submit]'); await page.waitForSelector('.badge.pass'); await page.waitForSelector('.notice:has-text("comment")'); if (await page.isEnabled('[data-step=submit]')) throw new Error('below Pass needs a comment');
    await page.click('tr:has-text("S-K1") [data-log]'); await page.fill('dialog [name=comment]', 'New mould being set up'); await page.click('dialog [type=submit]'); await page.waitForSelector('[data-step=submit]:enabled'); await page.click('.results details summary'); await look('entered'); await page.setViewportSize({ width: 390, height: 844 }); await look('phone'); await page.click('[data-log]'); await look('phone-form'); await page.click('dialog [data-close]'); await page.setViewportSize({ width: 1366, height: 800 }); await page.click('[data-step=submit]'); await page.waitForSelector('[data-step=take-back]');
    await enter('second'); await page.waitForSelector('.todo li:has-text("Jan 2027")'); await page.click('.menu a[href="#approvals"]'); await page.waitForSelector('.to-confirm'); await look('approvals'); await page.click('.to-confirm a:has-text("Jan 2027")'); await page.waitForSelector('[data-step=confirm]'); await look('decide'); await page.click('[data-step=confirm]'); await page.waitForSelector('.badge.ok:has-text("Closed")'); await page.waitForSelector('.score:has-text("70")'); await look('closed');
    await enter('worker'); await page.waitForSelector('.tile:has-text("70")'); await page.waitForSelector('.trend .column'); if (await page.$('.team-pick')) throw new Error('one team: nothing to choose'); await page.waitForSelector('.team-month .last:has-text("Jan"):has-text("2.7 %") .badge.partial'); await look('member-current'); await page.setViewportSize({ width: 390, height: 844 }); await look('member-phone'); await page.setViewportSize({ width: 1366, height: 800 }); await page.click('[data-to] >> nth=0'); await page.waitForSelector('.tile:has-text("2 / 2")'); await page.waitForSelector('.levels .partial'); await look('member-closed');
    await pool.query("INSERT INTO team_member (unit_id, user_id) SELECT o.id, u.id FROM org_unit o, app_user u WHERE o.code = 'ACC' AND u.username = 'worker'"); await enter('worker'); await page.waitForSelector('.month-bar h2:has-text("Accounting")'); await page.selectOption('.team-pick select', { label: 'Human Resources' }); await page.waitForSelector('.month-bar h2:has-text("Human Resources")'); if (await page.$eval('.team-pick select', (x) => x.selectedOptions[0].text) !== 'Human Resources') throw new Error('the list and the board show the same team'); await look('two-teams');
    await enter('reader'); await open(); await page.waitForSelector('tr:has-text("70")'); await look('reader');
    await page.click('.menu a[href="#board"]'); await page.waitForSelector('.trend .column'); if (!(await page.innerText('.month-bar h2')).includes('Jan 2027')) throw new Error('the board opens on the last month that is over'); await page.waitForSelector('.tile:has-text("1 / 1")'); await page.waitForSelector('.levels .partial'); await look('board'); await page.focus('.trend .hit'); await page.waitForSelector('.tip:has-text("70")'); await look('board-tip'); await page.click('[data-to] >> nth=1'); await page.waitForSelector('.month-bar h2:has-text("Feb 2027")'); if (await page.$('.levels')) throw new Error('others don’t see an open month'); await look('board-running');
    await page.setViewportSize({ width: 390, height: 844 }); await page.click('[data-to] >> nth=0'); await page.waitForSelector('.levels'); await look('board-phone');
  }),
  // From draft to approved, then a revision that is approved on a phone.
  session('approval', { theme: 'light' }, async ({ page, look, signIn }) => {
    const leave = async (next) => { await page.click('#account'); await page.click('#logout'); await page.waitForSelector('[name=username]'); await signIn(next); await page.waitForSelector('main h1'); };
    await signIn('somchai'); await page.waitForSelector('main h1'); await page.goto(`${base}/#library/base`); await page.click('#add'); for (const [n, v] of [['nameEn', 'Flow one'], ['nameTh', 'ตัวอย่างหนึ่ง'], ['definitionEn', 'd'], ['formulaEn', 'f'], ['unit', '%'], ['dataSourceEn', 's']]) await page.fill(`dialog [name=${n}]`, v);
    await page.selectOption('dialog [name=direction]', 'HIGHER'); await page.selectOption('dialog [name=frequency]', 'MONTHLY'); await page.selectOption('dialog [name=groupId]', { index: 1 }); await page.click('dialog [type=submit]'); await page.waitForSelector('h1:has-text("Flow one")');
    await page.click('[data-step=submit]'); await look('submit'); await page.click('dialog [type=submit]'); await page.waitForSelector('[data-step=take-back]'); if (await page.$('#edit')) throw new Error('locked while it waits'); await look('submitted');
    await leave('md'); await page.goto(`${base}/#home`); await page.click('main a[href="#approvals"]'); await page.waitForSelector('.approval[data-part=decide]'); await page.check('li:has-text("Flow one") input'); await look('waiting'); await page.click('[data-send=approve]'); await page.click('dialog [type=submit]'); await page.waitForFunction(() => !document.querySelector('main').innerText.includes('Flow one'));
    await leave('somchai'); await page.goto(`${base}/#library/base`); await page.fill('[name=q]', 'Flow one'); await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1); await page.click('tbody a'); await page.click('[data-step=revise]'); await page.waitForSelector('.changes'); await page.click('#edit'); await page.fill('dialog [name=formulaEn]', 'g'); await page.click('dialog [type=submit]'); await page.waitForSelector('.changes .now:has-text("g")'); await look('revision');
    await page.click('[data-step=submit]'); await page.fill('dialog [name=comment]', 'Better formula'); await page.click('dialog [type=submit]'); await page.waitForSelector('[data-step=take-back]'); await page.click('.notice a'); await page.waitForSelector('.versions'); await look('live');
    await leave('md'); await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${base}/#approvals`); await page.waitForSelector('.approval'); await look('phone-list'); await page.click('.approval a:has-text("Flow one")'); await page.waitForSelector('[data-step=return]'); await look('phone-decide'); await page.click('[data-step=approve]'); await page.click('dialog [type=submit]'); await page.waitForSelector('.badge.ok:has-text("Version 2")');
  }),
  session('library-phone', { width: 390, height: 844 }, async ({ page, look, signIn }) => {
    await signIn('boss'); await page.waitForSelector('main h1'); await page.goto(`${base}/#results`); await page.waitForSelector('main h1:text-is("Results")'); await page.waitForLoadState('networkidle'); const shown = await page.innerHTML('main'); await page.click('#map'); await page.waitForSelector('.map-popup .pillar'); await look('map-popup'); await page.click('.map-popup [data-close]'); await page.waitForSelector('dialog', { state: 'detached' }); if (!page.url().endsWith('#results')) throw new Error('the map keeps the address'); if (await page.innerHTML('main') !== shown) throw new Error('the map leaves the page as it was');
    if (await page.locator('.menu a[href="#strategy"]').isVisible()) { await page.click('.menu a[href="#strategy"]'); await page.waitForSelector('.map-popup'); if (!page.url().endsWith('#results')) throw new Error('the menu opens the map as a popup'); await page.mouse.click(4, 4); await page.waitForSelector('.map-popup', { state: 'detached' }); }
    await page.click('#map'); await page.click('.map-popup .pillar > a'); await page.waitForFunction(() => /^#library\/\d+$/.test(location.hash) && !document.querySelector('dialog'));
    await page.goto(`${base}/#library`); await page.click('.lib-group > summary'); await page.waitForSelector('tbody tr'); await look('list'); await page.goto(`${base}/#library/goals`); await page.waitForSelector('.kind-strategy'); await page.click('#add'); await page.selectOption('dialog [name=type]', 'STRATEGY'); if (await page.isVisible('dialog [name=formulaEn]')) throw new Error('a strategy has no formula'); await look('register'); await page.click('dialog [data-close]'); await page.goto(`${base}/#strategy`); await page.waitForSelector('.pillar .badge.warn'); await look('map');
  }),
  session('reader', { theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('reader'); await page.waitForSelector('.ticks'); await look('home'); await page.goto(`${base}/#org`); await page.waitForSelector('.org-box'); if (await page.locator('.org-box').count() !== 36) throw new Error('the chart should show 36 units'); if (await page.$$eval('.org-box', (all) => all.some((b) => b.scrollWidth > b.clientWidth + 1))) throw new Error('text is cut off in a box'); await page.click('.org-box:has-text("TAP-C")'); await page.waitForSelector('dialog .org-person:has-text("สมหญิง")'); await look('org-people'); if (await page.$('.org-checks, .org .late, .org-person .late, .from')) throw new Error('checks are for administrators'); await page.click('dialog [data-close]'); await look('org'); for (const id of ['library', 'teams', 'approvers']) { await page.goto(`${base}/#${id}`); await page.waitForSelector('main .card, main .table'); if (await page.$('#add, [data-members], [data-edit]')) throw new Error('a reader should see no edit buttons'); }
  }),
  session('teams-phone', { width: 390, height: 844, theme: 'light' }, async ({ page, look, signIn }) => {
    await signIn('boss'); await page.waitForSelector('main h1'); await page.goto(`${base}/#teams`); await page.waitForSelector('[data-edit]'); await page.locator('[data-edit]').nth(3).click(); await page.waitForSelector('dialog'); await look('profile'); await page.click('dialog [data-close]'); await page.locator('[data-members]').first().click(); await page.waitForSelector('dialog .pick'); await look('members');
  }),
  session('wrong', {}, async ({ page, signIn, look }) => { await signIn('boss', 'nope'); await page.waitForFunction(() => document.querySelector('.error').textContent); await look('refused'); }),
]);
await browser.close(); for (const s of [server, february]) { s.close(); s.closeAllConnections(); } await pool.end();
console.log(`${screens} screens checked, ${problems.length} problem(s)`); for (const p of new Set(problems)) console.log(' -', p);
process.exitCode = problems.length ? 1 : 0;
