// Dev machine only. Starts a private MySQL 8 (.dev/mysql, port 3307, this computer only), the API and the web app.
//   node tools/dev.mjs            start everything    (Ctrl+C stops everything)
//   node tools/dev.mjs db         start the database only
//   node tools/dev.mjs reset      start the database and reload the sample data
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dev = path.join(root, '.dev'), mysql = path.join(dev, 'mysql'), bin = path.join(mysql, 'bin'), data = path.join(dev, 'data');
const api = path.join(root, 'src', 'STI.Kpi.Api'), web = path.join(root, 'src', 'STI.Kpi.Web'), local = path.join(api, 'appsettings.Local.json');
const port = 3307, mode = process.argv[2] ?? 'all';
const children = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const up = p => new Promise(r => { const s = connect(p, '127.0.0.1'); s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); });
const die = m => { console.error(m); for (const c of children) c.kill(); process.exit(1); };
const start = (name, cmd, args, cwd) => {
  const c = spawn(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development' } });
  c.on('exit', code => { if (!stopping) { console.error(`${name} stopped (${code})`); stop(1); } });
  children.push(c); return c;
};
let stopping = false;
const stop = code => {
  if (stopping) return; stopping = true;
  if (startedDb) spawnSync(path.join(bin, 'mysql.exe'), ['-uroot', '-h127.0.0.1', `-P${port}`, `-p${rootPw()}`, '-e', 'SHUTDOWN'], { stdio: 'ignore' });
  for (const c of children) c.kill();
  setTimeout(() => process.exit(code), 1500);
};
process.on('SIGINT', () => stop(0)); process.on('SIGTERM', () => stop(0));
let startedDb = false;
const pwFile = path.join(dev, 'root-password.txt'), rootPw = () => readFileSync(pwFile, 'utf8').trim();

if (!existsSync(path.join(bin, 'mysqld.exe'))) die('MySQL is missing in .dev/mysql. See README.md, "First time on a new computer".');
mkdirSync(dev, { recursive: true });
const fresh = !existsSync(path.join(data, 'mysql'));
if (fresh) {
  console.log('creating the dev database (first run only) ...');
  const r = spawnSync(path.join(bin, 'mysqld.exe'), ['--no-defaults', '--initialize-insecure', `--basedir=${mysql}`, `--datadir=${data}`], { stdio: 'inherit' });
  if (r.status !== 0) die('mysqld --initialize failed');
}
if (!await up(port)) {
  startedDb = true;
  start('mysql', path.join(bin, 'mysqld.exe'), ['--no-defaults', `--basedir=${mysql}`, `--datadir=${data}`, `--port=${port}`, '--bind-address=127.0.0.1', '--mysqlx=OFF', '--skip-log-bin', '--character-set-server=utf8mb4', '--collation-server=utf8mb4_unicode_ci', `--log-error=${path.join(dev, 'mysql.log')}`], dev);
  for (let i = 0; !await up(port); i++) { if (i > 120) die('mysql did not start, see .dev/mysql.log'); await sleep(250); }
}
if (!existsSync(pwFile)) {
  const pw = randomBytes(18).toString('hex'), appPw = randomBytes(18).toString('hex');
  const sql = `CREATE USER IF NOT EXISTS 'sti_kpi_app'@'localhost' IDENTIFIED BY '${appPw}'; ALTER USER 'sti_kpi_app'@'localhost' IDENTIFIED BY '${appPw}'; GRANT ALL ON \`sti\\_kpi\\_dev\`.* TO 'sti_kpi_app'@'localhost'; GRANT ALL ON \`sti\\_kpi\\_test\`.* TO 'sti_kpi_app'@'localhost'; ALTER USER 'root'@'localhost' IDENTIFIED BY '${pw}';`;
  const r = spawnSync(path.join(bin, 'mysql.exe'), ['-uroot', '-h127.0.0.1', `-P${port}`, '-e', sql], { stdio: 'inherit' });
  if (r.status !== 0) die('could not create the dev accounts');
  writeFileSync(pwFile, pw + '\n');
  if (!existsSync(local)) writeFileSync(local, JSON.stringify({ ConnectionStrings: { Kpi: `Server=127.0.0.1;Port=${port};Database=sti_kpi_dev;User ID=sti_kpi_app;Password=${appPw};CharSet=utf8mb4` }, Auth: { Jwt: { Key: randomBytes(48).toString('base64') } } }, null, 2) + '\n');
}
const dll = path.join(api, 'bin', 'Debug', 'net10.0', 'STI.Kpi.Api.dll');
const run = c => spawnSync('dotnet', [dll, c], { cwd: api, stdio: 'inherit', env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development' } }).status === 0 || die(`${c} failed`);
if (mode !== 'db') {
  if (spawnSync('dotnet', ['build', '-v', 'q', '--nologo'], { cwd: api, stdio: 'inherit' }).status !== 0) die('API build failed');
  run(mode === 'reset' ? 'reset-demo' : 'seed-demo');
}
if (mode === 'reset') stop(0);
if (mode === 'all') {
  if (!existsSync(path.join(web, 'node_modules'))) spawnSync('npm ci', { cwd: web, stdio: 'inherit', shell: true });
  start('api', 'dotnet', [dll], api);
  start('web', process.execPath, [path.join(web, 'node_modules', 'vite', 'bin', 'vite.js')], web);
  console.log('\n  STI KPI  ->  http://localhost:5330/kpi/\n');
}
