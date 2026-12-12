# Shift Fit roadmap

Shift Fit is a training app for two people, built around nurse shift work: short sessions, a streak that respects rest days, and live sync between partners. This roadmap is the working plan. The in-app version lives in **Guide → What's new**.

Status key: **Shipped** (live now) · **Now** (being built) · **Next** (planned, roughly in order) · **Later** (ideas worth doing, not scheduled)

---

## Shipped

| Area | What's live |
|---|---|
| Core logging | 96 exercises with photos and women-led form videos, sets / reps / weight / RPE slider, swipe to delete, PR detection |
| Workouts | Daily workout, routines, live workout screen with rest timer, start/end times, workout summary |
| Beginner Start | 4-week, 12-session beginner gym plan that progresses every 3 sessions |
| Mood | Daily mood + shift tags (post-shift, night shift, tired, sore) |
| Together | Invite link, live partner sync (about 5 seconds), "working out now" banner, together streak |
| Safety net | Cloud backup with a personal 16-character restore code (encrypted on the phone), backup file |
| Progress | Month and week calendar, workouts per week, weekly volume, exercise progress line, consistency map, muscle-group split |
| Body | Weight, body fat, waist, hips, chest, arm, thigh with history and charts (private) |
| Food (draft) | Daily calories, protein, carbs and fat; meals; shared with the partner (read-only); search (USDA common foods + Open Food Facts); barcode scan; manual entry; goals |
| Gym feed | Photo posts (up to 6), linked to workouts, likes, grid, full-screen viewer, private posts. End-to-end encrypted, synced to the partner |
| Custom exercises | Build your own: photo, equipment, tracking type (weight & reps, reps only, time, cardio), kg/lb, default plan, main and helper muscles |
| Stats | Weekly and monthly hours trained, per-exercise stats and personal bests, muscle map with sets per week and targets |
| Food tools | Same as yesterday, copy a meal to today, usual meals, water glasses (shared), protein target from weight |
| Comments | Comment threads on each other's food entries and exercises, both ways, live, with unread dots and pop-ups |
| Notifications | Real push notifications (iPhone home-screen app, iOS 16.4+) for comments, cheers, likes, new photos and finished workouts; per-type switches; tap opens the right screen |
| Cheers & export | Cheer a partner's workout; CSV export of sets, body and food |
| Hevy import | Settings → Import from Hevy: whole history with an editable exercise-match preview, skips days already logged, Undo |
| Portions | Cups, tablespoons, teaspoons, scoops and pieces (1 banana, 2 eggs, 1 slice) as well as grams |
| Progress photos | Private front / side / back photos stored only on the phone, side-by-side compare with weight on each date |
| Goals | Target for weight or any measurement: dashed goal line, 8-week trend and an estimated date |
| Rota | Early / late / day / long-day / night / off shifts, copy a week, training days picked around shifts, free rest days on long days and nights, both rotas and shared days off on Together |
| Cycle tracker | Period days, flow and symptoms, cycle day and phase, next period and fertile window (estimates), phase training tips; shared with the partner only while sharing is on |
| Appearance | Match iPhone, Light or Dark |
| Reminders | Morning nudge on days off (or when the week is tight) and an evening streak check, sent by a daily server job; per-person switches, never after something is logged |
| App | Installs to the home screen, works offline, black-and-ivory design, X and pull-down to close |

## Now: polish the food draft

- Test barcode scanning on real iPhones in different light; tune the scan area
- Food quality: hide Open Food Facts results with missing nutrition, prefer local (UK, EU, Nigeria) products

## Next

2. **Partner reactions**: weekly joint summary (cheers are live)
3. **Food + training together**: protein per kg of bodyweight, calories on training versus rest days in the week view

## Later

- Apple Health bridge through an Apple Shortcut (steps, workouts, weight). A web app can't read Health directly
- A native iPhone app wrapper if Health sync or widgets become essential
- Coach mode: share a read-only link with a trainer
- More plans: Beginner Start part 2 (upper/lower split), a home-only plan for weeks with no gym time
- Water and sleep tracking tied to shift patterns
- Nigerian and West African food list (jollof, egusi, moi moi, plantain and more) with portion photos

## Principles

- Body measurements are never shared with the partner. Workouts, moods, streaks, gym photos (unless set to "only me") and food are.
- Works offline. Anything that needs the internet (sync, backup, food search) catches up later.
- Kind to shift workers. Rest days count, nights are expected, nothing punishes a busy week.
- Quiet design. Black and ivory, one accent colour, no clutter.

## Data sources and credits

- Exercise photos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain (Unlicense)
- Packaged foods and barcodes: [Open Food Facts](https://world.openfoodfacts.org), Open Database License
- Common foods: USDA FoodData Central averages, public domain
- Barcode reading: [ZXing](https://github.com/zxing-js/library), Apache-2.0
