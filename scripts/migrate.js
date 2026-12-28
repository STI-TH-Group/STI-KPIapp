import { dbConfig } from '../src/config.js';
import { migrate } from '../src/migrate.js';
await migrate(dbConfig(process.env, { user: process.env.MIGRATE_USER, password: process.env.MIGRATE_PASSWORD }));
