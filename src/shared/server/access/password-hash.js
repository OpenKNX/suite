import crypto from 'node:crypto';

const COST = { N: 16384, r: 8, p: 1 };
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const PREFIX = `scrypt$${COST.N}$${COST.r}$${COST.p}$`;

const derive = (password, salt) => crypto.scryptSync(password, salt, KEY_BYTES, COST);
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest();

export function hashPassword(password) {
  if (typeof password !== 'string' || password === '') throw new TypeError('hashPassword: password required');
  const salt = crypto.randomBytes(SALT_BYTES);
  return `${PREFIX}${salt.toString('base64url')}$${derive(password, salt).toString('base64url')}`;
}

function part(text, bytes) {
  const b = Buffer.from(text, 'base64url');
  return b.length === bytes && b.toString('base64url') === text ? b : null;
}

export function passwordVerifier(hash) {
  const parts = typeof hash === 'string' && hash.startsWith(PREFIX) ? hash.slice(PREFIX.length).split('$') : [];
  const salt = parts.length === 2 ? part(parts[0], SALT_BYTES) : null;
  const key = parts.length === 2 ? part(parts[1], KEY_BYTES) : null;
  if (!salt || !key) throw new TypeError('passwordVerifier: invalid password hash');
  let hit = null;
  return function matches(given) {
    if (typeof given !== 'string' || given === '') return false;
    let decoded = given;
    try { decoded = decodeURIComponent(given); } catch { }
    const candidates = decoded === given ? [given] : [given, decoded];
    if (hit && candidates.map((c) => crypto.timingSafeEqual(sha(c), hit)).includes(true)) return true;
    for (const c of candidates) {
      if (crypto.timingSafeEqual(derive(c, salt), key)) { hit = sha(c); return true; }
    }
    return false;
  };
}
