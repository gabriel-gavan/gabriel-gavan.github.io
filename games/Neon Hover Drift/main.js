// Neon Hover Drift: drift a car through a sunny open city. The cars, city, traffic, enemies and pickups are free CC0
// models by Kenney and Quaternius (CC0) and a Sketchfab supercar (CC BY), packed into models/kit/ by scripts/pack_models.py.
// A classic script that loads Three.js with import(), so it also runs when index.html is opened from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass, mergeGeometries, cloneSkinned;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/utils/BufferGeometryUtils.js'),
      import('three/addons/utils/SkeletonUtils.js'),
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    ({ EffectComposer } = mods[2]);
    ({ RenderPass } = mods[3]);
    ({ UnrealBloomPass } = mods[4]);
    ({ OutputPass } = mods[5]);
    ({ ShaderPass } = mods[6]);
    ({ mergeGeometries } = mods[7]);
    cloneSkinned = mods[8].clone;
  } catch (err) {
    console.error(err);
    $('loading').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- constants and state ----------
  const MAX_SHIELDS = 3;
  const BOOST_MAX = 100;
  const CAR_R = 1.7;
  const BEST_KEY = 'neonHoverDriftBest';
  const MUTE_KEY = 'neonHoverDriftMuted';
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (isTouch) document.body.classList.add('touch');
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // the garage: a realistic supercar and Kenney car-kit models, bought with coins. a, b: the colours of the car's trails, sparks and glow;
  // st: handling against an average car (top speed, acceleration, grip, boost, mass: heavier cars smash traffic more easily)
  const SKINS = [
    { name: 'GOBLIN V12', price: 0, ride: 'goblin', wheelR: 0.2, st: { top: 1.05, accel: 1.06 }, a: [0.35, 1, 0.3], b: [0.1, 0.85, 1] }, // Sketchfab, CC BY (credited on the start screen)
    { name: 'FORMULA X', price: 0, ride: 'race-future', st: { grip: 1.05 }, a: [0.15, 0.6, 1], b: [0.6, 0.3, 1] },
    { name: 'STREET GT', price: 300, ride: 'sedan-sports', st: { top: 1.02, grip: 0.96 }, a: [1, 0.4, 0.1], b: [1, 0.15, 0.1] },
    { name: 'KART', price: 500, ride: 'kart-oozi', st: { top: 0.9, accel: 1.12, grip: 1.22 }, scale: 2.3, a: [1, 0.3, 0.6], b: [1, 0.8, 0.2] },
    { name: 'HOT HATCH', price: 750, ride: 'hatchback-sports', st: { top: 0.97, accel: 1.06, grip: 1.08 }, a: [0.3, 1, 0.4], b: [0.05, 1, 0.7] },
    { name: 'TAXI', price: 1250, ride: 'taxi', st: { top: 0.98, mass: 1.25 }, a: [1, 0.85, 0.1], b: [1, 0.5, 0] },
    { name: 'POLICE', price: 2000, ride: 'police', st: { top: 1.04, boost: 1.12, mass: 1.25 }, a: [0.25, 0.5, 1], b: [1, 0.1, 0.15] },
    { name: 'HOVER JET', price: 2500, ride: 'craft_speederD', st: { top: 1.06, grip: 0.85, boost: 1.25 }, scale: 1.9, yaw: Math.PI, hover: true, a: [0, 0.9, 1], b: [1, 0.1, 0.8] },
    { name: 'FORMULA RED', price: 3000, ride: 'race', st: { top: 1.09, accel: 1.08, grip: 1.05 }, a: [1, 0.2, 0.2], b: [1, 0.75, 0.15] },
    { name: 'KART BLUE', price: 3750, ride: 'kart-oobi', st: { top: 0.92, accel: 1.14, grip: 1.28 }, scale: 2.3, a: [0.3, 0.6, 1], b: [0.2, 1, 0.9] },
    { name: 'PICKUP', price: 4500, ride: 'truck', st: { top: 0.95, grip: 0.94, boost: 1.05, mass: 1.7 }, a: [0.9, 0.9, 1], b: [0.35, 0.75, 1] },
  ].sort((p, q) => p.price - q.price);

  // ---------- progress: coins, player level, owned cars, daily quests and the daily gift, in one save ----------
  const SAVE_KEY = 'neonHoverDriftSave';
  const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const save = (() => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { s = null; }
    if (!s || s.v !== 1) {
      // first time with this save: keep the old best score and the cars it had unlocked
      const best = Number(localStorage.getItem(BEST_KEY)) || 0;
      const OLD_NEED = { 'sedan-sports': 600, 'kart-oozi': 1000, 'hatchback-sports': 1500, taxi: 2500, police: 4000, craft_speederD: 5000, race: 6000, 'kart-oobi': 7500, truck: 9000 };
      s = { v: 1, coins: 0, xp: 0, best, runs: 0, car: 'goblin', quests: null, gift: { last: '', streak: 0 },
        owned: SKINS.filter((k) => !k.price || (OLD_NEED[k.ride] || Infinity) <= best).map((k) => k.ride) };
    }
    return s;
  })();
  function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage blocked */ } }
  const owns = (k) => save.owned.includes(k.ride);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');

  // player level: level L takes 300 + 150 L xp to finish
  const xpNeed = (l) => 300 + l * 150;
  function levelInfo(xp = save.xp) {
    let l = 1;
    while (xp >= xpNeed(l)) { xp -= xpNeed(l); l++; }
    return { level: l, into: xp, need: xpNeed(l) };
  }

  // three daily quests (easy, medium, hard), the same for everyone on a given day. best: counts the best single run
  const QUEST_POOL = [
    { stat: 'kills', n: [12, 25, 45], text: (n) => `Smash ${n} drones` },
    { stat: 'takedowns', n: [4, 10, 20], text: (n) => `Boost into ${n} traffic cars` },
    { stat: 'air', n: [3, 6, 12], text: (n) => `Fly ${n} seconds off ramps` },
    { stat: 'keys', n: [3, 6, 12], text: (n) => `Collect ${n} key cards` },
    { stat: 'cells', n: [25, 50, 100], text: (n) => `Pick up ${n} jewels` },
    { stat: 'bosses', n: [1, 1, 2], text: (n) => `Defeat ${n === 1 ? 'a boss' : n + ' bosses'}` },
    { stat: 'runs', n: [3, 5, 8], text: (n) => `Play ${n} runs` },
    { stat: 'score', n: [2500, 5000, 9000], best: true, text: (n) => `Score ${fmt(n)} in one run` },
    { stat: 'drift', n: [150, 400, 900], text: (n) => `Earn ${fmt(n)} drift points` },
  ];
  const QUEST_COINS = [60, 100, 160];
  function seeded(str) {
    let h = 2166136261;
    for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }
  function dailyQuests() {
    const d = dayStr();
    if (!save.quests || save.quests.date !== d) {
      const r = seeded('nhd-' + d), pool = QUEST_POOL.map((q, i) => i), list = [];
      for (let tier = 0; tier < 3; tier++) list.push({ q: pool.splice(Math.floor(r() * pool.length), 1)[0], tier, prog: 0, claimed: false });
      save.quests = { date: d, list };
      saveGame();
    }
    return save.quests.list;
  }
  // weekly missions: three bigger goals from Monday to Sunday
  const WEEK_POOL = [
    { stat: 'takedowns', n: 120, text: (n) => `Boost into ${n} traffic cars` },
    { stat: 'kills', n: 250, text: (n) => `Smash ${n} drones` },
    { stat: 'bosses', n: 3, text: (n) => `Defeat ${n} bosses` },
    { stat: 'air', n: 60, text: (n) => `Fly ${n} seconds off ramps` },
    { stat: 'keys', n: 30, text: (n) => `Collect ${n} key cards` },
    { stat: 'cells', n: 300, text: (n) => `Pick up ${n} jewels` },
    { stat: 'stars', n: 10, text: (n) => `Earn ${n} new campaign stars` },
    { stat: 'runs', n: 20, text: (n) => `Play ${n} runs` },
  ];
  const WEEK_COINS = [300, 400, 500];
  function weekKey() {
    const d = new Date(), days = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    return 'w' + Math.floor((days + 3) / 7); // weeks start on Monday (1 Jan 1970 was a Thursday)
  }
  function weeklyQuests() {
    const w = weekKey();
    if (!save.weekly || save.weekly.date !== w) {
      const r = seeded('nhd-week-' + w), pool = WEEK_POOL.map((q, i) => i), list = [];
      for (let tier = 0; tier < 3; tier++) list.push({ q: pool.splice(Math.floor(r() * pool.length), 1)[0], tier, prog: 0, claimed: false, week: true });
      save.weekly = { date: w, list };
      saveGame();
    }
    return save.weekly.list;
  }
  const qdef = (e) => (e.week ? WEEK_POOL : QUEST_POOL)[e.q];
  const questGoal = (e) => (e.week ? qdef(e).n : qdef(e).n[e.tier]);
  const questText = (e) => qdef(e).text(questGoal(e));
  const questDone = (e) => e.prog >= questGoal(e);
  const questCoins = (e) => (e.week ? WEEK_COINS : QUEST_COINS)[e.tier];
  function claimQuest(e) {
    if (!questDone(e) || e.claimed) return 0;
    e.claimed = true;
    save.coins += questCoins(e);
    saveGame();
    return questCoins(e);
  }

  // daily gift: more coins for each day in a row, up to day 7
  const giftCoins = (streak) => 50 + 25 * (Math.min(streak, 7) - 1);
  const giftReady = () => save.gift.last !== dayStr();
  function giftStreakToday() {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return save.gift.last === dayStr(y) ? save.gift.streak + 1 : 1;
  }
  function claimGift() {
    if (!giftReady()) return 0;
    save.gift.streak = giftStreakToday();
    save.gift.last = dayStr();
    const c = giftCoins(save.gift.streak);
    save.coins += c;
    saveGame();
    return c;
  }

  // the end of a run: coins, xp, level-up bonus and quest progress
  function applyRun(r) {
    const before = levelInfo().level;
    const coins = (Math.floor(r.score / 20) + 5) * (r.coinMul || 1) + (r.bonusCoins || 0), xp = Math.floor(r.score / 8) + 25 + (r.bonusCoins || 0);
    save.coins += coins;
    save.xp += xp;
    save.runs++;
    if (r.endless) save.best = Math.max(save.best, r.score);
    const done = [];
    for (const e of [...dailyQuests(), ...weeklyQuests()]) {
      const q = qdef(e), was = questDone(e), v = r[q.stat] || 0;
      e.prog = Math.min(questGoal(e), q.best ? Math.max(e.prog, v) : Math.round((e.prog + v) * 10) / 10);
      if (!was && questDone(e)) done.push(e);
    }
    // lifetime stats, for the achievements
    const st = save.stats, add = (k, v) => { st[k] = (st[k] || 0) + (v || 0); }, top = (k, v) => { st[k] = Math.max(st[k] || 0, v || 0); };
    for (const k of ['runs', 'kills', 'takedowns', 'bosses', 'air', 'keys', 'cells', 'drift']) add(k, r[k]);
    top('maxAir', r.maxAir); top('bestDrift', r.bestDrift); top('bestScore', r.score); top('maxMult', r.maxMult);
    const after = levelInfo().level;
    let bonus = 0;
    for (let l = before + 1; l <= after; l++) bonus += 100 + 25 * l;
    save.coins += bonus;
    saveGame();
    const ach = checkAchievements();
    return { coins, xp, bonus, level: after > before ? after : 0, done, ach };
  }

  // ---------- garage: upgrades and paints ----------
  for (const [k, v] of Object.entries({ up: {}, paint: {}, paints: ['stock'], stars: {}, stats: {}, ach: {}, weekly: null, dailyCh: { date: '', stars: 0 },
    settings: { music: true, quality: 'high', shake: true } })) if (save[k] === undefined) save[k] = v;
  const UPGRADES = [
    { key: 'speed', name: 'Speed', icon: '⚡', text: 'top speed and acceleration' },
    { key: 'boost', name: 'Boost', icon: '🔥', text: 'boost lasts longer and refills faster' },
    { key: 'grip', name: 'Grip', icon: '🎯', text: 'sharper steering, more control' },
    { key: 'armor', name: 'Armour', icon: '🛡', text: '+1 shield at levels 3 and 5' },
  ];
  const UP_COST = [100, 250, 500, 1000, 2000];
  const upLevels = (ride) => save.up[ride] || (save.up[ride] = { speed: 0, boost: 0, grip: 0, armor: 0 });
  function buyUpgrade(ride, key) {
    const u = upLevels(ride), l = u[key];
    if (l >= 5 || save.coins < UP_COST[l]) return false;
    save.coins -= UP_COST[l];
    u[key]++;
    saveGame();
    return true;
  }
  // a car's handling: its base stats with the upgrades on top (1 = the average car)
  function carStats(k) {
    const b = Object.assign({ top: 1, accel: 1, grip: 1, boost: 1, mass: 1 }, k.st), u = upLevels(k.ride);
    return {
      top: b.top * (1 + 0.035 * u.speed), accel: b.accel * (1 + 0.05 * u.speed),
      grip: b.grip * (1 + 0.06 * u.grip), steer: (0.5 + b.grip * 0.5) * (1 + 0.03 * u.grip),
      drain: (1 / b.boost) * (1 - 0.07 * u.boost), regen: b.boost * (1 + 0.15 * u.boost), boostTop: (0.5 + b.top * 0.5) * (1 + 0.02 * u.boost),
      mass: b.mass, shields: MAX_SHIELDS + (u.armor >= 3 ? 1 : 0) + (u.armor >= 5 ? 1 : 0),
    };
  }
  function statBars(k) {
    const c = carStats(k);
    return [['SPEED', (c.top - 0.85) / 0.45], ['ACCEL', (c.accel - 0.85) / 0.55], ['GRIP', (c.grip - 0.75) / 0.8], ['BOOST', (c.regen - 0.7) / 1.4]]
      .map(([n, v]) => `<div class="stat"><span>${n}</span><div class="sbar"><div style="width:${Math.round(clamp(v, 0.06, 1) * 100)}%"></div></div></div>`).join('');
  }
  const PAINTS = [
    { id: 'stock', name: 'Stock' },
    { id: 'ice', name: 'Ice', a: [0.4, 0.9, 1], b: [0.85, 0.95, 1] },
    { id: 'toxic', name: 'Toxic', a: [0.55, 1, 0.1], b: [0.95, 1, 0.2] },
    { id: 'sunset', name: 'Sunset', a: [1, 0.45, 0.1], b: [1, 0.15, 0.55] },
    { id: 'royal', name: 'Royal', a: [0.55, 0.3, 1], b: [1, 0.8, 0.2] },
    { id: 'crimson', name: 'Crimson', a: [1, 0.08, 0.12], b: [1, 0.55, 0.1] },
    { id: 'ghost', name: 'Ghost', a: [0.95, 0.95, 1], b: [0.55, 0.6, 0.8] },
    { id: 'candy', name: 'Candy', a: [1, 0.3, 0.8], b: [0.2, 0.9, 1] },
  ];
  const PAINT_COST = 200;
  const paintOf = (k) => { const p = PAINTS.find((q) => q.id === save.paint[k.ride]); return p && p.a ? p : k; }; // the trail colours a, b in use

  // ---------- achievements: lifetime goals with a coin reward ----------
  const ACH = [
    ['first', 'First Drive', 'Finish your first run', (s) => s.runs >= 1, 50],
    ['runs25', 'Regular', 'Play 25 runs', (s) => s.runs >= 25, 100],
    ['runs100', 'Road Warrior', 'Play 100 runs', (s) => s.runs >= 100, 250],
    ['kill50', 'Smasher', 'Smash 50 drones', (s) => s.kills >= 50, 75],
    ['kill500', 'Exterminator', 'Smash 500 drones', (s) => s.kills >= 500, 150],
    ['kill2000', 'Drone Nightmare', 'Smash 2,000 drones', (s) => s.kills >= 2000, 300],
    ['td25', 'Traffic Menace', 'Make 25 traffic takedowns', (s) => s.takedowns >= 25, 75],
    ['td250', 'Road Rage', 'Make 250 traffic takedowns', (s) => s.takedowns >= 250, 200],
    ['boss1', 'Giant Slayer', 'Defeat a boss', (s) => s.bosses >= 1, 100],
    ['boss10', 'Boss Hunter', 'Defeat 10 bosses', (s) => s.bosses >= 10, 250],
    ['air30', 'Airtime', 'Spend 30 seconds in the air', (s) => s.air >= 30, 75],
    ['air300', 'Frequent Flyer', 'Spend 300 seconds in the air', (s) => s.air >= 300, 200],
    ['bigair', 'HUGE AIR', 'Make one jump of 1.3 seconds', (s) => s.maxAir >= 1.3, 100],
    ['keys30', 'Key Master', 'Collect 30 key cards', (s) => s.keys >= 30, 100],
    ['cells500', 'Jeweller', 'Pick up 500 jewels', (s) => s.cells >= 500, 150],
    ['drift5k', 'Drift King', 'Earn 5,000 drift points', (s) => s.drift >= 5000, 150],
    ['mega', 'Mega Drift', 'Make one drift of 80 points', (s) => s.bestDrift >= 80, 100],
    ['score5k', 'High Roller', 'Score 5,000 in one run', (s) => s.bestScore >= 5000, 100],
    ['score15k', 'Legend', 'Score 15,000 in one run', (s) => s.bestScore >= 15000, 300],
    ['combo5', 'Combo Master', 'Reach a x5 combo', (s) => s.maxMult >= 5, 100],
    ['mission1', 'On a Mission', 'Complete a campaign mission', () => totalStars() >= 1, 50],
    ['chapter1', 'Downtown Done', 'Complete chapter 1', () => chapterDone(1), 150],
    ['stars50', 'Star Collector', 'Earn 50 campaign stars', () => totalStars() >= 50, 250],
    ['stars144', 'Perfectionist', 'Earn all 144 campaign stars', () => totalStars() >= 144, 1000],
    ['champion', 'Champion', 'Defeat the Overlord', () => (save.stars['6-8'] || 0) > 0, 500],
    ['cars5', 'Collector', 'Own 5 cars', () => save.owned.length >= 5, 150],
    ['carsAll', 'Full Garage', 'Own every car', () => SKINS.every(owns), 500],
    ['tuned', 'Tuned Up', 'Max out one upgrade', () => Object.values(save.up).some((u) => Object.values(u).some((l) => l >= 5)), 150],
    ['streak7', 'Loyal Driver', 'Reach a 7-day gift streak', () => save.gift.streak >= 7, 200],
    ['daily5', 'Daily Driver', 'Complete 5 daily challenges', (s) => s.daily >= 5, 200],
  ].map(([id, name, text, test, coins]) => ({ id, name, text, test, coins }));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a.id] || !a.test(save.stats)) continue;
      save.ach[a.id] = dayStr();
      save.coins += a.coins;
      got.push(a);
    }
    if (got.length) saveGame();
    return got;
  }

  // ---------- campaign: chapters, missions and stars (data in missions.js) ----------
  const CAMPAIGN = window.NHD_CAMPAIGN || { chapters: [], missions: [] };
  const chapterNo = (m) => Number(m.id.split('-')[0]);
  const chapterMissions = (c) => CAMPAIGN.missions.filter((m) => chapterNo(m) === c);
  const chapterStars = (c) => chapterMissions(c).reduce((a, m) => a + (save.stars[m.id] || 0), 0);
  const totalStars = () => CAMPAIGN.missions.reduce((a, m) => a + (save.stars[m.id] || 0), 0);
  const chapterOpen = (c) => c === 1 || chapterStars(c - 1) >= 12;
  const chapterDone = (c) => chapterMissions(c).every((m) => (save.stars[m.id] || 0) > 0);
  function missionOpen(m) {
    const [c, k] = m.id.split('-').map(Number);
    return chapterOpen(c) && (k === 1 || (save.stars[`${c}-${k - 1}`] || 0) > 0);
  }
  function nextMission(m) {
    const n = CAMPAIGN.missions[CAMPAIGN.missions.indexOf(m) + 1];
    return n && missionOpen(n) ? n : null;
  }
  const tutorialDone = () => (save.stars['1-1'] || 0) > 0;

  // the daily challenge: one generated mission a day, the same for everyone, worth double coins
  function dailyChallenge(d = dayStr()) {
    const r = seeded('nhd-challenge-' + d), pick = (a) => a[Math.floor(r() * a.length)], cell = () => Math.floor(r() * 11);
    const level = 3 + Math.floor(r() * 3);
    const m = { id: 'daily', daily: true, look: pick(['day', 'dusk', 'night', 'morning', 'storm', 'neon']), start: [5, 5, 0],
      enemies: { level, kinds: { drone: 1, hunter: 0.5, walker: 0.3 }, max: 6 + level, rate: 2.2 - level * 0.15, turrets: r() < 0.4 ? 2 : 0 } };
    const type = pick(['drift', 'collect', 'checkpoint', 'takedown', 'survive', 'air', 'escape', 'collect', 'takedown']);
    if (type === 'drift') Object.assign(m, { type, title: 'Daily Drift', time: 75, stars: [150, 260, 360], start: [5, 3, 90] });
    else if (type === 'air') Object.assign(m, { type, title: 'Daily Air Show', time: 75, stars: [4, 7, 10] });
    else if (type === 'survive') Object.assign(m, { type, title: 'Daily Survival', time: 60 });
    else if (type === 'collect') {
      const keys = r() < 0.4;
      Object.assign(m, { type, title: keys ? 'Daily Key Hunt' : 'Daily Jewels', target: keys ? 'keys' : 'cells', n: keys ? 6 : 20, time: keys ? 140 : 90, stars: keys ? [30, 55] : [20, 40] });
    } else if (type === 'takedown') {
      const target = pick(['traffic', 'drones', 'drones', 'walkers']);
      if (target === 'walkers') m.enemies.kinds = { walker: 1, drone: 0.4 };
      Object.assign(m, { type, title: 'Daily Takedown', target, n: { traffic: 12, drones: 15, walkers: 8 }[target], time: 110, stars: [25, 45] });
    } else if (type === 'escape') {
      const a = pick([[0, 0], [0, 10], [10, 0], [10, 10]]);
      Object.assign(m, { type, title: 'Daily Getaway', gates: [[10 - a[0], 10 - a[1]]], time: 75, stars: [20, 32], start: [a[0], a[1], Math.atan2(5 - a[0], 5 - a[1]) * 180 / Math.PI] });
      m.enemies.kinds = { hunter: 1, drone: 0.5 };
    } else {
      const gates = [];
      let g = [5, 5];
      while (gates.length < 5) {
        const n = [clamp(g[0] + Math.floor(r() * 7) - 3, 0, 10), clamp(g[1] + Math.floor(r() * 7) - 3, 0, 10)];
        if (Math.abs(n[0] - g[0]) + Math.abs(n[1] - g[1]) < 2) continue;
        gates.push(n);
        g = n;
      }
      Object.assign(m, { type: 'checkpoint', title: 'Daily Gate Run', gates, time: 120, stars: [20, 35] });
    }
    m.date = d;
    return m;
  }

  // the player's car: position and velocity on the ground plane
  const P = { x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 };
  const S = {
    state: 'menu', mode: 'endless', maxShields: MAX_SHIELDS, retry: null, heading: 0, camYaw: 0, speed: 0,
    score: 0, best: save.best, shields: MAX_SHIELDS, boost: BOOST_MAX,
    boosting: false, boostGrace: 0, padBoost: 0, chain: 0, chainTimer: 0, mult: 1, time: 0, level: 1, spawnTimer: 2,
    invuln: 0, shake: 0, kills: 0, cellsTaken: 0, overTimer: 0, steerVis: 0, pitchVis: 0, boostVis: 0, hitFlash: 0,
    driftScore: 0, driftEnd: 0, bestDrift: 0, streak: 0, lastKill: -9, hitStop: 0, slowmo: 0, scrape: 0,
    magnet: 0, overdrive: 0, powerTimer: 10, skin: Math.max(0, SKINS.findIndex((k) => k.ride === save.car)),
  };
  $('best').textContent = S.best;
  let CAR = carStats(SKINS[S.skin]); // the handling of the car in use, set at the start of each run

  // ---------- city layout: an N x N grid of blocks separated by roads ----------
  const N = 10, BLOCK = 30, ROAD = 18, PITCH = BLOCK + ROAD, GRID = N * PITCH, HALF = GRID / 2 + ROAD / 2;
  const roadC = (k) => -GRID / 2 + k * PITCH; // road centre lines, k = 0..N
  const blocks = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x0 = roadC(i) + ROAD / 2, z0 = roadC(j) + ROAD / 2;
      const plaza = (i === 4 || i === 5) && (j === 4 || j === 5);
      blocks.push({ i, j, x0, x1: x0 + BLOCK, z0, z1: z0 + BLOCK, cx: x0 + BLOCK / 2, cz: z0 + BLOCK / 2, solid: !plaza, park: false, plaza, obst: [],
        suburb: i === 0 || j === 0 || i === N - 1 || j === N - 1 });
    }
  }
  for (let n = 0; n < 7;) {
    const b = blocks[Math.floor(Math.random() * blocks.length)];
    if (b.solid && !(b.i === 0 && b.j === 0)) { b.solid = false; b.park = true; n++; }
  }

  function solidAt(x, z, m = 0, obstacles = true) {
    if (Math.abs(x) > HALF - m || Math.abs(z) > HALF - m) return true;
    const ci = Math.floor((x + GRID / 2) / PITCH), cj = Math.floor((z + GRID / 2) / PITCH);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const b = blocks[i * N + j];
        if (b.solid && x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) return true;
        if (obstacles) for (const o of b.obst) if (Math.hypot(x - o.x, z - o.z) < o.r + m) return true;
      }
    }
    return false;
  }

  // circle vs building blocks and the city edge; pushes o out and bounces its velocity. Returns impact speed.
  const contact = { nx: 0, nz: 0, hit: false };
  function collide(o, r, bounce) {
    let impact = 0;
    contact.hit = false;
    const ci = Math.floor((o.x + GRID / 2) / PITCH), cj = Math.floor((o.z + GRID / 2) / PITCH);
    const resolve = (nx, nz) => {
      contact.hit = true; contact.nx = nx; contact.nz = nz;
      const vn = o.vx * nx + o.vz * nz;
      if (vn < 0) { o.vx -= nx * vn * bounce; o.vz -= nz * vn * bounce; impact = Math.max(impact, -vn); }
    };
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const b = blocks[i * N + j];
        for (const ob of b.obst) {
          const dx = o.x - ob.x, dz = o.z - ob.z, d = Math.hypot(dx, dz), rr = r + ob.r;
          if (d < rr && d > 1e-4) { o.x = ob.x + dx / d * rr; o.z = ob.z + dz / d * rr; resolve(dx / d, dz / d); }
        }
        if (!b.solid) continue;
        const qx = clamp(o.x, b.x0, b.x1), qz = clamp(o.z, b.z0, b.z1);
        const dx = o.x - qx, dz = o.z - qz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-4) { // centre inside the block: leave by the nearest side
          const l = o.x - b.x0, rr = b.x1 - o.x, t = o.z - b.z0, bt = b.z1 - o.z, m = Math.min(l, rr, t, bt);
          if (m === l) { o.x = b.x0 - r; resolve(-1, 0); }
          else if (m === rr) { o.x = b.x1 + r; resolve(1, 0); }
          else if (m === t) { o.z = b.z0 - r; resolve(0, -1); }
          else { o.z = b.z1 + r; resolve(0, 1); }
        } else {
          o.x = qx + dx / d * r; o.z = qz + dz / d * r;
          resolve(dx / d, dz / d);
        }
      }
    }
    const lim = HALF - r;
    if (o.x > lim) { o.x = lim; resolve(-1, 0); }
    if (o.x < -lim) { o.x = -lim; resolve(1, 0); }
    if (o.z > lim) { o.z = lim; resolve(0, -1); }
    if (o.z < -lim) { o.z = -lim; resolve(0, 1); }
    return impact;
  }

  // a free spot (street, plaza or park) at a distance from the car
  function freePoint(minD, maxD, margin = 2.5) {
    for (let tries = 0; tries < 60; tries++) {
      const a = Math.random() * Math.PI * 2, d = rand(minD, maxD);
      const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
      if (!solidAt(x, z, margin)) return [x, z];
    }
    return [rand(-30, 30), rand(-30, 30)]; // the plaza is always open
  }

  // ---------- renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.25 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  $('game').appendChild(renderer.domElement);

  // late-afternoon light: warm low sun, blue sky with clouds, a soft haze that matches the horizon
  const SUN_DIR = new THREE.Vector3(0.42, 0.38, 0.82).normalize();
  const HAZE = new THREE.Color().setRGB(0.93, 0.8, 0.68);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 160, 760);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1400);
  camera.position.set(0, 4, -9);

  const glow = (r, g, b) => new THREE.Color().setRGB(r, g, b); // values above 1 feed the bloom

  // post-processing: bloom, then chromatic split + radial speed blur + vignette + hit flash
  // EffectComposer renders off-screen, which skips the canvas antialiasing; a multisampled target keeps edges sharp
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: isTouch ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.4, 1.6); // only the neon and the sun pass the threshold
  composer.addPass(bloom);
  const finalPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, amount: { value: 0.003 }, blur: { value: 0 }, hit: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform float blur; uniform float hit; uniform float time; varying vec2 vUv;
      void main(){
        vec2 c = vUv - 0.5; float d = length(c); vec2 off = c * amount * d * 4.0;
        vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        if (blur > 0.001) {
          vec3 acc = col;
          for (int i = 1; i < 6; i++) acc += texture2D(tDiffuse, vUv - c * blur * float(i) * d).rgb;
          col = acc / 6.0;
        }
        col *= mix(0.8, 1.0, smoothstep(0.85, 0.35, d));
        col += vec3(1.0, 0.08, 0.15) * hit * smoothstep(0.25, 0.75, d) * 1.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(finalPass);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x8f7660, 1.25);
  scene.add(hemi);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // the sun; its shadow box follows the car (see updateWorld)
  const sun = new THREE.DirectionalLight(0xffe0bc, 2.4);
  const SHADOW_BOX = 85;
  sun.castShadow = true;
  sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX, right: SHADOW_BOX, top: SHADOW_BOX, bottom: -SHADOW_BOX, near: 1, far: 500 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  // ---------- sky: gradient, sun and drifting clouds, all in one shader ----------
  // colours shared by the sky and its reflection; setLook() changes them per chapter
  const SKY = { zen: new THREE.Color(0.16, 0.38, 0.85), mid: new THREE.Color(0.42, 0.64, 0.95), glow: new THREE.Color(1, 0.72, 0.42),
    cloudCol: new THREE.Color(1, 0.95, 0.9), cloud: { value: 1 } };
  function skyMaterial(clouds) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { time: { value: 0 }, sunDir: { value: SUN_DIR }, haze: { value: HAZE }, zen: { value: SKY.zen }, mid: { value: SKY.mid },
        sunGlow: { value: SKY.glow }, cloudCol: { value: SKY.cloudCol }, cloudAmt: SKY.cloud },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; uniform vec3 sunDir; uniform vec3 haze; uniform vec3 zen; uniform vec3 mid; uniform vec3 sunGlow; uniform vec3 cloudCol; uniform float cloudAmt; varying vec3 vDir;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vDir); float h = d.y;
          vec3 col = mix(haze, mid, smoothstep(0.0, 0.2, h));
          col = mix(col, zen, smoothstep(0.2, 0.7, h));
          float s = max(dot(d, sunDir), 0.0);
          col += sunGlow * (pow(s, 6.0) * 0.4 + pow(s, 900.0) * 8.0);
          ${clouds ? `if (h > 0.0) {
            vec2 uv = d.xz / (h + 0.1) * 1.4 + vec2(time * 0.012, time * 0.004);
            float c = smoothstep(0.52 - max(cloudAmt - 1.0, 0.0) * 0.3, 0.8, fbm(uv)) * min(cloudAmt, 1.0);
            vec3 cc = mix(cloudCol, cloudCol * vec3(1.0, 0.82, 0.66), pow(s, 3.0));
            cc *= mix(0.82, 1.0, fbm(uv * 2.0 + 3.0));
            col = mix(col, cc, c * smoothstep(0.0, 0.15, h) * 0.9);
          }` : ''}
          col = mix(col, haze * 0.92, smoothstep(0.02, -0.06, h));
          gl_FragColor = vec4(col, 1.0); }`,
    });
  }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMaterial(true));
  sky.renderOrder = -10;
  scene.add(sky);
  // environment map from the same sky (without clouds), so paint and glass pick up the sky and the horizon; rebuilt by setLook()
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial(false)));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(48, 24), new THREE.MeshBasicMaterial({ color: 0x5a5550 }));
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -2;
  envScene.add(envGround);
  function makeEnv() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    if (scene.environment) scene.environment.dispose();
    scene.environment = pmrem.fromScene(envScene, 0.03).texture;
    pmrem.dispose();
  }
  makeEnv();

  // ---------- looks: time of day and weather per chapter ----------
  const LOOKS = {
    day: { haze: [0.93, 0.8, 0.68], zen: [0.16, 0.38, 0.85], mid: [0.42, 0.64, 0.95], sun: [0.42, 0.38, 0.82], glow: [1, 0.72, 0.42], cloudCol: [1, 0.95, 0.9],
      cloud: 1, sunCol: 0xffe0bc, sunI: 2.4, hemiSky: 0xcfe2ff, hemiGround: 0x8f7660, hemiI: 1.25, exposure: 1.05, fog: [160, 760], bloom: 1.6, ground: 0x5a5550 },
    morning: { haze: [0.82, 0.86, 0.93], zen: [0.2, 0.45, 0.92], mid: [0.55, 0.74, 0.98], sun: [-0.5, 0.45, 0.74], glow: [1, 0.9, 0.7], cloudCol: [1, 1, 1],
      cloud: 0.6, sunCol: 0xfff2dc, sunI: 2.6, hemiSky: 0xd8e8ff, hemiGround: 0x7f8a70, hemiI: 1.3, exposure: 1.05, fog: [180, 800], bloom: 1.6, ground: 0x5f6458 },
    dusk: { haze: [0.98, 0.52, 0.32], zen: [0.1, 0.12, 0.36], mid: [0.6, 0.32, 0.45], sun: [0.62, 0.1, 0.78], glow: [1, 0.45, 0.2], cloudCol: [1, 0.6, 0.45],
      cloud: 0.8, sunCol: 0xff9a5c, sunI: 2.1, hemiSky: 0xffc0a0, hemiGround: 0x5a3a48, hemiI: 0.95, exposure: 1.0, fog: [130, 650], bloom: 1.3, ground: 0x4a3036 },
    night: { haze: [0.06, 0.08, 0.18], zen: [0.01, 0.015, 0.05], mid: [0.03, 0.05, 0.13], sun: [-0.3, 0.55, 0.78], glow: [0.5, 0.6, 1], cloudCol: [0.25, 0.28, 0.4],
      cloud: 0.25, sunCol: 0x9db4ff, sunI: 0.75, hemiSky: 0x5a6aa8, hemiGround: 0x1a1a2a, hemiI: 0.6, exposure: 1.2, fog: [90, 520], bloom: 0.95, ground: 0x15151f },
    storm: { haze: [0.45, 0.48, 0.53], zen: [0.28, 0.31, 0.36], mid: [0.38, 0.41, 0.46], sun: [0.3, 0.6, 0.74], glow: [0.15, 0.15, 0.17], cloudCol: [0.55, 0.57, 0.62],
      cloud: 1.6, sunCol: 0xc8d0dc, sunI: 0.75, hemiSky: 0xb8c0d0, hemiGround: 0x4a4f58, hemiI: 1.0, exposure: 1.0, fog: [30, 260], bloom: 1.3, ground: 0x3a3d42, rain: true },
    neon: { haze: [0.16, 0.04, 0.22], zen: [0.03, 0, 0.07], mid: [0.12, 0.02, 0.18], sun: [0.2, 0.5, 0.84], glow: [1, 0.35, 0.9], cloudCol: [0.5, 0.2, 0.55],
      cloud: 0.4, sunCol: 0xff8ae8, sunI: 0.65, hemiSky: 0x8a5ad0, hemiGround: 0x201030, hemiI: 0.7, exposure: 1.2, fog: [90, 520], bloom: 0.9, ground: 0x1a0d22 },
  };
  let lookName = 'day';
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.day;
    if (name === lookName && scene.environment) return;
    lookName = name;
    HAZE.setRGB(...L.haze);
    SKY.zen.setRGB(...L.zen);
    SKY.mid.setRGB(...L.mid);
    SKY.glow.setRGB(...L.glow);
    SKY.cloudCol.setRGB(...L.cloudCol);
    SKY.cloud.value = L.cloud;
    SUN_DIR.set(...L.sun).normalize();
    scene.fog.color.copy(HAZE);
    scene.fog.near = L.fog[0];
    scene.fog.far = L.fog[1];
    sun.color.setHex(L.sunCol);
    sun.intensity = L.sunI;
    hemi.color.setHex(L.hemiSky);
    hemi.groundColor.setHex(L.hemiGround);
    hemi.intensity = L.hemiI;
    renderer.toneMappingExposure = L.exposure;
    bloom.threshold = L.bloom;
    envGround.material.color.setHex(L.ground);
    rain.visible = !!L.rain;
    makeEnv();
  }

  // rain for the storm: falling streaks in a box that moves with the camera
  const rain = (() => {
    const n = isTouch ? 900 : 1800, pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = rand(-45, 45), y = rand(0, 40), z = rand(-45, 45);
      pos.set([x, y, z, x - 0.12, y - 1.3, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xb8c8dc, transparent: true, opacity: 0.4, depthWrite: false }));
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return m;
  })();
  function updateRain(dt) {
    if (!rain.visible) return;
    const a = rain.geometry.attributes.position.array, fall = 40 * dt;
    for (let i = 0; i < a.length; i += 6) {
      a[i + 1] -= fall;
      a[i + 4] -= fall;
      if (a[i + 4] < 0) { a[i + 1] += 40; a[i + 4] += 40; }
    }
    rain.geometry.attributes.position.needsUpdate = true;
    rain.position.set(camera.position.x, 0, camera.position.z);
  }

  // ---------- 3D models: free CC0 kits (Kenney, Quaternius) packed by scripts/pack_models.py ----------
  const gltfLoader = new GLTFLoader();
  const dataScripts = {};
  function loadScript(src, key) {
    if (!dataScripts[src]) {
      dataScripts[src] = new Promise((resolve, reject) => {
        if (window[key]) return resolve(window[key]);
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => (window[key] ? resolve(window[key]) : reject(new Error('empty ' + src)));
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return dataScripts[src];
  }
  // models are fetched as .glb files; a page opened from disk (file://) may not fetch, so the same files also come as base64 in a script
  function loadGlb(path, dataSrc, key, name) {
    return new Promise((resolve, reject) => {
      const fallback = () => loadScript(dataSrc, key).then((all) => {
        const bin = Uint8Array.from(atob(all[name]), (ch) => ch.charCodeAt(0));
        gltfLoader.parse(bin.buffer, '', resolve, reject);
      }).catch(reject);
      if (location.protocol === 'file:') return fallback();
      gltfLoader.load(path, resolve, undefined, fallback);
    });
  }
  const MODEL_FILES = ['city', 'cars', 'pickups', 'drone', 'hunter', 'hunter2', 'titan', 'ships', 'quadshell', 'props', 'suburb', 'rail'];
  const G = {};
  try {
    let done = 0;
    await Promise.all(MODEL_FILES.map((n) => loadGlb(`models/kit/${n}.glb`, 'models/kit/kit-data.js', 'NHD_KIT', n).then((gltf) => {
      G[n] = gltf;
      $('loading').textContent = `Building the city… ${++done}/${MODEL_FILES.length}`;
    })));
  } catch (err) {
    console.error(err);
    $('loading').textContent = 'Could not load the 3D models.';
    return;
  }

  // every bundle holds one top-level node per model, named after its file (GLTFLoader may add _1 to repeated names)
  const kit = {};
  for (const n of MODEL_FILES) {
    kit[n] = {};
    for (const c of G[n].scene.children) kit[n][c.name.replace(/_\d+$/, '')] = c;
  }
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  for (const n of ['city', 'cars', 'pickups', 'suburb', 'rail']) {
    G[n].scene.traverse((o) => {
      if (!o.isMesh) return;
      o.material.roughness = 0.78;
      o.material.envMapIntensity = 0.7;
      if (o.material.map) o.material.map.anisotropy = maxAniso;
    });
  }

  // a model as a few {geometry, material} parts with its node transforms baked in, ready for InstancedMesh
  const bakedCache = new Map();
  const _m4 = new THREE.Matrix4();
  function bake(root) {
    if (bakedCache.has(root)) return bakedCache.get(root);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const byMat = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      let g = o.geometry.clone().applyMatrix4(_m4.multiplyMatrices(inv, o.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (g.index) g = g.toNonIndexed();
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(g);
    });
    const parts = [...byMat].map(([material, list]) => ({ geometry: (list.length > 1 && mergeGeometries(list)) || list[0], material }));
    const box = new THREE.Box3();
    parts.forEach((p) => { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); });
    // some kits (the Kenney space kit) place models off-centre: move the footprint's centre to the origin
    const offset = box.getCenter(new THREE.Vector3()).setY(0);
    if (Math.hypot(offset.x, offset.z) > 0.3) {
      parts.forEach((p) => { p.geometry.translate(-offset.x, 0, -offset.z); p.geometry.computeBoundingBox(); });
      box.translate(offset.clone().negate());
    } else offset.set(0, 0, 0);
    const out = { parts, box, size: box.getSize(new THREE.Vector3()), offset };
    bakedCache.set(root, out);
    return out;
  }

  // static scenery is collected per model and per chunk (200 m in the city, 700 m for the far skyline), then drawn as
  // instanced meshes: one draw call per model per chunk, and the camera skips chunks it can't see
  const dummy = new THREE.Object3D();
  const batches = new Map();
  function place(root, x, y, z, rotY, sx, sy = sx, sz = sx, shadow = true) {
    const cs = Math.abs(x) > HALF + 10 || Math.abs(z) > HALF + 10 ? 700 : 200;
    const key = root.uuid + '|' + cs + '|' + Math.floor((x + 1400) / cs) + ',' + Math.floor((z + 1400) / cs) + (shadow ? '' : '|ns');
    if (!batches.has(key)) batches.set(key, { model: bake(root), list: [], shadow });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    batches.get(key).list.push(dummy.matrix.clone());
  }
  function flushBatches() {
    for (const b of batches.values()) {
      for (const p of b.model.parts) {
        const m = new THREE.InstancedMesh(p.geometry, p.material, b.list.length);
        b.list.forEach((mt, i) => m.setMatrixAt(i, mt));
        m.computeBoundingSphere();
        m.castShadow = b.shadow;
        m.receiveShadow = true;
        scene.add(m);
      }
    }
    batches.clear();
  }
  const C_ = kit.city;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  // rotation that turns a model's front (+Z) towards (dx, dz)
  const faceTo = (dx, dz) => Math.atan2(dx, dz);

  // ---------- ground: asphalt roads, crossings, pavement blocks, parks ----------
  {
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshStandardMaterial({ color: 0x8e8a84, roughness: 0.95 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.03;
    outer.receiveShadow = true;
    scene.add(outer);
    const straight = C_['road-straight'], cross = C_['road-crossroad-path'], tile = C_['tile-low'];
    for (let k = 0; k <= N; k++) {
      for (let m = 0; m < N; m++) {
        const along = roadC(m) + PITCH / 2;
        place(straight, along, 0, roadC(k), 0, BLOCK, 1, ROAD, false); // runs along X
        place(straight, roadC(k), 0, along, Math.PI / 2, BLOCK, 1, ROAD, false); // runs along Z
      }
      for (let m = 0; m <= N; m++) place(cross, roadC(k), 0, roadC(m), 0, ROAD, 1, ROAD, false);
    }
    // raised pavement on built blocks and the plaza, 3x3 tiles each
    const T = BLOCK / 3;
    for (const b of blocks) {
      if (b.park) continue;
      for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) place(tile, b.x0 + T * (a + 0.5), 0, b.z0 + T * (c + 0.5), 0, T, b.plaza ? 4 : 10, T, false);
    }
  }
  // parks: grass with trees and planters (trees are solid)
  const grassTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#5f9a3e';
    g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 6000; k++) {
      const v = rand(-28, 28);
      g.fillStyle = `rgb(${95 + v},${154 + v},${62 + v * 0.5})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 5);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  })();
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 });
  for (const b of blocks) {
    if (!b.park) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK, BLOCK), grassMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(b.cx, 0.02, b.cz);
    m.receiveShadow = true;
    scene.add(m);
    for (let k = 0, tries = 0; k < 7 && tries < 60; tries++) {
      const x = b.cx + rand(-12, 12), z = b.cz + rand(-12, 12);
      if (b.obst.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      const big = Math.random() < 0.6;
      place(big ? C_['tree-large'] : C_['tree-small'], x, 0, z, rand(0, 6.28), rand(11, 14));
      b.obst.push({ x, z, r: big ? 1.3 : 1.1 });
      k++;
    }
    for (let k = 0; k < 2; k++) {
      const x = b.cx + (k ? 9 : -9), z = b.cz + rand(-10, 10);
      if (b.obst.some((o) => Math.hypot(o.x - x, o.z - z) < 4.5)) continue;
      place(C_.planter, x, 0, z, Math.random() < 0.5 ? 0 : Math.PI / 2, 9);
      b.obst.push({ x, z, r: 1.6 });
    }
  }

  // ---------- buildings: Kenney city kit, scaled to fit each lot and turned to face the street ----------
  const SMALL = ['a', 'b', 'c', 'd', 'f', 'g', 'h', 'i', 'l', 'm'].map((c) => C_['building-' + c]);
  const WIDE = ['e', 'j', 'k', 'n'].map((c) => C_['building-' + c]);
  const TOWER = ['a', 'b', 'c', 'd', 'e'].map((c) => C_['building-skyscraper-' + c]);
  // put a model in the box [x0,x1]x[z0,z1], front towards (fx, fz), as big as fits (up to maxScale)
  function building(root, x0, x1, z0, z1, fx, fz, maxScale = 40) {
    const s = bake(root).size;
    const turned = Math.abs(fx) > 0.5; // facing ±X swaps the footprint
    const w = turned ? s.z : s.x, d = turned ? s.x : s.z;
    const k = Math.min((x1 - x0) / w, (z1 - z0) / d, maxScale);
    place(root, (x0 + x1) / 2, 0, (z0 + z1) / 2, faceTo(fx, fz), k);
  }
  for (const b of blocks) {
    if (!b.solid || b.suburb) continue; // the outer ring is built as suburbs further down
    const e = 1.4, x0 = b.x0 + e, x1 = b.x1 - e, z0 = b.z0 + e, z1 = b.z1 - e, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, gap = 0.6;
    const central = Math.hypot(b.cx, b.cz) < 150;
    const r = Math.random();
    if (r < (central ? 0.35 : 0.12)) {
      // one tower filling the block
      const f = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      building(pick(TOWER), x0 + 1, x1 - 1, z0 + 1, z1 - 1, f[0], f[1]);
    } else if (r < 0.45) {
      // two wide buildings back to back, fronts on opposite streets
      if (Math.random() < 0.5) {
        building(pick(WIDE), x0, x1, z0, mz - gap, 0, -1);
        building(pick(WIDE), x0, x1, mz + gap, z1, 0, 1);
      } else {
        building(pick(WIDE), x0, mx - gap, z0, z1, -1, 0);
        building(pick(WIDE), mx + gap, x1, z0, z1, 1, 0);
      }
    } else {
      // four corner lots, each facing one of its two streets
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bx0 = sx < 0 ? x0 : mx + gap, bx1 = sx < 0 ? mx - gap : x1, bz0 = sz < 0 ? z0 : mz + gap, bz1 = sz < 0 ? mz - gap : z1;
        const alongX = Math.random() < 0.5;
        building(Math.random() < (central ? 0.4 : 0.15) ? pick(TOWER) : pick(SMALL), bx0, bx1, bz0, bz1, alongX ? sx : 0, alongX ? 0 : sz);
      }
    }
  }
  // distant skyline: low-detail blocks outside the drivable square (no collision, so keep them fully outside)
  {
    const LOW = 'abcdefghijklm'.split('').map((c) => C_['low-detail-building-' + c]).concat([C_['low-detail-building-wide-a'], C_['low-detail-building-wide-b']]);
    for (let n = 0; n < 340;) {
      const a = rand(0, Math.PI * 2), r = HALF + 40 + Math.pow(Math.random(), 0.8) * 330;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, k = rand(26, 40);
      if (Math.max(Math.abs(x), Math.abs(z)) - k < HALF + 14) continue;
      place(pick(LOW), x, 0, z, Math.floor(rand(0, 4)) * Math.PI / 2, k, k * rand(0.8, 1.5), k, false);
      n++;
    }
  }

  // ---------- street furniture ----------
  {
    // street lights along every block edge, arm over the road (the model's arm points to -Z)
    const lamp = C_['light-square'], signal = C_['traffic-light'], sign = C_['road-sign-stop'];
    for (const b of blocks) {
      if (b.park && Math.random() < 0.5) continue;
      const e = 0.7;
      for (const [x, z, dx, dz] of [[b.cx, b.z0 + e, 0, -1], [b.cx, b.z1 - e, 0, 1], [b.x0 + e, b.cz, -1, 0], [b.x1 - e, b.cz, 1, 0]]) {
        place(lamp, x, 0, z, Math.atan2(-dx, -dz), 12);
        if (!b.solid) b.obst.push({ x, z, r: 0.5 }); // parks and the plaza are open, so their poles are solid
      }
      // a traffic light on one or two corners, signal facing the road it controls (the model's lights face -X)
      for (const [x, z, dx, dz] of [[b.x0 + e, b.z0 + e, -1, 0], [b.x1 - e, b.z1 - e, 1, 0], [b.x1 - e, b.z0 + e, 0, -1], [b.x0 + e, b.z1 - e, 0, 1]]) {
        const r = Math.random();
        if (r < 0.5) continue;
        place(r < 0.85 ? signal : sign, x, 0, z, Math.atan2(dz, -dx), r < 0.85 ? 11 : 9);
        if (!b.solid) b.obst.push({ x, z, r: 0.5 });
      }
    }
    // the city edge: a row of construction barriers
    const barrier = C_['construction-barrier'];
    const step = 2.9;
    for (let s = -HALF; s <= HALF; s += step) {
      // the barrier's long side is its Z axis
      place(barrier, s, 0, HALF + 1, Math.PI / 2, 13);
      place(barrier, s, 0, -HALF - 1, Math.PI / 2, 13);
      place(barrier, HALF + 1, 0, s, 0, 13);
      place(barrier, -HALF - 1, 0, s, 0, 13);
    }
  }
  flushBatches();

  // centre emblem on the plaza crossing
  {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.translate(256, 256);
    g.strokeStyle = '#ff3fd0';
    g.lineWidth = 10;
    [236, 196].forEach((r) => { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); });
    g.fillStyle = '#ffffff';
    g.font = 'italic 900 110px Segoe UI, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('DRIFT', 0, 6);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.05;
    scene.add(m);
  }

  // a beam of light for power-ups
  const beamMaterial = (color, height, strength) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: color }, height: { value: height }, strength: { value: strength } },
    vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; uniform float height; uniform float strength; varying float vH; void main(){ float a = pow(clamp(1.0 - vH / height, 0.0, 1.0), 1.6) * strength; gl_FragColor = vec4(color * a, a); }',
  });

  // boost pads: scrolling chevrons painted on the roads
  const chevronTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#fff';
    g.lineWidth = 18;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(20, 90); g.lineTo(64, 40); g.lineTo(108, 90); g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 3);
    return t;
  })();
  const pads = [];
  const padMat = new THREE.MeshBasicMaterial({ color: glow(0.1, 1.6, 2.2), alphaMap: chevronTex, transparent: true, depthWrite: false });
  const padBase = new THREE.MeshBasicMaterial({ color: 0x0a2a40, transparent: true, opacity: 0.55, depthWrite: false });
  function addPad(x, z, alongX) {
    for (const [mat, y] of [[padBase, 0.04], [padMat, 0.06]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 9), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = alongX ? Math.PI / 2 : 0;
      m.position.set(x, y, z);
      scene.add(m);
    }
    pads.push({ x, z, cd: 0 });
  }
  for (let n = 0, guard = 0; n < 22 && guard < 500; guard++) {
    const k = Math.floor(rand(0, N + 1)), j = Math.floor(rand(0, N));
    const alongX = Math.random() < 0.5;
    const x = alongX ? roadC(j) + PITCH / 2 : roadC(k), z = alongX ? roadC(k) : roadC(j) + PITCH / 2;
    if (Math.abs(x) < PITCH && Math.abs(z) < PITCH) continue;
    if (pads.some((p) => Math.hypot(p.x - x, p.z - z) < 30)) continue;
    addPad(x, z, alongX);
    n++;
  }
  addPad(0, 24, false); addPad(0, -24, false); addPad(24, 0, true); addPad(-24, 0, true); // on the plaza's traffic-free cross

  // ---------- street traffic: Kenney cars driving the road grid. Bump them, or smash them while boosting ----------
  const TRAFFIC_TYPES = ['sedan', 'taxi', 'suv', 'van', 'truck', 'delivery', 'hatchback-sports', 'police', 'suv-luxury', 'sedan-sports', 'ambulance', 'garbage-truck'];
  const LANE = 4.2, TRAFFIC_SCALE = 1.7;
  const trafficCars = [];
  const trafficMeshes = {};
  // the fixed coordinate of a lane: cars keep to the right of the centre line
  const laneCoord = (axis, line, dir) => roadC(line) + (axis === 0 ? -dir : dir) * LANE;
  function trafficNext(c) {
    const u = (c.pos + GRID / 2) / PITCH;
    c.next = c.dir > 0 ? Math.floor(u) + 1 : Math.ceil(u) - 1;
    c.turn = null;
    c.decided = false;
  }
  function spawnTraffic(c, anywhere) {
    for (let tries = 0; tries < 40; tries++) {
      c.axis = Math.random() < 0.5 ? 0 : 1;
      c.line = Math.floor(rand(0, N));
      if (c.line >= 5) c.line++; // 0..4 or 6..10: the plaza's centre line (k = 5) stays free of traffic
      c.dir = Math.random() < 0.5 ? 1 : -1;
      c.pos = roadC(Math.floor(rand(0, N))) + rand(ROAD / 2 + 2, PITCH - ROAD / 2 - 2);
      const x = c.axis === 0 ? c.pos : laneCoord(1, c.line, c.dir), z = c.axis === 0 ? laneCoord(0, c.line, c.dir) : c.pos;
      if (!anywhere && Math.hypot(x - P.x, z - P.z) < 90) continue;
      if (trafficCars.some((o) => o !== c && !o.fly && Math.hypot(o.x - x, o.z - z) < 12)) continue;
      c.x = x; c.z = z;
      break;
    }
    c.cruise = rand(8, 13);
    c.speed = c.cruise;
    c.yaw = c.yawVis = c.axis === 0 ? faceTo(c.dir, 0) : faceTo(0, c.dir);
    c.fly = null;
    c.wait = 0;
    trafficNext(c);
  }
  {
    const n = isTouch ? 26 : 44;
    const counts = {};
    for (let i = 0; i < n; i++) {
      const type = TRAFFIC_TYPES[i % TRAFFIC_TYPES.length];
      const c = { type, slot: counts[type] || 0, x: 0, z: 0, y: 0 };
      counts[type] = c.slot + 1;
      trafficCars.push(c);
    }
    for (const [type, count] of Object.entries(counts)) {
      trafficMeshes[type] = bake(kit.cars[type]).parts.map((p) => {
        const m = new THREE.InstancedMesh(p.geometry, p.material, count);
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        scene.add(m);
        return m;
      });
    }
    trafficCars.forEach((c) => spawnTraffic(c, true));
  }
  function drawTraffic(c) {
    dummy.position.set(c.x, c.y, c.z);
    if (c.fly) dummy.rotation.set(c.fly.rx, c.yawVis, c.fly.rz);
    else dummy.rotation.set(0, c.yawVis, 0);
    dummy.scale.setScalar(TRAFFIC_SCALE);
    dummy.updateMatrix();
    for (const m of trafficMeshes[c.type]) { m.setMatrixAt(c.slot, dummy.matrix); m.instanceMatrix.needsUpdate = true; }
  }

  // ---------- particles ----------
  class Particles {
    constructor(max) {
      this.max = max;
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 3);
      this.size = new Float32Array(max);
      this.vel = new Float32Array(max * 3);
      this.base = new Float32Array(max * 3);
      this.life = new Float32Array(max);
      this.maxLife = new Float32Array(max);
      this.size0 = new Float32Array(max);
      this.drag = new Float32Array(max);
      this.grav = new Float32Array(max);
      this.next = 0;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
      this.geo = g;
      this.mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { scale: { value: window.innerHeight / 2 } },
        vertexShader: `attribute vec3 pcolor; attribute float psize; uniform float scale; varying vec3 vColor;
          void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = psize * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec3 vColor;
          void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(vColor * a * 1.3, a); }`,
      });
      this.points = new THREE.Points(g, this.mat);
      this.points.frustumCulled = false;
      scene.add(this.points);
    }
    emit(x, y, z, vx, vy, vz, color, size, life, drag = 2, grav = 4) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
      this.base[i * 3] = color.r; this.base[i * 3 + 1] = color.g; this.base[i * 3 + 2] = color.b;
      this.life[i] = this.maxLife[i] = life;
      this.size0[i] = size;
      this.drag[i] = drag;
      this.grav[i] = grav;
    }
    burst(x, y, z, n, speed, color, size, life, grav = 4) {
      for (let k = 0; k < n; k++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * (0.35 + Math.random() * 0.65);
        this.emit(x, y, z, s * Math.cos(th) * sp, Math.abs(u) * sp * 0.8, s * Math.sin(th) * sp, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), 2.5, grav);
      }
    }
    update(dt) {
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) { this.size[i] = 0; continue; }
        this.life[i] -= dt;
        const k = Math.max(0, this.life[i] / this.maxLife[i]);
        const d = Math.exp(-this.drag[i] * dt);
        this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
        this.pos[i * 3] += this.vel[i * 3] * dt;
        this.pos[i * 3 + 1] = Math.max(0.05, this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt);
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
        this.col[i * 3] = this.base[i * 3] * k; this.col[i * 3 + 1] = this.base[i * 3 + 1] * k; this.col[i * 3 + 2] = this.base[i * 3 + 2] * k;
        this.size[i] = this.size0[i] * (0.4 + 0.6 * k);
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.pcolor.needsUpdate = true;
      this.geo.attributes.psize.needsUpdate = true;
    }
    clear() { this.life.fill(0); }
  }
  const fx = new Particles(4500);
  const C = {
    cyan: new THREE.Color(0, 0.9, 1), magenta: new THREE.Color(1, 0.15, 0.85), white: new THREE.Color(1, 1, 1),
    red: new THREE.Color(1, 0.15, 0.2), orange: new THREE.Color(1, 0.55, 0.1), gold: new THREE.Color(1, 0.8, 0.2),
    purple: new THREE.Color(0.7, 0.2, 1), green: new THREE.Color(0.3, 1, 0.4), smoke: new THREE.Color(0.32, 0.32, 0.34),
  };
  const skinA = new THREE.Color(), skinB = new THREE.Color();

  // expanding shockwave rings on the ground
  const ringGeo = new THREE.RingGeometry(0.88, 1, 72);
  const shockwaves = [];
  function shockwave(x, z, radius, color, dur = 0.6) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.12, z);
    scene.add(m);
    shockwaves.push({ m, t: 0, dur, radius });
  }
  function updateShockwaves(dt) {
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.t += dt;
      const k = s.t / s.dur;
      const r = 0.5 + s.radius * (1 - Math.pow(1 - Math.min(1, k), 3));
      s.m.scale.set(r, r, r);
      s.m.material.opacity = Math.max(0, 1 - k);
      if (k >= 1) { scene.remove(s.m); s.m.material.dispose(); shockwaves.splice(i, 1); }
    }
  }

  // light-wall trails behind the engine pods
  class Trail {
    constructor(n, height) {
      this.n = n;
      this.h = height;
      this.pts = new Float32Array(n * 3);
      this.pos = new Float32Array(n * 6);
      const alpha = new Float32Array(n * 2);
      const idx = [];
      for (let i = 0; i < n; i++) {
        alpha[i * 2] = alpha[i * 2 + 1] = 1 - i / (n - 1);
        if (i < n - 1) { const v = i * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
      g.setIndex(idx);
      this.geo = g;
      this.mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color() }, intensity: { value: 0 } },
        vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 color; uniform float intensity; varying float vA; void main(){ float a = vA * vA * intensity * 0.6; gl_FragColor = vec4(color * a, a); }',
      });
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    reset(p) {
      for (let i = 0; i < this.n; i++) { this.pts[i * 3] = p.x; this.pts[i * 3 + 1] = p.y; this.pts[i * 3 + 2] = p.z; }
      this.build();
    }
    push(p) {
      this.pts.copyWithin(3, 0, (this.n - 1) * 3);
      this.pts[0] = p.x; this.pts[1] = p.y; this.pts[2] = p.z;
      this.build();
    }
    build() {
      for (let i = 0; i < this.n; i++) {
        const x = this.pts[i * 3], y = this.pts[i * 3 + 1], z = this.pts[i * 3 + 2];
        this.pos[i * 6] = x; this.pos[i * 6 + 1] = y + this.h / 2; this.pos[i * 6 + 2] = z;
        this.pos[i * 6 + 3] = x; this.pos[i * 6 + 4] = Math.max(0.02, y - this.h / 2); this.pos[i * 6 + 5] = z;
      }
      this.geo.attributes.position.needsUpdate = true;
    }
  }
  const trails = [new Trail(46, 0.55), new Trail(46, 0.55)];

  // skid marks: dark rubber strips on the road while drifting, in a ring buffer of small quads
  const skids = (() => {
    const max = 900;
    const geo = new THREE.PlaneGeometry(0.32, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.45, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2 }), max);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    let next = 0;
    const last = {};
    return {
      add(side, x, z, yaw) {
        const p = last[side];
        last[side] = { x, z };
        if (!p) return;
        const dx = x - p.x, dz = z - p.z, len = Math.hypot(dx, dz);
        if (len < 0.05 || len > 3) return;
        dummy.position.set((x + p.x) / 2, 0.035, (z + p.z) / 2);
        dummy.rotation.set(0, Math.atan2(dx, dz), 0);
        dummy.scale.set(1, 1, len + 0.05);
        dummy.updateMatrix();
        mesh.setMatrixAt(next, dummy.matrix);
        next = (next + 1) % max;
        mesh.count = Math.min(max, mesh.count + 1);
        mesh.instanceMatrix.needsUpdate = true;
      },
      lift() { delete last[-0.8]; delete last[0.8]; },
      clear() { mesh.count = 0; next = 0; this.lift(); },
    };
  })();
  const trailAnchors = [new THREE.Vector3(0.85, 0.35, -2.1), new THREE.Vector3(-0.85, 0.35, -2.1)];

  // ---------- audio: synthesised effects and a synthwave soundtrack ----------
  const sfx = (() => {
    let ctx = null, master, sfxBus, musicBus, engOsc, engGain, engFilter, boostGain, noise, windGain, windFilter;
    let muted = localStorage.getItem(MUTE_KEY) === '1';
    let musicTimer = null, step = 0, nextTime = 0, intensity = 1;
    const BPM = 112, STEP = 60 / BPM / 4;
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

    function init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.5; musicBus.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      engOsc = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 50;
      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 380;
      engGain = ctx.createGain();
      engGain.gain.value = 0;
      engOsc.connect(engFilter).connect(engGain).connect(sfxBus);
      engOsc.start();
      const bsrc = ctx.createBufferSource();
      bsrc.buffer = noise;
      bsrc.loop = true;
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = 1100;
      bf.Q.value = 0.8;
      boostGain = ctx.createGain();
      boostGain.gain.value = 0;
      bsrc.connect(bf).connect(boostGain).connect(sfxBus);
      bsrc.start();
      const wsrc = ctx.createBufferSource();
      wsrc.buffer = noise;
      wsrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 400;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wsrc.connect(windFilter).connect(windGain).connect(sfxBus);
      wsrc.start();
      const rsrc = ctx.createBufferSource(); // soft rain hiss
      rsrc.buffer = noise;
      rsrc.loop = true;
      const rf = ctx.createBiquadFilter();
      rf.type = 'highpass';
      rf.frequency.value = 3500;
      const rgain = ctx.createGain();
      rgain.gain.value = 0.025;
      rsrc.connect(rf).connect(rgain).connect(sfxBus);
      rsrc.start();
    }
    function env(g, t, vol, dur) {
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    }
    function tone(f1, f2, dur, type = 'sine', vol = 0.25, delay = 0, bus = null, t0 = null) {
      if (!ctx) return;
      const t = (t0 ?? ctx.currentTime) + delay;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, t);
      if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      env(g, t, vol, dur);
      o.connect(g).connect(bus || sfxBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    function noiseHit(dur, type, freq, vol, bus = null, t0 = null, endFreq = null) {
      if (!ctx) return;
      const t = t0 ?? ctx.currentTime;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise;
      f.type = type;
      f.frequency.setValueAtTime(freq, t);
      if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
      env(g, t, vol, dur);
      s.connect(f).connect(g).connect(bus || sfxBus);
      s.start(t, Math.random() * 0.5);
      s.stop(t + dur + 0.05);
    }
    function synth(t, freq, dur, type, cutoff, vol) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff * 2.5, t);
      f.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
      env(g, t, vol, dur);
      o.connect(f).connect(g).connect(musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    function playStep(s, t) {
      const st = s % 16, ch = prog[Math.floor(s / 16) % 4];
      if (st % 4 === 0) tone(150, 42, 0.32, 'sine', 0.9, 0, musicBus, t);
      if (st === 4 || st === 12) { noiseHit(0.18, 'bandpass', 1800, 0.35, musicBus, t); tone(200, 120, 0.1, 'triangle', 0.2, 0, musicBus, t); }
      if (intensity >= 2 || st % 2 === 0) noiseHit(0.05, 'highpass', 7500, st % 4 === 2 ? 0.14 : 0.06, musicBus, t);
      if (st % 2 === 0) synth(t, mtof(ch[0] - 24 + (st % 8 === 6 ? 12 : 0)), STEP * 1.8, 'sawtooth', 520, 0.2);
      if (intensity >= 3) synth(t, mtof(ch[[0, 1, 2, 1][st % 4]] + 12 + (st >= 8 ? 12 : 0)), 0.14, 'square', 2200, 0.05);
      if (st === 0) ch.forEach((n) => synth(t, mtof(n), STEP * 15, 'sawtooth', 900, 0.03));
    }
    function schedule() {
      while (nextTime < ctx.currentTime + 0.12) {
        playStep(step, nextTime);
        nextTime += STEP;
        step = (step + 1) % 64;
      }
    }
    return {
      init,
      get muted() { return muted; },
      toggle() {
        muted = !muted;
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.05);
        return muted;
      },
      musicStart() {
        if (!ctx || musicTimer) return;
        step = 0;
        nextTime = ctx.currentTime + 0.06;
        musicTimer = setInterval(schedule, 25);
      },
      musicStop() { clearInterval(musicTimer); musicTimer = null; },
      setIntensity(v) { intensity = v; },
      engine(speed, on, boosting) {
        if (!ctx) return;
        const t = ctx.currentTime;
        engOsc.frequency.setTargetAtTime(45 + speed * 3.2, t, 0.08);
        engFilter.frequency.setTargetAtTime(300 + speed * 22, t, 0.08);
        engGain.gain.setTargetAtTime(on ? 0.045 : 0, t, 0.1);
        windGain.gain.setTargetAtTime(on ? Math.min(0.16, speed * speed * 0.00012) : 0, t, 0.15);
        windFilter.frequency.setTargetAtTime(300 + speed * 35, t, 0.15);
        boostGain.gain.setTargetAtTime(on && boosting ? 0.12 : 0, t, 0.06);
      },
      pickup(gold) { tone(gold ? 520 : 700, gold ? 1560 : 1400, 0.16, 'triangle', 0.22); if (gold) tone(780, 2100, 0.22, 'sine', 0.15, 0.08); },
      smash() { noiseHit(0.5, 'lowpass', 2400, 0.5, null, null, 80); tone(220, 50, 0.35, 'square', 0.15); },
      bigBoom() { noiseHit(1.4, 'lowpass', 3000, 0.8, null, null, 60); tone(120, 30, 1.2, 'sawtooth', 0.35); },
      hit() { noiseHit(0.6, 'lowpass', 1200, 0.6, null, null, 80); tone(300, 60, 0.5, 'sawtooth', 0.25); },
      thud(v) { noiseHit(0.25, 'lowpass', 700, Math.min(0.5, v * 0.03)); },
      spawn() { tone(160, 320, 0.25, 'square', 0.05); },
      pad() { noiseHit(0.5, 'bandpass', 600, 0.35, null, null, 4000); tone(300, 900, 0.35, 'sawtooth', 0.08); },
      drift() { tone(880, 1760, 0.12, 'square', 0.08); tone(1320, 2640, 0.15, 'square', 0.06, 0.07); },
      near() { tone(1200, 600, 0.12, 'triangle', 0.1); },
      power() { [0, 0.07, 0.14, 0.21].forEach((d, i) => tone(523 * Math.pow(1.26, i), 523 * Math.pow(1.26, i), 0.12, 'square', 0.1, d)); },
      wave() { tone(440, 880, 0.15, 'square', 0.12); tone(660, 1320, 0.2, 'square', 0.12, 0.12); },
      shot() { tone(900, 260, 0.12, 'square', 0.05); },
      alarm() { [0, 0.3, 0.6].forEach((d) => tone(330, 220, 0.25, 'sawtooth', 0.15, d)); },
      over() { noiseHit(1.2, 'lowpass', 3000, 0.7, null, null, 40); tone(400, 40, 1.2, 'sawtooth', 0.3); },
    };
  })();

  // ---------- the player's car ----------
  $('loading').remove();
  const car = new THREE.Group();
  car.rotation.order = 'YXZ';
  scene.add(car);
  // each garage car is a clone of its kit model; its wheel nodes spin with the speed and the front pair steers
  const rides = {};
  const RIDE_SCALE = 1.75;
  function ride(name) {
    if (!rides[name]) {
      const s = SKINS.find((k) => k.ride === name) || {};
      const k = s.scale || RIDE_SCALE, b = bake(kit.cars[name]);
      const inner = kit.cars[name].clone(true);
      inner.position.set(-b.offset.x, 0, -b.offset.z);
      inner.rotation.set(0, 0, 0);
      inner.scale.setScalar(1);
      const m = new THREE.Group();
      m.add(inner);
      m.rotation.y = s.yaw || 0;
      m.scale.setScalar(k);
      m.userData.hover = !!s.hover;
      m.userData.wheelR = (s.wheelR || 0.3) * k; // wheel radius in the model's units (Kenney cars: 0.3)
      m.userData.wheels = [];
      m.traverse((o) => {
        if (!/^wheel/.test(o.name)) return;
        o.rotation.order = 'YXZ';
        o.userData.front = /front/.test(o.name);
        m.userData.wheels.push(o);
      });
      car.add(m);
      rides[name] = m;
    }
    return rides[name];
  }
  let roll = 0;
  function spinWheels(speed, steer, dt) {
    roll += (speed / 0.5) * dt;
    const t = performance.now() / 1000;
    for (const m of Object.values(rides)) {
      if (!m.visible) continue;
      if (m.userData.hover) m.position.y = 0.55 + Math.sin(t * 3.2) * 0.08; // the jet floats
      for (const w of m.userData.wheels) { w.rotation.x = roll * 0.5 / m.userData.wheelR; w.rotation.y = w.userData.front ? steer * 0.45 : 0; }
    }
  }
  [G.cars, G.pickups, G.drone, G.hunter, G.hunter2, G.titan, G.ships, G.quadshell, G.props, G.rail].forEach((g) => g.scene.traverse((o) => { if (o.isMesh) o.castShadow = true; }));
  const underLight = new THREE.PointLight(0x00e5ff, 10, 7, 2); // neon underglow
  underLight.position.set(0, 0.25, 0);
  car.add(underLight);

  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.45)'); // soft contact shadow; the sun casts the real one
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  scene.add(blob);

  function applySkin(i) {
    const s = SKINS[i], c = paintOf(s);
    skinA.setRGB(...c.a);
    skinB.setRGB(...c.b);
    for (const [n, m] of Object.entries(rides)) m.visible = n === s.ride;
    ride(s.ride).visible = true;
    underLight.color.copy(skinA);
    trails.forEach((t) => t.mat.uniforms.color.value.copy(skinA));
  }

  const skinCss = (s) => `rgb(${s.a.map((v) => Math.round(v * 255)).join(',')})`;
  function renderSkinPicker() {
    const s = SKINS[S.skin], have = owns(s);
    $('skin-name').textContent = (have ? '' : '🔒 ') + s.name;
    $('skin-name').style.color = skinCss(s);
    $('skin-lock').textContent = have ? (S.skin === SKINS.findIndex((k) => k.ride === save.car) ? 'SELECTED' : '') : '';
    const buy = $('buy');
    buy.style.display = have ? 'none' : '';
    buy.classList.toggle('no', save.coins < s.price);
    buy.innerHTML = save.coins >= s.price ? `BUY · ${fmt(s.price)} <span class="coin"></span>` : `${fmt(s.price)} <span class="coin"></span> · need ${fmt(s.price - save.coins)} more`;
    $('carstats').innerHTML = statBars(s);
    applySkin(S.skin);
  }
  function selectSkin(i) {
    S.skin = i;
    if (owns(SKINS[i])) { save.car = SKINS[i].ride; saveGame(); }
    renderSkinPicker();
  }
  function changeSkin(d) { selectSkin((S.skin + d + SKINS.length) % SKINS.length); }
  function buySkin(i) {
    const s = SKINS[i];
    if (owns(s) || save.coins < s.price) return false;
    save.coins -= s.price;
    save.owned.push(s.ride);
    selectSkin(i);
    sfx.init();
    sfx.wave();
    for (const a of checkAchievements()) toast(`🏆 <b>${a.name}</b> · +${a.coins} <span class="coin"></span>`);
    renderMenu();
    return true;
  }
  $('skin-prev').addEventListener('click', () => changeSkin(-1));
  $('skin-next').addEventListener('click', () => changeSkin(1));
  $('buy').addEventListener('click', () => buySkin(S.skin));
  if (!owns(SKINS[S.skin])) S.skin = 0;
  renderSkinPicker();

  const exhaustPoints = [new THREE.Vector3(0.45, 0.45, -2.3), new THREE.Vector3(-0.45, 0.45, -2.3)];
  const tmpV = new THREE.Vector3();

  // ---------- energy cells: Kenney jewels, and rarer gold coins worth more ----------
  // a pickup model scaled to `size` and centred on its group's origin, so it spins around its middle
  function pickupModel(name, size, bundle = 'pickups') {
    const src = kit[bundle][name];
    const s = bake(src).size;
    const k = size / Math.max(s.x, s.y, s.z);
    const m = src.clone(true);
    m.scale.setScalar(k);
    m.rotation.set(0, 0, 0);
    const b = bake(src);
    m.position.set(-b.offset.x * k, -(b.box.min.y + s.y / 2) * k, -b.offset.z * k);
    const g = new THREE.Group();
    g.add(m);
    return g;
  }
  const haloGeo = new THREE.RingGeometry(0.9, 1.15, 32);
  const haloMat = new THREE.MeshBasicMaterial({ color: glow(0, 1.2, 1.5), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
  const goldHaloMat = new THREE.MeshBasicMaterial({ color: glow(1.5, 1, 0.1), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
  const cells = [];

  function placeCell(cell, minD = 12, maxD = 70) {
    cell.gold = Math.random() < 0.08;
    cell.jewel.visible = !cell.gold;
    cell.coin.visible = cell.gold;
    cell.halo.material = cell.gold ? goldHaloMat : haloMat;
    [cell.x, cell.z] = freePoint(minD, maxD, 2.5);
    cell.spawn = 0;
  }

  for (let i = 0; i < 14; i++) {
    const jewel = pickupModel('jewel', 1.7), coin = pickupModel('coin-gold', 1.9);
    const mesh = new THREE.Group();
    mesh.add(jewel, coin);
    const cell = { mesh, jewel, coin, halo: new THREE.Mesh(haloGeo, haloMat), phase: Math.random() * 6 };
    cell.halo.rotation.x = -Math.PI / 2;
    scene.add(cell.mesh, cell.halo);
    cells.push(cell);
    placeCell(cell, 8, 45);
  }

  // ---------- power-ups ----------
  const POWERS = {
    shock: { label: 'SHOCKWAVE', color: new THREE.Color(1, 0.8, 0.15), css: '#ffd84f', model: 'bomb' },
    magnet: { label: 'MAGNET', color: new THREE.Color(0.3, 1, 0.4), css: '#6bff7e' },
    over: { label: 'OVERDRIVE', color: new THREE.Color(1, 0.15, 0.8), css: '#ff4fd8', model: 'star' },
    shield: { label: '+1 SHIELD', color: new THREE.Color(0.1, 0.85, 1), css: '#4fe8ff', model: 'Prop_HealthPack', bundle: 'props' },
  };
  const powerGeo = new THREE.TorusKnotGeometry(0.75, 0.24, 80, 10);
  const powerBeamGeo = new THREE.CylinderGeometry(0.6, 0.6, 120, 16, 1, true);
  powerBeamGeo.translate(0, 60, 0);
  let powerUp = null;

  function spawnPower() {
    const kinds = ['shock', 'magnet', 'over'];
    if (S.shields < S.maxShields) kinds.push('shield', 'shield');
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const p = POWERS[kind];
    const [x, z] = freePoint(25, 60, 3);
    const g = new THREE.Group();
    g.add(p.model ? pickupModel(p.model, 2.6, p.bundle)
      : new THREE.Mesh(powerGeo, new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.7, metalness: 0.4, roughness: 0.3 })));
    const beam = new THREE.Mesh(powerBeamGeo, beamMaterial(p.color, 120, 0.45));
    beam.position.y = -1.6;
    g.add(beam);
    g.position.set(x, 1.6, z);
    scene.add(g);
    powerUp = { g, kind, x, z, life: 18 };
    shockwave(x, z, 6, p.color, 0.8);
  }
  function removePower() {
    if (!powerUp) return;
    scene.remove(powerUp.g);
    powerUp = null;
  }

  // ---------- enemies: Quaternius EyeDrone, Striker and Dispatcher ships, and the Trilobite walker as the titan ----------
  // srcs: [model, scale]; anim: looping clip; near: clip when close to the car; ground: walks instead of flying
  const DRONE_KINDS = {
    drone: { srcs: [[kit.drone.Enemy_EyeDrone, 2.3]], clips: G.drone.animations, anim: 'Idle', near: 'Attack', r: 1.2, y: 1.9, fx: C.red, warn: glow(3, 0.2, 0.3), css: '#ff4060' },
    hunter: { srcs: [[kit.hunter.Striker, 0.44], [kit.hunter2.Dispatcher, 0.37], [kit.ships.Spitfire, 0.56], [kit.ships.Executioner, 0.46],
      [kit.ships.Insurgent, 0.38], [kit.ships.Zenith, 0.35], [kit.ships.Omen, 0.33]], clips: [], r: 1.4, y: 1.6, fx: C.orange, warn: glow(3, 1.2, 0.1), css: '#ff9a2a' },
    walker: { srcs: [[kit.quadshell.Enemy_QuadShell, 2.6]], clips: G.quadshell.animations, anim: 'Run', near: 'Attack', r: 2.2, y: 0, ground: true, fx: C.green, warn: glow(0.4, 3, 0.6), css: '#6bff7e' },
    mother: { srcs: [[kit.ships.Imperial, 0.55]], clips: [], r: 4, y: 3.4, boss: 'MOTHERSHIP', fx: C.red, warn: glow(3, 0.3, 0.3), css: '#ff4040' },
    overlord: { srcs: [[kit.ships.Imperial, 0.95]], clips: [], r: 6.5, y: 5, boss: 'OVERLORD', hpMul: 2.5, fx: C.purple, warn: glow(3, 0.3, 3), css: '#ff40ff' },
    titan: { srcs: [[kit.titan.Enemy_Trilobite, 3.2]], clips: G.titan.animations, anim: 'Walk', near: 'Run', r: 3.6, y: 0, ground: true, boss: 'TITAN', fx: C.purple, warn: glow(2, 0.3, 3), css: '#b04dff' },
  };
  const warnGeo = new THREE.RingGeometry(1.3, 1.8, 36);
  const drones = [];
  const warnings = [];

  function spawnWarning(kind) {
    const boss = !!DRONE_KINDS[kind].boss;
    const [x, z] = freePoint(boss ? 30 : 32, boss ? 55 : 70, boss ? 5 : 2.5);
    const ring = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: DRONE_KINDS[kind].warn, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.08, z);
    scene.add(ring);
    warnings.push({ ring, x, z, t: boss ? 2 : 1.1, kind });
  }

  function playAnim(d, name, fade = 0.3) {
    if (!d.actions || !d.actions[name] || d.anim === name) return;
    d.actions[name].reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (d.anim && d.actions[d.anim]) d.actions[d.anim].fadeOut(fade);
    d.anim = name;
  }

  function spawnDrone(w) {
    const K = DRONE_KINDS[w.kind];
    const [src, scale] = K.srcs[Math.floor(Math.random() * K.srcs.length)];
    const g = cloneSkinned(src); // keeps skinned meshes tied to their own skeleton
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(scale);
    g.position.set(w.x, K.y, w.z);
    scene.add(g);
    const titan = !!K.boss; // a boss: titan or mothership
    let speed = 8.5 + S.level * 0.85;
    if (w.kind === 'hunter') speed *= 1.35;
    if (w.kind === 'walker') speed *= 0.75;
    if (titan) speed = 6.5 + S.level * 0.25;
    const hp = titan ? Math.round((4 + Math.floor(S.level / 5)) * (K.hpMul || 1)) : 1;
    const d = { g, x: w.x, z: w.z, vx: 0, vz: 0, speed, kind: w.kind, titan, scale, mixer: null, actions: null, anim: null,
      hp, maxHp: hp, hitCd: 0, near: false, pulse: 0, yaw: 0, r: K.r, y: K.ground ? (titan ? 3 : 1.5) : K.y, mineT: rand(2, 4), fireT: 2, phase: Math.random() * 6, side: Math.random() < 0.5 ? -1 : 1 };
    if (K.clips.length) {
      d.mixer = new THREE.AnimationMixer(g);
      d.actions = {};
      for (const clip of K.clips) d.actions[clip.name] = d.mixer.clipAction(clip);
      playAnim(d, K.anim, 0);
      d.mixer.update(Math.random() * 2); // out of step with the others
    }
    drones.push(d);
    fx.burst(w.x, 1.5, w.z, titan ? 120 : 30, titan ? 20 : 12, K.fx, titan ? 1.4 : 0.8, 0.6);
    if (titan) {
      shockwave(w.x, w.z, 18, C.purple, 0.9);
      S.shake = Math.max(S.shake, 0.6);
      $('boss-name').textContent = '⚠ ' + K.boss;
      updateBossBar();
    }
    sfx.spawn();
  }

  function updateBossBar() {
    const t = drones.find((d) => d.titan);
    $('boss').style.display = t ? 'block' : 'none';
    if (t) $('boss-fill').style.width = (t.hp / t.maxHp) * 100 + '%';
  }

  function removeDrone(d) {
    const i = drones.indexOf(d);
    if (i >= 0) drones.splice(i, 1);
    scene.remove(d.g);
    if (d.titan) updateBossBar();
  }

  // ---------- a clone of a kit model in a wrapper group, its footprint centred on the wrapper's origin ----------
  // (the Kenney space models sit off-centre in their files; yaw turns the model's front to the wrapper's +Z)
  function wrapped(root, scale, yaw = 0) {
    const b = bake(root);
    const m = cloneSkinned(root);
    m.rotation.set(0, 0, 0);
    m.scale.setScalar(1);
    m.position.set(-b.offset.x, 0, -b.offset.z);
    const inner = new THREE.Group();
    inner.rotation.y = yaw;
    inner.add(m);
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    g.add(inner);
    g.userData.model = m;
    return g;
  }

  // ---------- jump ramps on the traffic-free cross through the plaza (road line 5) ----------
  // the Kenney road-slant tile rises towards its +X; each ramp: centre, unit "uphill" direction, length, width, height
  const ramps = [];
  {
    const L = 11, W = 8, H = 2.6, slant = kit.props['road-slant'];
    for (const m of [0, 1, 2, 3, 6, 7, 8, 9]) {
      const along = roadC(m) + PITCH / 2, out = Math.sign(along); // uphill away from the plaza
      for (const [x, z, ux, uz] of [[along, 0, out, 0], [0, along, 0, out]]) {
        if (Math.random() < 0.25) continue;
        place(slant, x, 0, z, Math.atan2(-uz, ux), L, H / 0.27, W);
        ramps.push({ x, z, ux, uz, L, W, H });
      }
    }
  }
  // height of the ramp surface under (x, z), or 0; r: the ramp itself when on one
  function rampAt(x, z) {
    for (const r of ramps) {
      const dx = x - r.x, dz = z - r.z, a = dx * r.ux + dz * r.uz, c = -dx * r.uz + dz * r.ux;
      if (Math.abs(a) <= r.L / 2 && Math.abs(c) <= r.W / 2) return { h: r.H * (a + r.L / 2) / r.L, r, a, c };
    }
    return null;
  }

  // ---------- suburbs: houses with gardens, fences and power poles on the outer ring of blocks ----------
  {
    const HOUSES = 'abcdefghijklmnopqrstu'.split('').map((c) => kit.suburb['building-type-' + c]);
    const fence = kit.suburb['fence-1x4'], pole = kit.props['electricity-pole'];
    for (const b of blocks) {
      if (!b.suburb || !b.solid) continue; // ring blocks that are parks stay parks
      const e = 1.6, x0 = b.x0 + e, x1 = b.x1 - e, z0 = b.z0 + e, z1 = b.z1 - e, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, gap = 1.2;
      // houses face the street on the outside of the city when they can, so the ring reads as one neighbourhood
      const outX = b.i === 0 ? -1 : b.i === N - 1 ? 1 : 0, outZ = b.j === 0 ? -1 : b.j === N - 1 ? 1 : 0;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bx0 = sx < 0 ? x0 : mx + gap, bx1 = sx < 0 ? mx - gap : x1, bz0 = sz < 0 ? z0 : mz + gap, bz1 = sz < 0 ? mz - gap : z1;
        let fx = 0, fz = 0;
        if (outX === sx) fx = sx; else if (outZ === sz) fz = sz; else if (Math.random() < 0.5) fx = sx; else fz = sz;
        building(pick(HOUSES), bx0 + 1, bx1 - 1, bz0 + 1, bz1 - 1, fx, fz, 11);
      }
      // a fence down the middle of the block and a tree in the back gardens
      place(fence, b.cx, 0, b.cz, Math.random() < 0.5 ? 0 : Math.PI / 2, 9);
      place(C_['tree-large'], b.cx + rand(-3, 3), 0, b.cz + rand(-3, 3), rand(0, 6), rand(10, 13));
      // power poles along the pavement, cross-arm along the street
      for (const [x, z, rot] of [[b.x0 + 7, b.z0 + 0.8, 0], [b.x1 - 7, b.z1 - 0.8, 0], [b.x0 + 0.8, b.z1 - 7, Math.PI / 2], [b.x1 - 0.8, b.z0 + 7, Math.PI / 2]]) {
        if (Math.random() < 0.5) place(pole, x, 0, z, rot, 12);
      }
    }
  }

  // ---------- monorail: a loop of track on pillars above the streets, with a train going round ----------
  const RAIL_A = -roadC(2) - (ROAD / 2 - 1), RAIL_H = 13, RAIL_K = 8; // half-size of the square loop, track height, model scale
  const train = [];
  {
    const R = kit.rail;
    const track = R.monorail_trackStraight, support = R.monorail_trackSupport;
    const len = 1 * RAIL_K;
    const nearCrossing = (v) => { const u = ((v + GRID / 2) % PITCH + PITCH) % PITCH; return u < ROAD / 2 + 2 || u > PITCH - ROAD / 2 - 2; };
    for (const side of [0, 1, 2, 3]) {
      for (let s = -RAIL_A; s < RAIL_A; s += len) {
        const v = s + len / 2;
        // sides: z = -A (along +x), x = +A (along +z), z = +A (along -x), x = -A (along -z)
        const x = side === 0 ? v : side === 1 ? RAIL_A : side === 2 ? -v : -RAIL_A;
        const z = side === 0 ? -RAIL_A : side === 1 ? v : side === 2 ? RAIL_A : -v;
        const rot = side % 2 === 0 ? Math.PI / 2 : 0; // the track piece runs along its Z
        place(track, x, RAIL_H, z, rot, RAIL_K, RAIL_K, RAIL_K * 1.02);
        if (Math.round(s / len) % 3 === 0 && !nearCrossing(side % 2 === 0 ? x : z)) {
          place(support, x, 0, z, rot, RAIL_K * 1.3, RAIL_H / 0.5, RAIL_K * 1.3);
          const ci = clamp(Math.floor((x + GRID / 2) / PITCH), 0, N - 1), cj = clamp(Math.floor((z + GRID / 2) / PITCH), 0, N - 1);
          blocks[ci * N + cj].obst.push({ x, z, r: 1.1 }); // pillars stand on the pavement edge of the road: solid
        }
      }
    }
    const cars = [R.monorail_trainFront, R.monorail_trainPassenger, R.monorail_trainPassenger, R.monorail_trainEnd];
    cars.forEach((root, i) => {
      const g = wrapped(root, RAIL_K, Math.PI); // the train's front is its -Z
      scene.add(g);
      train.push({ g, gap: i * RAIL_K * 1.04 });
    });
  }
  let trainS = 0;
  function updateTrain(dt) {
    const side = 2 * RAIL_A, per = 4 * side;
    trainS = (trainS + dt * 15) % per;
    for (const c of train) {
      const s = ((trainS - c.gap) % per + per) % per, k = Math.floor(s / side), v = s - k * side - RAIL_A;
      const x = k === 0 ? v : k === 1 ? RAIL_A : k === 2 ? -v : -RAIL_A;
      const z = k === 0 ? -RAIL_A : k === 1 ? v : k === 2 ? RAIL_A : -v;
      const dx = k === 0 ? 1 : k === 2 ? -1 : 0, dz = k === 1 ? 1 : k === 3 ? -1 : 0;
      c.g.position.set(x, RAIL_H + 0.13 * RAIL_K, z);
      c.g.rotation.y = angleLerp(c.g.rotation.y, faceTo(dx, dz), Math.min(1, dt * 4));
    }
  }

  // ---------- things that fly: crash debris and knocked-over street props ----------
  const flyers = [];
  function launch(g, x, y, z, vx, vy, vz, life, onDone) {
    g.position.set(x, y, z);
    g.visible = true;
    if (!g.parent) scene.add(g);
    flyers.push({ g, vx, vy, vz, sx: rand(-8, 8), sy: rand(-6, 6), sz: rand(-8, 8), t: life, life, onDone });
  }
  function updateFlyers(dt) {
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i], g = f.g;
      f.t -= dt;
      f.vy -= 28 * dt;
      g.position.x += f.vx * dt; g.position.y += f.vy * dt; g.position.z += f.vz * dt;
      g.rotation.x += f.sx * dt; g.rotation.y += f.sy * dt; g.rotation.z += f.sz * dt;
      if (g.position.y < 0.15) {
        g.position.y = 0.15;
        f.vy = Math.abs(f.vy) * 0.35;
        f.vx *= 0.7; f.vz *= 0.7; f.sx *= 0.6; f.sy *= 0.6; f.sz *= 0.6;
      }
      if (f.t < 0.5) g.scale.setScalar(g.userData.s * Math.max(0.01, f.t / 0.5)); // shrink away at the end
      if (f.t <= 0) {
        flyers.splice(i, 1);
        g.scale.setScalar(g.userData.s);
        if (f.onDone) f.onDone(); else g.visible = false;
      }
    }
  }
  // debris pool: tyres, bumpers, doors, spoilers and panels, reused in turn
  const debris = [];
  {
    const names = ['debris-tire', 'debris-bumper', 'debris-door', 'debris-spoiler-a', 'debris-plate-a'];
    for (let i = 0; i < 40; i++) {
      const g = wrapped(kit.props[names[i % names.length]], TRAFFIC_SCALE);
      g.userData.s = TRAFFIC_SCALE;
      g.visible = false;
      scene.add(g);
      debris.push(g);
    }
  }
  let debrisNext = 0;
  function crashDebris(x, z, vx, vz, n = 5) {
    for (let k = 0; k < n; k++) {
      const g = debris[debrisNext];
      debrisNext = (debrisNext + 1) % debris.length;
      if (flyers.some((f) => f.g === g)) continue;
      launch(g, x + rand(-1, 1), rand(0.8, 1.6), z + rand(-1, 1), vx * 0.5 + rand(-9, 9), rand(6, 14), vz * 0.5 + rand(-9, 9), rand(2.5, 3.5));
    }
  }
  // street props: barrels, crates, boxes and cones near the kerbs; knock them flying for a few points
  const PROP_KINDS = [['barrel', 3.6, 0.95], ['crate', 3.6, 0.95], ['crate-strong', 3, 1], ['box', 2.5, 0.95], ['cone', 2.6, 0.7]];
  const props = [];
  function placeProp(p, minD, maxD) {
    for (let tries = 0; tries < 30; tries++) {
      // a point on a road, 7 m to one side of its centre line (clear of the traffic lanes)
      const k = Math.floor(rand(0, N + 1)), along = rand(-HALF + 12, HALF - 12), side = Math.random() < 0.5 ? -7 : 7;
      const alongX = Math.random() < 0.5;
      const x = alongX ? along : roadC(k) + side, z = alongX ? roadC(k) + side : along;
      const d = Math.hypot(x - P.x, z - P.z);
      if (d < minD || d > maxD || solidAt(x, z, 1.2) || rampAt(x, z)) continue;
      const u = ((along + GRID / 2) % PITCH + PITCH) % PITCH;
      if (u < ROAD / 2 + 1 || u > PITCH - ROAD / 2 - 1) continue; // not on a crossing
      p.x = x; p.z = z;
      p.g.position.set(x, 0, z);
      p.g.rotation.set(0, rand(0, 6.28), 0);
      p.g.visible = true;
      p.down = false;
      return;
    }
    p.g.visible = false;
    p.down = true;
  }
  for (let i = 0; i < 34; i++) {
    const [name, s, r] = PROP_KINDS[i % PROP_KINDS.length];
    const g = wrapped(kit.props[name], s);
    g.userData.s = s;
    scene.add(g);
    const p = { g, r, x: 0, z: 0, down: false };
    props.push(p);
    placeProp(p, 15, 110);
  }
  function updateProps() {
    for (const p of props) {
      if (p.down) {
        if (!flyers.some((f) => f.g === p.g)) placeProp(p, 70, 120);
        continue;
      }
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d > 130) { placeProp(p, 60, 120); continue; }
      if (S.state !== 'play' || d > CAR_R + p.r || P.y > 2) continue;
      // knocked flying in the car's direction
      p.down = true;
      const sp = Math.hypot(P.vx, P.vz);
      launch(p.g, p.x, 0.3, p.z, P.vx * 0.9 + rand(-3, 3), 5 + sp * 0.25, P.vz * 0.9 + rand(-3, 3), 2.2);
      P.vx *= 0.96; P.vz *= 0.96;
      const pts = 5 * S.mult;
      addScore(pts);
      popup('+' + pts, p.x, 2.2, p.z, '#ffe8a0', 16);
      fx.burst(p.x, 0.8, p.z, 14, 8, C.gold, 0.5, 0.4);
      sfx.thud(Math.min(14, 6 + sp * 0.2));
    }
  }

  // ---------- enemy fire: glowing orbs from turrets and the mothership ----------
  const orbGeo = new THREE.SphereGeometry(0.45, 14, 10);
  const orbMat = new THREE.MeshBasicMaterial({ color: glow(3, 0.5, 0.25) });
  const orbs = [];
  function fireOrb(x, y, z, tx, tz, speed = 32) {
    const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
    const m = new THREE.Mesh(orbGeo, orbMat);
    m.position.set(x, y, z);
    scene.add(m);
    orbs.push({ m, vx: dx / d * speed, vz: dz / d * speed, vy: (1.0 - y) / (d / speed), t: 3.2 });
    sfx.shot();
  }
  function updateOrbs(dt) {
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i], m = o.m;
      o.t -= dt;
      m.position.x += o.vx * dt; m.position.z += o.vz * dt;
      m.position.y = Math.max(0.6, m.position.y + o.vy * dt);
      if (Math.random() < 0.6) fx.emit(m.position.x, m.position.y, m.position.z, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), C.orange, 0.7, 0.25, 2, 0);
      let gone = o.t <= 0 || solidAt(m.position.x, m.position.z, 0, false);
      const dx = P.x - m.position.x, dz = P.z - m.position.z;
      if (!gone && S.state === 'play' && Math.hypot(dx, dz) < CAR_R + 0.5 && Math.abs(m.position.y - (P.y + 0.8)) < 1.6) {
        gone = true;
        const powered = S.boosting || S.boostGrace > 0 || S.padBoost > 0;
        if (powered || S.invuln > 0) popup('BLOCKED', P.x, 2.6, P.z, '#9ff');
        else if (damagePlayer(-o.vx / 32, -o.vz / 32)) { /* game over */ }
      }
      if (gone) {
        fx.burst(m.position.x, m.position.y, m.position.z, 18, 9, C.orange, 0.6, 0.4);
        scene.remove(m);
        orbs.splice(i, 1);
      }
    }
  }

  // ---------- turrets: dug in on the road side from wave 3; ram them while boosting ----------
  const turrets = [];
  function spawnTurret() {
    for (let tries = 0; tries < 40; tries++) {
      const k = Math.floor(rand(0, N + 1)), alongX = Math.random() < 0.5, side = Math.random() < 0.5 ? -7.2 : 7.2;
      const along = P[alongX ? 'x' : 'z'] + rand(-90, 90);
      const x = alongX ? along : roadC(k) + side, z = alongX ? roadC(k) + side : along;
      const d = Math.hypot(x - P.x, z - P.z);
      if (d < 40 || d > 95 || Math.abs(x) > HALF - 10 || Math.abs(z) > HALF - 10 || solidAt(x, z, 1.5) || rampAt(x, z)) continue;
      if (turrets.some((t) => Math.hypot(t.x - x, t.z - z) < 30)) continue;
      const g = wrapped(kit.props[Math.random() < 0.5 ? 'turret_double' : 'turret_single'], 3.4, Math.PI); // barrels point to the model's -Z
      g.position.set(x, 0, z);
      scene.add(g);
      turrets.push({ g, x, z, cd: rand(1.5, 3), yaw: 0 });
      shockwave(x, z, 8, C.orange, 0.7);
      fx.burst(x, 1, z, 40, 12, C.orange, 0.8, 0.6);
      return;
    }
  }
  function removeTurret(t) {
    turrets.splice(turrets.indexOf(t), 1);
    scene.remove(t.g);
  }
  function updateTurrets(dt) {
    const powered = S.boosting || S.boostGrace > 0 || S.padBoost > 0;
    for (const t of turrets.slice()) {
      const dx = P.x - t.x, dz = P.z - t.z, d = Math.hypot(dx, dz);
      if (d > 170) { removeTurret(t); continue; }
      t.yaw = angleLerp(t.yaw, faceTo(dx, dz), Math.min(1, dt * 3));
      t.g.rotation.y = t.yaw;
      t.cd -= dt;
      if (t.cd <= 0 && d < 75) {
        t.cd = Math.max(1.4, 2.8 - S.level * 0.08);
        const lead = d / 32;
        fireOrb(t.x + Math.sin(t.yaw) * 1.8, 2.2, t.z + Math.cos(t.yaw) * 1.8, P.x + P.vx * lead * 0.6, P.z + P.vz * lead * 0.6);
      }
      if (d < CAR_R + 1.4 && P.y < 2) {
        if (powered) {
          const pts = 60 * S.mult;
          addScore(pts);
          chainAdd();
          S.kills++;
          S.turretKills++;
          popup('TURRET DOWN +' + pts, t.x, 3, t.z, '#ffb14f', 24);
          fx.burst(t.x, 1.5, t.z, 80, 20, C.orange, 1, 0.8);
          shockwave(t.x, t.z, 10, C.orange, 0.5);
          crashDebris(t.x, t.z, P.vx, P.vz, 3);
          S.shake = Math.max(S.shake, 0.7);
          S.hitStop = 0.06;
          sfx.smash();
          removeTurret(t);
        } else {
          // solid: bounce off it
          const nx = -dx / d, nz = -dz / d, vn = P.vx * -nx + P.vz * -nz;
          P.x = t.x - nx * (CAR_R + 1.4); P.z = t.z - nz * (CAR_R + 1.4);
          if (vn < 0) { P.vx += nx * vn * 1.5; P.vz += nz * vn * 1.5; }
        }
      }
    }
  }

  // ---------- mines: laid by the QuadShell walkers; boosting sets them off safely ----------
  const mines = [];
  function dropMine(x, z) {
    const g = wrapped(kit.props.Prop_Mine, 1.5);
    g.position.set(x, 0, z);
    scene.add(g);
    mines.push({ g, x, z, arm: 0.9, t: 24 });
  }
  function updateMines(dt, t) {
    const powered = S.boosting || S.boostGrace > 0 || S.padBoost > 0;
    for (const m of mines.slice()) {
      m.arm -= dt;
      m.t -= dt;
      m.g.visible = m.t > 3 || Math.floor(m.t * 6) % 2 === 0;
      let boom = m.t <= 0;
      if (!boom && m.arm <= 0 && S.state === 'play' && P.y < 1.5 && Math.hypot(P.x - m.x, P.z - m.z) < CAR_R + 0.9) {
        boom = true;
        if (powered || S.invuln > 0) { const pts = 10 * S.mult; addScore(pts); popup('MINE CLEARED +' + pts, m.x, 2.4, m.z, '#ffd84f'); }
        else damagePlayer((P.x - m.x) / 2, (P.z - m.z) / 2);
      }
      if (boom) {
        fx.burst(m.x, 0.8, m.z, 60, 16, C.orange, 1, 0.6);
        shockwave(m.x, m.z, 7, C.orange, 0.5);
        sfx.thud(18);
        scene.remove(m.g);
        mines.splice(mines.indexOf(m), 1);
      }
    }
  }

  // ---------- key mission: three key cards per wave, far apart; get all three for a bonus ----------
  const keys3 = [];
  const keyBeamGeo = new THREE.CylinderGeometry(0.5, 0.5, 70, 12, 1, true);
  keyBeamGeo.translate(0, 35, 0);
  function clearKeys() { keys3.splice(0).forEach((k) => scene.remove(k.g)); }
  function spawnKeys() {
    clearKeys();
    for (let n = 0; n < 3; n++) {
      const [x, z] = freePoint(60, 140, 3);
      const g = new THREE.Group();
      g.add(pickupModel('Prop_KeyCard', 2.4, 'props'));
      const beam = new THREE.Mesh(keyBeamGeo, beamMaterial(new THREE.Color(1, 0.85, 0.2), 70, 0.4));
      beam.position.y = -1.5;
      g.add(beam);
      g.position.set(x, 1.5, z);
      scene.add(g);
      keys3.push({ g, x, z });
    }
    S.keysGot = 0;
  }
  function updateKeys(dt, t) {
    for (const k of keys3.slice()) {
      k.g.children[0].rotation.y += dt * 2.2;
      k.g.position.y = 1.5 + Math.sin(t * 2.5 + k.x) * 0.25;
      if (S.state !== 'play' || Math.hypot(k.x - P.x, k.z - P.z) > 3) continue;
      scene.remove(k.g);
      keys3.splice(keys3.indexOf(k), 1);
      S.keysGot++;
      S.keysTotal++;
      sfx.pickup(true);
      fx.burst(k.x, 1.5, k.z, 50, 12, C.gold, 0.8, 0.6);
      if (S.keysGot >= 3) {
        const pts = 300 * S.mult;
        addScore(pts);
        chainAdd();
        S.boost = BOOST_MAX;
        announce('KEYS COLLECTED +' + pts, '#ffd84f');
        sfx.wave();
      } else {
        const pts = 25 * S.mult;
        addScore(pts);
        popup('KEY ' + S.keysGot + '/3 +' + pts, k.x, 2.8, k.z, '#ffd84f', 22);
      }
    }
  }

  flushBatches(); // ramps, suburbs and monorail track

  // ---------- input ----------
  const keys = new Set();
  const touch = { sx: 0, sy: 0, active: false, id: null, ox: 0, oy: 0, boost: false };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    if (e.code === 'KeyM') toggleMute();
    if (S.state === 'menu' && !e.repeat) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') changeSkin(-1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') changeSkin(1);
    }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      if (S.state === 'menu') startGame();
      else if (S.state === 'over' && S.overTimer <= 0) (S.retry || startGame)();
    }
    if (e.code === 'Escape' && S.state === 'over' && S.overTimer <= 0) showMenu();
    if (e.code === 'Escape' && !$('panel').classList.contains('hidden')) closePanel();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); touch.boost = false; });

  const stickBase = $('stick-base'), stickKnob = $('stick-knob'), boostBtn = $('boost-btn');
  const touchLayer = $('touch');
  touchLayer.addEventListener('pointerdown', (e) => {
    if (e.target === boostBtn || touch.active) return;
    touch.active = true; touch.id = e.pointerId; touch.ox = e.clientX; touch.oy = e.clientY;
    stickBase.style.display = 'block';
    stickBase.style.left = e.clientX + 'px';
    stickBase.style.top = e.clientY + 'px';
    stickKnob.style.transform = 'translate(-50%, -50%)';
  });
  touchLayer.addEventListener('pointermove', (e) => {
    if (!touch.active || e.pointerId !== touch.id) return;
    let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy;
    const len = Math.hypot(dx, dy), max = 50;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    touch.sx = dx / max; touch.sy = dy / max;
    stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const endStick = (e) => {
    if (e.pointerId !== touch.id) return;
    touch.active = false; touch.id = null; touch.sx = touch.sy = 0;
    stickBase.style.display = 'none';
  };
  touchLayer.addEventListener('pointerup', endStick);
  touchLayer.addEventListener('pointercancel', endStick);
  boostBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); touch.boost = true; boostBtn.classList.add('held'); });
  const endBoost = () => { touch.boost = false; boostBtn.classList.remove('held'); };
  boostBtn.addEventListener('pointerup', endBoost);
  boostBtn.addEventListener('pointercancel', endBoost);
  boostBtn.addEventListener('pointerleave', endBoost);

  function readInput() {
    let steer = 0, thr = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) thr += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) thr -= 1;
    if (touch.active) {
      steer = Math.abs(touch.sx) > 0.15 ? touch.sx : 0;
      thr = clamp(-touch.sy * 1.6, -1, 1);
      // pushing mostly sideways still drives forward, so steering never stalls the car
      if (Math.hypot(touch.sx, touch.sy) > 0.4 && thr < 0.4 && touch.sy < 0.5) thr = Math.max(thr, 0.6);
    }
    const boost = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.boost;
    return { steer, thr, boost };
  }

  // ---------- HUD helpers ----------
  const shieldsEl = $('shields');
  function renderShields() {
    shieldsEl.innerHTML = '';
    for (let i = 0; i < S.maxShields; i++) {
      const d = document.createElement('div');
      d.className = 'shield' + (i < S.shields ? ' on' : '');
      shieldsEl.appendChild(d);
    }
  }
  renderShields();

  function setMult(m) {
    if (m === S.mult) return;
    S.mult = m;
    S.maxMult = Math.max(S.maxMult || 1, m);
    const el = $('mult');
    el.textContent = 'x' + m;
    el.style.transform = 'scale(1.6)';
    setTimeout(() => { el.style.transform = ''; }, 130);
    if (m >= 3 && S.state === 'play') announce('x' + m + ' COMBO', '#ff2bd0');
  }

  function chainAdd() {
    S.chain++;
    S.chainTimer = 3;
    setMult(Math.min(5, 1 + Math.floor(S.chain / 4)));
  }
  function chainBreak() { S.chain = 0; S.chainTimer = 0; setMult(1); }

  function addScore(n) {
    S.score += n;
    $('score').textContent = S.score;
  }

  function popup(text, x, y, z, color, size = 20) {
    tmpV.set(x, y, z).project(camera);
    if (tmpV.z > 1) return;
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = size + 'px';
    el.style.left = ((tmpV.x + 1) / 2) * window.innerWidth + 'px';
    el.style.top = ((1 - tmpV.y) / 2) * window.innerHeight + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  function announce(text, color = '#ff2bd0') {
    const el = $('announce');
    el.textContent = text;
    el.style.setProperty('--glow', color);
    el.classList.remove('show');
    void el.offsetWidth; // restart the animation
    el.classList.add('show');
  }

  // speed lines drawn on a 2D canvas over the game while boosting
  const lines = $('speedlines');
  const lctx = lines.getContext('2d');
  let linesDrawn = false;
  function sizeLines() { lines.width = window.innerWidth; lines.height = window.innerHeight; }
  sizeLines();
  function drawSpeedLines(amount) {
    if (amount < 0.05) {
      if (linesDrawn) { lctx.clearRect(0, 0, lines.width, lines.height); linesDrawn = false; }
      return;
    }
    linesDrawn = true;
    const w = lines.width, h = lines.height, cx = w / 2, cy = h * 0.55, maxR = Math.hypot(w, h) / 2;
    lctx.clearRect(0, 0, w, h);
    lctx.lineWidth = 2;
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2, r0 = maxR * rand(0.45, 0.8), len = rand(60, 200) * amount;
      lctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '160,250,255' : '255,160,240'},${0.35 * amount})`;
      lctx.beginPath();
      lctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      lctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      lctx.stroke();
    }
  }

  // minimap: turns with the car, so up is always the way you are facing
  const mm = $('minimap');
  const mctx = mm.getContext('2d');
  function drawMinimap(t) {
    const W = mm.width, R = W / 2, range = 110, sc = R / range;
    const fx_ = Math.sin(S.heading), fz_ = Math.cos(S.heading), rx = -Math.cos(S.heading), rz = Math.sin(S.heading);
    const toS = (x, z) => { const dx = x - P.x, dz = z - P.z; return [R + (dx * rx + dz * rz) * sc, R - (dx * fx_ + dz * fz_) * sc]; };
    const poly = (pts) => { mctx.beginPath(); pts.forEach(([x, y], i) => (i ? mctx.lineTo(x, y) : mctx.moveTo(x, y))); mctx.closePath(); };
    const dot = (x, z, r, color) => {
      let [sx, sy] = toS(x, z);
      const dx = sx - R, dy = sy - R, d = Math.hypot(dx, dy);
      if (d > R - 6) { sx = R + dx / d * (R - 6); sy = R + dy / d * (R - 6); } // pin far targets to the rim
      mctx.fillStyle = color;
      mctx.beginPath(); mctx.arc(sx, sy, r, 0, Math.PI * 2); mctx.fill();
    };
    mctx.clearRect(0, 0, W, W);
    mctx.save();
    mctx.beginPath(); mctx.arc(R, R, R - 1, 0, Math.PI * 2); mctx.clip();
    mctx.fillStyle = 'rgba(12,4,28,0.78)';
    mctx.fillRect(0, 0, W, W);
    for (const b of blocks) {
      if (Math.abs(b.cx - P.x) > range + 30 || Math.abs(b.cz - P.z) > range + 30) continue;
      mctx.fillStyle = b.solid ? 'rgba(0,200,255,0.3)' : b.park ? 'rgba(80,255,120,0.2)' : 'rgba(255,80,220,0.14)';
      poly([toS(b.x0, b.z0), toS(b.x1, b.z0), toS(b.x1, b.z1), toS(b.x0, b.z1)]);
      mctx.fill();
    }
    mctx.strokeStyle = 'rgba(255,60,210,0.9)';
    mctx.lineWidth = 2;
    poly([toS(-HALF, -HALF), toS(HALF, -HALF), toS(HALF, HALF), toS(-HALF, HALF)]);
    mctx.stroke();
    for (const c of trafficCars) if (!c.fly && Math.abs(c.x - P.x) < range && Math.abs(c.z - P.z) < range) dot(c.x, c.z, 1.8, 'rgba(255,255,255,0.6)');
    for (const c of cells) dot(c.x, c.z, c.gold ? 3 : 2, c.gold ? '#ffe14f' : '#7ff6ff');
    for (const r of ramps) if (Math.abs(r.x - P.x) < range && Math.abs(r.z - P.z) < range) dot(r.x, r.z, 2.6, 'rgba(0,240,255,0.8)');
    for (const m of mines) dot(m.x, m.z, 1.8, '#ff5030');
    for (const tu of turrets) dot(tu.x, tu.z, 4, '#ff9a2a');
    if (Math.floor(t * 3) % 2 === 0) for (const k of keys3) dot(k.x, k.z, 4.5, '#ffd84f');
    if (powerUp && Math.floor(t * 4) % 2 === 0) dot(powerUp.x, powerUp.z, 5, POWERS[powerUp.kind].css);
    for (const d of drones) dot(d.x, d.z, d.titan ? 6 : 3.2, DRONE_KINDS[d.kind].css);
    if (gateNow.visible) dot(gateNow.position.x, gateNow.position.z, 6, M.def && M.def.type === 'escape' ? '#ffd84f' : '#4fe8ff');
    mctx.restore();
    mctx.fillStyle = '#fff';
    mctx.shadowColor = '#00f0ff';
    mctx.shadowBlur = 8;
    mctx.beginPath(); mctx.moveTo(R, R - 7); mctx.lineTo(R + 5, R + 5); mctx.lineTo(R - 5, R + 5); mctx.closePath(); mctx.fill();
    mctx.shadowBlur = 0;
    mctx.strokeStyle = 'rgba(0,240,255,0.7)';
    mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(R, R, R - 1, 0, Math.PI * 2); mctx.stroke();
  }


  // ---------- campaign missions: goals, gates, timer and stars ----------
  const M = { def: null, t: 0, gate: 0, step: 0, ended: false, bossOut: false, hudT: 0 };
  const cross = ([i, j]) => [roadC(i), roadC(j)];
  // the next gate: a glowing ring on the road under a light beam; a fainter one shows the gate after it
  function gateMarker(color, opacity) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.4, 8, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.35;
    const beam = new THREE.Mesh(keyBeamGeo, beamMaterial(color.clone().multiplyScalar(0.5), 70, 0.5 * opacity));
    g.add(ring, beam);
    g.visible = false;
    scene.add(g);
    return g;
  }
  const gateNow = gateMarker(glow(0.3, 2.2, 3), 1), gateNext = gateMarker(glow(0.3, 1.2, 1.6), 0.35);
  function showGates() {
    const m = M.def, gs = m && (m.type === 'checkpoint' || m.type === 'escape') ? m.gates : [];
    gateNow.visible = M.gate < gs.length;
    gateNext.visible = M.gate + 1 < gs.length;
    if (gateNow.visible) {
      const [x, z] = cross(gs[M.gate]);
      gateNow.position.set(x, 0, z);
      gateNow.children[0].material.color.copy(m.type === 'escape' ? glow(3, 2, 0.2) : glow(0.3, 2.2, 3));
    }
    if (gateNext.visible) {
      const [x, z] = cross(gs[M.gate + 1]);
      gateNext.position.set(x, 0, z);
    }
  }

  const TARGETS = { cells: 'jewels', keys: 'key cards', traffic: 'traffic cars', drones: 'drones', walkers: 'walkers', turrets: 'turrets' };
  const BOSS_NAMES = { titan: 'Titan', mother: 'Mothership', overlord: 'Overlord' };
  const TUTORIAL = [
    { text: isTouch ? 'Drag on the left side of the screen to drive' : 'Hold W or ↑ to drive', done: () => S.speed > 15 },
    { text: isTouch ? 'Steer hard into a corner and slide: that is a DRIFT' : 'Steer with A D or ← → and slide around a corner to DRIFT', done: () => S.driftTotal >= 10 },
    { text: isTouch ? 'Hold the BOOST button' : 'Hold Space or Shift to BOOST', done: () => S.boostTime >= 1.2 },
    { text: 'Grab 5 jewels: they fill up your boost', done: () => S.cellsTaken >= 5 },
    { text: 'Boost into a traffic car for a TAKEDOWN', done: () => S.takedowns >= 1 },
  ];
  function missionGoalText(m) {
    switch (m.type) {
      case 'tutorial': return 'Learn to drive, drift, boost and smash';
      case 'collect': return `Collect ${m.n} ${TARGETS[m.target]}`;
      case 'takedown': return m.target === 'traffic' ? `Boost into ${m.n} traffic cars` : `Smash ${m.n} ${TARGETS[m.target]}`;
      case 'checkpoint': return `Drive through ${m.gates.length} gates in order`;
      case 'escape': return 'Reach the gold beacon before they catch you';
      case 'boss': return 'Defeat the ' + m.bosses.map((b) => BOSS_NAMES[b]).join(' and the ');
      case 'drift': return `Score ${m.stars[0]} drift points`;
      case 'air': return `Get ${m.stars[0]} seconds of air off the ramps`;
      case 'survive': return `Survive for ${m.time} seconds`;
      default: return '';
    }
  }
  function starText(m) {
    if (m.type === 'drift') return m.stars.map((v) => `${v} drift points`);
    if (m.type === 'air') return m.stars.map((v) => `${v} s of air`);
    if (m.type === 'survive') return ['Survive', 'Take 1 hit at most', 'Take no hits'];
    return ['Finish', `Finish with ${m.stars[0]} s left`, `Finish with ${m.stars[1]} s left`];
  }
  function missionValue() {
    const m = M.def;
    switch (m.type) {
      case 'collect': return m.target === 'keys' ? S.keysTotal : S.cellsTaken;
      case 'takedown': return { traffic: S.takedowns, drones: S.kills, walkers: S.walkerKills, turrets: S.turretKills }[m.target];
      case 'checkpoint': case 'escape': return M.gate;
      case 'boss': return S.bosses;
      case 'drift': return Math.floor(S.driftTotal);
      case 'air': return Math.round(S.airTotal * 10) / 10;
      case 'survive': return Math.max(0, m.time - M.t);
      default: return M.step;
    }
  }
  function missionGoal(m) {
    if (m.type === 'collect' || m.type === 'takedown') return m.n;
    if (m.type === 'checkpoint' || m.type === 'escape') return m.gates.length;
    if (m.type === 'boss') return m.bosses.length;
    if (m.type === 'tutorial') return TUTORIAL.length;
    if (m.type === 'survive') return m.time;
    return m.stars[0];
  }
  function missionStars() {
    const m = M.def, v = missionValue();
    if (m.type === 'drift' || m.type === 'air') return m.stars.filter((x) => v >= x).length;
    if (m.type === 'survive') return S.hits === 0 ? 3 : S.hits === 1 ? 2 : 1;
    return 1 + (M.t >= m.stars[0] ? 1 : 0) + (M.t >= m.stars[1] ? 1 : 0);
  }
  // where the arrow points: the gate, the nearest key, jewel or boss
  function missionTarget() {
    const m = M.def;
    const nearest = (list) => list.reduce((b, o) => (!b || Math.hypot(o.x - P.x, o.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? o : b), null);
    if ((m.type === 'checkpoint' || m.type === 'escape') && M.gate < m.gates.length) return cross(m.gates[M.gate]);
    let o = null;
    if (m.type === 'collect' && m.target === 'keys') o = nearest(keys3);
    else if ((m.type === 'collect' && m.target === 'cells') || (m.type === 'tutorial' && M.step === 3)) o = nearest(cells);
    else if (m.type === 'boss') o = nearest(drones.filter((d) => d.titan));
    else if (m.type === 'takedown' && m.target === 'turrets') o = nearest(turrets);
    return o ? [o.x, o.z] : null;
  }
  const fmtTime = (t) => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function renderMissionHud() {
    const m = M.def, v = missionValue(), goal = missionGoal(m);
    let text;
    if (m.type === 'tutorial') text = M.step < TUTORIAL.length ? `${M.step + 1}/${TUTORIAL.length} · ${TUTORIAL[M.step].text}` : 'Well done!';
    else if (m.type === 'checkpoint') text = `Gate ${Math.min(M.gate + 1, goal)}/${goal}`;
    else if (m.type === 'escape') text = 'Reach the gold beacon';
    else if (m.type === 'boss') text = `${m.bosses.map((b) => BOSS_NAMES[b]).join(' + ')} · ${v}/${goal}`;
    else if (m.type === 'drift') text = `Drift ${v} · next ★ ${m.stars.find((x) => x > v) || m.stars[2]}`;
    else if (m.type === 'air') text = `Air ${v.toFixed(1)} s · next ★ ${m.stars.find((x) => x > v) || m.stars[2]} s`;
    else if (m.type === 'survive') text = `Survive · hits ${S.hits}`;
    else text = `${TARGETS[m.target][0].toUpperCase() + TARGETS[m.target].slice(1)} ${v}/${goal}`;
    $('m-goal').textContent = text;
    const tm = $('m-time');
    tm.textContent = fmtTime(M.t);
    tm.classList.toggle('low', M.t <= 10 && m.type !== 'survive');
    const tp = missionTarget(), gd = $('guide');
    gd.style.display = tp ? 'block' : 'none';
    if (tp) {
      let rel = Math.atan2(tp[0] - P.x, tp[1] - P.z) - S.camYaw;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      $('guide-arrow').style.transform = `rotate(${-rel}rad)`;
      $('guide-dist').textContent = Math.round(Math.hypot(tp[0] - P.x, tp[1] - P.z)) + ' m';
    }
  }
  function pickWeighted(w) {
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const [k, v] of Object.entries(w)) if ((r -= v) <= 0) return k;
    return Object.keys(w)[0];
  }
  function missionUpdate(dt) {
    const m = M.def;
    if (M.ended) return;
    M.t -= dt;
    const e = m.enemies;
    if (e && e.kinds) {
      S.spawnTimer -= dt;
      const max = e.max || Math.min(18, 3 + e.level * 2);
      if (S.spawnTimer <= 0 && drones.length + warnings.length < max) {
        spawnWarning(pickWeighted(e.kinds));
        S.spawnTimer = e.rate || Math.max(0.9, 3.6 - e.level * 0.33);
      }
    }
    if (e && e.turrets) {
      S.turretTimer -= dt;
      if (S.turretTimer <= 0) {
        S.turretTimer = rand(3, 6);
        if (turrets.length < e.turrets) spawnTurret();
      }
    }
    if (m.type === 'boss' && !M.bossOut && m.time - M.t > 2.5) {
      M.bossOut = true;
      for (const b of m.bosses) spawnWarning(b);
      announce('⚠ ' + m.bosses.map((b) => DRONE_KINDS[b].boss).join(' + ') + ' INCOMING', '#a020ff');
      sfx.alarm();
    }
    if (m.type === 'collect' && m.target === 'keys' && !keys3.length && S.keysTotal < m.n) spawnKeys();
    if ((m.type === 'checkpoint' || m.type === 'escape') && M.gate < m.gates.length) {
      const [gx, gz] = cross(m.gates[M.gate]);
      if (Math.hypot(P.x - gx, P.z - gz) < 8.5) {
        M.gate++;
        const pts = 100 * S.mult;
        addScore(pts);
        chainAdd();
        S.boost = Math.min(BOOST_MAX, S.boost + 20);
        popup(M.gate < m.gates.length ? `GATE ${M.gate}/${m.gates.length} +${pts}` : `+${pts}`, gx, 3, gz, '#7ff6ff', 24);
        shockwave(gx, gz, 12, C.cyan, 0.6);
        fx.burst(gx, 1.5, gz, 50, 14, C.cyan, 0.8, 0.6);
        sfx.pickup(true);
        showGates();
      }
    }
    if (m.type === 'tutorial' && M.step < TUTORIAL.length && TUTORIAL[M.step].done()) {
      M.step++;
      sfx.wave();
      if (M.step < TUTORIAL.length) announce('NICE!', '#6bff7e');
    }
    const v = missionValue();
    if (m.type === 'drift' || m.type === 'air') {
      if (v >= m.stars[2]) return missionEnd(true);
      if (M.t <= 0) return missionEnd(v >= m.stars[0], 'Not enough ' + (m.type === 'drift' ? 'drift points' : 'air time'));
    } else if (m.type === 'survive') {
      if (M.t <= 0) return missionEnd(true);
    } else {
      if (v >= missionGoal(m)) return missionEnd(true);
      if (M.t <= 0) return missionEnd(false, "Time's up!");
    }
    renderMissionHud();
  }
  function missionEnd(success, reason) {
    if (M.ended) return;
    M.ended = true;
    finishRun({ success, stars: success ? missionStars() : 0, reason });
  }

  // put the car down at (P.x, P.z) facing S.heading, with the camera behind it
  function placeCar() {
    car.position.set(P.x, 0, P.z);
    car.rotation.set(0, S.heading, 0);
    car.updateMatrixWorld();
    trailAnchors.forEach((a, i) => trails[i].reset(car.localToWorld(tmpV.copy(a))));
    S.camYaw = S.heading;
    camBase.set(P.x - Math.sin(S.heading) * 11.5, 6.6, P.z - Math.cos(S.heading) * 11.5);
    cells.forEach((c) => placeCell(c, 8, 45));
  }

  // a run starts: the car's handling, the look, a clean world
  function beginRun(mode, look) {
    sfx.init();
    if (!owns(SKINS[S.skin])) { S.skin = Math.max(0, SKINS.findIndex((k) => k.ride === save.car)); renderSkinPicker(); }
    closePanel();
    setLook(look);
    CAR = carStats(SKINS[S.skin]);
    S.maxShields = CAR.shields;
    S.mode = mode;
    resetWorld();
    S.state = 'play';
    document.body.classList.add('playing');
    document.body.classList.remove('menu');
    document.body.classList.toggle('inmission', mode !== 'endless');
    ['start', 'over', 'paused'].forEach((id) => $(id).classList.add('hidden'));
    sfx.setIntensity(1);
    if (save.settings.music) sfx.musicStart();
  }
  function startMission(m) {
    beginRun('mission', m.look || (CAMPAIGN.chapters[chapterNo(m) - 1] || {}).look || 'day');
    Object.assign(M, { def: m, t: m.time, gate: 0, step: 0, ended: false, bossOut: false });
    S.retry = () => startMission(m);
    const [i, j, deg] = m.start || [5, 5, 0];
    P.x = roadC(i);
    P.z = roadC(j);
    S.heading = (deg * Math.PI) / 180;
    placeCar();
    S.level = m.enemies ? m.enemies.level : 1;
    S.spawnTimer = 3;
    S.turretTimer = 2;
    if (m.type === 'collect' && m.target === 'keys') spawnKeys();
    showGates();
    $('m-title').textContent = (m.daily ? 'DAILY CHALLENGE · ' : m.id + ' · ') + m.title.toUpperCase();
    renderMissionHud();
    announce(m.title.toUpperCase(), m.daily ? '#ffd84f' : (CAMPAIGN.chapters[chapterNo(m) - 1] || {}).color || '#00f0ff');
    sfx.wave();
  }
  function startEndless() {
    beginRun('endless', 'day');
    M.def = null;
    S.retry = startEndless;
    placeCar();
    showGates();
    announce('WAVE 1', '#00f0ff');
    sfx.wave();
  }

  // ---------- game flow ----------
  function resetWorld() {
    drones.splice(0).forEach((d) => scene.remove(d.g));
    warnings.splice(0).forEach((w) => scene.remove(w.ring));
    removePower();
    fx.clear();
    skids.clear();
    turrets.splice(0).forEach((t) => scene.remove(t.g));
    mines.splice(0).forEach((m) => scene.remove(m.g));
    orbs.splice(0).forEach((o) => scene.remove(o.m));
    clearKeys();
    Object.assign(P, { x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 });
    Object.assign(S, {
      heading: 0, camYaw: 0, speed: 0, score: 0, shields: S.maxShields, boost: BOOST_MAX,
      boosting: false, boostGrace: 0, padBoost: 0, chain: 0, chainTimer: 0, time: 0, level: 1, spawnTimer: 2.5,
      invuln: 0, shake: 0, kills: 0, cellsTaken: 0, steerVis: 0, pitchVis: 0, boostVis: 0, hitFlash: 0,
      driftScore: 0, driftEnd: 0, bestDrift: 0, streak: 0, lastKill: -9, hitStop: 0, slowmo: 0, scrape: 0,
      magnet: 0, overdrive: 0, powerTimer: 10, turretTimer: 4, keysGot: 0, airborne: false, airTime: 0,
      takedowns: 0, bosses: 0, airTotal: 0, keysTotal: 0, turretKills: 0, walkerKills: 0, driftTotal: 0, maxAir: 0, maxMult: 1, hits: 0, boostTime: 0,
    });
    S.mult = 0; setMult(1);
    $('score').textContent = '0';
    renderShields();
    updateBossBar();
    cells.forEach((c) => placeCell(c, 8, 45));
    car.visible = true;
    car.position.set(0, 0, 0);
    car.rotation.set(0, 0, 0);
    car.updateMatrixWorld();
    trailAnchors.forEach((a, i) => trails[i].reset(car.localToWorld(tmpV.copy(a))));
  }

  // the big PLAY button: the tutorial on the very first go, then endless mode
  function startGame() {
    const tut = CAMPAIGN.missions[0];
    if (tut && !tutorialDone() && !save.stats.runs) startMission(tut);
    else startEndless();
  }

  function togglePause() {
    if (S.state === 'play') { S.state = 'paused'; $('paused').classList.remove('hidden'); keys.clear(); sfx.musicStop(); }
    else if (S.state === 'paused') { S.state = 'play'; $('paused').classList.add('hidden'); if (save.settings.music) sfx.musicStart(); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.state === 'play') togglePause(); });

  function toggleMute() {
    sfx.init();
    const m = sfx.toggle();
    $('mute').textContent = m ? '🔇 Sound' : '🔊 Sound';
  }
  $('mute').textContent = sfx.muted ? '🔇 Sound' : '🔊 Sound';
  $('mute').addEventListener('click', (e) => { e.currentTarget.blur(); toggleMute(); });
  $('play').addEventListener('click', startGame);
  $('again').addEventListener('click', () => { if (S.overTimer <= 0) (S.retry || startGame)(); });
  $('to-menu').addEventListener('click', () => { if (S.overTimer <= 0) showMenu(); });

  // back to the showroom from the game-over screen
  function showMenu() {
    S.mode = 'endless';
    M.def = null;
    setLook('day');
    resetWorld();
    gateNow.visible = gateNext.visible = false;
    $('guide').style.display = 'none';
    closePanel();
    document.body.classList.remove('playing', 'inmission');
    $('paused').classList.add('hidden');
    S.state = 'menu';
    car.visible = true;
    document.body.classList.remove('playing');
    document.body.classList.add('menu');
    $('over').classList.add('hidden');
    $('start').classList.remove('hidden');
    renderSkinPicker();
    renderMenu();
  }

  // ---------- menu: level and coins, daily quests, daily gift, garage ----------
  function renderMenu() {
    const L = levelInfo();
    $('m-lvl').textContent = L.level;
    $('m-xp').style.width = (L.into / L.need) * 100 + '%';
    $('m-xptxt').textContent = `${fmt(L.into)}/${fmt(L.need)}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-stars').textContent = `${totalStars()}/${CAMPAIGN.missions.length * 3}`;
    const qs = dailyQuests(), done = qs.filter(questDone).length;
    const claim = [...qs, ...weeklyQuests()].filter((e) => questDone(e) && !e.claimed).length;
    const next = qs.find((e) => !questDone(e));
    $('q-count').textContent = `${done}/3`;
    $('q-sub').textContent = claim ? `${claim} reward${claim > 1 ? 's' : ''} ready to claim!` : next ? questText(next) : 'All done! New quests tomorrow.';
    $('q-bar').style.width = next ? (next.prog / questGoal(next)) * 100 + '%' : '100%';
    $('q-dot').textContent = claim || '';
    $('nav-q-dot').textContent = claim || '';
    const ready = giftReady();
    $('gift-tag').textContent = ready ? `+${giftCoins(giftStreakToday())}` : 'CLAIMED';
    $('gift-tag').classList.toggle('grey', !ready);
    $('gift-sub').textContent = ready ? `Day ${giftStreakToday()} streak · come back every day for more` : `Day ${save.gift.streak} streak · next gift tomorrow`;
    $('gift-dot').textContent = ready ? '!' : '';
    const u = upLevels(save.car), cheapUp = Math.min(...UPGRADES.map((g) => (u[g.key] < 5 ? UP_COST[u[g.key]] : Infinity)));
    $('nav-g-dot').textContent = SKINS.some((k) => !owns(k) && save.coins >= k.price) || save.coins >= cheapUp ? '!' : '';
    const fresh = CAMPAIGN.missions.find((m) => missionOpen(m) && !save.stars[m.id]);
    $('nav-c-dot').textContent = fresh ? '!' : '';
    $('nav-a-dot').textContent = '';
    const ch = dailyChallenge(), chDone = save.dailyCh.date === dayStr() && save.dailyCh.stars > 0;
    $('dc-tag').textContent = chDone ? '★'.repeat(save.dailyCh.stars) : 'x2 COINS';
    $('dc-tag').classList.toggle('grey', chDone);
    $('dc-sub').textContent = (chDone ? 'Done today · play again for a better score · ' : '') + missionGoalText(ch);
    $('dc-dot').textContent = chDone ? '' : '!';
    $('best').textContent = fmt(save.best);
  }
  function bumpCoins() {
    const el = $('m-coins').parentElement;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function openPanel(title, html) {
    $('panel-title').textContent = title;
    $('panel-body').innerHTML = html;
    $('panel').classList.remove('hidden');
  }
  function closePanel() { $('panel').classList.add('hidden'); }
  $('panel-close').addEventListener('click', closePanel);
  $('panel').addEventListener('click', (e) => { if (e.target.id === 'panel') closePanel(); });

  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast glass';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }
  const coinHtml = '<span class="coin"></span>';
  const starsHtml = (n, of = 3) => `<span class="stars-s">${'★'.repeat(n)}<i>${'★'.repeat(of - n)}</i></span>`;
  function afterPurchase() {
    sfx.init();
    sfx.wave();
    bumpCoins();
    for (const a of checkAchievements()) toast(`🏆 <b>${a.name}</b> · +${a.coins} ${coinHtml}`);
    renderMenu();
    renderSkinPicker();
  }

  // quests: today's three and this week's three
  function questRows(list) {
    return list.map((e) => {
      const goal = questGoal(e), pct = Math.min(100, (e.prog / goal) * 100), c = questCoins(e);
      const btn = e.claimed ? '<span class="tag grey">DONE</span>'
        : questDone(e) ? `<button class="claim" data-q="${e.week ? 'w' : 'd'}${e.tier}">CLAIM +${c} ${coinHtml}</button>`
          : `<span class="tag grey">+${c} ${coinHtml}</span>`;
      return `<div class="qrow glass"><div class="qtop"><span>${e.week ? '📅' : ['★', '★★', '★★★'][e.tier]} ${questText(e)}</span>${btn}</div>
        <div class="bar"><div style="width:${pct}%"></div></div><div class="qprog">${fmt(e.prog)} / ${fmt(goal)}</div></div>`;
    }).join('');
  }
  function openQuests() {
    openPanel('Quests', `<h3>Today</h3>${questRows(dailyQuests())}<h3>This week</h3>${questRows(weeklyQuests())}
      <p class="note">Progress counts after each run, in every mode. Daily quests change at midnight, weekly ones on Monday.</p>`);
    $('panel-body').querySelectorAll('.claim').forEach((b) => b.addEventListener('click', () => {
      const list = b.dataset.q[0] === 'w' ? weeklyQuests() : dailyQuests();
      if (claimQuest(list[Number(b.dataset.q[1])])) afterPurchase();
      openQuests();
    }));
  }

  // garage: the selected car's upgrades and paint, then every car
  function openGarage() {
    const k = SKINS.find((x) => x.ride === save.car) || SKINS[0], u = upLevels(k.ride);
    const ups = UPGRADES.map((g) => {
      const l = u[g.key], btn = l >= 5 ? '<span class="tag grey">MAX</span>'
        : `<button class="upbtn${save.coins < UP_COST[l] ? ' no' : ''}" data-up="${g.key}">+ ${fmt(UP_COST[l])} ${coinHtml}</button>`;
      return `<div class="uprow glass"><div class="upn"><b>${g.icon} ${g.name}</b><small>${g.text}</small></div>
        <span class="pips">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span>${btn}</div>`;
    }).join('');
    const sel = save.paint[k.ride] || 'stock';
    const paints = PAINTS.map((pt) => {
      const c = pt.a ? pt : k, col = (v) => `rgb(${v.map((x) => Math.round(x * 255)).join(',')})`;
      const have = save.paints.includes(pt.id);
      return `<button class="paint${pt.id === sel ? ' sel' : ''}${have ? '' : ' locked'}" data-p="${pt.id}" title="${pt.name}${have ? '' : ' · ' + PAINT_COST + ' coins'}"
        style="background:linear-gradient(135deg,${col(c.a)},${col(c.b)})">${have ? '' : '🔒'}</button>`;
    }).join('');
    const cards = SKINS.map((c, i) => {
      const have = owns(c), on = save.car === c.ride;
      const state = on ? '<span class="tag">SELECTED</span>' : have ? '<span class="tag grey">OWNED</span>'
        : `<span class="tag ${save.coins >= c.price ? '' : 'grey'}">${fmt(c.price)} ${coinHtml}</span>`;
      const pc = paintOf(c), col = (v) => `rgb(${v.map((x) => Math.round(x * 255)).join(',')})`;
      return `<button class="carcard glass${on ? ' sel' : ''}" data-i="${i}"><span class="swatch" style="background:linear-gradient(135deg,${col(pc.a)},${col(pc.b)})"></span>
        <b>${have ? '' : '🔒 '}${c.name}</b><div class="mini">${statBars(c)}</div>${state}</button>`;
    }).join('');
    openPanel('Garage', `<h3>${k.name} · upgrades</h3><div class="carstats big">${statBars(k)}</div>${ups}
      <h3>Trail paint <small>(${PAINT_COST} coins each, use on any car)</small></h3><div class="paints">${paints}</div>
      <h3>Cars</h3><div class="cargrid">${cards}</div>
      <p class="note">Earn coins in every run, from quests, the daily gift, the daily challenge and campaign stars.</p>
      <p class="note">GOBLIN V12: <a href="https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786" target="_blank" rel="noopener" style="color:inherit">"Fictional supercar - V12 Goblin"</a> by ollitei, CC BY 4.0 (modified). Other cars: Kenney, CC0.</p>`);
    const body = $('panel-body');
    body.querySelectorAll('.upbtn').forEach((b) => b.addEventListener('click', () => {
      if (buyUpgrade(k.ride, b.dataset.up)) afterPurchase();
      openGarage();
    }));
    body.querySelectorAll('.paint').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.p;
      if (!save.paints.includes(id)) {
        if (save.coins < PAINT_COST) { toast(`Paint costs ${PAINT_COST} ${coinHtml} · you have ${fmt(save.coins)}`); return; }
        save.coins -= PAINT_COST;
        save.paints.push(id);
      }
      save.paint[k.ride] = id;
      saveGame();
      afterPurchase();
      openGarage();
    }));
    body.querySelectorAll('.carcard').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      if (!owns(SKINS[i])) {
        if (!buySkin(i)) { selectSkin(i); closePanel(); return; }
        bumpCoins();
      } else selectSkin(i);
      renderMenu();
      openGarage();
    }));
  }

  // campaign: chapter tabs, the eight missions of a chapter, and the selected mission's details
  let viewChapter = 0;
  function openCampaign(c, pick) {
    if (!c) {
      // the first open chapter that isn't finished, else the last open one
      const open = CAMPAIGN.chapters.filter((ch) => chapterOpen(ch.n));
      c = viewChapter || (open.find((ch) => !chapterDone(ch.n)) || open[open.length - 1] || { n: 1 }).n;
    }
    viewChapter = c;
    const ch = CAMPAIGN.chapters[c - 1], open = chapterOpen(c), ms = chapterMissions(c);
    const tabs = CAMPAIGN.chapters.map((x) => `<button class="ctab${x.n === c ? ' on' : ''}${chapterOpen(x.n) ? '' : ' locked'}" data-c="${x.n}" style="--cc:${x.color}">
      ${chapterOpen(x.n) ? x.n : '🔒'}</button>`).join('');
    if (!pick) pick = ms.find((m) => missionOpen(m) && (save.stars[m.id] || 0) < 3) || ms[0];
    const nodes = ms.map((m) => {
      const st = save.stars[m.id] || 0, ok = missionOpen(m);
      return `<button class="mnode glass${m === pick ? ' on' : ''}${ok ? '' : ' locked'}" data-m="${m.id}"><b>${ok ? m.id.split('-')[1] : '🔒'}</b>
        <span class="mt">${m.title}</span>${starsHtml(st)}</button>`;
    }).join('');
    let detail = '';
    if (!open) detail = `<div class="mdetail glass">🔒 Earn 12 ★ in chapter ${c - 1} to open ${ch.name} (you have ${chapterStars(c - 1)}).</div>`;
    else if (pick) {
      const ok = missionOpen(pick), st = save.stars[pick.id] || 0, need = starText(pick);
      detail = `<div class="mdetail glass"><div class="mdh"><b>${pick.id} · ${pick.title}</b>${starsHtml(st)}</div>
        <p>${missionGoalText(pick)}${pick.type === 'survive' || pick.type === 'drift' || pick.type === 'air' ? '' : ` · ${fmtTime(pick.time)}`}</p>
        <ul>${need.map((t, i) => `<li class="${i < st ? 'got' : ''}">${'★'.repeat(i + 1)} ${t}</li>`).join('')}</ul>
        ${ok ? '<button class="claim go" id="m-start">START ▶</button>' : '<p class="note">Finish the mission before this one to open it.</p>'}</div>`;
    }
    openPanel('Campaign', `<div class="ctabs">${tabs}</div>
      <div class="chead" style="--cc:${ch.color}"><b>Chapter ${c} · ${ch.name}</b><span>${chapterStars(c)}/24 ★</span></div>
      <p class="note left">${ch.text}</p><div class="mgrid">${nodes}</div>${detail}`);
    const body = $('panel-body');
    body.querySelectorAll('.ctab').forEach((b) => b.addEventListener('click', () => openCampaign(Number(b.dataset.c))));
    body.querySelectorAll('.mnode').forEach((b) => b.addEventListener('click', () => openCampaign(c, CAMPAIGN.missions.find((m) => m.id === b.dataset.m))));
    const go = $('m-start');
    if (go) go.addEventListener('click', () => startMission(pick));
  }

  function openAwards() {
    const got = ACH.filter((a) => save.ach[a.id]).length;
    const rows = ACH.map((a) => `<div class="arow glass${save.ach[a.id] ? ' got' : ''}"><span class="aico">${save.ach[a.id] ? '🏆' : '🔒'}</span>
      <div><b>${a.name}</b><small>${a.text}</small></div><span class="tag ${save.ach[a.id] ? '' : 'grey'}">+${a.coins} ${coinHtml}</span></div>`).join('');
    const st = save.stats;
    openPanel('Awards', `<p class="note">${got} of ${ACH.length} unlocked</p><div class="alist">${rows}</div>
      <h3>Your stats</h3><p class="note left">${fmt(st.runs || 0)} runs · ${fmt(st.kills || 0)} drones smashed · ${fmt(st.takedowns || 0)} takedowns · ${fmt(st.bosses || 0)} bosses ·
      ${Math.round(st.air || 0)} s of air · ${fmt(st.cells || 0)} jewels · best score ${fmt(save.best)} · ${totalStars()} campaign stars</p>`);
  }

  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.25 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    sun.castShadow = !low;
    bloom.enabled = !low;
    window.dispatchEvent(new Event('resize'));
  }
  function openSettings() {
    const row = (id, label, on, a, b) => `<div class="srow glass"><span>${label}</span><button class="sw${on ? ' on' : ''}" id="${id}">${on ? a : b}</button></div>`;
    const st = save.settings;
    openPanel('Settings', row('s-sound', 'Sound', !sfx.muted, 'ON', 'OFF') + row('s-music', 'Music', st.music, 'ON', 'OFF')
      + row('s-quality', 'Graphics', st.quality !== 'low', 'HIGH', 'LOW') + row('s-shake', 'Camera shake', st.shake, 'ON', 'OFF')
      + '<p class="note">Low graphics turns off shadows and glow: faster on older phones.</p>');
    $('s-sound').addEventListener('click', () => { toggleMute(); openSettings(); });
    $('s-music').addEventListener('click', () => { st.music = !st.music; saveGame(); openSettings(); });
    $('s-quality').addEventListener('click', () => { st.quality = st.quality === 'low' ? 'high' : 'low'; saveGame(); applyQuality(); openSettings(); });
    $('s-shake').addEventListener('click', () => { st.shake = !st.shake; saveGame(); openSettings(); });
  }
  if (save.settings.quality === 'low') applyQuality();

  $('quest-card').addEventListener('click', openQuests);
  $('nav-quests').addEventListener('click', openQuests);
  $('nav-garage').addEventListener('click', openGarage);
  $('nav-campaign').addEventListener('click', () => openCampaign());
  $('nav-awards').addEventListener('click', openAwards);
  $('settings-btn').addEventListener('click', openSettings);
  $('daily-card').addEventListener('click', () => startMission(dailyChallenge()));
  $('quit').addEventListener('click', () => { sfx.musicStop(); showMenu(); });
  $('gift-card').addEventListener('click', () => {
    const c = claimGift();
    if (c) {
      sfx.init();
      sfx.wave();
      bumpCoins();
      announce(`DAILY GIFT +${c}`, '#ffd84f');
      for (const a of checkAchievements()) toast(`🏆 <b>${a.name}</b> · +${a.coins} ${coinHtml}`);
    }
    renderMenu();
    renderSkinPicker();
  });
  document.body.classList.add('menu');
  renderMenu();
  $('resume').addEventListener('click', togglePause);
  $('pause-btn').addEventListener('click', (e) => { e.currentTarget.blur(); togglePause(); }); // phones have no P key

  // the car is wrecked (no shields left)
  function gameOver() {
    if (S.mode !== 'endless') { if (M.ended) return; M.ended = true; }
    finishRun({ wrecked: true, success: false, stars: 0, reason: 'Your car was wrecked' });
  }

  // the end of any run: endless game over, mission complete or mission failed
  function finishRun(o) {
    const mission = S.mode !== 'endless' ? M.def : null;
    S.state = 'over';
    S.overTimer = 1.4;
    document.body.classList.remove('playing', 'inmission');
    gateNow.visible = gateNext.visible = false;
    trails.forEach((t) => { t.mat.uniforms.intensity.value = 0; });
    sfx.musicStop();
    if (o.wrecked) {
      S.slowmo = 1.0;
      car.visible = false;
      fx.burst(P.x, 1, P.z, 180, 28, skinA, 1.4, 1.3);
      fx.burst(P.x, 1, P.z, 140, 18, skinB, 1.6, 1.5);
      fx.burst(P.x, 1, P.z, 60, 10, C.white, 1.0, 0.8);
      shockwave(P.x, P.z, 30, skinA, 1.2);
      S.shake = 1.8;
      sfx.over();
    } else if (o.success) {
      S.slowmo = 0.8;
      fx.burst(P.x, 2, P.z, 160, 22, C.gold, 1.4, 1.2);
      fx.burst(P.x, 2, P.z, 100, 16, skinA, 1.2, 1);
      shockwave(P.x, P.z, 26, C.gold, 1);
      announce('MISSION COMPLETE', '#6bff7e');
      sfx.wave();
    } else {
      announce(o.reason || 'MISSION FAILED', '#ff4060');
      sfx.over();
    }

    // stars and the rewards for them
    let bonus = 0, mul = 1, newStars = 0, firstDaily = false;
    if (mission && mission.daily) {
      mul = 2;
      if (o.success) {
        if (save.dailyCh.date !== dayStr() || !save.dailyCh.stars) { bonus += 150; firstDaily = true; save.stats.daily = (save.stats.daily || 0) + 1; }
        save.dailyCh = { date: dayStr(), stars: Math.max(save.dailyCh.date === dayStr() ? save.dailyCh.stars : 0, o.stars) };
      }
    } else if (mission) {
      const old = save.stars[mission.id] || 0;
      if (o.stars > old) {
        newStars = o.stars - old;
        save.stars[mission.id] = o.stars;
        bonus += newStars * 50;
      }
    }
    const isBest = !mission && S.score > save.best;
    const prevCoins = save.coins;
    const res = applyRun({ endless: !mission, score: S.score, kills: S.kills, takedowns: S.takedowns, air: S.airTotal, keys: S.keysTotal, cells: S.cellsTaken,
      bosses: S.bosses, runs: 1, drift: Math.floor(S.driftTotal), stars: newStars, maxAir: S.maxAir, bestDrift: S.bestDrift, maxMult: S.maxMult,
      coinMul: mul, bonusCoins: bonus });
    S.best = save.best;
    $('best').textContent = fmt(S.best);

    // the result screen
    $('over-label').textContent = !mission ? 'Game over' : o.success ? (mission.daily ? 'Daily challenge complete' : 'Mission complete') : 'Mission failed';
    $('over-label').className = 'label' + (mission ? (o.success ? ' win' : ' lose') : '');
    const starsEl = $('stars');
    starsEl.style.display = mission ? 'flex' : 'none';
    starsEl.innerHTML = [0, 1, 2].map((i) => `<span class="${i < o.stars ? 'on' : ''}" style="animation-delay:${1.5 + i * 0.25}s">★</span>`).join('');
    const lines = [];
    if (mission && !o.success) lines.push(o.reason || 'Mission failed');
    if (newStars) lines.push(`+${newStars} new star${newStars > 1 ? 's' : ''} · +${newStars * 50} coins`);
    if (firstDaily) lines.push('Daily challenge bonus · +150 coins (coins x2 today)');
    if (mission && o.success && o.stars < 3) {
      const m = mission, v = missionValue();
      if (m.type === 'drift' || m.type === 'air') lines.push(`Only ${m.type === 'air' ? (m.stars[2] - v).toFixed(1) + ' s' : m.stars[2] - v + ' points'} more for ★★★`);
      else if (m.type === 'survive') lines.push('Take no hits for ★★★');
      else lines.push(`Finish ${Math.ceil(m.stars[1] - M.t)} s faster for ★★★`);
    }
    if (mission && !o.success && !o.wrecked && M.def.type !== 'drift' && M.def.type !== 'air') {
      const left = missionGoal(M.def) - missionValue();
      if (left > 0 && M.def.type !== 'survive') lines.push(`So close: ${left} more to go`);
    }
    if (res.level) lines.push(`LEVEL UP! You are level ${res.level} · +${fmt(res.bonus)} coins`);
    for (const e of res.done) lines.push(`${e.week ? 'WEEKLY' : 'QUEST'} COMPLETE: ${questText(e)}`);
    for (const a of res.ach) lines.push(`🏆 ${a.name} · +${a.coins} coins`);
    const canBuy = SKINS.filter((k) => !owns(k) && save.coins >= k.price && prevCoins < k.price);
    if (canBuy.length) lines.push(`You can now buy the ${canBuy.map((k) => k.name).join(', ')} in the garage!`);
    else {
      const next = SKINS.filter((k) => !owns(k)).sort((p, q) => p.price - q.price)[0];
      if (next) lines.push(`${fmt(next.price - save.coins)} coins to the ${next.name}`);
    }
    $('unlocked').innerHTML = lines.join('<br>');
    $('rw-coins').textContent = '+0';
    $('rw-xp').textContent = '+' + fmt(res.xp);
    $('final').textContent = fmt(S.score);
    $('newbest').style.display = isBest ? 'block' : 'none';
    $('stats').textContent = mission
      ? `${mission.daily ? 'Daily challenge' : mission.id + ' ' + mission.title} · ${fmtTime(mission.time - Math.max(0, M.t))} · ${S.kills} smashed · ${S.takedowns} takedowns`
      : `Survived ${Math.floor(S.time)}s · wave ${S.level} · ${S.kills} drones smashed · best drift ${Math.floor(S.bestDrift)}`;
    $('again').textContent = mission ? 'RETRY' : 'PLAY AGAIN';
    const nx = mission && !mission.daily && o.success ? nextMission(mission) : null;
    $('next').style.display = nx ? '' : 'none';
    $('next').onclick = () => { if (S.overTimer <= 0 && nx) startMission(nx); };
    $('drift').style.opacity = 0;
    $('boss').style.display = 'none';
    $('power').innerHTML = '';
    $('guide').style.display = 'none';
    setTimeout(() => {
      $('over').classList.remove('hidden');
      renderSkinPicker();
      renderMenu();
      for (const a of res.ach) toast(`🏆 <b>${a.name}</b> · +${a.coins} <span class="coin"></span>`);
      // count the coins up
      const t0 = performance.now(), total = res.coins + res.bonus;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 900);
        $('rw-coins').textContent = '+' + fmt(total * k);
        if (k < 1) requestAnimationFrame(step); else if (total) bumpCoins();
      };
      step();
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(mission, o);
    }, 1400);
  }

  // Hub progress and leaderboards (only when the page runs inside the hub, where neon-progress.js is loaded).
  // Endless runs go to the game's board, a won Daily Challenge to the daily board; missions count stars and wins.
  function reportRun(mission, o) {
    const NP = window.NeonProgress;
    const lb = $('lb');
    lb.style.display = 'none';
    if (!NP || !NP.report) return;
    try {
      let board = null;
      if (!mission) {
        NP.report({ score: Math.floor(S.score), final: true });
        board = { id: 'neon-hover-drift', name: 'Neon Hover Drift' };
      } else if (mission.daily) {
        if (o.success && S.score > 0) {
          NP.report({ score: Math.floor(S.score), board: 'neon-hover-drift-daily', boardName: 'Neon Hover Drift · Daily Challenge', stars: o.stars, win: true });
          board = { id: 'neon-hover-drift-daily', name: 'Neon Hover Drift · Daily Challenge' };
        } else NP.report({ stars: 0, win: false });
      } else {
        NP.report({ stars: o.success ? o.stars : 0, win: !!o.success, final: !o.success || !nextMission(mission) });
      }
      if (board && NP.openBoard) {
        lb.style.display = '';
        lb.onclick = () => NP.openBoard(board, 'day');
      }
    } catch (e) { /* the hub is optional */ }
  }

  // dx, dz: unit direction from the enemy to the car, so the hit pushes the car away
  function damagePlayer(dx, dz) {
    S.shields--;
    S.hits++;
    renderShields();
    S.invuln = 1.6;
    chainBreak();
    if (S.driftScore > 0) { S.driftScore = 0; $('drift').style.opacity = 0; }
    P.vx += dx * 20; P.vz += dz * 20;
    S.shake = 1.1;
    S.hitFlash = 1;
    sfx.hit();
    if (S.shields <= 0) { gameOver(); return true; }
    return false;
  }

  function killDrone(d, viaShock = false) {
    const K = DRONE_KINDS[d.kind];
    const pts = (d.kind === 'overlord' ? 1000 : d.kind === 'mother' ? 400 : d.titan ? 300 : d.kind === 'walker' ? 50 : d.kind === 'hunter' ? 40 : 25) * S.mult;
    addScore(pts);
    chainAdd();
    S.kills++;
    if (d.titan) S.bosses++;
    if (d.kind === 'walker') S.walkerKills++;
    S.boost = Math.min(BOOST_MAX, S.boost + (d.titan ? 60 : 10));
    if (d.titan) {
      fx.burst(d.x, 3, d.z, 260, 34, K.fx, 1.8, 1.4);
      fx.burst(d.x, 3, d.z, 120, 20, C.white, 1.2, 1);
      shockwave(d.x, d.z, 30, C.purple, 1.1);
      S.shake = 1.6;
      S.slowmo = 0.9;
      sfx.bigBoom();
      announce(K.boss + ' DOWN!', '#a020ff');
      crashDebris(d.x, d.z, 0, 0, 8);
      popup('+' + pts, d.x, 6, d.z, '#d58bff', 34);
    } else {
      fx.burst(d.x, d.y, d.z, 70, 20, K.fx, 1.0, 0.8);
      fx.burst(d.x, d.y, d.z, 25, 12, C.white, 0.6, 0.5);
      shockwave(d.x, d.z, 7, K.fx, 0.45);
      popup((viaShock ? '' : 'SMASH ') + '+' + pts, d.x, 2.8, d.z, d.kind === 'hunter' ? '#ffa64f' : '#ff6b8a');
      S.shake = Math.max(S.shake, 0.55);
      if (!viaShock) S.hitStop = 0.06;
      sfx.smash();
      S.streak = S.time - S.lastKill < 1.6 ? S.streak + 1 : 1;
      S.lastKill = S.time;
      if (S.streak === 2) announce('DOUBLE SMASH!', '#ff6b8a');
      else if (S.streak === 3) announce('TRIPLE SMASH!', '#ffa64f');
      else if (S.streak >= 4) announce('RAMPAGE!', '#ffe14f');
    }
    removeDrone(d);
  }

  function bankDrift() {
    const pts = Math.floor(S.driftScore) * S.mult;
    if (Math.floor(S.driftScore) >= 8) {
      addScore(pts);
      S.boost = Math.min(BOOST_MAX, S.boost + Math.min(30, S.driftScore * 0.4));
      S.bestDrift = Math.max(S.bestDrift, S.driftScore);
      S.driftTotal += S.driftScore;
      chainAdd();
      popup('DRIFT +' + pts, P.x, 2.6, P.z, '#ff7af0', 24);
      sfx.drift();
      if (S.driftScore > 80) announce('MEGA DRIFT!', '#ff2bd0');
    }
    S.driftScore = 0;
    S.driftEnd = 0;
    $('drift').style.opacity = 0;
  }

  function usePower(kind) {
    const p = POWERS[kind];
    sfx.power();
    announce(p.label, p.css);
    shockwave(P.x, P.z, 10, p.color, 0.6);
    if (kind === 'shock') {
      shockwave(P.x, P.z, 22, p.color, 0.8);
      S.shake = Math.max(S.shake, 1);
      for (const d of drones.slice()) {
        if (Math.hypot(d.x - P.x, d.z - P.z) > 22) continue;
        if (d.titan) { d.hp -= 2; d.pulse = 0.3; updateBossBar(); if (d.hp <= 0) killDrone(d); }
        else killDrone(d, true);
      }
    } else if (kind === 'magnet') S.magnet = 8;
    else if (kind === 'over') { S.overdrive = 6; S.boost = BOOST_MAX; }
    else if (kind === 'shield') { S.shields = Math.min(S.maxShields, S.shields + 1); renderShields(); }
  }

  // ---------- update ----------
  function updatePlayer(dt) {
    const inp = readInput();
    // steer first, then split the (unchanged) velocity against the new heading: the leftover sideways part is the drift
    const hx0 = Math.sin(S.heading), hz0 = Math.cos(S.heading);
    const fSpeed0 = P.vx * hx0 + P.vz * hz0;
    const turnScale = clamp(Math.abs(fSpeed0) / 8, 0.3, 1) * (fSpeed0 < -0.5 ? -1 : 1);
    S.heading -= inp.steer * 2.9 * CAR.steer * turnScale * dt * (S.airborne ? 0.45 : 1);
    const hx = Math.sin(S.heading), hz = Math.cos(S.heading);
    let fSpeed = P.vx * hx + P.vz * hz;
    let latX = P.vx - hx * fSpeed, latZ = P.vz - hz * fSpeed;

    S.boosting = inp.boost && (S.boost > 1 || S.overdrive > 0);
    let accel = inp.thr > 0 ? inp.thr * 34 * CAR.accel : inp.thr * 42;
    if (S.boosting) {
      accel = (34 + 48) * CAR.accel;
      S.boostTime += dt;
      if (S.overdrive <= 0) S.boost = Math.max(0, S.boost - 30 * CAR.drain * dt);
      S.boostGrace = 0.25;
    } else {
      S.boost = Math.min(BOOST_MAX, S.boost + 5 * CAR.regen * dt);
      S.boostGrace = Math.max(0, S.boostGrace - dt);
    }
    S.padBoost = Math.max(0, S.padBoost - dt);
    fSpeed = (fSpeed + accel * dt * (S.airborne ? 0.3 : 1)) * Math.exp(-0.8 * dt);
    const grip = S.airborne ? 0.3 : (S.boosting ? 2.0 : 2.9) * CAR.grip;
    latX *= Math.exp(-grip * dt);
    latZ *= Math.exp(-grip * dt);
    P.vx = hx * fSpeed + latX;
    P.vz = hz * fSpeed + latZ;
    const cap = S.boosting || S.padBoost > 0 ? (S.overdrive > 0 ? 50 : 44) * CAR.boostTop : 28 * CAR.top;
    let spd = Math.hypot(P.vx, P.vz);
    if (spd > cap) {
      const k = (cap + (spd - cap) * Math.exp(-3 * dt)) / spd;
      P.vx *= k; P.vz *= k;
    }
    P.x += P.vx * dt;
    P.z += P.vz * dt;

    // buildings and the city edge
    const impact = collide(P, CAR_R, 1.45);
    if (contact.hit) {
      const cx = P.x - contact.nx * CAR_R, cz = P.z - contact.nz * CAR_R;
      if (impact > 6) {
        S.shake = Math.max(S.shake, Math.min(0.9, impact * 0.03));
        sfx.thud(impact);
        for (let i = 0; i < 22; i++) fx.emit(cx, rand(0.3, 1.2), cz, contact.nx * 8 + rand(-6, 6), Math.random() * 6, contact.nz * 8 + rand(-6, 6), Math.random() < 0.5 ? C.gold : skinA, 0.6, 0.5);
      } else if (spd > 8 && Math.random() < 0.7) {
        fx.emit(cx, 0.5, cz, contact.nx * 3 + rand(-3, 3), Math.random() * 4, contact.nz * 3 + rand(-3, 3), C.gold, 0.45, 0.35, 3); // scraping a wall
      }
    }

    hitTraffic();
    updateJump(dt);

    // boost pads
    for (const p of pads) {
      p.cd = Math.max(0, p.cd - dt);
      if (p.cd <= 0 && Math.hypot(P.x - p.x, P.z - p.z) < 3.4) {
        p.cd = 1.2;
        P.vx += hx * 24; P.vz += hz * 24;
        S.padBoost = 0.9;
        S.boost = Math.min(BOOST_MAX, S.boost + 25);
        S.shake = Math.max(S.shake, 0.35);
        shockwave(p.x, p.z, 6, C.cyan, 0.4);
        fx.burst(p.x, 0.3, p.z, 40, 14, C.cyan, 0.6, 0.5);
        popup('BOOST!', P.x, 2.4, P.z, '#7ff6ff');
        sfx.pad();
      }
    }

    // drift scoring: sliding sideways at speed builds points, banked when the slide ends
    const lat = Math.hypot(latX, latZ);
    spd = Math.hypot(P.vx, P.vz);
    S.speed = spd;
    if (lat > 5.5 && spd > 12) {
      S.driftScore += lat * dt * 1.6;
      S.driftEnd = 0;
      if (S.driftScore > 4) {
        const el = $('drift');
        el.style.opacity = 1;
        el.textContent = 'DRIFT ' + Math.floor(S.driftScore) + (S.mult > 1 ? '  x' + S.mult : '');
      }
    } else if (S.driftScore > 0) {
      S.driftEnd += dt;
      if (S.driftEnd > 0.3) bankDrift();
    }

    // visuals: body roll into turns, nose up when accelerating, wheels turning
    S.steerVis += (inp.steer * Math.min(1, Math.abs(fSpeed) / 12) - S.steerVis) * Math.min(1, 8 * dt);
    S.pitchVis += ((S.boosting ? -0.08 : inp.thr > 0 ? -0.035 : inp.thr < 0 ? 0.05 : 0) - S.pitchVis) * Math.min(1, 6 * dt);
    const t = performance.now() / 1000;
    car.position.set(P.x, P.y, P.z);
    car.rotation.set(S.pitchVis * 0.6 + (S.airborne ? clamp(-P.vy * 0.025, -0.3, 0.3) : S.rampPitch || 0), S.heading, S.steerVis * 0.1 + clamp((latX * hz - latZ * hx) * 0.008, -0.08, 0.08));
    spinWheels(fSpeed, inp.steer, dt);
    car.updateMatrixWorld();
    blob.position.set(P.x, (S.rampGround || 0) + 0.03, P.z);
    blob.scale.setScalar(1 / (1 + Math.max(0, P.y - (S.rampGround || 0)) * 0.15));
    blob.rotation.z = S.heading;
    car.visible = S.invuln <= 0 || Math.floor(S.invuln * 12) % 2 === 0;
    underLight.intensity = S.boosting ? 18 : 10;

    // light-wall trails
    const ti = clamp((spd - 4) / 26, 0, 1) * (S.boosting ? 1.6 : 1);
    trailAnchors.forEach((a, i) => {
      trails[i].push(car.localToWorld(tmpV.copy(a)));
      trails[i].mat.uniforms.intensity.value = ti;
      trails[i].mat.uniforms.color.value.copy(S.overdrive > 0 ? skinB : skinA);
    });

    // exhaust and drift sparks
    const rate = S.boosting ? 3 : spd > 4 ? 1 : (Math.random() < 0.4 ? 1 : 0);
    for (const p of exhaustPoints) {
      for (let k = 0; k < rate; k++) {
        tmpV.copy(p);
        car.localToWorld(tmpV);
        const back = S.boosting ? 14 : 6;
        fx.emit(tmpV.x, tmpV.y, tmpV.z, -hx * back + rand(-1, 1), Math.random() * 0.8, -hz * back + rand(-1, 1),
          S.boosting ? (Math.random() < 0.5 ? skinA : C.white) : skinB, S.boosting ? 0.9 : 0.55, S.boosting ? 0.45 : 0.3, 3);
      }
    }
    if (lat > 6) {
      for (const side of [-0.8, 0.8]) {
        tmpV.set(side, 0.1, -1.6);
        car.localToWorld(tmpV);
        fx.emit(tmpV.x, 0.3, tmpV.z, rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5), C.smoke, rand(1.2, 2), 0.7, 1.5, -1); // tyre smoke
        if (Math.random() < 0.3) fx.emit(tmpV.x, 0.15, tmpV.z, rand(-1.5, 1.5), Math.random() * 3, rand(-1.5, 1.5), skinA, 0.35, 0.3, 4);
        if (P.y < 0.1) skids.add(side, tmpV.x, tmpV.z, S.heading);
      }
    } else skids.lift();
    sfx.engine(spd, true, S.boosting);
  }

  // ramps: drive up, fly off the top edge, land for air points. The high end and the sides are solid walls.
  function updateJump(dt) {
    const on = rampAt(P.x, P.z);
    let ground = on ? on.h : 0;
    if (on && !S.airborne && on.h - P.y > 0.7) {
      // hit the ramp's side or back: push out the shortest way
      const r = on.r, back = r.L / 2 - on.a, side = r.W / 2 - Math.abs(on.c);
      let nx, nz;
      if (back < side) { nx = r.ux; nz = r.uz; P.x += nx * (back + 0.5); P.z += nz * (back + 0.5); }
      else { const sg = Math.sign(on.c) || 1; nx = -r.uz * sg; nz = r.ux * sg; P.x += nx * (side + 0.5); P.z += nz * (side + 0.5); }
      const vn = P.vx * nx + P.vz * nz;
      if (vn < 0) { P.vx -= nx * vn * 1.4; P.vz -= nz * vn * 1.4; if (-vn > 6) { sfx.thud(-vn); S.shake = Math.max(S.shake, 0.4); } }
      ground = 0;
    }
    S.rampGround = ground;
    S.rampPitch = on && !S.airborne ? -Math.atan2(on.r.H, on.r.L) * Math.sign(Math.sin(S.heading) * on.r.ux + Math.cos(S.heading) * on.r.uz) : 0;
    if (S.airborne) {
      P.vy -= 30 * dt;
      P.y += P.vy * dt;
      S.airTime += dt;
      if (P.y <= ground) {
        // landing
        P.y = ground; P.vy = 0; S.airborne = false;
        S.shake = Math.max(S.shake, Math.min(0.6, S.airTime * 0.5));
        fx.burst(P.x, 0.3, P.z, 30, 9, C.smoke, 1.2, 0.6, -1);
        sfx.thud(8 + S.airTime * 8);
        if (S.airTime > 0.35) {
          S.airTotal += S.airTime;
          S.maxAir = Math.max(S.maxAir, S.airTime);
          const pts = Math.round(S.airTime * 90) * S.mult;
          addScore(pts);
          chainAdd();
          S.boost = Math.min(BOOST_MAX, S.boost + 12);
          popup((S.airTime > 1 ? 'BIG AIR +' : 'AIR +') + pts, P.x, 3, P.z, '#7ff6ff', S.airTime > 1 ? 28 : 22);
          if (S.airTime > 1.3) announce('HUGE AIR!', '#00f0ff');
        }
      }
    } else if (ground >= P.y - 0.35) {
      // on the road or climbing a ramp: follow the surface and remember how fast we rise
      P.vy = dt > 0 ? (ground - P.y) / dt : 0;
      P.y = ground;
    } else {
      // the ground fell away under us (off the top of a ramp): take off
      S.airborne = true;
      S.airTime = 0;
      P.vy = Math.min(16, Math.max(P.vy, 0) * 1.2 + 1.5);
    }
  }

  function updateCells(dt, t) {
    for (const c of cells) {
      c.spawn = Math.min(1, c.spawn + dt * 3);
      if (S.state === 'play') {
        const dx = P.x - c.x, dz = P.z - c.z, dist = Math.hypot(dx, dz);
        if (dist > 110) { placeCell(c, 40, 80); continue; } // keep cells around the car as it crosses the city
        if (S.magnet > 0 && dist < 24) { const k = Math.min(1, 30 * dt / Math.max(dist, 0.1)); c.x += dx * k; c.z += dz * k; }
      }
      c.mesh.position.set(c.x, 1.1 + Math.sin(t * 2.5 + c.phase) * 0.25, c.z);
      c.halo.position.set(c.x, 0.04, c.z);
      c.mesh.rotation.y += dt * 2;
      c.mesh.rotation.x = Math.sin(t + c.phase) * 0.4;
      c.mesh.scale.setScalar(c.spawn * (c.gold ? 1.25 : 1));
      const hs = 1 + 0.15 * Math.sin(t * 4 + c.phase);
      c.halo.scale.set(hs, hs, hs);
      if (S.state !== 'play') continue;
      if (Math.hypot(c.x - P.x, c.z - P.z) < 2.4) {
        const pts = (c.gold ? 50 : 10) * S.mult;
        addScore(pts);
        S.boost = Math.min(BOOST_MAX, S.boost + (c.gold ? BOOST_MAX : 18));
        S.cellsTaken++;
        chainAdd();
        fx.burst(c.x, 1.1, c.z, c.gold ? 60 : 30, 10, c.gold ? C.gold : C.cyan, 0.7, 0.6);
        popup('+' + pts, c.x, 2, c.z, c.gold ? '#ffe14f' : '#7ff6ff');
        sfx.pickup(c.gold);
        placeCell(c);
      }
    }
  }

  function updatePower(dt, t) {
    S.magnet = Math.max(0, S.magnet - dt);
    S.overdrive = Math.max(0, S.overdrive - dt);
    if (!powerUp) {
      S.powerTimer -= dt;
      if (S.powerTimer <= 0) { spawnPower(); S.powerTimer = rand(12, 18); }
    } else {
      const p = powerUp;
      p.life -= dt;
      p.g.children[0].rotation.y += dt * 2.5;
      p.g.children[0].rotation.x += dt * 1.3;
      p.g.position.y = 1.4 + Math.sin(t * 3) * 0.25;
      p.g.visible = p.life > 3 || Math.floor(p.life * 8) % 2 === 0;
      if (Math.hypot(p.x - P.x, p.z - P.z) < 2.8) {
        const kind = p.kind;
        fx.burst(p.x, 1.4, p.z, 60, 14, POWERS[kind].color, 0.9, 0.7);
        removePower();
        usePower(kind);
      } else if (p.life <= 0) removePower();
    }
    let html = '';
    if (S.magnet > 0) html += `<div style="color:${POWERS.magnet.css}">MAGNET ${Math.ceil(S.magnet)}</div>`;
    if (S.overdrive > 0) html += `<div style="color:${POWERS.over.css}">OVERDRIVE ${Math.ceil(S.overdrive)}</div>`;
    if (keys3.length) html += `<div style="color:#ffd84f">KEYS ${S.keysGot}/3</div>`;
    const el = $('power');
    if (el.innerHTML !== html) el.innerHTML = html;
    $('boost-fill').classList.toggle('over', S.overdrive > 0);
  }

  function updateDrones(dt, t) {
    for (let i = warnings.length - 1; i >= 0; i--) {
      const w = warnings[i];
      w.t -= dt;
      const big = DRONE_KINDS[w.kind].boss ? 2.4 : 1;
      const s = big * (1 + (1.1 - Math.min(1.1, w.t)) * 0.6);
      w.ring.scale.set(s, s, s);
      w.ring.material.opacity = 0.4 + 0.6 * Math.abs(Math.sin(t * 14));
      if (w.t <= 0) {
        scene.remove(w.ring);
        w.ring.material.dispose();
        warnings.splice(i, 1);
        spawnDrone(w);
      }
    }
    for (const d of drones.slice()) {
      d.hitCd = Math.max(0, d.hitCd - dt);
      d.pulse = Math.max(0, d.pulse - dt);
      let dx = P.x - d.x, dz = P.z - d.z;
      const dist = Math.hypot(dx, dz) || 1;
      dx /= dist; dz /= dist;
      const agility = d.kind === 'hunter' ? 2.4 : d.titan ? 1.1 : 1.7;
      d.vx += (dx * d.speed - d.vx) * Math.min(1, agility * dt);
      d.vz += (dz * d.speed - d.vz) * Math.min(1, agility * dt);
      for (const o of drones) {
        if (o === d) continue;
        const ox = d.x - o.x, oz = d.z - o.z, od = Math.hypot(ox, oz), minD = d.r + o.r + 0.6;
        if (od > 0.01 && od < minD) { d.vx += ox / od * 14 * dt; d.vz += oz / od * 14 * dt; }
      }
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      // drones fly through the streets too: slide along buildings and steer round the corner towards the car
      collide(d, d.r, 1.0);
      if (contact.hit) {
        const tx = -contact.nz, tz = contact.nx;
        const along = dx * tx + dz * tz;
        const sgn = Math.abs(along) > 0.15 ? Math.sign(along) : d.side;
        d.vx += tx * sgn * d.speed * 5 * dt;
        d.vz += tz * sgn * d.speed * 5 * dt;
      }
      const K = DRONE_KINDS[d.kind];
      if (d.kind === 'walker' && (d.mineT -= dt) <= 0) { d.mineT = rand(4, 7); dropMine(d.x - d.vx * 0.2, d.z - d.vz * 0.2); }
      if ((d.kind === 'mother' || d.kind === 'overlord') && (d.fireT -= dt) <= 0 && dist < 80) {
        d.fireT = Math.max(1.2, 2 - S.level * 0.03);
        for (const a of [-0.25, 0, 0.25]) {
          const c = Math.cos(a), s2 = Math.sin(a), tx = (P.x - d.x) * c - (P.z - d.z) * s2, tz = (P.x - d.x) * s2 + (P.z - d.z) * c;
          fireOrb(d.x, 3, d.z, d.x + tx, d.z + tz, 26);
        }
      }
      d.g.position.set(d.x, K.ground ? 0 : K.y + Math.sin(t * 3 + d.phase) * 0.2, d.z);
      if (d.mixer) {
        if (K.near) playAnim(d, dist < (d.titan ? 16 : 10) ? K.near : K.anim);
        d.mixer.update(dt);
      }
      const face = d.kind === 'hunter' || d.kind === 'mother' || d.kind === 'overlord' ? Math.atan2(d.vx, d.vz) : Math.atan2(dx, dz);
      let diff = face - d.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      d.yaw += diff * Math.min(1, 6 * dt);
      d.g.rotation.set(0, d.yaw, d.kind === 'hunter' ? -diff * 0.6 : 0);
      d.g.scale.setScalar(d.scale * (1 + d.pulse));

      const hitDist = CAR_R + d.r;
      const powered = S.boosting || S.boostGrace > 0 || S.padBoost > 0;
      if (dist < hitDist) {
        if (d.titan) {
          if (d.hitCd > 0) continue;
          if (powered) {
            d.hp--;
            d.hitCd = 0.5;
            d.pulse = 0.25;
            P.vx = dx * 22; P.vz = dz * 22; // bounce the car back off the titan
            d.vx -= dx * 14; d.vz -= dz * 14;
            fx.burst(d.x + dx * d.r, 2.5, d.z + dz * d.r, 60, 18, C.purple, 1, 0.6);
            S.shake = Math.max(S.shake, 0.8);
            S.hitStop = 0.08;
            sfx.smash();
            updateBossBar();
            if (d.hp <= 0) killDrone(d);
            else popup('HIT ' + (d.maxHp - d.hp) + '/' + d.maxHp, d.x, 6, d.z, '#d58bff', 24);
          } else if (S.invuln <= 0) {
            d.hitCd = 1;
            if (damagePlayer(dx, dz)) return;
          }
        } else if (powered) {
          killDrone(d);
        } else if (S.invuln <= 0) {
          fx.burst(d.x, d.y, d.z, 60, 16, K.fx, 1.0, 0.7);
          removeDrone(d);
          if (damagePlayer(dx, dz)) return;
        }
      } else if (!d.titan && S.invuln <= 0) {
        // near miss: slip past a drone without touching it
        if (dist < hitDist + 2.2) d.near = true;
        else if (d.near && dist > hitDist + 4.5) {
          d.near = false;
          const pts = 15 * S.mult;
          addScore(pts);
          chainAdd();
          popup('CLOSE CALL +' + pts, P.x, 2.8, P.z, '#b8ffea');
          sfx.near();
        }
      }
    }
  }

  function updateGame(dt, t) {
    S.time += dt;
    S.invuln = Math.max(0, S.invuln - dt);
    if (S.chainTimer > 0) {
      S.chainTimer -= dt;
      if (S.chainTimer <= 0) chainBreak();
    }
    $('chainfill').style.width = (S.chainTimer / 3) * 100 + '%';
    if (S.mode !== 'endless') missionUpdate(dt);
    const lvl = S.mode === 'endless' ? 1 + Math.floor(S.time / 25) : S.level;
    if (lvl !== S.level) {
      S.level = lvl;
      sfx.setIntensity(lvl >= 3 ? 3 : 2);
      if (lvl >= 2) spawnKeys();
      if (lvl % 5 === 0) {
        const boss = (lvl / 5) % 2 === 0 ? 'mother' : 'titan';
        announce('⚠ ' + DRONE_KINDS[boss].boss + ' INCOMING', '#a020ff');
        sfx.alarm();
        spawnWarning(boss);
      } else {
        let msg = 'WAVE ' + lvl;
        if (lvl % 3 === 0 && S.shields < S.maxShields) { S.shields++; renderShields(); msg += ' · +1 SHIELD'; }
        announce(msg, '#00f0ff');
        sfx.wave();
      }
      shockwave(P.x, P.z, 40, C.cyan, 1.4);
    }
    if (S.mode === 'endless') S.spawnTimer -= dt;
    const maxDrones = Math.min(18, 3 + S.level * 2);
    if (S.mode === 'endless' && S.spawnTimer <= 0 && drones.length + warnings.length < maxDrones) {
      const r = Math.random();
      spawnWarning(S.level >= 2 && r < 0.18 ? 'walker' : S.level >= 3 && r < 0.48 ? 'hunter' : 'drone');
      S.spawnTimer = Math.max(0.9, 3.6 - S.level * 0.33);
    }
    // drones left far behind give up and come back nearer
    for (const d of drones.slice()) {
      if (!d.titan && Math.hypot(d.x - P.x, d.z - P.z) > 140) removeDrone(d);
    }
    // turrets dig in from wave 3
    if (S.mode === 'endless') S.turretTimer -= dt;
    if (S.mode === 'endless' && S.level >= 3 && S.turretTimer <= 0) {
      S.turretTimer = rand(6, 10);
      if (turrets.length < Math.min(4, S.level - 2)) spawnTurret();
    }
    updatePlayer(dt);
    updateCells(dt, t);
    updatePower(dt, t);
    updateProps();
    updateKeys(dt, t);
    if (S.state === 'play') updateDrones(dt, t);
    if (S.state === 'play') updateTurrets(dt);
    if (S.state === 'play') updateMines(dt, t);
    $('boost-fill').style.width = (S.boost / BOOST_MAX) * 100 + '%';
  }

  // ---------- camera ----------
  const camBase = new THREE.Vector3(0, 5, -10);
  const look = new THREE.Vector3();
  function angleLerp(a, b, k) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * k;
  }
  // how far the camera can sit behind the car before a building is in the way (0..1 of the wanted distance)
  function cameraRoom(tx, tz) {
    const dx = tx - P.x, dz = tz - P.z, L = Math.hypot(dx, dz);
    for (let s = 1.2; s <= L; s += 0.6) {
      if (solidAt(P.x + dx * s / L, P.z + dz * s / L, 0.9, false)) return Math.max(2.5, s - 0.8) / L;
    }
    return 1;
  }

  function updateCamera(dt, t) {
    if (S.state === 'menu') {
      // showroom: slow orbit around the car in the plaza
      const a = t * 0.3;
      car.position.set(0, 0, 0);
      car.rotation.set(0, Math.PI * 0.15, 0);
      blob.position.set(0, 0.03, 0);
      camBase.set(Math.sin(a) * 7.5, 2.2 + Math.sin(t * 0.5) * 0.6, Math.cos(a) * 7.5);
      camera.position.copy(camBase);
      camera.lookAt(0, 0.5, 0); // the car in the middle of the screen, above the name and the bottom bar
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      return;
    }
    S.camYaw = angleLerp(S.camYaw, S.heading, 1 - Math.exp(-4 * dt));
    const dist = 11.5 + S.boostVis * 2.2;
    const tx = P.x - Math.sin(S.camYaw) * dist, tz = P.z - Math.cos(S.camYaw) * dist;
    camBase.lerp(tmpV.set(tx, 6.6 - S.boostVis * 0.8 + P.y * 0.6, tz), 1 - Math.exp(-8 * dt));
    // never let a building come between the car and the camera
    const room = cameraRoom(camBase.x, camBase.z);
    if (room < 1) {
      camBase.x = P.x + (camBase.x - P.x) * room;
      camBase.z = P.z + (camBase.z - P.z) * room;
      camBase.y = Math.max(camBase.y, 6.6 + (1 - room) * 5);
    }
    camera.position.copy(camBase);
    if (S.shake > 0) {
      const s = save.settings.shake ? S.shake * S.shake * 0.9 : 0;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
      S.shake = Math.max(0, S.shake - dt * 2.2);
    }
    look.set(P.x + Math.sin(S.camYaw) * 5, 0.8 + P.y * 0.8, P.z + Math.cos(S.camYaw) * 5);
    camera.lookAt(look);
    camera.rotateZ(-S.steerVis * 0.04);
    const fov = 62 + S.boostVis * 14;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, 5 * dt);
      camera.updateProjectionMatrix();
    }
  }

  // ---------- world animation ----------
  function updateWorld(dt, t) {
    // move the shadow box with the car, snapped to whole shadow-map texels so shadows don't shimmer
    const texel = (2 * SHADOW_BOX) / sun.shadow.mapSize.x;
    const sx = Math.round(P.x / texel) * texel, sz = Math.round(P.z / texel) * texel;
    sun.target.position.set(sx, 0, sz);
    sun.position.set(sx + SUN_DIR.x * 250, SUN_DIR.y * 250, sz + SUN_DIR.z * 250);
    sky.position.copy(camera.position);
    sky.material.uniforms.time.value = t;
    updateRain(dt);
    chevronTex.offset.y -= dt * 1.6;
    bloom.strength = 0.3 + S.boostVis * 0.15;
  }

  // ---------- street traffic ----------
  function updateTraffic(dt) {
    const playing = S.state === 'play';
    for (const c of trafficCars) {
      if (c.fly) {
        // smashed: tumbling through the air, then back on a road somewhere out of sight
        const f = c.fly;
        f.t -= dt;
        f.vy -= 30 * dt;
        c.x += f.vx * dt; c.z += f.vz * dt; c.y += f.vy * dt;
        f.rx += f.sx * dt; f.rz += f.sz * dt; c.yawVis += f.sy * dt;
        if (c.y < 0) { c.y = 0; f.vy = Math.abs(f.vy) * 0.3; f.vx *= 0.6; f.vz *= 0.6; f.sx *= 0.4; f.sz *= 0.4; f.sy *= 0.5; }
        if (playing && c.y < 5) {
          for (const d of drones.slice()) if (!d.titan && Math.hypot(d.x - c.x, d.z - c.z) < d.r + 2.6) killDrone(d, true);
        }
        if (f.t <= 0) { c.y = 0; spawnTraffic(c, false); }
        drawTraffic(c);
        continue;
      }
      const hx = c.axis === 0 ? c.dir : 0, hz = c.axis === 0 ? 0 : c.dir;
      // keep a gap to the car in front, and stop for the player
      let target = c.cruise;
      if (c.ghost > 0) c.ghost -= dt;
      else if (c.wait > 0) { c.wait -= dt; target = 0; }
      else {
        for (const o of trafficCars) {
          if (o === c || o.fly) continue;
          const dx = o.x - c.x, dz = o.z - c.z, ahead = dx * hx + dz * hz;
          if (ahead > 0 && ahead < 11 && Math.abs(dx * hz - dz * hx) < 2.4) target = Math.min(target, (ahead - 5.5) * 1.6);
        }
        if (playing) {
          const dx = P.x - c.x, dz = P.z - c.z, ahead = dx * hx + dz * hz;
          if (ahead > 0 && ahead < 12 && Math.abs(dx * hz - dz * hx) < 3.2) target = Math.min(target, (ahead - 5) * 1.3);
        }
      }
      target = Math.max(0, target);
      c.speed += (target - c.speed) * Math.min(1, (target < c.speed ? 5 : 1.4) * dt);
      // two cars waiting for each other: one of them drives on
      if (c.speed < 0.4 && c.wait <= 0) { c.stuck = (c.stuck || 0) + dt; if (c.stuck > 3.5) { c.stuck = 0; c.ghost = 1.5; } } else c.stuck = 0;

      // pick straight on or a turn before each crossing (never into the plaza's centre line, k = 5)
      if (!c.decided && (roadC(c.next) - c.pos) * c.dir < 20) {
        c.decided = true;
        const m = c.next, turns = [];
        const straightOk = m + c.dir >= 0 && m + c.dir <= N;
        if (m !== 5) for (const d2 of [-1, 1]) if (c.line + d2 >= 0 && c.line + d2 <= N) turns.push(d2);
        if (turns.length && (!straightOk || Math.random() < 0.4)) {
          const d2 = turns[Math.floor(Math.random() * turns.length)];
          c.turn = { axis: 1 - c.axis, line: m, dir: d2, at: laneCoord(1 - c.axis, m, d2) };
        }
      }
      let np = c.pos + c.dir * c.speed * dt;
      if (c.turn && (np - c.turn.at) * c.dir >= 0) {
        // turn where the two lanes cross, so the car's position stays continuous
        const over = (np - c.turn.at) * c.dir, oldLine = c.line;
        np = laneCoord(c.axis, c.line, c.dir) + c.turn.dir * over;
        c.axis = c.turn.axis; c.line = c.turn.line; c.dir = c.turn.dir;
        c.next = oldLine + c.dir;
        c.turn = null;
        c.decided = false;
      } else if (c.decided && !c.turn && (np - roadC(c.next)) * c.dir >= 0) {
        c.next += c.dir;
        c.decided = false;
      }
      c.pos = np;
      c.x = c.axis === 0 ? c.pos : laneCoord(1, c.line, c.dir);
      c.z = c.axis === 0 ? laneCoord(0, c.line, c.dir) : c.pos;
      c.yaw = c.axis === 0 ? faceTo(c.dir, 0) : faceTo(0, c.dir);
      c.yawVis = angleLerp(c.yawVis, c.yaw, Math.min(1, 7 * dt));
      drawTraffic(c);
    }
  }

  // the car against street traffic: a bump stops them, a boosted hit sends them flying
  function hitTraffic() {
    const powered = S.boosting || S.boostGrace > 0 || S.padBoost > 0;
    for (const c of trafficCars) {
      if (c.fly) continue;
      const hx = Math.sin(c.yawVis), hz = Math.cos(c.yawVis);
      const along = clamp((P.x - c.x) * hx + (P.z - c.z) * hz, -1.4, 1.4);
      const qx = c.x + hx * along, qz = c.z + hz * along;
      const dx = P.x - qx, dz = P.z - qz, d = Math.hypot(dx, dz), rr = CAR_R + 1.35;
      if (d >= rr || d < 1e-4 || P.y > 2.2) continue; // flying over it
      const nx = dx / d, nz = dz / d;
      P.x = qx + nx * rr; P.z = qz + nz * rr;
      const vn = P.vx * nx + P.vz * nz, impact = Math.max(0, -vn);
      if (powered || impact > 22 / CAR.mass) {
        const k = 10 + impact * 0.5;
        c.fly = { t: 2.6, vx: -nx * k + P.vx * 0.35, vz: -nz * k + P.vz * 0.35, vy: 9 + impact * 0.3, rx: 0, rz: 0, sx: rand(-7, 7), sz: rand(-7, 7), sy: rand(-4, 4) };
        c.y = 0.05;
        P.vx *= 0.85; P.vz *= 0.85;
        const pts = 30 * S.mult;
        addScore(pts);
        chainAdd();
        S.boost = Math.min(BOOST_MAX, S.boost + 8);
        S.shake = Math.max(S.shake, 0.7);
        S.hitStop = 0.05;
        fx.burst(qx, 1.2, qz, 50, 16, C.gold, 0.8, 0.6);
        crashDebris(qx, qz, P.vx, P.vz, 4);
        fx.burst(qx, 1.2, qz, 20, 10, C.white, 0.6, 0.4);
        popup('TAKEDOWN +' + pts, c.x, 3, c.z, '#ffd84f', 24);
        S.takedowns++;
        sfx.smash();
      } else {
        if (vn < 0) { P.vx -= nx * vn * 1.5; P.vz -= nz * vn * 1.5; }
        c.wait = 1.2;
        c.speed = 0;
        if (impact > 5) {
          sfx.thud(impact);
          S.shake = Math.max(S.shake, Math.min(0.7, impact * 0.03));
          for (let i = 0; i < 14; i++) fx.emit(qx + nx * 1.3, rand(0.4, 1.2), qz + nz * 1.3, nx * 6 + rand(-5, 5), Math.random() * 5, nz * 6 + rand(-5, 5), C.gold, 0.5, 0.45);
        }
      }
    }
  }

  // index.html?debug: game internals on window.NHD_DEBUG, for testing in the browser console
  if (/[?&]debug(&|=|$)/.test(location.search)) window.NHD_DEBUG = { S, M, P, save, saveGame, startMission, startEndless, missionEnd, gameOver, showMenu, setLook, dailyChallenge, CAMPAIGN };

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  let frameNo = 0;
  function frame() {
    requestAnimationFrame(frame);
    const realDt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    let dt = realDt;
    if (S.hitStop > 0) { S.hitStop -= realDt; dt *= 0.08; }
    else if (S.slowmo > 0) { S.slowmo -= realDt; dt *= 0.35; }

    if (S.state === 'play') {
      updateGame(dt, t);
    } else if (S.state === 'over') {
      S.overTimer -= realDt;
      updateCells(dt, t);
      sfx.engine(0, false, false);
    } else if (S.state === 'menu') {
      updateCells(dt, t);
    }
    if (S.state !== 'paused') {
      fx.update(dt);
      updateShockwaves(dt);
      updateTraffic(dt);
      updateFlyers(dt);
      updateTrain(dt);
      updateOrbs(dt);
    } else {
      sfx.engine(0, false, false);
    }
    S.boostVis += ((S.state === 'play' && (S.boosting || S.padBoost > 0) ? 1 : 0) - S.boostVis) * Math.min(1, 6 * realDt);
    S.hitFlash = Math.max(0, S.hitFlash - realDt * 2.2);
    finalPass.uniforms.amount.value = S.boostVis * 0.012 + S.hitFlash * 0.02;
    finalPass.uniforms.blur.value = S.boostVis * 0.018;
    finalPass.uniforms.hit.value = S.hitFlash;
    finalPass.uniforms.time.value = t;
    drawSpeedLines(S.boostVis);
    updateCamera(realDt, t);
    updateWorld(realDt, t);
    if (S.state !== 'menu' && (frameNo++ % 2 === 0)) drawMinimap(t);
    mm.style.display = S.state === 'menu' ? 'none' : 'block';
    composer.render();
  }
  frame();

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.setSize(w, h);
    fx.mat.uniforms.scale.value = h / 2;
    sizeLines();
  });
})();
