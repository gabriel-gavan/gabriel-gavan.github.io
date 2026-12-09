# Neon Hover Drift: plan for campaign, progression and a new main menu

The goal is to give players a reason to come back after their first run. Today the game is one endless mode:
- the wave number rises every 25 seconds (`updateGame`, `S.level`);
- bosses arrive at waves 5, 10, 15 and so on;
- the only lasting progress is the best score (`nhd-best`), which unlocks garage cars.

When the best score stops rising, nothing else changes, so the player has nothing left to chase.

This plan adds three loops of different lengths, each giving the player the next goal to chase:

| Loop | Length | What the player chases |
|---|---|---|
| Short | One mission, 1–3 minutes | Stars, a new personal best, coins |
| Medium | One chapter, about 30 minutes in total | The next district, a new car, a boss |
| Long | Days to weeks | Car upgrades, all the stars, daily streaks, achievements, the leaderboard |

The work is split into phases. Each phase can be shipped on its own.

---

## Phase 1: Coins, a save file and a real main menu (the foundation)

**Status: built.** Done so far:
- one save object, `neonHoverDriftSave`, that keeps the old best score and the cars it unlocked;
- coins and an XP level with a coin bonus on each level-up;
- cars bought with coins;
- 3 daily quests that are the same for everyone, plus a daily gift with a 7-day streak;
- a glassy menu with a level pill, a coins pill, quest and gift cards, and a bottom bar (Quests / PLAY / Garage);
- quest and garage panels;
- a game-over screen with a coin count-up, XP, quest completions and a MENU button.

The sections below describe the full design. Some of the details differ from what was built.

### 1.1 One save object instead of separate keys
Replace `nhd-best`, `nhd-skin` and the other keys with one JSON object under `nhd-save`. When it loads, move the old values into it.
```js
save = {
  v: 1,
  coins: 0, best: 0, car: 'goblin',
  cars: { goblin: { owned: true, speed: 0, boost: 0, grip: 0, armor: 0 } },
  stars: { '1-1': 3, '1-2': 1 },          // campaign mission -> best stars (0-3)
  daily: { date: '2026-12-08', done: false, streak: 3, lastClaim: '2026-12-07' },
  stats: { runs: 0, takedowns: 0, drones: 0, bosses: 0, air: 0, driftBest: 0, distance: 0 },
  ach: { firstBoss: true },                // achievements unlocked
  settings: { mute: false, quality: 'auto' }
}
```
Write the save in one helper, `saveGame()`, and call it after each run and after each purchase.

### 1.2 Coins
- **Earned in every mode:** score ÷ 20, rounded down, plus +50 for each star earned for the first time.
- **Daily challenge:** +100, or more as the login streak grows.
- **Shown** on the game-over screen as "+120 coins", with the total counting up.
- **Spent** on cars and upgrades (Phase 3).

### 1.3 A new main menu
The current start overlay is a block of text with a car picker. Replace it with a menu that shows the scene in 3D. The options are in the section *Main menu: models and look* at the end of this file. Layout:
```
 NEON HOVER DRIFT                          🪙 1,240   ⭐ 17/90
 ┌──────────────┐
 │  CAMPAIGN    │      [ the car slowly turning on a lit platform,
 │  ENDLESS     │        camera orbiting, city lights behind ]
 │  DAILY  🔥3  │
 │  GARAGE      │           GOBLIN V12   ◀ ▶
 │  SETTINGS    │      speed ■■■□□  boost ■■□□□  grip ■■■■□
 └──────────────┘
```
- **Big buttons on the left.** On a phone they become a bottom bar.
- **Car info:** the selected car's name, the arrows to change it, and its stats under it.
- **Red dot badges** on DAILY when it isn't done yet, and on GARAGE when the player can afford something.

---

## Phase 2: The campaign (levels and chapters)

**Status: built.** What's in place:
- **Missions:** 48 of them in `missions.js`, using all 8 mission types plus the tutorial. Each chapter has its own look: day, night, morning, dusk, storm with rain, and neon night.
- **During a mission:**
  - a HUD showing the goal, progress and a countdown;
  - gates drawn as rings and light beams, also marked on the minimap;
  - an arrow pointing to the next target.
- **Stars and coins:** 1–3 stars per mission, and each new star pays 50 coins.
- **Unlocking:** missions open in order. A chapter opens once the previous one has 12 stars.
- **Campaign panel:** chapter tabs, the 8 missions of a chapter, and what each star needs.
- **Results:** a stars screen with NEXT / RETRY / MENU.
- **Final boss:** the Overlord, a bigger and tougher mothership.

### 2.1 Structure
There are **6 chapters × 8 missions = 48 missions**. Each mission is 1–3 minutes long and gives 1–3 stars.

