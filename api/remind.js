// Shift Fit daily reminders, run by Vercel Cron (see vercel.json).
//   GET /api/remind?slot=am  morning: a nudge on a day off / good training day, if the weekly goal isn't met yet
//   GET /api/remind?slot=pm  evening: a streak check if nothing (workout or rest) is logged today
// Reads each member's last synced snapshot (logs, rota, goal) and sends web push to that member's own phones.
// Safe to call more than once: each reminder is sent at most once per person per day.

const WP = require('./webpush');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = 60 * 60 * 24 * 400;

async function redis(cmds) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error(`store ${r.status}`);
  return (await r.json()).map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

// --- dates in the person's own time zone ---
function localNow(tz) {
  let p;
  try { p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date()); }
  catch { p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date()); }
  const g = t => p.find(x => x.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 };
}
const shiftD = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, dd + n)); return x.toISOString().slice(0, 10); };
const dow = d => { const [y, m, dd] = d.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7; }; // Mon=0

// What (if anything) to send this person now. Pure, so it can be tested.
function decide(data, slot, today) {
  const logs = Array.isArray(data.logs) ? data.logs : [];
  const days = new Set(logs.map(l => l && l.date).filter(Boolean));
  const trainedOn = d => logs.some(l => l && l.date === d && l.ex !== 'rest');
  const rota = (!data.ns && data.rota) || {};
  const shift = rota[today] || '';
  const goal = Math.min(7, Math.max(1, Number(data.goal) || 4));
  const ws = shiftD(today, -dow(today));
  let done = 0; for (let i = 0; i < 7; i++) { const d = shiftD(ws, i); if (d < today && trainedOn(d)) done++; }
  let streak = 0; { let d = shiftD(today, -1); while (days.has(d)) { streak++; d = shiftD(d, -1); } }

  if (slot === 'am') {
    if (days.has(today) || done >= goal) return null;
    const left = goal - done;
    if (shift === 'o') {
      const afterNights = rota[shiftD(today, -1)] === 'n';
      return afterNights
        ? { title: 'Recovery day 🌙', body: 'Sleep first. Later, a walk or the 10-minute stretch keeps your streak going.' }
        : { title: 'Day off today 🌿', body: `${done} of ${goal} workouts this week. A good day for a session, even 20 minutes counts.` };
    }
    if (shift) return null; // working today: no morning nudge
    // No rota for today (or not a shift worker): nudge only if the week is getting tight and yesterday was a rest
    const daysLeft = 7 - dow(today);
    if (trainedOn(shiftD(today, -1))) return null;
    if (left >= daysLeft - 1) return { title: 'Good day to train 💪', body: `${done} of ${goal} workouts this week, ${daysLeft} day${daysLeft > 1 ? 's' : ''} left. A short session today keeps you on track.` };
    return null;
  }
  if (slot === 'pm') {
    if (days.has(today) || streak < 1) return null;
    if (shift === 'n' || shift === 'l') return { title: `Keep your ${streak}-day streak`, body: `${shift === 'n' ? 'Night shift' : 'Long day'}? Log a rest day. It's free on ${shift === 'n' ? 'nights' : 'long days'} and protects your streak.` };
    return { title: `Keep your ${streak}-day streak 🔥`, body: 'Nothing logged yet today. A quick workout, a stretch or a rest day keeps it going.' };
  }
  return null;
}

module.exports = async (req, res) => {
  const send = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return send(401, { error: 'unauthorized' });
  if (!URL_ || !TOKEN) return send(503, { error: 'not-configured' });
  const slot = (req.query && req.query.slot) || new URL(req.url, 'http://x').searchParams.get('slot');
  if (slot !== 'am' && slot !== 'pm') return send(400, { error: 'bad slot' });
  const kind = slot === 'am' ? 'rm' : 'st';
  let sent = 0, checked = 0;
  try {
    const [members] = await redis([['SMEMBERS', 'sf:rem']]);
    for (const id of members || []) {
      const [pair, member] = String(id).split('|');
      if (!pair || !member) continue;
      const K = `sf:${pair}`;
      const [subsRaw, dataRaw] = await redis([['GET', `${K}:push:${member}`], ['GET', `${K}:m:${member}`]]);
      let subs = []; try { subs = JSON.parse(subsRaw) || []; } catch {}
      if (!subs.length) { await redis([['SREM', 'sf:rem', id]]); continue; }
      let data = null; try { data = JSON.parse(dataRaw); } catch {}
      if (!data) continue;
      checked++;
      const tz = subs.map(s => s.tz).find(Boolean) || 'Europe/London';
      const { date, hour } = localNow(tz);
      if (slot === 'am' ? (hour < 6 || hour > 11) : (hour < 16 || hour > 22)) continue; // only at a sensible local time
      const msg = decide(data, slot, date);
      if (!msg) continue;
      const once = `sf:rsent:${pair}:${member}:${slot}:${date}`;
      const [ok] = await redis([['SET', once, '1', 'NX', 'EX', 60 * 60 * 36]]);
      if (!ok) continue;
      const payload = { title: msg.title, body: msg.body, url: '', tag: kind + ':' + date, kind };
      const keep = [];
      for (const sub of subs) {
        if (sub.prefs && sub.prefs[kind] === false) { keep.push(sub); continue; }
        const st = await WP.sendPush(sub, payload);
        if (st === 404 || st === 410) continue;
        keep.push(sub); if (st >= 200 && st < 300) sent++;
      }
      if (keep.length !== subs.length) await redis([['SET', `${K}:push:${member}`, JSON.stringify(keep), 'EX', TTL]]);
    }
    return send(200, { slot, checked, sent });
  } catch (e) { return send(502, { error: 'store unavailable' }); }
};
module.exports.decide = decide;
module.exports.localNow = localNow;
