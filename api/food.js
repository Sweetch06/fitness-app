// Shift Fit food search. Merges two open food databases into one list:
//  - Open Food Facts (packaged foods, worldwide, open data)   https://world.openfoodfacts.org
//  - USDA FoodData Central (generic foods, public domain)    https://fdc.nal.usda.gov
//
// GET /api/food?q=greek+yogurt  ->  { items:[{name,brand,code,per:{kcal,p,c,f},serving,src}], sources:{off,usda} }
//
// USDA needs an API key. Set FDC_API_KEY in Vercel (free from https://api.data.gov/signup/).
// Without it the shared DEMO_KEY is used, which only allows a few searches an hour.
// Results are cached by Vercel's CDN for a day, so repeated searches don't hit either service.

const FDC_KEY = process.env.FDC_API_KEY || 'DEMO_KEY';
const UA = 'ShiftFit/1.0 (personal fitness app)';
const n = v => { const x = Number(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : 0; };

function withTimeout(ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; }

function cleanBrand(b) {
  const s = (Array.isArray(b) ? b[0] : String(b || '').split(',')[0]) || '';
  return s.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').replace(/\b\w/g, m => m.toUpperCase()).trim();
}

async function off(q, cc) {
  const t = withTimeout(4500);
  try {
    // cc: only products sold in that country (e.g. portugal), so local supermarket brands come first
    const qq = cc ? `${q} countries:"en:${cc}"` : q;
    const r = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(qq)}&page_size=25&fields=code,product_name,generic_name,brands,nutriments,serving_quantity`, { signal: t.signal, headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error('off ' + r.status);
    const j = await r.json();
    return (j.hits || []).map(p => {
      const m = p.nutriments || {};
      let k = m['energy-kcal_100g']; if (k == null && m['energy-kj_100g'] != null) k = m['energy-kj_100g'] / 4.184; if (k == null && m.energy_100g != null) k = m.energy_100g / 4.184;
      const name = String(p.product_name || p.generic_name || '').trim();
      if (k == null || !name) return null;
      // Skip products with calories but no protein/carbs/fat listed: they'd log as zero macros.
      if (m.proteins_100g == null && m.carbohydrates_100g == null && m.fat_100g == null) return null;
      return { name, brand: cleanBrand(p.brands), code: p.code || '', local: cc ? 1 : 0, cty: cc || undefined, per: { kcal: n(k), p: n(m.proteins_100g), c: n(m.carbohydrates_100g), f: n(m.fat_100g) }, serving: n(p.serving_quantity), src: 'off' };
    }).filter(Boolean);
  } finally { t.done(); }
}

function fdcName(d) {
  // "Chicken, broilers or fryers, breast, meat only, cooked, roasted" -> "Chicken, broilers or fryers, breast, meat only, cooked, roasted" (sentence case)
  const s = String(d || '').trim();
  return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s;
}

async function usda(q) {
  const t = withTimeout(4500);
  const get = async all => { const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(FDC_KEY)}&query=${encodeURIComponent(q)}&pageSize=20&requireAllWords=${all}&dataType=Foundation&dataType=SR%20Legacy`, { signal: t.signal, headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error('usda ' + r.status); return r.json(); };
  try {
    // Every word first; if that finds little, broaden to any word (ranked lower below).
    let j = await get(true);
    if ((j.foods || []).length < 5 && /\s/.test(q)) { const k = await get(false); j = { foods: (j.foods || []).concat(k.foods || []) }; }
    return (j.foods || []).map(f => {
      const by = {}; for (const x of f.foodNutrients || []) by[String(x.nutrientNumber)] = x.value;
      let k = by['208'] ?? by['957'] ?? by['958']; if (k == null && by['268'] != null) k = by['268'] / 4.184;
      if (k == null) return null;
      return { name: fdcName(f.description), brand: '', code: '', per: { kcal: n(k), p: n(by['203']), c: n(by['205']), f: n(by['204']) }, serving: 0, src: 'usda' };
    }).filter(Boolean);
  } finally { t.done(); }
}

module.exports = async (req, res) => {
  const q = String((req.query && req.query.q) || '').trim().slice(0, 80);
  res.setHeader('Content-Type', 'application/json');
  if (q.length < 2) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'q too short' })); }
  const cc = String((req.query && req.query.cc) || '').toLowerCase();
  // Up to two countries, e.g. cc=portugal,united-kingdom
  const ctys = [...new Set(cc.split(',').filter(x => /^[a-z][a-z-]{1,30}$/.test(x)))].slice(0, 2);
  const country = ctys.join(',');
  const [a, b, ...cs] = await Promise.allSettled([off(q), usda(q), ...ctys.map(x => off(q, x))]);
  const offItems = a.status === 'fulfilled' ? a.value : [], usdaItems = b.status === 'fulfilled' ? b.value : [];
  // Interleave the countries' results so each gets a fair share of the top 12.
  const per = cs.map(c => c.status === 'fulfilled' ? c.value : []), localItems = [];
  for (let i = 0; i < 25; i++) for (const l of per) if (l[i]) localItems.push(l[i]);
  // Interleave so both sources show near the top; drop exact duplicates.
  const seen = new Set(), items = [];
  // Products from the user's country first (up to 10), then the rest interleaved.
  for (const x of localItems.slice(0, ctys.length > 1 ? 14 : 10)) { const key = (x.name + '|' + x.brand).toLowerCase(); if (!seen.has(key)) { seen.add(key); items.push(x); } }
  for (let i = 0; i < Math.max(offItems.length, usdaItems.length); i++) for (const x of [usdaItems[i], offItems[i]]) {
    if (!x) continue; const key = (x.name + '|' + x.brand).toLowerCase(); if (seen.has(key)) continue; seen.add(key); items.push(x);
  }
  // Best matches first: every typed word in the name, then name starting with the first word.
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
  const score = x => { const t = (x.name + ' ' + x.brand).toLowerCase(); return (ws.every(w => t.includes(w)) ? 0 : 2) + (x.name.toLowerCase().startsWith(ws[0]) ? 0 : 1); };
  items.sort((x, y) => (y.local || 0) - (x.local || 0) || score(x) - score(y));
  const ok = a.status === 'fulfilled' || b.status === 'fulfilled';
  res.statusCode = ok ? 200 : 502;
  // Cache good answers at Vercel's edge for a day; failures not at all.
  res.setHeader('Cache-Control', ok && a.status === 'fulfilled' && b.status === 'fulfilled' ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'no-store');
  res.end(JSON.stringify({ items, sources: { off: a.status === 'fulfilled', usda: b.status === 'fulfilled', usdaKey: FDC_KEY !== 'DEMO_KEY', country: country || null, local: localItems.length } }));
};
