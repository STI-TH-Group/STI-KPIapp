// Cloudflare Access: whoever comes from outside STI has already signed in there. Cloudflare sends a signed token along; only a token
// with a valid signature, for this site and not expired, says who it is. The plain e-mail header is never trusted: anyone could write it.
import { createPublicKey, verify } from 'node:crypto';

export const isRemote = (req) => ['cf-ray', 'cf-connecting-ip', 'cf-access-jwt-assertion', 'cf-access-authenticated-user-email'].some((h) => req.headers[h] !== undefined);

/** settings: { team: 'name.cloudflareaccess.com', aud: 'tag of the application' }. Gives a function that returns the e-mail, or null. */
export function accessReader({ team, aud, load = loadKeys } = {}, log = console) {
  let keys = new Map(), loadedAt = 0;
  async function keyOf(kid) {
    // Cloudflare changes its keys now and then: load them again every hour, or at most once a minute for an unknown one.
    const age = Date.now() - loadedAt;
    if (age > 3600_000 || (!keys.has(kid) && age > 60_000)) {
      loadedAt = Date.now();
      try { keys = new Map((await load(team)).map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })])); } catch (error) { log.error('Cloudflare Access keys not loaded:', error.message); }
    }
    return keys.get(kid);
  }
  return async (req) => {
    const token = req.headers['cf-access-jwt-assertion'];
    if (!team || !aud || typeof token !== 'string' || token.length > 8000) return null;
    try {
      const [head, body, signature, more] = token.split('.'), read = (part) => JSON.parse(Buffer.from(part, 'base64url')), { alg, kid } = read(head);
      if (alg !== 'RS256' || more !== undefined) return null;
      const key = await keyOf(kid);
      if (!key || !verify('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'))) return null;
      const c = read(body), now = Date.now() / 1000;
      const valid = c.iss === `https://${team}` && [c.aud].flat().includes(aud) && c.exp > now - 30 && !(c.nbf > now + 30) && typeof c.email === 'string';
      return valid && c.email ? c.email.toLowerCase() : null;
    } catch { return null; }
  };
}

async function loadKeys(team) {
  const response = await fetch(`https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return (await response.json()).keys;
}
