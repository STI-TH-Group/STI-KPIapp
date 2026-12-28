// A MySQL server for developing on this computer only: container sti-k-mysql on 127.0.0.1:3316.
// Makes the databases and logins, and writes .env with new passwords. Refuses when .env exists already.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const NAME = 'sti-k-mysql', IMAGE = 'mysql:8.4.13', ROOT = '.local/mysql-root.txt';
const docker = (args, options = {}) => spawnSync('docker', args, { encoding: 'utf8', ...options });
const secret = () => randomBytes(18).toString('base64url');
if (existsSync('.env')) { console.error('.env exists already. Nothing was changed.'); process.exit(1); }

let root;
if (docker(['container', 'inspect', NAME]).status === 0) {
  if (!existsSync(ROOT)) { console.error(`Container ${NAME} exists, but ${ROOT} does not. Nothing was changed.`); process.exit(1); }
  root = readFileSync(ROOT, 'utf8').trim(); docker(['start', NAME]);
} else {
  root = secret(); mkdirSync('.local', { recursive: true }); writeFileSync(ROOT, root);
  const run = docker(['run', '-d', '--name', NAME, '--memory', '1g', '-p', '127.0.0.1:3316:3306', '-e', 'MYSQL_ROOT_PASSWORD', '-v', `${NAME}-data:/var/lib/mysql`, IMAGE, '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci'], { env: { ...process.env, MYSQL_ROOT_PASSWORD: root } });
  if (run.status) { console.error(run.stderr); process.exit(1); }
}
const sql = (input) => docker(['exec', '-i', '-e', 'MYSQL_PWD', NAME, 'mysql', '-h127.0.0.1', '-uroot'], { input, env: { ...process.env, MYSQL_PWD: root } });
for (let i = 0; sql('SELECT 1').status !== 0; i += 1) { if (i > 60) { console.error('The database did not start.'); process.exit(1); } await new Promise((r) => { setTimeout(r, 1000); }); }

// The app may only read and write rows. Only the installer may change tables. Neither login reaches any other database.
const app = secret(), installer = secret(), tester = secret();
const login = (name, password) => `CREATE USER IF NOT EXISTS '${name}'@'%'; ALTER USER '${name}'@'%' IDENTIFIED BY '${password}' REQUIRE SSL;`;
const made = sql(`CREATE DATABASE IF NOT EXISTS sti_kpi_dev; CREATE DATABASE IF NOT EXISTS sti_kpi_test; CREATE DATABASE IF NOT EXISTS sti_kpi_ui_test;
${login('sti_kpi_app', app)} GRANT SELECT, INSERT, UPDATE, DELETE ON sti_kpi_dev.* TO 'sti_kpi_app'@'%';
${login('sti_kpi_migrate', installer)} GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sti_kpi_dev.* TO 'sti_kpi_migrate'@'%';
${login('sti_kpi_tester', tester)} GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sti_kpi_test.* TO 'sti_kpi_tester'@'%'; GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sti_kpi_ui_test.* TO 'sti_kpi_tester'@'%';`);
if (made.status) { console.error(made.stderr); process.exit(1); }
writeFileSync('.env', readFileSync('.env.example', 'utf8').replace(/^DB_PASSWORD=.*$/m, `DB_PASSWORD=${app}`).replace(/^MIGRATE_PASSWORD=.*$/m, `MIGRATE_PASSWORD=${installer}`).replace(/^TEST_DB_PASSWORD=.*$/m, `TEST_DB_PASSWORD=${tester}`));
console.log('Ready. Next: npm run db:migrate');
