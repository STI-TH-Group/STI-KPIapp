// Feedback from any page. Everyone can send it; administrators read it and tick it off.
import express from 'express';
import { ApiError, audit, ok, paged } from '../http.js';
import { need } from '../perm.js';
import { idOf, notFound, readText } from '../records.js';

export const KINDS = ['PROBLEM', 'DATA', 'IDEA'];

export function feedbackRouter(pool, version) {
  const router = express.Router(), manage = need('administer');
  router.post('/feedback', async (req, res) => {
    if (!KINDS.includes(req.body?.kind)) throw new ApiError(400, 'Choose what it is about · กรุณาเลือกประเภท', 'kind');
    const row = readText(req.body, { message: ['message', 4000, 'Message', true], page: ['page', 200, 'Page'] });
    if (row.page && !/^#[\w/.-]*$/.test(row.page)) row.page = null; // it becomes a link for the administrator
    await pool.query('INSERT INTO feedback SET ?', [{ ...row, kind_code: req.body.kind, user_id: req.user.id, app_version: version }]);
    ok(res, null, 'Thank you · ขอบคุณ');
  });
  router.get('/feedback', manage, async (req, res) => {
    const where = ['1 = 1'], values = [];
    if (req.query.state === 'open') where.push('f.done_at IS NULL'); else if (req.query.state === 'done') where.push('f.done_at IS NOT NULL');
    if (KINDS.includes(req.query.kind)) { where.push('f.kind_code = ?'); values.push(req.query.kind); }
    ok(res, await paged(pool, req, { select: 'f.id, f.kind_code AS kind, f.message, f.page, f.app_version AS version, f.created_at AS createdAt, f.done_at AS doneAt, u.full_name AS userName', from: `feedback f JOIN app_user u ON u.id = f.user_id WHERE ${where.join(' AND ')}`, values, order: 'f.id DESC' }));
  });
  router.put('/feedback/:id', manage, async (req, res) => {
    const id = idOf(req.params.id), done = req.body?.done === true;
    const [r] = await pool.query('UPDATE feedback SET done_at = IF(?, NOW(), NULL), done_by = ? WHERE id = ?', [done, done ? req.user.id : null, id]);
    if (!r.affectedRows) throw notFound();
    await audit(pool, req, done ? 'DONE' : 'REOPEN', 'feedback', id); ok(res, null, 'Saved · บันทึกแล้ว');
  });
  return router;
}
