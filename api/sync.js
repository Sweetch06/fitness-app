// Shift Fit live partner sync.
// Stores each partner's shared snapshot in Upstash Redis (connected through Vercel Storage).
// A "pair" is an unguessable random id shared by invite link; at most 2 members per pair.
//
// POST /api/sync  { op:'push', pair, member, data }  -> { v }
// POST /api/sync  { op:'pull', pair, member, v }     -> { v, same } or { v, members:[data] }
// POST /api/sync  { op:'leave', pair, member }       -> { ok }
// POST /api/sync  { op:'backup', code, data }         -> { ok, at }   (data is encrypted on the phone)
// POST /api/sync  { op:'restore', code }              -> { data } or 404
// POST /api/sync  { op:'img-put', id, dk, data }      -> { ok }    (photo, encrypted on the phone)
// POST /api/sync  { op:'img-get', id }                -> { data } or 404
// POST /api/sync  { op:'img-del', id, dk }            -> { ok }
// POST /api/sync  { op:'push-key' }                  -> { key }   (public VAPID key for web push)
// POST /api/sync  { op:'push-sub', pair, member, sub, prefs, tz } -> { ok }   (save this phone's push subscription)
// POST /api/sync  { op:'push-unsub', pair, member, endpoint } -> { ok }
// POST /api/sync  { op:'notify', pair, member, kind, title, body, url } -> { sent }  (to the other member's phones)
// Backups are stored under a hash of the restore code, so the code itself is never stored.
// Photos are stored encrypted with a random per-photo key that only the owner, their partner
// and their encrypted backup know. dk is a random delete key; only its hash is stored.

const crypto = require('crypto');
const WP = require('./webpush');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = 60 * 60 * 24 * 400; // keep a pair alive ~13 months after its last update
const MAX_BYTES = 900 * 1024;
const MAX_BACKUP = 3 * 1024 * 1024;
const MAX_IMG = 900 * 1024;               // base64 of an encrypted, already-compressed JPEG
const IMG_TTL = 60 * 60 * 24 * 365 * 3;   // photos are kept 3 years
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

async function redis(cmds) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error(`store ${r.status}`);
  const out = await r.json();
  return out.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

