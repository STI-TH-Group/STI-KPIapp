import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createApp, version } from './app.js';
import { appConfig, dbConfig } from './config.js';
import { createPool } from './db.js';
import { toHttps } from './http.js';

const config = appConfig(process.env);
const pool = createPool(dbConfig(process.env));
const app = createApp({ pool, config }), servers = [];
const listen = (server, port, name) => { servers.push(server.listen({ port, host: config.host }, () => console.log(`STI K ${version} ${name} on port ${port}`))); };
if (config.tlsCert) listen(https.createServer({ cert: readFileSync(config.tlsCert), key: readFileSync(config.tlsKey), minVersion: 'TLSv1.2' }, app), config.tlsPort, 'https');
listen(http.createServer(config.tlsCert ? toHttps(app) : app), config.port, 'http');

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => { await Promise.all(servers.map((s) => new Promise((r) => { s.close(r); s.closeIdleConnections(); }))); await pool.end(); process.exit(0); });
}
