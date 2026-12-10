# Shift Fit

A workout tracker built for a nurse (and her partner). It installs on an iPhone home screen like a real app, with no App Store needed, and works offline.

**Features**
- Daily streaks, a best-streak record, and rest/shift days (2 per week) that protect the streak
- Sets with reps (or seconds for holds), optional weight, and a 1–10 difficulty for each set
- 166 exercises and cardio types (machines, cables, free weights, bodyweight, stretches), plus your own custom exercises and ★ favorites
- **New food from an EU label**: per 100 g or per portion, kJ or kcal (auto-converted), fat/saturates/carbs/sugars/fibre/protein/salt. Saved to *My foods* on the phone, in the encrypted backup, and shared with the partner. Unknown barcodes open the same form and are remembered
- **Created exercises and foods are shared** with the linked partner (sync payload `cx` / `mf`); their copies show as "Temi's", follow the owner's edits and deletes, and become yours if you edit them
- **Country-first products**: Open Food Facts results sold in your country (auto from time zone) and a second country (UK by default) are listed first; both changeable in Food goals
- **UK foods** built in (130 British dishes, snacks, drinks and chain favourites) and a form video for every built-in exercise
- Broad search for exercises and food: any word order, typos, plurals, gym slang (pec, lats, delts, db, kb, booty) and UK/US spellings
- Form videos for every exercise, mostly from women coaches plus Built With Science. Videos play inside the app, with a button to open them in YouTube
- A Videos tab with full follow-along workouts (Caroline Girvan, Natacha Océane, MadFit, Heather Robertson, Whitney Simmons, Krissy Cela, Built With Science, Yoga With Adriene, and a nurse-life section)
- Start/end workout timer with mood before and after, and a summary at the end
- Daily mood tracker with tags, and a 14-day mood history
- Daily summary: time, sets, total reps, weight lifted, cardio minutes, and PRs (personal records)
- **Beginner Start**: a 4-week beginner gym plan (12 full-body sessions with machines, dumbbells and cables: leg press, chest press, lat pulldown, hip thrust and more). Sets and reps progress every 3 sessions and last weights are prefilled
- **Today's workout**: a daily routine suggestion. It picks the gentle post-shift reset on tired, sore or night-shift days. Shuffle for another
- Hevy-style **Workout** tab: Start Empty Workout, your own routines (New Routine, edit, duplicate) and Explore (nurse routines you can copy)
- **Live workout screen**: live duration, volume and sets; per exercise a Set · Previous · Weight · Reps · RPE · ✓ table, a per-exercise rest timer and notes. Minimize it to a bar and come back later
- Routine page with set targets, rest times and a progress chart (volume, reps, duration)
- **Live Together tab**: send one invite link and both phones update automatically (workouts, moods, streaks, and "working out now"), plus a shared "together streak". Works offline and catches up later
- A built-in Guide (documentation) page and backup/restore

## Files

| File | What it is |
|---|---|
| `index.html` | The whole app |
| (inside `index.html`) | Form and follow-along video list (all checked to allow embedding), kept inline so the app never waits on a second file to start |
| `sw.js` | Service worker that makes it work offline |
| `manifest.webmanifest` | App name, colors and icon for the home screen |
| `icons/` | App icons |
| `api/sync.js` | Live partner sync (Vercel function + Upstash Redis) |
| `api/food.js` | Food search: merges USDA FoodData Central and Open Food Facts. Set `FDC_API_KEY` in Vercel (free at api.data.gov/signup) for full USDA search; without it the shared `DEMO_KEY` allows only a few searches an hour |
| `vercel.json` | Tells Vercel never to cache the app shell, so updates reach the phone |

## 1. Put it online (free, about 5 minutes)

The app must be served over **https** for the iPhone install and offline mode to work. Either option is free.

### Recommended: GitHub + Vercel (auto-updates on every push)
1. Create an empty repository on GitHub (e.g. `shift-fit`, private is fine).
2. In this folder run: `git init && git add . && git commit -m "Shift Fit" && git branch -M main && git remote add origin https://github.com/<you>/shift-fit.git && git push -u origin main`
3. On <https://vercel.com/new>, import that repo. Framework preset: **Other**, no build command. Deploy.
4. You get `https://shift-fit.vercel.app` (or similar). Every later `git push` redeploys it automatically.

Or deploy straight from this folder: `npx vercel` (log in when asked), then `npx vercel --prod`.

### Option A: Netlify Drop (easiest, no account setup needed to try)
1. Go to <https://app.netlify.com/drop>.
2. Drag this whole `App` folder onto the page.
3. You get a link like `https://something-random.netlify.app`. Create a free account to keep it permanently and rename it (e.g. `shiftfit-ada.netlify.app`).

### Option B: GitHub Pages
1. Create a new repository on GitHub and upload these files.
2. Repository **Settings → Pages → Branch: main / root → Save**.
3. Your app is at `https://<your-username>.github.io/<repo-name>/`.

### Live sync setup (one time)
Live partner updates need a small free database:
1. Vercel → your **fitness-app** project → **Storage** → **Create Database** → **Upstash for Redis** (free plan).
2. Connect it to **fitness-app** (all environments). Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
3. **Deployments → Redeploy** the latest deployment so the app sees the database.

Without it everything else still works; the Together tab just shows "Sync paused".

## 2. Install on her iPhone
1. Open the link in **Safari** (not Chrome).
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open it from the new icon. It runs full-screen and works without signal (videos need internet).

Do the same on your phone, then use the **Together** tab to swap codes.

> Data lives inside the home-screen app on each phone. Deleting the icon deletes the data, so use **Settings → Back up** now and then.

## Updating the app later
Edit the files, bump `VERSION` in `sw.js` (e.g. `shiftfit-v2`), and re-upload. Phones pick up the new version the next time the app is opened (sometimes it takes two opens).

## Try it on your computer
```bash
cd "/Users/samueladeyemo/Claude Code/App" && python3 -m http.server 8080
```
Then open <http://localhost:8080>.

## Progress, body and food (Dec 2026)

- **Progress** tab: month and week calendar, charts (workouts per week, weekly volume, exercise progress, consistency map, muscle groups)
- **Body**: weight, body fat and tape measurements with charts. Private, not shared with the partner
- **Food** (first version): calories and macros per meal, search (about 215 built-in common foods incl. Nigerian and Portuguese dishes, plus USDA FoodData Central and Open Food Facts through `api/food.js`, with a direct Open Food Facts fallback), barcode scanning with ZXing (`vendor/zxing.min.js`, Apache-2.0, loaded only when scanning), manual entry and goals. Shared with the partner (last 30 days, read-only on their phone)
## Gym feed, custom exercises and stats (Dec 2026)

- **Gym feed** (Together tab): photo posts encrypted on the phone with a per-photo key (AES-GCM) before upload. The server (`api/sync.js`, ops `img-put` / `img-get` / `img-del`) only stores ciphertext; delete needs a secret delete key
- **Custom exercises**: equipment, tracking type, unit, default plan and muscles
- **Stats**: hours trained, per-exercise stats, muscle map

- See [ROADMAP.md](ROADMAP.md) for what's next

## Credits

Exercise photos in `img/ex/` come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain, Unlicense).
