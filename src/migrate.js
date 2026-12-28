import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';

const folder = new URL('../db/', import.meta.url);

// Applies db/NNN_name.sql in order, once each. Refuses if an applied file was changed afterwards.
export async function migrate(connectionConfig, log = console.log) {
  const db = await mysql.createConnection({ ...connectionConfig, multipleStatements: true });
  try {
    const [found] = await db.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
    if (found.length && !found.some((r) => r.t === 'schema_migration')) throw new Error('This database holds tables of another program. Give STI K a database of its own.');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migration (name VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)');
    const [rows] = await db.query('SELECT name, checksum FROM schema_migration');
    const applied = new Map(rows.map((r) => [r.name, r.checksum]));
    let count = 0;
    for (const name of readdirSync(folder).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort()) {
      const sql = readFileSync(new URL(name, folder), 'utf8').replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) throw new Error(`${name} was changed after it was applied. Add a new file instead.`);
        continue;
      }
      await db.query(sql);
      await db.query('INSERT INTO schema_migration (name, checksum) VALUES (?,?)', [name, checksum]);
      log(`Applied ${name}`); count += 1;
    }
    log(count ? `${count} script(s) applied` : 'Database is up to date');
    return count;
  } finally { await db.end(); }
}

// Drops every table. Only for databases whose name ends in _test, checked on the server itself.
export async function reset(connectionConfig) {
  const db = await mysql.createConnection({ ...connectionConfig, multipleStatements: true });
  try {
    const [[{ name }]] = await db.query('SELECT DATABASE() AS name');
    if (!name?.endsWith('_test')) throw new Error(`Refusing to clear ${name}`);
    const [tables] = await db.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
    if (tables.length) await db.query(`SET FOREIGN_KEY_CHECKS=0; DROP TABLE ${tables.map(({ t }) => `\`${t}\``).join(',')}; SET FOREIGN_KEY_CHECKS=1`);
  } finally { await db.end(); }
}
