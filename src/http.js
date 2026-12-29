export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const ok = (res, data = null, message = '') => res.json({ success: true, message, data });

export const PAGE_SIZE = 10;
/** One page of a list, with the total. The order must be complete (end with a key), or rows could repeat between pages.
 * extra: joins that only add columns, left out of the count. */
export async function paged(db, req, { select, from, order, values, extra = '', all = false }) {
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM ${from}`, values);
  const size = all ? Math.max(total, 1) : PAGE_SIZE, asked = !all && /^\d{1,6}$/.test(req.query.page) ? Number(req.query.page) : 1, page = Math.min(Math.max(asked, 1), Math.max(1, Math.ceil(total / size)));
  const [rows] = await db.query(`SELECT ${select} FROM ${extra ? from.replace(' WHERE ', ` ${extra} WHERE `) : from} ORDER BY ${order} LIMIT ? OFFSET ?`, [...values, size, (page - 1) * size]);
  return { rows, total, page, size };
}

export async function audit(db, req, action, entity, entityId, detail) {
  await db.query('INSERT INTO audit_log (user_id, action, entity, entity_id, detail, ip) VALUES (?,?,?,?,?,?)',
    [req.user?.id ?? null, action, entity, entityId == null ? null : String(entityId), detail ? JSON.stringify(detail) : null, req.ip]);
}

/** Plain HTTP only answers the health check; everything else is sent to HTTPS. */
export const toHttps = (app) => (req, res) => {
  if (req.url === '/api/health') return app(req, res);
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (!/^[\w.-]+$/.test(host)) return res.writeHead(400).end();
  res.writeHead(308, { Location: `https://${host}${req.url.startsWith('/') ? req.url : '/'}` }).end();
};