| Chapter | District | New idea | Boss (mission 8) |
|---|---|---|---|
| 1 | Downtown | Driving, drifting, cells | – (a race finale against the clock) |
| 2 | Downtown at night | Drones, boosting, takedowns | Titan |
| 3 | The suburbs | Keys, jumping off ramps | Swarm of QuadShell walkers |
| 4 | The rail line | Turrets, mines, using the monorail as cover | Mothership |
| 5 | A storm (fog and rain) | Hunter ships, getting less to see | Titan and Mothership together |
| 6 | Neon night | Everything at once | Final boss: a bigger mothership with weak points |

A chapter opens when the previous chapter has **at least 12 of its 24 stars**. That way a player can't stop on one hard mission, but stars still matter.

### 2.2 Mission types
Each is one data object, and the game runs it with rules instead of the endless wave timer:

| Type | Goal | Stars by |
|---|---|---|
| `drift` | Score X drift points within the time | Score thresholds |
| `collect` | Pick up N cells or keys | Time left |
| `checkpoint` | Drive through gates in order, against the clock | Finish time |
| `takedown` | Smash N traffic cars or drones | Time, or shields left |
| `survive` | Last T seconds against fixed waves | Shields left |
| `air` | Get X air time from ramps | Total air time |
| `boss` | Defeat the boss | Time, and shields left |
| `escape` | Reach a point while being chased | Time |

Example data, in a new file `missions.js`:
```js
{ id: '2-3', chapter: 2, type: 'takedown', title: 'Rush Hour',
  goal: { takedowns: 12 }, time: 90,
  stars: [{ time: 0 }, { time: 30 }, { time: 50 }],   // seconds left to earn 1/2/3 stars
  spawn: { drones: 'light', traffic: 1.5 },           // traffic density multiplier
  start: { x: 0, z: 0, yaw: 0 }, intro: 'Clear the streets. Boost into cars to smash them.' }
```

