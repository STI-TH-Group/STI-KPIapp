// End-to-end API checks on a throw-away schema (sti_kpi_test, port 5231). Needs `node tools/dev.mjs db` running and the API built.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const api = path.resolve(import.meta.dirname, '../src/STI.Kpi.Api'), dll = path.join(api, 'bin/Debug/net10.0/STI.Kpi.Api.dll');
const cs = JSON.parse(readFileSync(path.join(api, 'appsettings.Local.json'))).ConnectionStrings.Kpi.replace('sti_kpi_dev', 'sti_kpi_test');
const env = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ConnectionStrings__Kpi: cs, Urls: 'http://localhost:5231', App__UploadPath: '../../.dev/uploads-test' };
if (spawnSync('dotnet', [dll, 'reset-demo'], { cwd: api, env, stdio: ['ignore', 'ignore', 'inherit'] }).status) process.exit(1);
spawnSync('dotnet', [dll, 'create-local-admin', 'kpiadmin'], { cwd: api, env, input: 'test-password-1\n' });
const srv = spawn('dotnet', [dll], { cwd: api, env, stdio: ['ignore', 'pipe', 'inherit'] });
let log = ''; srv.stdout.on('data', d => log += d);
const B = 'http://localhost:5231/kpi/api/';
let ok = 0, bad = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) ok++; else { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)?.slice(0, 300)} want ${JSON.stringify(want)}`); } };
const tok = {};
const call = async (who, method, url, body, lang = 'th') => {
  const form = body instanceof FormData;
  const r = await fetch(B + url, { method, headers: { 'Accept-Language': lang, ...(who ? { Authorization: 'Bearer ' + tok[who] } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  return { s: r.status, ...j };
};
const st = async (name, want, ...a) => { const r = await call(...a); if (r.s !== want) console.log('   ', r.message, JSON.stringify(r.data)?.slice(0, 200)); is(name, r.s, want); return r; };
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(B + 'health')).ok) break; } catch { } await new Promise(r => setTimeout(r, 250)); }
  is('health', (await call(null, 'GET', 'health')).data.database, 'ok');
  // sign-in
  await st('no token', 401, null, 'GET', 'meta');
  for (const u of ['exec', 'council', 'owner', 'entry', 'hr', 'staff']) tok[u] = (await call(null, 'POST', 'auth/dev-login', { username: 'dev.' + u })).data.token;
  await st('wrong password', 401, null, 'POST', 'auth/local-login', { username: 'kpiadmin', password: 'x' });
  tok.local = (await st('local login', 200, null, 'POST', 'auth/local-login', { username: 'kpiadmin', password: 'test-password-1' })).data.token;
  for (let i = 0; i < 5; i++) await call(null, 'POST', 'auth/local-login', { username: 'x', password: 'x' });
  await st('login throttle', 429, null, 'POST', 'auth/local-login', { username: 'kpiadmin', password: 'test-password-1' });
  tok.forged = tok.staff.slice(0, -6) + 'AAAAAA'; await st('forged token', 401, 'forged', 'GET', 'meta');
  // meta and board
  const m = (await st('meta', 200, 'owner', 'GET', 'meta')).data;
  is('open month', [m.openMonth, m.lastClosed, m.today], [5, 4, '2027-06-09']);
  is('due 5th working day', m.periods.find(p => p.kind === 'month' && p.seq === 5).due, '2027-06-07');
  const b4 = (await st('board', 200, 'staff', 'GET', 'boards/company?month=4')).data;
  is('board total', b4.counts.green + b4.counts.amber + b4.counts.red + b4.counts.none, 32);
  is('board sent', [b4.sent, b4.teamCount], [9, 9]);
  await st('local admin sees no KPI data', 403, 'local', 'GET', 'boards/company?month=4');
  await st('local admin sees no register', 403, 'local', 'GET', 'kpis');
  // read limits
  await st('staff cannot read a team entry', 403, 'staff', 'GET', 'entries?unit=INJ&month=5');
  await st('owner cannot read another team', 403, 'owner', 'GET', 'entries?unit=QC&month=5');
  await st('council reads any team', 200, 'council', 'GET', 'entries?unit=QC&month=5');
  // register
  const reg = await st('register', 200, 'staff', 'GET', 'kpis?pageSize=10'); is('paging', [reg.data.length, reg.pagination.total], [10, 33]);
  is('search', (await call('staff', 'GET', 'kpis?search=OEE')).data.length > 0, true);
  is('division filter includes teams', (await call('staff', 'GET', 'kpis?unit=PROD')).pagination.total, 7);
  const nk = { orgUnit: 'INJ', nameTh: 'ทดสอบ', nameEn: 'Test', unit: '%', direction: 'up', aggregation: 'avg', source: 'manual', layer: 'goal', baseline: 1, target: 2, weight: 0, submit: true };
  is('orphan goal KPI', Object.keys((await st('orphan refused', 400, 'owner', 'POST', 'kpis', nk)).data), ['parent']);
  await st('staff cannot propose', 403, 'staff', 'POST', 'kpis', { ...nk, strategy: 'S1' });
  await st('negative target', 400, 'owner', 'POST', 'kpis', { ...nk, strategy: 'S1', target: -1 });
  is('next code', (await st('propose', 200, 'owner', 'POST', 'kpis', { ...nk, strategy: 'S1' })).data.code, 'INJ-05');
  const two = await Promise.all([1, 2, 3].map(() => call('owner', 'POST', 'kpis', { ...nk, strategy: 'S1' }))); is('parallel codes differ', new Set(two.map(x => x.data.code)).size, 3);
  let k = (await call('council', 'GET', 'kpis/INJ-05')).data; is('council may approve', k.canApprove, true);
  await st('return needs a reason', 400, 'council', 'POST', `kpis/${k.kpi.id}/return`, {});
  await st('return', 200, 'council', 'POST', `kpis/${k.kpi.id}/return`, { comment: 'แก้ชื่อ' });
  await st('stale edit', 409, 'owner', 'PUT', `kpis/${k.kpi.id}`, { ...nk, strategy: 'S1', updatedAt: '2020-01-01T00:00:00' });
  k = (await call('owner', 'GET', 'kpis/INJ-05')).data; is('owner may edit', k.canEdit, true);
  await st('resubmit', 200, 'owner', 'PUT', `kpis/${k.kpi.id}`, { ...nk, nameTh: 'ทดสอบ 2', strategy: 'S1', updatedAt: k.kpi.updatedAt });
  await st('owner cannot approve', 403, 'owner', 'POST', `kpis/${k.kpi.id}/approve`, {});
  await st('approve', 200, 'council', 'POST', `kpis/${k.kpi.id}/approve`, {});
  await st('approve twice', 409, 'council', 'POST', `kpis/${k.kpi.id}/approve`, {});
  is('approved in June does not collect May', (await call('owner', 'GET', 'entries?unit=INJ&month=5')).data.rows.some(r => r.code === 'INJ-05'), false);
  // monthly entry
  const e = (await call('entry', 'GET', 'entries?unit=INJ&month=5')).data, by = c => e.rows.find(r => r.code === c); is('entry rows', e.rows.map(r => r.code), ['INJ-01', 'INJ-02', 'INJ-03']);
  const put = (items, submit = false, month = 5, unit = 'INJ') => ({ unit, month, submit, items });
  await st('staff cannot enter', 403, 'staff', 'PUT', 'entries', put([]));
  await st('council cannot enter', 403, 'council', 'PUT', 'entries', put([]));
  await st('closed month refused', 409, 'entry', 'PUT', 'entries', put([{ kpiId: by('INJ-03').id, value: 50 }], false, 4));
  await st('foreign KPI refused', 404, 'entry', 'PUT', 'entries', put([{ kpiId: 1, value: 50 }]));
  await st('draft', 200, 'entry', 'PUT', 'entries', put([{ kpiId: by('INJ-03').id, value: 60 }, { kpiId: by('INJ-01').id, value: 999, comment: null }]));
  let e2 = (await call('entry', 'GET', 'entries?unit=INJ&month=5')).data; is('ERP value not overwritten', e2.rows[0].value, by('INJ-01').value);
  is('draft saved', e2.rows[2].value, 60);
  is('draft hidden from board', (await call('staff', 'GET', 'boards/company?month=5')).data.kpis.find(x => x.code === 'INJ-03').value, null);
  const need = await st('submit needs comments', 400, 'entry', 'PUT', 'entries', put([], true)); is('which', Object.keys(need.data).includes('INJ-03.comment'), true);
  const fd = (name, bytes) => { const f = new FormData(); f.set('kpiId', by('INJ-03').id); f.set('month', '5'); f.set('file', new Blob([bytes]), name); return f; };
  const up = await st('attach pdf', 200, 'entry', 'POST', 'attachments', fd('หลักฐาน.pdf', '%PDF-1.4 test'));
  await st('exe renamed to pdf refused', 400, 'entry', 'POST', 'attachments', fd('a.pdf', 'MZ....'));
  await st('html refused', 400, 'entry', 'POST', 'attachments', fd('a.html', '<html>'));
  await st('too large refused', 400, 'entry', 'POST', 'attachments', fd('a.pdf', '%PDF' + 'x'.repeat(10 * 1024 * 1024)));
  await st('staff cannot attach', 403, 'staff', 'POST', 'attachments', fd('a.pdf', '%PDF'));
  await st('download', 200, 'council', 'GET', `attachments/${up.data.id}`); await st('staff cannot download', 403, 'staff', 'GET', `attachments/${up.data.id}`);
  const all = e.rows.map(r => ({ kpiId: r.id, value: r.code === 'INJ-03' ? 44 : null, comment: 'สาเหตุและแผน' }));
  await st('submit', 200, 'entry', 'PUT', 'entries', put(all, true));
  await st('locked after sending', 409, 'entry', 'PUT', 'entries', put(all));
  await st('no file after sending', 409, 'entry', 'POST', 'attachments', fd('a.pdf', '%PDF'));
  is('on the board', (await call('staff', 'GET', 'boards/company?month=5')).data.kpis.find(x => x.code === 'INJ-03').value, 44);
  await st('owner cannot reopen', 403, 'owner', 'POST', 'admin/reopen-entry', { unit: 'INJ', month: 5 });
  await st('hr reopens', 200, 'hr', 'POST', 'admin/reopen-entry', { unit: 'INJ', month: 5 });
  await st('edit again', 200, 'entry', 'PUT', 'entries', put([{ kpiId: by('INJ-03').id, value: 46, comment: 'x' }]));
  // quarterly review
  let r = (await call('council', 'GET', 'reviews?unit=INJ&quarter=1')).data; is('INJ with reviewer', [r.stage, r.reviewerCan, r.score != null], ['sent', true, true]);
  const rv = (step, scores) => ({ unit: 'INJ', quarter: 1, step, scores });
  await st('owner not at reviewer step', 409, 'owner', 'PUT', 'reviews', rv('sign'));
  await st('sign needs all scores', 400, 'council', 'PUT', 'reviews', rv('sign', {}));
  await st('score 6 refused', 400, 'council', 'PUT', 'reviews', rv('save', { [r.rows[0].id]: 6 }));
  await st('Q2 not ready', 409, 'owner', 'PUT', 'reviews', { ...rv('save'), quarter: 2 });
  await st('add action', 200, 'owner', 'POST', 'reviews/actions', { unit: 'INJ', quarter: 1, action: 'ทดสอบ', dueOn: '2027-07-31' });
  await st('sign', 200, 'council', 'PUT', 'reviews', rv('sign', Object.fromEntries(r.rows.map(x => [x.id, 5]))));
  r = (await call('owner', 'GET', 'reviews?unit=INJ&quarter=1')).data; is('signed; reviewer score counts', [r.stage, r.score], ['signed', 5]);
  await st('signed is locked', 409, 'council', 'PUT', 'reviews', rv('save', {}));
  is('open actions carry to Q2', (await call('owner', 'GET', 'reviews?unit=INJ&quarter=2')).data.actions.filter(a => a.quarter === 1).length, 2);
  // target change
  const ch = r.changes[0]; await st('owner cannot decide', 403, 'owner', 'POST', `reviews/change-requests/${ch.id}/decide`, { approve: true });
  const before = (await call('council', 'GET', 'kpis/INJ-03')).data.months;
  await st('approve change', 200, 'council', 'POST', `reviews/change-requests/${ch.id}/decide`, { approve: true });
  const aft = (await call('council', 'GET', 'kpis/INJ-03')).data; is('new version, old kept', aft.targets.map(t => [t.version, t.target]), [[1, 45], [2, 40]]);
  is('earlier months keep their target', aft.months.map(x => [x.target, x.rag]), before.map(x => [x.target, x.rag]));
  await st('decide twice', 409, 'council', 'POST', `reviews/change-requests/${ch.id}/decide`, { approve: true });
  // year-end: owner, then Council, then MD
  const ye = { unit: 'INJ', note: 'บทเรียน', decisions: {} };
  await st('MD cannot sign first', 403, 'exec', 'POST', 'year-end/sign', ye); await st('owner signs', 200, 'owner', 'POST', 'year-end/sign', ye);
  await st('owner cannot sign twice', 403, 'owner', 'POST', 'year-end/sign', ye); await st('council signs', 200, 'council', 'POST', 'year-end/sign', ye); await st('MD signs', 200, 'exec', 'POST', 'year-end/sign', ye);
  is('fully signed', (await call('owner', 'GET', 'year-end?unit=INJ')).data.signed, 3); await st('locked after signing', 409, 'owner', 'PUT', 'year-end', ye);
  // base KPIs
  const bk = (await st('base KPIs', 200, 'staff', 'GET', 'base-kpis')).data; is('60 base KPIs', [bk.kpis.length, bk.goals.length], [60, 24]);
  await st('owner cannot decide base', 403, 'owner', 'PUT', 'base-kpis/QC-69-01/decision', { decision: 'keep' }); await st('council decides', 200, 'council', 'PUT', 'base-kpis/QC-69-01/decision', { decision: 'keep' }); await st('unknown decision', 400, 'council', 'PUT', 'base-kpis/QC-69-01/decision', { decision: 'zzz' });
  // admin
  await st('staff cannot change rules', 403, 'staff', 'PUT', 'admin/rules', { green: 100, amber: 90, cap: 120 }); await st('amber above green refused', 400, 'hr', 'PUT', 'admin/rules', { green: 90, amber: 95, cap: 120 });
  const rag = async mo => (await call('staff', 'GET', `boards/company?month=${mo}`)).data.counts; const m3 = await rag(3), m4 = await rag(4);
  await st('rules', 200, 'local', 'PUT', 'admin/rules', { green: 80, amber: 70, cap: 120 }); is('locked month unchanged', await rag(3), m3); is('closed month recalculated', (await rag(4)).green > m4.green, true);
  const per = q => m.periods.find(p => p.kind === 'month' && p.seq === q).id;
  await st('locked cannot reopen', 409, 'hr', 'PUT', `admin/periods/${per(3)}`, { status: 'open' }); await st('open June', 200, 'hr', 'PUT', `admin/periods/${per(6)}`, { status: 'open' });
  await st('add unit', 200, 'hr', 'POST', 'admin/org-units', { code: 'TST', nameTh: 'ทดสอบ', nameEn: 'Test', parent: 'PROD' }); await st('duplicate unit', 409, 'hr', 'POST', 'admin/org-units', { code: 'TST', nameTh: 'ทดสอบ', nameEn: 'Test', parent: 'PROD' });
  await st('assign owner', 200, 'hr', 'POST', 'admin/assignments', { username: 'dev.staff', role: 'owner', unit: 'QC' }); await st('assignment works', 200, 'staff', 'GET', 'entries?unit=QC&month=5');
  const asg = (await call('hr', 'GET', 'admin/assignments')).data.roles.find(x => x.user === 'dev.staff'); await st('unassign', 200, 'hr', 'DELETE', `admin/assignments/role/${asg.id}`); await st('access ends', 403, 'staff', 'GET', 'entries?unit=QC&month=5');
  await st('new cycle', 200, 'hr', 'POST', 'admin/cycles', { year: 2028 }); is('2028 periods', (await call('hr', 'GET', 'meta?cycle=2028')).data.periods.length, 17); is('current cycle still 2027', (await call('hr', 'GET', 'meta')).data.cycle, 2027);
  const au = await st('audit', 200, 'local', 'GET', 'admin/audit?pageSize=200'); is('audit has sign-ins and approvals', ['login_fail', 'approve', 'sign', 'submit'].every(a => au.data.some(x => x.action === a)), true); await st('owner cannot read audit', 403, 'owner', 'GET', 'admin/audit');
  // envelope, languages, sign-out
  is('English message', (await call('staff', 'GET', 'kpis/NOPE', null, 'en')).message, 'This KPI does not exist.'); await st('unknown API path', 404, 'staff', 'GET', 'nothing'); is('bad JSON type', (await st('bad type', 400, 'entry', 'PUT', 'entries', { unit: 'INJ', month: 'x' })).success, false);
  await st('logout', 200, 'staff', 'POST', 'auth/logout'); await st('token dead after logout', 401, 'staff', 'GET', 'meta');
} catch (x) { bad++; console.log(x); }
if (/Unhandled error/.test(log)) { bad++; console.log(log.slice(log.indexOf('Unhandled error') - 100).slice(0, 2500)); }
console.log(`${ok} passed, ${bad} failed`); srv.kill(); process.exit(bad ? 1 : 0);
