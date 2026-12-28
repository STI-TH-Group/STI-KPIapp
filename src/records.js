// Shared by every kind of record people edit.
import { ApiError } from './http.js';

export const notFound = () => new ApiError(404, 'Not found · ไม่พบข้อมูล', 'NOT_FOUND');
export const changed = () => new ApiError(409, 'Someone else changed this record. Close and open it again · มีผู้อื่นแก้ไขข้อมูลนี้แล้ว กรุณาเปิดใหม่', 'CHANGED');
export const idOf = (value) => { if (!/^\d{1,9}$/.test(String(value))) throw notFound(); return Number(value); };

// Reads text fields from a request: trimmed, empty becomes null, too long is refused with the field's name.
export function readText(body, fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, [column, max, label, required]]) => {
    const value = typeof body?.[key] === 'string' ? body[key].trim() : '';
    if (required && !value) throw new ApiError(400, `${label}: required · กรุณากรอก`, key);
    if (value.length > max) throw new ApiError(400, `${label}: at most ${max} characters · ยาวเกิน ${max} ตัวอักษร`, key);
    return [column, value || null];
  }));
}
export function checkEmail(email) {
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'E-mail isn’t valid · อีเมลไม่ถูกต้อง', 'email');
}
export const diff = (before, after) => Object.fromEntries(Object.entries(after).filter(([k, v]) => (before[k] ?? null) !== (v ?? null)).map(([k, v]) => [k, [before[k] ?? null, v ?? null]]));
/** A date from a form (2026-12-24), or null. */
export function readDate(value, label, key) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(`${value}T00:00:00Z`);
  if (!/^20\d\d-\d\d-\d\d$/.test(value) || Number.isNaN(d.getTime()) || !d.toISOString().startsWith(value)) throw new ApiError(400, `${label}: date isn’t valid · วันที่ไม่ถูกต้อง`, key);
  return value;
}
/** A number from a form (1,234.5), or null. */
export function readNumber(value, label, key, { max, whole = false, digits = 4 }) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > max || (whole && !Number.isInteger(n))) throw new ApiError(400, `${label}: enter ${whole ? 'a whole number' : 'a number'} · กรุณากรอกตัวเลข`, key);
  return whole ? n : Math.round(n * 10 ** digits) / 10 ** digits;
}
/** Words typed in a search box, ready for LIKE. Empty when nothing was typed. */
export const likeOf = (value) => { const text = String(value ?? '').trim().slice(0, 100); return text && `%${text.replace(/[\\%_]/g, '\\$&')}%`; };
