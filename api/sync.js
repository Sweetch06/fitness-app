// Shift Fit live partner sync.
// Stores each partner's shared snapshot in Upstash Redis (connected through Vercel Storage).
// A "pair" is an unguessable random id shared by invite link; at most 2 members per pair.
//
// POST /api/sync  { op:'push', pair, member, data }  -> { v }
// POST /api/sync  { op:'pull', pair, member, v }     -> { v, same } or { v, members:[data] }
// POST /api/sync  { op:'leave', pair, member }       -> { ok }
// POST /api/sync  { op:'backup', code, data }         -> { ok, at }   (data is encrypted on the phone)
// POST /api/sync  { op:'restore', code }              -> { data } or 404
// Backups are stored under a hash of the restore code, so the code itself is never stored.

const crypto = require('crypto');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = 60 * 60 * 24 * 400; // keep a pair alive ~13 months after its last update
const MAX_BYTES = 900 * 1024;
const MAX_BACKUP = 3 * 1024 * 1024;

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

    if (op === 'leave') {
      await redis([['SREM', `${K}:members`, member], ['DEL', `${K}:m:${member}`], ['INCR', `${K}:v`]]);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'bad op' });
  } catch (e) {
    return send(res, 502, { error: 'store unavailable' });
  }
};