### 2.3 Changes to the code
- **Mode selection.** Add `S.mode = 'endless' | 'mission' | 'daily'` and `S.mission` (the mission's data). In `updateGame`, the wave and boss timer runs only in endless mode. A mission runs its own `missionUpdate(dt)`, which spawns enemies from `spawn` and checks the goal.
- **Mission HUD.** Replace the score panel with the goal ("Takedowns 7/12"), a countdown, and star marks on the progress bar.
- **Checkpoints.** Reuse the key beams (`spawnKeys`) as numbered gates, with an arrow on the minimap and a large screen-edge arrow pointing to the next one.
- **Result screen.** Stars fill in one at a time, followed by the coins earned and the buttons NEXT / RETRY / MENU.
- **Districts.**
  - Set the time of day per chapter: sun colour, fog and lamps on at night. The settings already live in the world section (`SUN_DIR`, `HAZE`).
  - Start the car in a different part of the same city for each chapter. That needs no new map.
  - The suburbs and the rail line are already built.

### 2.4 Chapter map screen
A road map with 8 nodes per chapter, showing the stars on each node and a lock on the chapters not yet open. A 2D panel in HTML is enough.

---

## Phase 3: Garage upgrades (the long-term coin sink)

**Status: built.**
- 4 upgrades per car with 5 levels each, costing 100, 250, 500, 1000 and 2000 coins. Armour adds a shield at levels 3 and 5.
- Each car handles differently, through its base stats (`st` in `SKINS`). The stat bars show up in the menu and the garage.
- 8 trail paints at 200 coins each. A paint is bought once and can be used on any car.

- **Buying cars.** Cars are bought with coins instead of unlocking at a best score. Some cars could still require a campaign chapter: "Beat chapter 3 to unlock POLICE".
- **Four upgrades per car,** each with 5 levels:
  - **Speed:** top speed and acceleration.
  - **Boost:** a bigger boost bar and faster refill.
  - **Grip:** steering and drift control.
  - **Armour:** +1 shield at levels 3 and 5.
- **Cost per level:** 100, 250, 500, 1000 and 2000 coins. Maxing one car takes about 15,000 coins, which is many sessions.
- **Different handling for each car.** Each car gets base stats in `SKINS`:
  - karts: high grip, low speed;
  - PICKUP: heavy, smashes traffic easily;
  - HOVER JET: floaty, with a strong boost.
- **Paint colours.** The trail and underglow colours (`a` and `b`) cost 200 coins each. They are cheap and players like collecting them.

---

## Phase 4: Reasons to come back every day

**Status: built.**
- **Daily challenge:** one generated mission per day, the same for everyone. It pays double coins, plus 150 the first time it's completed that day.
- **Weekly missions:** 3 per week, paying 300, 400 and 500 coins.
- **Achievements:** 30, each with a coin reward and a toast.
- **Leaderboards:** `neon-hover-drift` (endless score) and `neon-hover-drift-daily` (score on a won Daily Challenge), added in Phase 6.

- **Daily challenge:**
  - one random mission per day from a fixed seed, the date, so everyone gets the same one;
  - a 2× coin reward;
  - its own leaderboard.
- **Login streak:**
  - day 1: 100 coins, day 2: 150 … day 7: 500 coins and a paint;
  - missing a day resets the streak to day 1;
  - the streak count shows as 🔥 on the DAILY button.
- **Three weekly missions:** "Do 200 takedowns", "Defeat 3 bosses", "Earn 60 s of air time". Each pays coins.
- **Achievements:** about 25 badges, such as "First boss", "HUGE AIR", "100 takedowns in one run" and "All three keys in 5 waves". Each pays a small coin reward and shows a toast when unlocked.
- **Endless leaderboard.** Use the existing hub worker. Adding a new board needs two steps:
  - add the game to `LB_GAMES` in the hub and to `GAMES` in the worker;
  - paste the worker code into Cloudflare again.

---

## Phase 5: Polish that keeps players

**Status: built, except rewarded ads.**
- **Tutorial:** mission 1-1 starts on the first PLAY.
- **Result screen:** shows "Finish 8 s faster for ★★★", "So close" and "N coins to the TAXI".
- **Settings:** sound, music, graphics (high/low) and camera shake.
- **Pause menu:** has QUIT TO MENU.
- **Not done:** rewarded ads wait for H5 Games Ads approval.

- **The first run is a short tutorial mission (1-1):** accelerate, drift, boost, pick up cells. It shows one hint at a time and takes under a minute.
- **"Almost" moments** on the result screen, such as "Only 120 points to ★★★!" or "12 coins to the next upgrade".
- **Rewarded ads, once H5 Games Ads is approved:**
  - "Watch an ad to double the coins from this run" (once per run);
  - "Continue with 1 shield" (once per run).
  - Until then, keep using the current `NeonGameAds` triggers between runs, never during play.
- **Feel:** short slow motion and a camera punch-in on boss kills; a new music layer per chapter.
- **Settings:** a quality switch (shadows, bloom, pixel ratio), sound and music volume, and camera shake on or off.

---

## Phase 6: Hub integration (when the game goes live)

**Status: built.** What's in place:
- **`games.json`:** the game is first in `topPicks` and in `trendingIds`, with the thumbnail `images/neon-hover-drift_{200,400,800}.webp`.
- **Translations:** `t_game_neon_hover_drift` and the 4 `about_neon_hover_drift_*` texts are in all 12 languages.
- **Hub scripts:** `game_about.py` adds the about section below the game, and `seo_meta.py` adds the SEO tags and the sitemap entry. The page loads `/js/game-i18n.js`, `/js/neon-progress.js` and `/js/ads.js`.
- **Reporting (`reportRun` in `main.js`):**
  - endless runs send the score;
  - campaign missions send stars and wins;
  - a won Daily Challenge sends its score to the daily board.
  - The 🏆 button on the result screen opens the right board.
- **Worker:** both boards are in `GAMES` in `workers/leaderboard/worker.js`. Paste the worker into Cloudflare again to make them live.

Following the hub's usual checklist:
- add the game to `games.json`;
- add every new UI string to all 12 `lang/*.json` files;
- run `scripts/seo_meta.py` and `scripts/game_about.py`;
- add the leaderboard to the worker.

The game's own HUD text is English today. If the menu and campaign become translated, route them through the hub's `translation.js`. Plan for this from the start: keep all text in one `STR` table.

---

## Main menu: models and look

**Option A: a showroom built in code, with a Poly Haven HDRI.**
- **The HDRI.** Poly Haven (polyhaven.com, everything CC0, no credit needed) has HDRI images of real places. They work as both the background and the reflections on the car's clear-coat paint.
  - Go to polyhaven.com → **HDRIs** and search **"garage"**, **"parking"**, **"studio"** or **"night city"**.
  - Download the **1K .hdr** version (about 1–1.5 MB).
  - It is used only in the menu (and on the result screen), not in the city.
- **The platform.** A turntable made in code: a dark glossy disc with a neon ring in the car's trail colour, a soft spotlight and a slowly orbiting camera.
- **Why this option:** no model licence to worry about, small size, and a "real car in a showroom" look that suits the realistic supercar.

**Option B: a garage or showroom model from Sketchfab.**
- Search **"garage interior low poly"**, **"car showroom"** or **"photo studio"**, with the filters Downloadable + CC BY (or CC0), and Face count under 50k.
- Check the same things as with the car: no brand logos, a GLB of 10 MB or less, and copy the credits.
- Better looking but heavier, and it needs a credit.

**Option C: no download at all.** The menu shows the car parked in the plaza with the existing city behind it, at dusk, with the camera orbiting slowly. This is the quickest to build, and it shows off the city the player is about to drive in.

**Recommendation:** start with **C**, since it works today. Add **option A** (the HDRI showroom) as the garage screen, where the car and its upgrades are shown up close.

---

## Suggested order of work
1. Save file, coins and the new main menu (Phase 1).
2. Campaign chapters 1–2 with the mission types `drift`, `collect`, `checkpoint`, `takedown` and `boss` (Phase 2).
3. Garage upgrades and buying cars with coins (Phase 3).
4. Daily challenge, login streak and achievements (Phase 4).
5. Chapters 3–6 and the final boss.
6. Polish and rewarded ads (Phase 5), then publish to the hub (Phase 6).
