// Rewrites Doc/data-dictionary.md from the database in .env.
import { writeFile } from 'node:fs/promises';
import { dbConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { dictionary } from '../src/dictionary.js';

const pool = createPool(dbConfig(process.env)), { markdown, missing } = await dictionary(pool);
await writeFile('Doc/data-dictionary.md', markdown);
console.log(`Doc/data-dictionary.md written${missing.length ? `. Add a meaning for: ${missing.join(', ')}` : ''}`);
await pool.end();
