import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const N = 32768, R = 8, P = 1, LEN = 32;
const options = (n, r, p) => ({ N: n, r, p, maxmem: 256 * n * r });

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, LEN, options(N, R, P));
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, n, r, p, salt, key] = String(stored).split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, options(+n, +r, +p));
  return timingSafeEqual(actual, expected);
}

// No look-alike characters, so it can be read out over the phone.
export function temporaryPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 14 }, () => chars[randomInt(chars.length)]).join('');
}

export function passwordProblem(password, username) {
  if (typeof password !== 'string' || password.length < 10) return 'Use at least 10 characters · ใช้อย่างน้อย 10 ตัวอักษร';
  if (password.length > 200) return 'Password is too long · รหัสผ่านยาวเกินไป';
  if (username && password.toLowerCase().includes(username.toLowerCase())) return 'Password can’t contain the user name · รหัสผ่านต้องไม่มีชื่อผู้ใช้';
  return null;
}
