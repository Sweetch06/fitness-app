// Minimal Web Push sender (RFC 8030 + VAPID RFC 8292 + aes128gcm encryption RFC 8291), no dependencies.
// The VAPID key pair is derived from the existing Upstash token, so no extra secret needs setting up.
const crypto = require('crypto');

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

let VAPID = null;
function vapid() {
  if (VAPID) return VAPID;
  const secret = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!secret) throw new Error('no secret');
  const d = hmac(secret, 'shiftfit-vapid-v1');
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey(); // 65 bytes, uncompressed
  const key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
  return (VAPID = { pub, pubB64: b64u(pub), key });
}

function jwt(aud) {
  const v = vapid();
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://fitness-app-iota-rust.vercel.app' }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: v.key, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64u(sig)}`;
}

function encrypt(sub, payload) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = crypto.createECDH('prime256v1'); as.generateKeys();
  const asPub = as.getPublicKey(), secret = as.computeSecret(uaPub);
  const prkKey = hmac(auth, secret);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, Buffer.from([1])]));
  const salt = crypto.randomBytes(16), prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
}

// Only real browser push services, so the server can't be used to call arbitrary URLs.
const OK_HOST = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.api\.chromium\.org)$/;
function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && OK_HOST.test(u.hostname) && s.endpoint.length < 1000 &&
      unb64u(s.keys.p256dh).length === 65 && unb64u(s.keys.auth).length === 16;
  } catch { return false; }
}

// Returns the HTTP status from the push service (201 = delivered to the service; 404/410 = subscription gone).
async function sendPush(sub, data, ttl = 86400) {
  const u = new URL(sub.endpoint);
  const body = encrypt(sub, JSON.stringify(data));
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', signal: c.signal, body, headers: {
      Authorization: `vapid t=${jwt(u.origin)}, k=${vapid().pubB64}`,
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'normal' } });
    return r.status;
  } catch { return 0; } finally { clearTimeout(t); }
}

module.exports = { vapid, sendPush, validSub, encrypt, b64u, unb64u };
