// Usage: node scripts/create-admin.js <user name> "<full name>"   Prints a temporary password once.
import mysql from 'mysql2/promise';
import { dbConfig } from '../src/config.js';
import { hashPassword, temporaryPassword } from '../src/password.js';

const [username, fullName] = process.argv.slice(2);
if (!username || !fullName) { console.error('Usage: create-admin.js <user name> "<full name>"'); process.exit(1); }
const db = await mysql.createConnection(dbConfig(process.env));
try {
  const password = temporaryPassword();
  await db.query("INSERT INTO app_user (username, full_name, is_admin, password_hash) VALUES (?,?,1,?)", [username.toLowerCase(), fullName, await hashPassword(password)]);
  console.log(`User name: ${username.toLowerCase()}\nTemporary password: ${password}\nIt must be changed at the first sign-in.`);
} finally { await db.end(); }