const send = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!URL_ || !TOKEN) return send(res, 503, { error: 'not-configured' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') return send(res, 400, { error: 'bad body' });
  const { op, pair, member } = b;
  if (op === 'push-key') { try { return send(res, 200, { key: WP.vapid().pubB64 }); } catch { return send(res, 503, { error: 'no key' }); } }

  if (op === 'img-put' || op === 'img-get' || op === 'img-del') {
    const id = String(b.id || '');
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(id)) return send(res, 400, { error: 'bad id' });
    const key = 'sf:img:' + id;
    try {
      if (op === 'img-get') {
        const [v] = await redis([['GET', key]]);
        if (!v) return send(res, 404, { error: 'not-found' });
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        return send(res, 200, { data: v });
      }
      const dk = String(b.dk || '');
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(dk)) return send(res, 400, { error: 'bad key' });
      if (op === 'img-put') {
        const data = String(b.data || '');
        if (!data || data.length > MAX_IMG || !/^[A-Za-z0-9+/=]+$/.test(data)) return send(res, 413, { error: 'too big' });
        const [ok] = await redis([['SET', key, data, 'NX', 'EX', IMG_TTL], ['SET', key + ':dk', sha('dk:' + dk), 'NX', 'EX', IMG_TTL]]);
        if (ok !== 'OK') {
          // already there: fine if it is the owner retrying the same upload
          const [h] = await redis([['GET', key + ':dk']]);
          if (h !== sha('dk:' + dk)) return send(res, 409, { error: 'exists' });
        }
        return send(res, 200, { ok: true });
      }
      const [h] = await redis([['GET', key + ':dk']]);
      if (h && h !== sha('dk:' + dk)) return send(res, 403, { error: 'not yours' });
      await redis([['DEL', key, key + ':dk']]);
      return send(res, 200, { ok: true });
    } catch (e) { return send(res, 502, { error: 'store unavailable' }); }
  }

  if (op === 'backup' || op === 'restore') {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{16}$/.test(code)) return send(res, 400, { error: 'bad code' });
    const key = 'sf:bk:' + crypto.createHash('sha256').update('shiftfit-backup:' + code).digest('hex');
    try {
      if (op === 'backup') {
        const data = JSON.stringify(b.data || {});
        if (data.length > MAX_BACKUP) return send(res, 413, { error: 'too big' });
        const at = Date.now();
        await redis([['SET', key, JSON.stringify({ at, data: b.data })], ['EXPIRE', key, TTL]]);
        return send(res, 200, { ok: true, at });
      }
      const [v] = await redis([['GET', key]]);
      if (!v) return send(res, 404, { error: 'not-found' });
      return send(res, 200, JSON.parse(v));
    } catch (e) { return send(res, 502, { error: 'store unavailable' }); }
  }

  if (!/^[A-Za-z0-9_-]{20,64}$/.test(pair || '')) return send(res, 400, { error: 'bad pair' });
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(member || '')) return send(res, 400, { error: 'bad member' });
  const K = `sf:${pair}`;

  try {
    if (op === 'push') {
      const data = JSON.stringify(b.data || {});
      if (data.length > MAX_BYTES) return send(res, 413, { error: 'too big' });
      const [isMember, count] = await redis([['SISMEMBER', `${K}:members`, member], ['SCARD', `${K}:members`]]);
      if (!isMember && count >= 2) {
        // Full. If one member is an older copy of the same person (same name, e.g. Safari vs the
        // home-screen app, or a new phone), the new copy takes over that slot.
        const name = String((b.data && b.data.name) || '').trim().toLowerCase();
        const [members] = await redis([['SMEMBERS', `${K}:members`]]);
        const vals = (await redis([['MGET', ...members.map(m => `${K}:m:${m}`)]]))[0] || [];
        const i = name ? vals.findIndex(v => { try { return String(JSON.parse(v).name || '').trim().toLowerCase() === name; } catch { return false; } }) : -1;
        if (i < 0) return send(res, 403, { error: 'full' });
        await redis([['SREM', `${K}:members`, members[i]], ['DEL', `${K}:m:${members[i]}`]]);
      }
      const out = await redis([
        ['SET', `${K}:m:${member}`, data, 'EX', TTL],
        ['SADD', `${K}:members`, member], ['EXPIRE', `${K}:members`, TTL],
        ['INCR', `${K}:v`], ['EXPIRE', `${K}:v`, TTL],
      ]);
      return send(res, 200, { v: out[3] });
    }

    if (op === 'pull') {
      const [v, isMember] = await redis([['GET', `${K}:v`], ['SISMEMBER', `${K}:members`, member]]);
      const ver = Number(v || 0);
      if (b.v && Number(b.v) === ver) return send(res, 200, { v: ver, same: true, joined: !!isMember });
      const [members] = await redis([['SMEMBERS', `${K}:members`]]);
      const others = (members || []).filter(m => m !== member);
      const vals = others.length ? (await redis([['MGET', ...others.map(m => `${K}:m:${m}`)]]))[0] : [];
      const list = (vals || []).filter(Boolean).map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
      return send(res, 200, { v: ver, members: list, joined: !!isMember });
    }

    if (op === 'push-sub' || op === 'push-unsub' || op === 'notify') {
      const [isMember] = await redis([['SISMEMBER', `${K}:members`, member]]);
      if (!isMember) return send(res, 403, { error: 'not a member' });
      const PK = m => `${K}:push:${m}`;
      const load = async m => { const [v] = await redis([['GET', PK(m)]]); try { return JSON.parse(v) || []; } catch { return []; } };
      if (op === 'push-sub') {
        const sub = b.sub || {};
        if (!WP.validSub(sub)) return send(res, 400, { error: 'bad subscription' });
        const prefs = {}; for (const k of ['cm', 'ch', 'lk', 'po', 'wo', 'rm', 'st']) prefs[k] = !(b.prefs && b.prefs[k] === false);
        const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(b.tz || '')) ? String(b.tz) : 'Europe/London';
        const list = (await load(member)).filter(x => x.endpoint !== sub.endpoint);
        list.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, prefs, tz, at: Date.now() });
        // sf:rem lists everyone with a phone subscribed, for the daily reminder job (api/remind.js)
        await redis([['SET', PK(member), JSON.stringify(list.slice(-4)), 'EX', TTL], ['SADD', 'sf:rem', `${pair}|${member}`]]);
        return send(res, 200, { ok: true });
      }
      if (op === 'push-unsub') {
        const list = (await load(member)).filter(x => x.endpoint !== String(b.endpoint || ''));
        await redis([['SET', PK(member), JSON.stringify(list), 'EX', TTL]]);
        return send(res, 200, { ok: true });
      }
      // notify: at most 60 an hour per person, so a bug can't flood the partner's phone
      const kind = ['cm', 'ch', 'lk', 'po', 'wo'].includes(b.kind) ? b.kind : null;
      if (!kind) return send(res, 400, { error: 'bad kind' });
      const rk = `${K}:nrate:${member}:${Math.floor(Date.now() / 3600e3)}`;
      const [n] = await redis([['INCR', rk], ['EXPIRE', rk, 3600]]);
      if (n > 60) return send(res, 429, { error: 'slow down' });
      const [members] = await redis([['SMEMBERS', `${K}:members`]]);
      const payload = { title: String(b.title || 'Shift Fit').slice(0, 80), body: String(b.body || '').slice(0, 240), url: String(b.url || '').slice(0, 200), tag: kind + ':' + String(b.tag || '').slice(0, 80), kind };
      let sent = 0;
      // self: a test notification to your own phones
      for (const m of b.self ? [member] : (members || []).filter(x => x !== member)) {
        const list = await load(m), keep = [];
        for (const sub of list) {
          if (sub.prefs && sub.prefs[kind] === false) { keep.push(sub); continue; }
          const st = await WP.sendPush(sub, payload);
          if (st === 404 || st === 410) continue; // phone unsubscribed: forget it
          keep.push(sub); if (st >= 200 && st < 300) sent++;
        }
        if (keep.length !== list.length) await redis([['SET', PK(m), JSON.stringify(keep), 'EX', TTL]]);
      }
      return send(res, 200, { sent });
    }

    if (op === 'leave') {
      await redis([['SREM', `${K}:members`, member], ['DEL', `${K}:m:${member}`], ['INCR', `${K}:v`]]);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'bad op' });
  } catch (e) {
    return send(res, 502, { error: 'store unavailable' });
  }
};
