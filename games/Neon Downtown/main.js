// Neon Downtown: an open 3D city to drive, run and fight through: a 40-mission story, a free-roam hustle and a daily sprint.
// 3D models: Kenney City Kits, Quaternius guns and Universal Animation Library, a Poly Haven HDRI (all CC0); people from
// Microsoft Rocketbox (MIT); cars from MaG80's Traffic Car Pack and Comrade1280's civil service vehicles (CC BY 4.0). All are
// packed into models/ by scripts/pack_models.py. The city map is city.js, the missions missions.js.
// A classic script that loads Three.js with import(), so it also runs from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, DRACOLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment, SkeletonUtils, BGU;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/RGBELoader.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/environments/RoomEnvironment.js'),
      import('three/addons/utils/SkeletonUtils.js'),
      import('three/addons/utils/BufferGeometryUtils.js'),
      import('three/addons/loaders/DRACOLoader.js'),
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    DRACOLoader = mods[10].DRACOLoader;
    ({ RGBELoader } = mods[2]);
    ({ EffectComposer } = mods[3]);
    ({ RenderPass } = mods[4]);
    ({ UnrealBloomPass } = mods[5]);
    ({ OutputPass } = mods[6]);
    ({ RoomEnvironment } = mods[7]);
    SkeletonUtils = mods[8];
    BGU = mods[9];
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NDT_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('ndt_loading');

  // ---------- constants ----------
  const CITY = window.NDT_CITY;
  const THEME = window.NDT_THEME || CITY.THEME;
  const NEON = THEME.id === 'neon';
  const { CHAPTERS, MISSIONS, PER, starsFor, dailySprint } = window.NDT_MISSIONS;
  const seeded = CITY.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const ARMOR_COST = 120, REPAIR_COST = 100;
  const PERSON_H = 1.8, CHAR_SCALE = 1; // the Rocketbox people are modelled in metres
  const CAR_SCALE = 1.75; // Car Kit cars are 2.55 units long: about 4.5 m

  // the garage: cars the player can choose as their own ride (the shop sells them)
  const RIDES = [
    { id: 'sedan', price: 0 }, { id: 'hatchback-sports', price: 600 }, { id: 'suv', price: 900 }, { id: 'sedan-sports', price: 1400 },
    { id: 'suv-luxury', price: 2200 }, { id: 'van', price: 1000 }, { id: 'race', price: 3500 }, { id: 'race-future', price: 6000 },
  ];
  // outfits for the player
  const OUTFITS = [
    { id: 'skaterM', body: 'medium', price: 0 }, { id: 'skaterF', body: 'feminine', price: 0 }, { id: 'adventurer', body: 'medium', price: 400 },
    { id: 'criminal', body: 'large', price: 800 }, { id: 'cyborg', body: 'feminine', price: 1500 }, { id: 'civ6', body: 'medium', price: 300 },
    { id: 'civ5', body: 'feminine', price: 300 }, { id: 'gangPurple', body: 'large', price: 1200 },
  ];
  // weapons: damage per hit, shots per second, magazine, spread (radians), range; the shop unlocks them for free roam
  const WEAPONS = [
    { id: 'fists', model: null, dmg: 25, rate: 2.2, mag: 0, spread: 0, range: 1.6, price: 0, icon: '👊' },
    { id: 'pistol', model: 'Pistol_1', dmg: 26, rate: 3.5, mag: 12, spread: 0.02, range: 60, price: 500, icon: '🔫', ammo: 60 },
    { id: 'smg', model: 'SubmachineGun_1', dmg: 15, rate: 11, mag: 30, spread: 0.045, range: 45, price: 1500, icon: '🔫', ammo: 180, auto: true },
    { id: 'shotgun', model: 'Shotgun_1', dmg: 14, pellets: 7, rate: 1.2, mag: 6, spread: 0.12, range: 22, price: 2000, icon: '🔫', ammo: 36 },
    { id: 'rifle', model: 'AssaultRifle2_1', dmg: 24, rate: 8, mag: 30, spread: 0.025, range: 80, price: 3500, icon: '🔫', ammo: 210, auto: true },
    { id: 'sniper', model: 'SniperRifle_1', dmg: 110, rate: 0.8, mag: 5, spread: 0.002, range: 160, price: 5000, icon: '🎯', ammo: 30, zoom: true },
  ];
  const WEAPON = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

  // ---------- save ----------
  const SAVE_KEY = 'neonDowntownSave';
  const STAT_KEYS = ['missions', 'km', 'jobs', 'escapes', 'maxEscape', 'stunts', 'knockouts', 'arrests', 'carsTaken', 'races', 'daily',
    'bestFree', 'starsEarned', 'bought', 'free', 'nearMiss', 'bestJump'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, ride: 'sedan', outfit: 'skaterM',
      owned: { ride: ['sedan'], outfit: ['skaterM', 'skaterF'], weapon: ['fists'] }, boosters: { armor: 2, repair: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, sens: 1 },
    };
  }
  let save = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && raw.v === 1) {
      const f = freshSave();
      save = Object.assign(f, raw);
      save.stats = Object.assign(f.stats, raw.stats || {});
      save.settings = Object.assign(f.settings, raw.settings || {});
      save.owned = Object.assign(f.owned, raw.owned || {});
      save.boosters = Object.assign(f.boosters, raw.boosters || {});
    }
  } catch (e) { /* a broken save starts fresh */ }
  function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }

  const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function weekKey(d = new Date()) {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return dayStr(m);
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---------- XP, levels, quests, gift, achievements ----------
  function levelInfo() {
    let L = 1, xp = save.xp;
    while (xp >= 300 + 150 * L) { xp -= 300 + 150 * L; L++; }
    return { level: L, xp, need: 300 + 150 * L };
  }
  const QUEST_POOL = [
    { id: 'km', stat: 'km', n: [3, 8, 15], key: 'ndt_q_km' },
    { id: 'jobs', stat: 'jobs', n: [3, 6, 10], key: 'ndt_q_jobs' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'ndt_q_stars' },
    { id: 'escapes', stat: 'escapes', n: [1, 3, 5], key: 'ndt_q_escapes' },
    { id: 'stunts', stat: 'stunts', n: [3, 8, 15], key: 'ndt_q_stunts' },
    { id: 'free', stat: 'freeScore', n: [3000, 8000, 15000], key: 'ndt_q_free', max: true },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'ndt_q_wins' },
    { id: 'near', stat: 'nearMiss', n: [10, 25, 50], key: 'ndt_q_near' },
  ];
  const QUEST_COINS = [60, 100, 160], WEEK_COINS = [300, 400, 500];
  function pickQuests(seedStr, mult) {
    const rng = seeded(hash(seedStr)), pool = QUEST_POOL.slice(), list = [];
    for (let i = 0; i < 3; i++) {
      const q = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      list.push({ id: q.id, tier: i, n: q.max ? q.n[i] : q.n[i] * mult, p: 0, claimed: false });
    }
    return list;
  }
  function refreshQuests() {
    const d = dayStr(), w = weekKey();
    if (save.quests.date !== d) save.quests = { date: d, list: pickQuests('q' + d, 1) };
    if (save.weekly.week !== w) save.weekly = { week: w, list: pickQuests('w' + w, 5) };
  }
  const qdef = (q) => QUEST_POOL.find((x) => x.id === q.id);
  const questText = (q) => T(qdef(q).key, { n: fmt(q.n) });
  const questCoins = (q, week) => (week ? WEEK_COINS : QUEST_COINS)[q.tier];
  // record progress for every quest that counts this stat; returns the quests that just finished
  function bump(stat, amount) {
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= q.n) continue;
        q.p = d.max ? Math.max(q.p, amount) : q.p + amount;
        if (q.p >= q.n) { q.p = q.n; done.push({ q, week }); }
      }
    }
    for (const e of done) toast('✅ ' + T('ndt_quest_done', { t: questText(e.q) }));
    return done;
  }
  function claimQuest(q, week) {
    if (q.claimed || q.p < q.n) return;
    q.claimed = true;
    addCoins(questCoins(q, week));
    saveGame();
  }
  const unclaimed = () => [...save.quests.list, ...save.weekly.list].filter((q) => q.p >= q.n && !q.claimed).length;

  function giftInfo() {
    const today = dayStr(), y = new Date(); y.setDate(y.getDate() - 1);
    const streak = save.gift.last === dayStr(y) ? save.gift.streak + 1 : 1;
    return { ready: save.gift.last !== today, streak: save.gift.last === today ? save.gift.streak : streak, coins: 50 + 25 * (Math.min(7, streak) - 1) };
  }
  function claimGift() {
    const g = giftInfo();
    if (!g.ready) return;
    save.gift = { last: dayStr(), streak: g.streak };
    addCoins(g.coins);
    saveGame();
    sfx.coin();
    toast(`🎁 +${g.coins} <span class="coin"></span>`);
    renderMenu();
  }

  const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const chapterStars = (ch) => MISSIONS.filter((m) => m.ch === ch).reduce((a, m) => a + (save.stars[m.id] || 0), 0);
  const lastOf = (ch) => { const l = MISSIONS.filter((m) => m.ch === ch); return l[l.length - 1]; };
  const chapterOpen = (ch) => ch === 1 || (chapterOpen(ch - 1) && chapterStars(ch - 1) >= CHAPTERS[ch - 1].needStars && !!save.stars[lastOf(ch - 1).id]);
  // stars of one city (Neon Downtown's ids are '<chapter>-<n>', the other cities' '<city>-<n>')
  const CITIES = window.NDT_CITIES || { ORDER: ['neon'], T: { neon: THEME } };
  const cityStars = (id) => Object.keys(save.stars).filter((k) => (id === 'neon' ? /^\d+-\d+$/.test(k) : k.startsWith(id + '-'))).reduce((a, k) => a + save.stars[k], 0);
  const cityMax = (id) => (id === 'neon' ? 120 : PER * 3);
  const mLabel = (m) => (NEON ? `${m.ch}-${m.n}` : `${THEME.icon} ${m.n}`);
  try { localStorage.setItem('ndt_city', THEME.id); } catch (e) { /* private mode */ }
  const cityOpen = (id) => DEBUG || totalStars() >= (CITIES.T[id].needStars || 0);
  const chapterDone = (ch) => MISSIONS.filter((m) => m.ch === ch).every((m) => save.stars[m.id]);
  function missionOpen(m) {
    if (!chapterOpen(m.ch)) return false;
    if (m.n === 1) return true;
    const prev = MISSIONS.find((o) => o.ch === m.ch && o.n === m.n - 1);
    return !prev || !!save.stars[prev.id];
  }
  function nextMission() {
    for (const m of MISSIONS) if (missionOpen(m) && !save.stars[m.id]) return m;
    for (const m of MISSIONS) if (missionOpen(m) && save.stars[m.id] < 3) return m;
    return MISSIONS[MISSIONS.length - 1];
  }

  const ACH = [
    ['first', (s) => s.missions >= 1, 30], ['km50', (s) => s.km >= 50, 150], ['km500', (s) => s.km >= 500, 500],
    ['jobs25', (s) => s.jobs >= 25, 150], ['escape5', (s) => s.maxEscape >= 5, 400], ['escapes10', (s) => s.escapes >= 10, 150],
    ['stunt', (s) => s.bestJump >= 30, 120], ['near100', (s) => s.nearMiss >= 100, 150], ['cars25', (s) => s.carsTaken >= 25, 150],
    ...[1, 2, 3, 4, 5].map((ch) => ['ch' + ch, () => Array.from({ length: PER }, (_, i) => `${ch}-${i + 1}`).every((id) => save.stars[id]), 150 + 50 * ch, { key: 'ndt_ch' + ch }]),
    ...CITIES.ORDER.filter((k) => k !== 'neon').map((k) => ['city_' + k, () => Array.from({ length: PER }, (_, i) => `${k}-${i + 1}`).every((id) => save.stars[id]), 300, { key: 'ndt_city_' + k }]),
    ['stars60', () => totalStars() >= 60, 250], ['stars120', () => totalStars() >= 120, 1000],
    ['f10k', (s) => s.bestFree >= 10000, 150], ['f50k', (s) => s.bestFree >= 50000, 500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('ndt_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('ndt_ach_chapter_d') : T('ndt_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('ndt_ach_done', { t: achName(a), c: a[2] }));
    }
    return got;
  }
  function addCoins(n) { save.coins += n; }
  function addXp(n) {
    const before = levelInfo().level;
    save.xp += n;
    const after = levelInfo().level;
    let bonus = 0;
    for (let L = before + 1; L <= after; L++) bonus += 100 + 25 * L;
    save.coins += bonus;
    return after > before ? { level: after, bonus } : null;
  }

  // ---------- renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9ec9ff');
  scene.fog = new THREE.Fog('#9ec9ff', 120, 250);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 320);
  camera.position.set(0, 30, 40);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: isTouch ? 0 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#5a5a6a', 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 220 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  // the player's headlights at night
  const headlight = new THREE.SpotLight('#fff4d6', 0, 46, 0.55, 0.5, 1.2);
  scene.add(headlight, headlight.target);

  // image-based lighting: the Poly Haven HDRI (or a generated room when the page runs from disk)
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  if (location.protocol !== 'file:') {
    new RGBELoader().load('models/room.hdr', (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    }, undefined, () => { /* keep the generated room */ });
  }

  // ---------- looks: the time of day ----------
  const LOOKS = {
    day: { sky: '#9ec9ff', fog: '#b4d4f5', hemi: 1.15, sun: 2.5, sunCol: '#fff1dc', sunDir: [0.45, 1, 0.3], exp: 0.95, night: 0, glow: 0 },
    evening: { sky: '#ff9a76', fog: '#e8907a', hemi: 0.75, sun: 2.0, sunCol: '#ffb070', sunDir: [-0.8, 0.45, 0.35], exp: 0.92, night: 0.35, glow: 0.5 },
    night: { sky: '#0b1030', fog: '#141a3e', hemi: 0.38, sun: 0.4, sunCol: '#8fa8ff', sunDir: [0.3, 1, -0.4], exp: 0.88, night: 1, glow: 1 },
    neon: { sky: '#1a0b3a', fog: '#2a1050', hemi: 0.42, sun: 0.45, sunCol: '#c08cff', sunDir: [-0.3, 1, 0.4], exp: 0.9, night: 1, glow: 1.25 },
    // the other cities' own light
    desert: { sky: '#f2b56b', fog: '#e9b27a', hemi: 0.95, sun: 2.6, sunCol: '#ffd29a', sunDir: [-0.7, 0.6, 0.35], exp: 0.95, night: 0.15, glow: 0.2 },
    smog: { sky: '#a7a98f', fog: '#9b9c84', hemi: 0.85, sun: 1.3, sunCol: '#e8e2c0', sunDir: [0.4, 1, -0.3], exp: 0.92, night: 0.3, glow: 0.4 },
    golden: { sky: '#ffcf8a', fog: '#f4c58f', hemi: 1.0, sun: 2.4, sunCol: '#ffd9a0', sunDir: [0.75, 0.55, -0.3], exp: 0.95, night: 0.1, glow: 0.15 },
    snow: { sky: '#c9d8ea', fog: '#d7e2ef', hemi: 1.25, sun: 1.6, sunCol: '#f4f7ff', sunDir: [0.3, 1, 0.5], exp: 0.9, night: 0.2, glow: 0.35 },
  };
  let look = LOOKS.day, lookId = 'day';
  function setLook(id) {
    lookId = id;
    look = LOOKS[id] || LOOKS.day;
    scene.background.set(look.sky);
    scene.fog.color.set(look.fog);
    hemi.intensity = look.hemi;
    sun.intensity = look.sun;
    sun.color.set(look.sunCol);
    renderer.toneMappingExposure = look.exp;
    windowMat.forEach((m) => { m.emissiveIntensity = look.night * 0.5; });
    lampMat.opacity = look.glow * 0.55;
    lampBulb.emissiveIntensity = look.glow * 3;
    glowGroup.visible = look.glow > 0;
    headlight.intensity = look.night > 0.3 ? 60 : 0;
  }

  // ---------- 3D models ----------
  const gltfLoader = new GLTFLoader();
  // the cars are Draco-compressed; the decoder comes from the same CDN as three.js
  gltfLoader.setDRACOLoader(new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/'));
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NDT_KIT) return resolve(window.NDT_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NDT_KIT ? resolve(window.NDT_KIT) : reject(new Error('kit-data')));
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return kitData;
  }
  function loadCityData(name) {
    return new Promise((resolve, reject) => {
      if (window.NDT_KIT_X && window.NDT_KIT_X[name]) return resolve(window.NDT_KIT_X);
      const s = document.createElement('script');
      s.src = `models/kit-${name}.js`;
      s.onload = () => resolve(window.NDT_KIT_X);
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  function loadGlb(name) {
    return new Promise((resolve, reject) => {
      const fallback = () => (name.startsWith('bld-') ? loadCityData(name) : loadKitData()).then((all) => {
        const bin = Uint8Array.from(atob(all[name]), (ch) => ch.charCodeAt(0));
        gltfLoader.parse(bin.buffer, '', resolve, reject);
      }).catch(reject);
      if (location.protocol === 'file:') return fallback();
      gltfLoader.load(`models/${name}.glb`, resolve, undefined, fallback);
    });
  }
  // the women's avatars have their own skeleton proportions, so their own copy of every clip (named f_<clip>)
  const FEMALE = new Set(['cyborg', 'skaterF', 'humanF', 'civ1', 'civ3', 'civ4', 'civ5', 'civ8']);
  const kit = {};
  let clips = {};
  const horseClips = {}; // Frontier Town: the horse's own clips (walk, gallop, idle, death …) from its city bundle
  try {
    const files = ['city', 'cars', 'people', 'guns', 'clips'];
    if (THEME.bundle) files.push(THEME.bundle);
    const loaded = await Promise.all(files.map(loadGlb));
    files.forEach((f, i) => {
      if (f === 'clips') { for (const a of loaded[i].animations) clips[a.name] = a; return; }
      if (f === THEME.bundle) { f = 'bld'; for (const a of loaded[i].animations) if (a.name.startsWith('horse_')) horseClips[a.name.slice(6)] = a; }
      kit[f] = {};
      for (const c of loaded[i].scene.children) kit[f][c.name.replace(/_\d+$/, '')] = c;
    });
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  const ENV_I = 0.5;

  // one model as baked geometry parts (node transforms in), keeping position, normal and uv
  const bakedCache = new Map();
  function baked(name, src) {
    if (bakedCache.has(name)) return bakedCache.get(name);
    src.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
    const parts = [];
    src.traverse((o) => {
      if (!o.isMesh) return;
      let g = o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.index) g = BGU.mergeVertices(g);
      parts.push({ g, m: o.material });
    });
    bakedCache.set(name, parts);
    return parts;
  }

  // the city's materials: one per colour atlas (the three city kits), with lit windows at night
  const cityMats = new Map(), windowMat = [];
  function cityMat(src) {
    const key = src.map ? src.map.uuid : src.uuid;
    if (cityMats.has(key)) return cityMats.get(key);
    const m = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.75, metalness: 0.05, envMapIntensity: ENV_I });
    // windows: the atlas's blue pixels glow warm at night
    const img = src.map && src.map.image;
    if (img && img.width) {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const r = d.data[i], gg = d.data[i + 1], b = d.data[i + 2];
        const win = b > 140 && b > r + 45 && b > gg + 15;
        d.data[i] = win ? 255 : 0; d.data[i + 1] = win ? 214 : 0; d.data[i + 2] = win ? 150 : 0;
      }
      g.putImageData(d, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = src.map.flipY;
      m.emissiveMap = t;
      m.emissive = new THREE.Color('#ffffff');
      m.emissiveIntensity = 0;
      windowMat.push(m);
    }
    cityMats.set(key, m);
    return m;
  }

  // the other cities' models: their own textures; glow maps (Neon Sprawl's windows and signs) light up at night
  const bldMats = new Map();
  function bldMat(src) {
    if (bldMats.has(src.uuid)) return bldMats.get(src.uuid);
    const m = new THREE.MeshStandardMaterial({ map: src.map || null, color: src.color ? src.color.clone() : new THREE.Color('#ffffff'), roughness: 0.82,
      metalness: Math.min(src.metalness || 0, 0.2), envMapIntensity: ENV_I, transparent: false, alphaTest: src.alphaTest || (src.transparent ? 0.5 : 0),
      side: src.alphaTest || src.transparent ? THREE.DoubleSide : THREE.FrontSide });
    if (src.map && THEME.id === 'sprawl') { src.map.magFilter = THREE.NearestFilter; src.map.minFilter = THREE.NearestMipmapLinearFilter; }
    if (src.emissiveMap) {
      m.emissiveMap = src.emissiveMap;
      m.emissive = new THREE.Color('#ffffff');
      m.emissiveIntensity = 0;
      windowMat.push(m);
    }
    bldMats.set(src.uuid, m);
    return m;
  }
  // roads in the dusty, cobbled and snowy cities: the asphalt tinted (and its markings painted over where `plain`)
  const roadMats = new Map();
  function roadMat(src) {
    if (roadMats.has(src.uuid)) return roadMats.get(src.uuid);
    const base = cityMat(src);
    const m = THEME.road.plain ? new THREE.MeshStandardMaterial({ color: THEME.road.tint, roughness: 0.95, envMapIntensity: ENV_I }) : base.clone();
    if (!THEME.road.plain) m.color = new THREE.Color(THEME.road.tint);
    roadMats.set(src.uuid, m);
    return m;
  }

  // ---------- the city: instanced models; only the ones near the camera are drawn ----------
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  const instSets = []; // { meshes: [InstancedMesh], items: [{x, z, matrix}] }
  function instancer(name, src, items, opts = {}) {
    const parts = baked(name, src);
    const set = { meshes: [], items };
    for (const { g, m } of parts) {
      const im = new THREE.InstancedMesh(g, opts.material || (opts.own ? bldMat(m) : opts.road ? roadMat(m) : cityMat(m)), items.length);
      im.castShadow = opts.shadow !== false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      cityGroup.add(im);
      set.meshes.push(im);
    }
    set.radius = opts.radius || 0;
    instSets.push(set);
    return set;
  }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function itemMatrix(x, y, z, rot, s, sy) {
    _q.setFromAxisAngle(_up, rot);
    _s.set(s, sy || s, s);
    _p.set(x, y, z);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }
  // group the city's tiles and objects by model
  {
    const byModel = new Map();
    const add = (m, it) => { if (!byModel.has(m)) byModel.set(m, []); byModel.get(m).push(it); };
    for (const t of CITY.tiles) add(t.m, { x: t.x, z: t.z, matrix: itemMatrix(t.x, 0, t.z, t.rot, CITY.TILE) });
    for (const o of CITY.objects) add(o.m, { x: o.x, z: o.z, matrix: itemMatrix(o.x, o.y, o.z, o.rot, o.s) });
    for (const [m, items] of byModel) {
      const own = m[0] === '@';
      const src = own ? kit.bld && kit.bld[m.slice(1)] : kit.city[m];
      if (!src) { console.warn('no model', m); continue; }
      const fp = CITY.FP[m];
      const big = own ? !!fp && Math.max(fp[0], fp[1], fp[2]) > 5 : /building|tree/.test(m);
      instancer(m, src, items, { radius: big ? 30 : 8, shadow: big || /light|traffic|planter|box|dumpster/.test(m), own,
        road: !own && !!THEME.road && /^(road|tile)-/.test(m) && !/slant/.test(m) });
    }
  }
  // the ground: paving on city blocks, grass in parks and gardens, a field beyond the edge
  {
    const GC = THEME.ground || {};
    const pave = new THREE.MeshStandardMaterial({ color: GC.pave || '#b9b4c8', roughness: 0.9 });
    const grass = new THREE.MeshStandardMaterial({ color: GC.grass || '#6fae5a', roughness: 1 });
    const walk = new THREE.MeshStandardMaterial({ color: GC.walk || '#cfcadb', roughness: 0.9 });
    const geo = { pave: [], grass: [], walk: [] };
    const box = (list, x0, z0, x1, z1, y) => { const g = new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0); g.translate((x0 + x1) / 2, y - 0.15, (z0 + z1) / 2); list.push(g); };
    for (const b of CITY.blocks) {
      const green = ['park', 'stunt', 'suburb', 'home'].includes(b.kind) || (['suburb', 'houses'].includes(b.district) && !['hospital', 'police', 'parking'].includes(b.kind));
      if (green) {
        box(geo.grass, b.x0 + 3.2, b.z0 + 3.2, b.x1 - 3.2, b.z1 - 3.2, CITY.CURB + 0.01);
        box(geo.walk, b.x0, b.z0, b.x1, b.z1, CITY.CURB);
      } else box(geo.pave, b.x0, b.z0, b.x1, b.z1, CITY.CURB);
    }
    for (const [k, mat] of [['pave', pave], ['grass', grass], ['walk', walk]]) {
      const mesh = new THREE.Mesh(BGU.mergeGeometries(geo[k]), mat);
      mesh.receiveShadow = true;
      cityGroup.add(mesh);
    }
    const field = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: GC.field || '#5f8f52', roughness: 1 }));
    field.rotation.x = -Math.PI / 2;
    field.position.y = -0.03;
    field.receiveShadow = true;
    cityGroup.add(field);
  }
  // street lamps at night: a glowing bulb and a pool of light on the ground under each
  const glowGroup = new THREE.Group();
  scene.add(glowGroup);
  const lampMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,220,160,1)'); gr.addColorStop(0.5, 'rgba(255,190,120,.35)'); gr.addColorStop(1, 'rgba(255,170,100,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true });
  })();
  const lampBulb = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffd08a', emissiveIntensity: 0 });
  {
    const pool = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2);
    const items = CITY.lights.map((l) => ({ x: l.x, z: l.z, matrix: itemMatrix(l.x, 0.05, l.z, 0, 1) }));
    const set = { meshes: [new THREE.InstancedMesh(pool, lampMat, items.length)], items, radius: 5 };
    for (const s of [set]) { s.meshes[0].frustumCulled = false; s.meshes[0].count = 0; glowGroup.add(s.meshes[0]); instSets.push(s); }
  }
  // draw only what is near the camera (the fog hides the rest)
  const _fwd = new THREE.Vector3();
  function cullCity(force) {
    const cx = camera.position.x, cz = camera.position.z;
    camera.getWorldDirection(_fwd);
    const R = save.settings.quality === 'low' ? 170 : 240;
    for (const set of instSets) {
      let n = 0;
      for (const it of set.items) {
        const dx = it.x - cx, dz = it.z - cz, d2 = dx * dx + dz * dz;
        if (d2 > (R + set.radius) * (R + set.radius)) continue;
        // behind the camera and not close: skip
        if (d2 > 900 && dx * _fwd.x + dz * _fwd.z < -Math.sqrt(d2) * 0.35 - set.radius) continue;
        for (const im of set.meshes) im.setMatrixAt(n, it.matrix);
        n++;
      }
      for (const im of set.meshes) { im.count = n; im.instanceMatrix.needsUpdate = true; }
    }
  }

  // ---------- people: Microsoft Rocketbox avatars, one model per skin id, Quaternius clips retargeted onto them ----------
  const UPPER = new Set(['Spine', 'Chest', 'UpperChest', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'RightShoulder', 'RightArm', 'RightForeArm']);
  const isUpper = (bone) => UPPER.has(bone) || /^(Left|Right)Hand/.test(bone) || bone.startsWith('Face_');
  // the loader made bone names unique across all the rigs in a file (Hips_1, Hips_2): one set of names for the shared clips
  const boneName = (n) => n.replace(/_\d+$/, '');
  // clips without root drift; the upper body of "shoot" and "punch", the legs of the moves (to aim while walking)
  const clipSets = { m: {}, f: {} };
  {
    for (const [full, c] of Object.entries(clips)) {
      const set = full.startsWith('f_') ? clipSets.f : clipSets.m, n = full.replace(/^f_/, '');
      const tracks = [];
      for (const t of c.tracks) {
        const dot = t.name.lastIndexOf('.'), bone = boneName(t.name.slice(0, dot)), prop = t.name.slice(dot);
        if (prop === '.position' && bone !== 'Hips') continue;
        const t2 = t.clone(); t2.name = bone + prop; tracks.push(t2);
      }
      set[n] = new THREE.AnimationClip(n, c.duration, tracks);
    }
    for (const set of Object.values(clipSets)) {
      const part = (n, upper) => new THREE.AnimationClip(n + (upper ? '_up' : '_legs'), set[n].duration,
        set[n].tracks.filter((t) => isUpper(t.name.split('.')[0]) === upper));
      for (const n of ['shoot', 'punch']) set[n + '_up'] = part(n, true);
      for (const n of ['idle', 'walk', 'run']) set[n + '_legs'] = part(n, false);
    }
    clips = clipSets.m;
  }
  for (const m of Object.values(kit.people)) {
    m.traverse((o) => {
      if (o.isBone || o.type === 'Object3D') o.name = boneName(o.name);
      if (o.isMesh) {
        const mat = o.material;
        mat.envMapIntensity = ENV_I;
        // hair, lashes and other cut-out parts: alpha test instead of blending (no sorting problems)
        if (mat.name.endsWith('-cutout') || mat.transparent) { mat.transparent = false; mat.alphaTest = 0.5; mat.depthWrite = true; mat.side = THREE.DoubleSide; }
      }
    });
  }
  // guns as models scaled to a real length, held in the right hand
  const GUN_LEN = { Pistol_1: 0.24, Revolver_1: 0.28, SubmachineGun_1: 0.42, Shotgun_1: 1.0, AssaultRifle2_1: 0.9, SniperRifle_1: 1.15 };
  const gunProto = {};
  for (const w of WEAPONS) {
    const gm = w.model && (kit.guns[w.model] || kit.guns[w.model.replace(/_\d+$/, '')]);
    if (!gm) continue;
    const src = gm.clone();
    const box = new THREE.Box3().setFromObject(src);
    const size = box.getSize(new THREE.Vector3());
    const len = Math.max(size.x, size.y, size.z);
    const g = new THREE.Group();
    src.position.sub(box.getCenter(new THREE.Vector3()));
    g.add(src);
    g.scale.setScalar(GUN_LEN[w.model] / len);
    src.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material.envMapIntensity = 0.8; } });
    // the long side of the model along the arm's direction (found by looking at the models: the barrel is along +x)
    g.userData.long = size.x >= size.z ? 'x' : 'z';
    g.userData.len = GUN_LEN[w.model];
    gunProto[w.id] = g;
  }

  const people = []; // every person in the world (the player too)
  function makePerson(skin, body = 'medium', opts = {}) {
    const src = kit.people[skin] || kit.people.humanM;
    const root = new THREE.Group();
    const model = SkeletonUtils.clone(src);
    model.scale.setScalar(CHAR_SCALE);
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    root.add(model);
    scene.add(root);
    const mixer = new THREE.AnimationMixer(model);
    const p = {
      root, model, mixer, actions: {}, anim: '', upper: '', skin, body, kind: opts.kind || 'ped',
      x: 0, z: 0, y: CITY.CURB, vy: 0, rot: 0, vx: 0, vz: 0, hp: opts.hp || 50, maxHp: opts.hp || 50, armor: 0,
      down: false, downT: 0, fade: 1, weapon: opts.weapon || 'fists', gun: null, hand: model.getObjectByName('RightHand'),
      spine: model.getObjectByName('Chest'), aimPitch: 0, inCar: null, alive: true, t: Math.random() * 10, cool: 0, ai: opts.ai || null,
    };
    for (const [n, c] of Object.entries(FEMALE.has(skin) ? clipSets.f : clipSets.m)) p.actions[n] = mixer.clipAction(c);
    for (const n of ['death', 'jump', 'punch', 'kick', 'attack']) { p.actions[n].setLoop(THREE.LoopOnce); p.actions[n].clampWhenFinished = true; }
    p.actions.punch_up.setLoop(THREE.LoopOnce);
    p.actions.shoot_up.setLoop(THREE.LoopRepeat);
    setAnim(p, 'idle', 0);
    setWeapon(p, p.weapon);
    people.push(p);
    return p;
  }
  // the full-body animation (or the legs only while aiming) with a short cross-fade
  function setAnim(p, name, fade = 0.2) {
    const legs = p.upper && (name === 'idle' || name === 'walk' || name === 'run') ? name + '_legs' : name;
    if (p.anim === legs) return;
    const next = p.actions[legs];
    if (!next) return;
    const prev = p.actions[p.anim];
    next.reset().setEffectiveWeight(1).play();
    if (prev && fade > 0) prev.crossFadeTo(next, fade, false);
    else if (prev) prev.stop();
    p.anim = legs;
  }
  // an upper-body pose on top (aiming, punching), or none
  function setUpper(p, name) {
    if (p.upper === name) return;
    if (p.upper) p.actions[p.upper].fadeOut(0.15);
    p.upper = name;
    if (name) p.actions[name].reset().fadeIn(0.1).play();
    // swap the legs between the full and the legs-only clip (and let the old one go: left playing, it mixed
    // half and half with the upper-body pose, and a punch went out to the side)
    const old = p.anim, base = old.replace('_legs', '');
    p.anim = '';
    setAnim(p, base, 0.1);
    if (old && old !== p.anim && p.actions[old]) p.actions[old].fadeOut(0.1);
  }
  function setWeapon(p, id) {
    p.weapon = id;
    if (p.gun) { p.gun.parent && p.gun.parent.remove(p.gun); p.gun = null; }
    if (!gunProto[id] || !p.hand) return;
    const g = gunProto[id].clone();
    // the hand bone sits inside the scaled model: undo that scale, then point the barrel forward out of the fist
    g.scale.multiplyScalar(1 / CHAR_SCALE);
    g.rotation.set(0, -Math.PI / 2, -Math.PI / 2);
    g.position.set(0, 0.25, 0.05);
    p.hand.add(g);
    p.gun = g;
  }
  // aiming: the arms point where the person aims (the clips hold the gun low); the gun lies along the aim
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _adir = new THREE.Vector3(), _dl = new THREE.Vector3(), _gx = new THREE.Vector3(), _gy = new THREE.Vector3(), _gz = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _mb = new THREE.Matrix4();
  function aimBone(bone, child, dir) {
    bone.getWorldPosition(_a);
    child.getWorldPosition(_b);
    _b.sub(_a).normalize();
    _q1.setFromUnitVectors(_b, dir);
    bone.getWorldQuaternion(_q2).premultiply(_q1);
    bone.parent.getWorldQuaternion(_q3).invert();
    bone.quaternion.copy(_q3.multiply(_q2));
    bone.updateMatrixWorld(true);
  }
  // the right cross is thrown from a stance turned to the right, and the legs' own clip sways the hips: the upper
  // body turns so the shoulders face a set angle from where the person faces, and the fist lands in front
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const PUNCH_FACE = 0.65;
  function twistPunch(p) {
    const B = p.punchBones || (p.punchBones = { sp: p.model.getObjectByName('Spine'), ls: p.model.getObjectByName('LeftShoulder'), rs: p.model.getObjectByName('RightShoulder') });
    const w = p.actions.punch_up.getEffectiveWeight();
    if (!B.sp || !B.ls || !B.rs || w <= 0) return;
    p.model.updateMatrixWorld(true);
    B.ls.getWorldPosition(_a); B.rs.getWorldPosition(_b);
    const lx = _a.x - _b.x, lz = _a.z - _b.z; // right shoulder to left shoulder
    const face = Math.atan2(-lz, lx);
    _q1.setFromAxisAngle(_yAxis, angDiff(face, p.rot + PUNCH_FACE) * w);
    B.sp.getWorldQuaternion(_q2).premultiply(_q1);
    B.sp.parent.getWorldQuaternion(_q3).invert();
    B.sp.quaternion.copy(_q3.multiply(_q2));
    B.sp.updateMatrixWorld(true);
  }
  function poseArms(p) {
    if (p.upper === 'punch_up') twistPunch(p);
    if (!p.gun && p.upper !== 'shoot_up') return;
    if (!p.bones) {
      const b = (n) => p.model.getObjectByName(n);
      p.bones = { ra: b('RightArm'), rf: b('RightForeArm'), rh: b('RightHand'), la: b('LeftArm'), lf: b('LeftForeArm'), lh: b('LeftHand') };
    }
    const B = p.bones;
    if (!B.ra || !B.rh) return;
    p.model.updateMatrixWorld(true);
    const aiming = p.upper === 'shoot_up';
    const pitch = aiming ? clamp(-(p.aimPitch || 0) * 0.9, -0.8, 0.8) : -0.95;
    const sy = Math.sin(p.rot), cy = Math.cos(p.rot);
    _adir.set(sy * Math.cos(pitch), Math.sin(pitch), cy * Math.cos(pitch)).normalize();
    if (aiming) {
      aimBone(B.ra, B.rf, _adir);
      aimBone(B.rf, B.rh, _adir);
      // the other hand on the gun: the left arm angles in towards it
      if (B.la && p.weapon !== 'pistol') {
        _dl.set(-cy, 0, sy).multiplyScalar(0.55).add(_adir).normalize();
        aimBone(B.la, B.lf, _dl);
        aimBone(B.lf, B.lh, _adir);
      }
    }
    const g = p.gun;
    if (!g) return;
    // the gun's basis: barrel (+x of the model) along the aim, its top up
    _gx.copy(_adir);
    _gy.set(0, 1, 0).addScaledVector(_gx, -_gx.y).normalize();
    _gz.crossVectors(_gx, _gy);
    _mb.makeBasis(_gx, _gy, _gz);
    _q1.setFromRotationMatrix(_mb);
    B.rh.getWorldQuaternion(_q2).invert();
    g.quaternion.copy(_q2.multiply(_q1));
    B.rh.getWorldPosition(_a);
    _a.addScaledVector(_gx, g.userData.len * 0.3).addScaledVector(_gy, 0.04);
    g.position.copy(B.rh.worldToLocal(_a));
  }
  function removePerson(p) {
    scene.remove(p.root);
    p.mixer.stopAllAction();
    const i = people.indexOf(p);
    if (i >= 0) people.splice(i, 1);
    p.alive = false;
  }
  function placePerson(p) {
    p.root.position.set(p.x, p.y, p.z);
    p.root.rotation.y = p.rot;
  }
  // knocked down: falls, lies still, fades away (police get up again)
  function knockDown(p, fromX, fromZ, force = 4) {
    if (p.down || !p.alive) return;
    p.down = true;
    p.downT = 0;
    p.hp = 0;
    setUpper(p, '');
    setAnim(p, 'death', 0.08);
    const d = Math.hypot(p.x - fromX, p.z - fromZ) || 1;
    p.vx = (p.x - fromX) / d * force;
    p.vz = (p.z - fromZ) / d * force;
    p.rot = Math.atan2(fromX - p.x, fromZ - p.z);
  }

  // ---------- cars ----------
  // handling per model: acceleration, top speed (m/s), grip, health, mass
  const CAR_STATS = {
    sedan: { acc: 9, top: 34, grip: 7, hp: 100, mass: 1.0 }, 'sedan-sports': { acc: 13, top: 46, grip: 8.5, hp: 100, mass: 1.0 },
    'hatchback-sports': { acc: 12, top: 42, grip: 9, hp: 90, mass: 0.9 }, suv: { acc: 10, top: 38, grip: 7, hp: 140, mass: 1.3 },
    'suv-luxury': { acc: 11.5, top: 42, grip: 7.5, hp: 140, mass: 1.3 }, taxi: { acc: 9.5, top: 36, grip: 7.5, hp: 110, mass: 1.0 },
    police: { acc: 12, top: 44, grip: 8, hp: 150, mass: 1.2 }, van: { acc: 8, top: 30, grip: 6, hp: 160, mass: 1.5 },
    delivery: { acc: 7.5, top: 30, grip: 6, hp: 160, mass: 1.6 }, 'delivery-flat': { acc: 7.5, top: 30, grip: 6, hp: 150, mass: 1.5 },
    truck: { acc: 6.5, top: 28, grip: 5.5, hp: 220, mass: 2.2 }, 'truck-flat': { acc: 6.5, top: 28, grip: 5.5, hp: 220, mass: 2.0 },
    ambulance: { acc: 9.5, top: 38, grip: 6.5, hp: 180, mass: 1.6 }, firetruck: { acc: 7, top: 32, grip: 5.5, hp: 260, mass: 2.4 },
    'garbage-truck': { acc: 6, top: 26, grip: 5, hp: 260, mass: 2.4 }, race: { acc: 16, top: 54, grip: 10, hp: 90, mass: 0.9 },
    'race-future': { acc: 18, top: 60, grip: 10.5, hp: 100, mass: 0.9 },
    hatch: { acc: 9.5, top: 35, grip: 7.5, hp: 90, mass: 0.9 }, compact: { acc: 8.5, top: 33, grip: 7.5, hp: 85, mass: 0.85 },
    city: { acc: 8.5, top: 33, grip: 7.5, hp: 90, mass: 0.9 }, micro: { acc: 7, top: 28, grip: 7, hp: 70, mass: 0.7 },
    bus: { acc: 5.5, top: 25, grip: 5, hp: 300, mass: 2.8 }, schoolbus: { acc: 5.5, top: 25, grip: 5, hp: 280, mass: 2.6 },
  };
  // which model each kind uses (files in models/cars.glb; t00..t10 = Traffic Car Pack, the rest = civil service vehicles)
  const CAR_MODEL = {
    sedan: 't10', 'sedan-sports': 't02', 'hatchback-sports': 't08', suv: 't01', 'suv-luxury': 't03', van: 't09', race: 't00', 'race-future': 't00',
    hatch: 't04', micro: 't05', compact: 't06', city: 't07',
    taxi: 'taxi', police: 'police-sedan', ambulance: 'ambulance', firetruck: 'fire-truck', 'garbage-truck': 'garbage-truck',
    delivery: 'postvan', 'delivery-flat': 'towtruck', truck: 'rdservtruck', 'truck-flat': 'towtruck', bus: 'citybus', schoolbus: 'school-bus',
  };
  // painted models (their 'paint-…' material takes a colour); the civil vehicles keep their own liveries
  const FIXED_PAINT = { race: '#c8141e', 'race-future': '#9b3dff' };
  const TRAFFIC_KINDS = ['sedan', 'sedan', 'suv', 'taxi', 'taxi', 'hatchback-sports', 'van', 'delivery', 'suv-luxury', 'sedan-sports', 'truck',
    'garbage-truck', 'hatch', 'hatch', 'compact', 'city', 'micro', 'bus', 'schoolbus', 'truck-flat'];
  // everyday car colours: white, silver, grey, black, red, blue, dark green, beige, navy, yellow
  const PAINTS = ['#f2f2f2', '#f2f2f2', '#b9bec4', '#6d7277', '#1c1d20', '#a3171c', '#1f4fa8', '#264d36', '#c9b48f', '#1a2747', '#e0b21c'];
  const carMatCache = new Map();
  function carMaterial(src, paint) {
    if (!src.name || !src.name.startsWith('paint')) return src; // glass, lights, tyres and liveries stay as they are
    const key = src.uuid + paint;
    if (carMatCache.has(key)) return carMatCache.get(key);
    const m = src.clone();
    m.color = new THREE.Color(paint);
    m.envMapIntensity = 1.1;
    m.roughness = 0.28;
    m.metalness = 0.35;
    if (paint === FIXED_PAINT['race-future']) { m.emissive = new THREE.Color('#5a1aff'); m.emissiveIntensity = 0.55; }
    carMatCache.set(key, m);
    return m;
  }
  // ---------- Frontier Town: horses, carts and stagecoaches instead of cars ----------
  // cars become a riding horse, the vans and trucks a one-horse cart, the buses a two-horse stagecoach
  const MOUNTS = !!(kit.bld && kit.bld.horse && kit.bld.stagecoach && kit.bld['cart-a']);
  const mountOf = (kind) => (['bus', 'schoolbus', 'van', 'firetruck', 'ambulance'].includes(kind) ? 'coach'
    : ['taxi', 'delivery', 'delivery-flat', 'truck', 'truck-flat', 'garbage-truck'].includes(kind) ? 'cart' : 'horse');
  const COATS = ['#6b4026', '#6b4026', '#3a2416', '#e8e2d6', '#1d1815', '#9a4f22', '#8d8a86', '#b98a55'];
  const horseMatCache = new Map();
  function horseMaterial(src, coat) {
    const k = src.name === 'Main' ? 1 : src.name === 'Main_Dark' ? 0.55 : src.name === 'Main_Light' ? 1.35 : 0;
    if (!k) return src;
    const key = src.uuid + coat;
    if (!horseMatCache.has(key)) {
      const m = src.clone();
      m.color = new THREE.Color(coat).multiplyScalar(k);
      m.roughness = 0.75; m.metalness = 0;
      horseMatCache.set(key, m);
    }
    return horseMatCache.get(key);
  }
  let SEAT_COACH = 1.5, SEAT_CART = 0.3; // the driver's root on the box (the sitting hips are about 0.45 m above it)
  const HORSE_SCALE = 0.48; // the model is 4.8 units to the ears: about 2.3 m
  function makeHorse(coat) {
    const h = SkeletonUtils.clone(kit.bld.horse);
    h.scale.setScalar(HORSE_SCALE);
    h.traverse((o) => { if (o.isMesh) { o.material = horseMaterial(o.material, coat); o.castShadow = true; o.frustumCulled = false; } });
    const mixer = new THREE.AnimationMixer(h);
    const actions = {};
    for (const [n, c] of Object.entries(horseClips)) actions[n] = mixer.clipAction(c);
    if (actions.death) { actions.death.setLoop(THREE.LoopOnce); actions.death.clampWhenFinished = true; }
    const hs = { obj: h, mixer, actions, anim: '', t: Math.random() * 2 };
    horseAnim(hs, 'idle', 0);
    return hs;
  }
  function horseAnim(hs, name, fade = 0.25) {
    if (hs.anim === name || !hs.actions[name]) return;
    const next = hs.actions[name], prev = hs.actions[hs.anim];
    next.reset().setEffectiveWeight(1).play();
    if (prev && fade > 0) prev.crossFadeTo(next, fade, false); else if (prev) prev.stop();
    if (!prev) next.time = Math.random() * next.getClip().duration;
    hs.anim = name;
  }
  // the vehicle as a group facing +z, centred on its footprint, standing on y = 0; seat = where the driver sits
  function makeMount(type) {
    const obj = new THREE.Group(), horses = [], wheels = [];
    let wheelR = 1;
    const coat = () => COATS[Math.floor(Math.random() * COATS.length)];
    let seat;
    if (type === 'horse') {
      const hs = makeHorse(coat());
      horses.push(hs); obj.add(hs.obj);
      seat = { x: 0, y: 1.1, z: 0.3, ride: true };
    } else {
      const coach = type === 'coach';
      const body = kit.bld[coach ? 'stagecoach' : 'cart-a'].clone(true);
      body.rotation.y = Math.PI; // the model's pole points back
      body.scale.setScalar(coach ? 0.75 : 1.0);
      body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // the wheels are their own nodes (scripts/ndt_wheels_blender.py), turning about their axle (local x)
      body.traverse((o) => { if (/^wheel-/.test(o.name) && !/^wheel-/.test(o.parent.name)) wheels.push(o); });
      wheelR = (coach ? 0.86 * 0.75 : 0.51);
      obj.add(body);
      const b = new THREE.Box3().setFromObject(body);
      const hz = b.max.z + (coach ? 0.5 : 0.9) - 1.3; // the horse's head past the end of the pole or the shafts
      for (const sx of coach ? [-0.62, 0.62] : [0]) {
        const hs = makeHorse(coat());
        hs.obj.position.set(sx, 0, hz);
        horses.push(hs); obj.add(hs.obj);
      }
      seat = coach ? { x: 0.25, y: SEAT_COACH, z: b.max.z - 3.4, box: true } : { x: 0, y: SEAT_CART, z: b.max.z - 2.35, box: true };
    }
    // centre the footprint on the origin (a skinned model's box is not reliable: the horse's measured size instead)
    const bb = new THREE.Box3();
    for (const ch of obj.children) {
      if (horses.some((hs) => hs.obj === ch)) bb.union(new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.93), new THREE.Vector3(0.5, 2.3, 1.62)).translate(ch.position));
      else bb.union(new THREE.Box3().setFromObject(ch));
    }
    const cz = (bb.max.z + bb.min.z) / 2, cx = (bb.max.x + bb.min.x) / 2;
    for (const ch of obj.children) { ch.position.x -= cx; ch.position.z -= cz; }
    seat.x -= cx; seat.z -= cz;
    return { obj, horses, seat, wheels, wheelR, dims: { len: bb.max.z - bb.min.z, wid: Math.max(type === 'horse' ? 1.1 : 0, bb.max.x - bb.min.x), hgt: bb.max.y - bb.min.y } };
  }
  const carDims = {};
  const cars = [];
  function makeCar(kind, x, z, rot, opts = {}) {
    const mount = MOUNTS ? makeMount(mountOf(kind)) : null;
    let obj;
    if (mount) {
      obj = mount.obj;
      carDims['@' + kind] = carDims['@' + kind] || mount.dims;
    } else {
      const src = kit.cars[CAR_MODEL[kind] || kind] || kit.cars[CAR_MODEL.sedan];
      obj = src.clone(true);
      obj.scale.setScalar(CAR_SCALE);
      const paint = opts.paint || FIXED_PAINT[kind] || PAINTS[Math.floor(Math.random() * PAINTS.length)];
      obj.traverse((o) => { if (o.isMesh) { o.material = carMaterial(o.material, paint); o.castShadow = true; o.receiveShadow = true; } });
      if (!carDims[kind]) {
        const b = new THREE.Box3().setFromObject(src);
        carDims[kind] = { len: (b.max.z - b.min.z) * CAR_SCALE, wid: (b.max.x - b.min.x) * CAR_SCALE, hgt: (b.max.y - b.min.y) * CAR_SCALE };
      }
    }
    const root = new THREE.Group();
    const tilt = new THREE.Group();
    tilt.add(obj);
    root.add(tilt);
    scene.add(root);
    // wheel nodes: wheel-front-left, wheel-front-left001 … (the exporter numbers repeated names)
    // steer about the vertical axis first, then roll about the turned axle (Euler order YXZ), or a turned wheel wobbles
    const wheel = (n) => { let w = null; obj.traverse((o) => { if (!w && o.name.startsWith(n)) w = o; }); if (w) w.rotation.order = 'YXZ'; return w; };
    let st = CAR_STATS[kind] || CAR_STATS.sedan;
    if (mount) st = { ...st, top: st.top * 0.8 }; // horses are a little slower
    const c = {
      kind, root, tilt, obj, x, z, y: CITY.groundY(x, z), vy: 0, rot, vx: 0, vz: 0, steer: 0, st, dims: carDims[mount ? '@' + kind : kind],
      hp: st.hp, maxHp: st.hp, driver: null, ai: opts.ai || null, parked: !!opts.parked, air: 0, pitch: 0, roll: 0, wrecked: false,
      wheels: ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right'].map(wheel), spin: 0, smoke: 0, burn: 0,
      id: opts.id || null, siren: !mount && (kind === 'police' || kind === 'ambulance' || kind === 'firetruck'), sirenT: 0, horn: 0, mission: !!opts.mission,
      horses: mount ? mount.horses : null, seat: mount ? mount.seat : null,
    };
    if (mount) { c.wheels = []; c.cartWheels = mount.wheels; c.wheelR = mount.wheelR; }
    if (c.siren) {
      const lb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.2), new THREE.MeshBasicMaterial({ color: '#ff2a4a' }));
      const lr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.2), new THREE.MeshBasicMaterial({ color: '#2a6aff' }));
      lb.position.set(-0.3, c.dims.hgt + 0.05, -0.1); lr.position.set(0.3, c.dims.hgt + 0.05, -0.1);
      c.lightA = lb; c.lightB = lr;
      tilt.add(lb, lr);
      lb.visible = lr.visible = false;
    }
    cars.push(c);
    placeCar(c);
    return c;
  }
  function removeCar(c) {
    scene.remove(c.root);
    const i = cars.indexOf(c);
    if (i >= 0) cars.splice(i, 1);
    if (c.driver && c.driver !== player) removePerson(c.driver);
  }
  function placeCar(c) {
    // the body tips about its centre on the ground: lift it so the low end's wheels stay on the road
    const lift = Math.abs(Math.sin(c.pitch)) * c.dims.len * 0.42 + Math.abs(Math.sin(c.roll)) * c.dims.wid * 0.5;
    c.root.position.set(c.x, c.y + lift, c.z);
    c.root.rotation.y = c.rot;
    c.tilt.rotation.x = -c.pitch;
    c.tilt.rotation.z = c.roll;
    const fl = c.wheels[0], fr = c.wheels[1];
    if (fl) fl.rotation.y = c.steer * 0.5;
    if (fr) fr.rotation.y = c.steer * 0.5;
    for (const w of c.wheels) if (w) w.rotation.x = c.spin;
  }
  const fwdOf = (rot) => [Math.sin(rot), Math.cos(rot)];
  // Frontier Town: the horses walk or gallop with the speed; the driver sits on the horse or on the coach box, in view
  const _seat = new THREE.Vector3(), _fw = new THREE.Vector3(), _sd = new THREE.Vector3(), _dn = new THREE.Vector3(0, -1, 0), _lg = new THREE.Vector3();
  function updateMounts(dt) {
    for (const c of cars) {
      if (!c.horses) continue;
      const near = Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) < 130;
      const sp = carSpeed(c);
      // the body is turned half round, so a wheel rolls forward about its -x
      if (c.cartWheels.length) { c.roll2 = (c.roll2 || 0) - carFwdSpeed(c) * dt / c.wheelR; for (const w of c.cartWheels) w.rotation.x = c.roll2; }
      for (const hs of c.horses) {
        if (!c.wrecked) {
          if (sp < 0.6) horseAnim(hs, 'idle');
          else if (sp < 5) { horseAnim(hs, 'walk'); hs.actions.walk.timeScale = clamp(sp / 2.2, 0.5, 1.8); }
          else { horseAnim(hs, 'gallop'); hs.actions.gallop.timeScale = clamp(sp / 12, 0.75, 1.6); }
        }
        if (near) hs.mixer.update(dt);
      }
      const d = c.driver;
      if (!d || !c.seat) continue;
      d.root.visible = true;
      c.tilt.updateMatrixWorld(true);
      c.tilt.localToWorld(_seat.set(c.seat.x, c.seat.y, c.seat.z));
      d.root.position.copy(_seat);
      d.root.rotation.set(0, c.rot, 0);
      if (d.anim !== 'sit') { d.upper && setUpper(d, ''); setAnim(d, 'sit', 0.15); }
      if (!near) continue;
      d.mixer.update(dt);
      // astride: the thighs down and apart along the horse's flanks, the shins hanging
      if (c.seat.ride) {
        const b = (n) => d.model.getObjectByName(n);
        if (!d.legs) d.legs = { lu: b('LeftUpLeg'), ll: b('LeftLeg'), lf: b('LeftFoot'), ru: b('RightUpLeg'), rl: b('RightLeg'), rf: b('RightFoot') };
        const L = d.legs;
        if (L.lu && L.ll && L.lf && L.ru && L.rl && L.rf) {
          d.model.updateMatrixWorld(true);
          _fw.set(Math.sin(c.rot), 0, Math.cos(c.rot));
          _sd.set(Math.cos(c.rot), 0, -Math.sin(c.rot)); // the rider's left
          for (const [u, l, f, s] of [[L.lu, L.ll, L.lf, 1], [L.ru, L.rl, L.rf, -1]]) {
            aimBone(u, l, _lg.copy(_dn).multiplyScalar(0.75).addScaledVector(_fw, 0.5).addScaledVector(_sd, s * 0.42).normalize());
            aimBone(l, f, _lg.copy(_dn).addScaledVector(_fw, -0.08).addScaledVector(_sd, s * 0.1).normalize());
          }
        }
      }
    }
  }
  const carSpeed = (c) => Math.hypot(c.vx, c.vz);
  const carFwdSpeed = (c) => c.vx * Math.sin(c.rot) + c.vz * Math.cos(c.rot);
  // three circles along the car's length: its shape for collisions
  function carCircles(c) {
    const [fx, fz] = fwdOf(c.rot), r = c.dims.wid / 2, h = c.dims.len / 2 - r;
    return [[c.x + fx * h, c.z + fz * h, r], [c.x, c.z, r], [c.x - fx * h, c.z - fz * h, r]];
  }

  // driving: throttle, brake/reverse, steering, handbrake slides; ramps launch the car; walls and cars stop it
  function driveCar(c, inp, dt) {
    const st = c.st, top = st.top * (inp.boost ? 1.15 : 1) * (c.wrecked ? 0 : 1);
    const [fx, fz] = fwdOf(c.rot);
    const lx = fz, lz = -fx; // sideways
    let vf = c.vx * fx + c.vz * fz, vl = c.vx * lx + c.vz * lz;
    const ground = c.y <= CITY.groundY(c.x, c.z) + 0.05;
    if (ground && !c.wrecked) {
      if (inp.throttle > 0) {
        if (vf < -0.5) vf += 22 * dt * inp.throttle;
        else vf += st.acc * (inp.boost ? 1.4 : 1) * inp.throttle * Math.max(0, 1 - vf / top) * dt * 1.6;
      }
      if (inp.brake > 0) {
        if (vf > 0.5) vf -= 24 * dt * inp.brake;
        else vf -= st.acc * 0.6 * inp.brake * Math.max(0, 1 + vf / (top * 0.3)) * dt;
      }
      if (!inp.throttle && !inp.brake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 3 * dt);
      if (inp.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 7 * dt);
      vf -= vf * Math.abs(vf) * 0.0009 * dt * 60 * 0.016;
      // sideways grip: low with the handbrake (drift)
      const grip = inp.handbrake ? 1.6 : st.grip;
      vl *= Math.exp(-grip * dt);
      // steering: tighter at low speed
      c.steer = lerp(c.steer, inp.steer, Math.min(1, dt * 8));
      const speedK = Math.min(1, Math.abs(vf) / 5);
      const turn = c.steer * (1.9 - 0.95 * Math.min(1, Math.abs(vf) / top)) * speedK * Math.sign(vf) * (inp.handbrake ? 1.35 : 1);
      c.rot += turn * dt;
      c.drift = Math.abs(vl);
    } else if (c.wrecked) {
      vf *= Math.exp(-3 * dt); vl *= Math.exp(-3 * dt);
    }
    const [nfx, nfz] = fwdOf(c.rot);
    c.vx = nfx * vf + nfz * vl;
    c.vz = nfz * vf - nfx * vl;
    moveCar(c, dt);
    c.spin += vf * dt / 0.35;
  }
  // move with gravity, ramps and collisions
  function moveCar(c, dt) {
    const ox = c.x, oz = c.z;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    const g = CITY.groundY(c.x, c.z), g0 = CITY.groundY(ox, oz);
    if (c.y > g + 0.05) {
      // flying
      c.vy -= 24 * dt;
      c.y += c.vy * dt;
      c.air += dt;
      c.pitch = lerp(c.pitch, clamp(c.vy * 0.03, -0.35, 0.35), dt * 3);
      if (c.y <= g) {
        if (c.vy < -9) { damageCar(c, (-c.vy - 9) * 3, null); shake(0.3); sfx.crash(0.6); }
        c.y = g; c.vy = 0;
        if (c.air > 0.6) onLanding(c, c.air);
        c.air = 0;
      }
    } else {
      // on the ground: going up a ramp keeps the climb speed, so the car flies off the top
      const climb = (g - g0) / Math.max(dt, 1e-3);
      c.y = g;
      c.vy = climb > 0.3 ? climb : 0;
      const slope = Math.atan2(g - g0, Math.hypot(c.x - ox, c.z - oz) || 1);
      c.pitch = lerp(c.pitch, slope, Math.min(1, dt * 10));
      c.air = 0;
    }
    // walls
    for (const [cx, cz, r] of carCircles(c)) {
      for (const b of CITY.boxesNear(cx, cz, r + 1)) {
        if (c.y > b.h) continue; // flying over a low prop
        const px = clamp(cx, b.x0, b.x1), pz = clamp(cz, b.z0, b.z1);
        let dx = cx - px, dz = cz - pz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-4) { // the centre is inside: push out the shortest way
          const opts = [[cx - b.x0, -1, 0], [b.x1 - cx, 1, 0], [cz - b.z0, 0, -1], [b.z1 - cz, 0, 1]].sort((a, q) => a[0] - q[0])[0];
          dx = opts[1]; dz = opts[2]; d = 0;
        } else { dx /= d; dz /= d; }
        const push = r - d;
        c.x += dx * push; c.z += dz * push;
        const vn = c.vx * dx + c.vz * dz;
        if (vn < 0) {
          c.vx -= 1.3 * vn * dx; c.vz -= 1.3 * vn * dz;
          if (-vn > 6) { damageCar(c, (-vn - 6) * 2.2, null); sfx.crash(Math.min(1, -vn / 25)); if (c.driver === player) shake(Math.min(0.5, -vn / 40)); spark(px, c.y + 0.6, pz); }
          if (b.kind === 'p' && -vn > 8 && c.driver === player) addFreeScore(10, null);
        }
      }
    }
  }
  function damageCar(c, amount, by) {
    if (c.wrecked) return;
    c.hp -= amount * (c.driver === player ? 0.7 : 1);
    if (c.hp <= 0) wreckCar(c, by);
  }
  // a wrecked car burns, then blows up and knocks down everyone close
  function wreckCar(c, by) {
    if (c.wrecked) return;
    c.hp = 0;
    c.wrecked = true;
    c.burn = 3.2;
    // a horse goes down instead of burning
    if (c.horses) for (const hs of c.horses) horseAnim(hs, 'death', 0.15);
    else c.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.35); } });
    onCarWrecked(c, by);
  }
  function explode(x, y, z) {
    sfx.boom();
    burst(x, y + 1, z, '#ffb347', 40, 9);
    burst(x, y + 1, z, '#ff4f2f', 25, 6);
    shake(Math.max(0, 0.8 - Math.hypot(x - camera.position.x, z - camera.position.z) / 60));
    for (const p of people.slice()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < 7 && !p.inCar) hurtPerson(p, (7 - d) * 22, x, z, 'boom');
    }
    for (const c of cars) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > 0.5 && d < 8) { c.vx += (c.x - x) / d * 8; c.vz += (c.z - z) / d * 8; damageCar(c, (8 - d) * 8, null); }
    }
  }

  // car against car: the circles push apart, the speed goes into the other car, both get dents
  function collideCars(dt) {
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        const ddx = a.x - b.x, ddz = a.z - b.z;
        if (ddx * ddx + ddz * ddz > 64) continue;
        if (Math.abs(a.y - b.y) > 1.6) continue;
        for (const ca of carCircles(a)) for (const cb of carCircles(b)) {
          let dx = ca[0] - cb[0], dz = ca[1] - cb[1];
          const d = Math.hypot(dx, dz), r = ca[2] + cb[2];
          if (d >= r || d < 1e-4) continue;
          dx /= d; dz /= d;
          const ma = a.parked && !a.driver ? a.st.mass * 0.8 : a.st.mass, mb = b.parked && !b.driver ? b.st.mass * 0.8 : b.st.mass;
          const push = (r - d);
          a.x += dx * push * mb / (ma + mb); a.z += dz * push * mb / (ma + mb);
          b.x -= dx * push * ma / (ma + mb); b.z -= dz * push * ma / (ma + mb);
          const rv = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz;
          if (rv < 0) {
            const jimp = -(1.25) * rv / (1 / ma + 1 / mb);
            a.vx += jimp * dx / ma; a.vz += jimp * dz / ma;
            b.vx -= jimp * dx / mb; b.vz -= jimp * dz / mb;
            if (-rv > 4) {
              const dmg = (-rv - 4) * 2;
              damageCar(a, dmg * mb / ma, b.driver); damageCar(b, dmg * ma / mb, a.driver);
              onCarHit(a, b, -rv);
              if (a.driver === player || b.driver === player) { sfx.crash(Math.min(1, -rv / 20)); shake(Math.min(0.4, -rv / 40)); spark((ca[0] + cb[0]) / 2, a.y + 0.6, (ca[1] + cb[1]) / 2); }
            }
            b.parked = false; a.parked = false;
          }
        }
      }
    }
  }
  // cars against people: fast cars knock people down, slow ones push them aside
  function carsHitPeople() {
    for (const c of cars) {
      const sp = carSpeed(c);
      const [fx, fz] = fwdOf(c.rot);
      for (const p of people) {
        if (p.inCar || p.down) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        if (dx * dx + dz * dz > 16) continue;
        if (Math.abs(p.y - c.y) > 2) continue;
        const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        const hl = c.dims.len / 2 + 0.3, hw = c.dims.wid / 2 + 0.3;
        if (Math.abs(along) > hl || Math.abs(side) > hw) continue;
        if (sp > 4.5) {
          hurtPerson(p, sp * 6, c.x - fx * 3, c.z - fz * 3, 'car', c.driver);
          p.vx += c.vx * 0.6; p.vz += c.vz * 0.6;
          c.vx *= 0.92; c.vz *= 0.92;
          if (c.driver === player) sfx.thud();
        } else {
          // push out sideways
          const out = hw - Math.abs(side);
          p.x += fz * Math.sign(side || 1) * out;
          p.z += -fx * Math.sign(side || 1) * out;
        }
      }
    }
  }

  // ---------- input ----------
  const keys = {};
  const inp = { mx: 0, my: 0, fire: false, aim: false, sprint: false, jump: false, hand: false, boost: false };
  let camYaw = 0, camPitch = 0.28, lookIdle = 9; // seconds since the player last moved the camera
  let pointerLocked = false;
  const sens = () => 0.0024 * (save.settings.sens || 1);
  window.addEventListener('keydown', (e) => {
    if (S.state !== 'play') return;
    keys[e.code] = true;
    if (e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Enter') { e.preventDefault(); actionEnter(); }
    if (e.code === 'KeyQ') switchWeapon(-1);
    if (e.code === 'KeyR' && !e.repeat) switchWeapon(1);
    if (/^Digit[1-6]$/.test(e.code)) selectWeapon(+e.code.slice(5) - 1);
    if (e.code === 'KeyH') horn();
    if (e.code === 'KeyM') toggleMap();
    if (e.code === 'KeyC') camMode = (camMode + 1) % 2;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; inp.fire = inp.aim = false; });
  const canvas = renderer.domElement;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    if (S.state !== 'play' || isTouch) return;
    if (!pointerLocked && canvas.requestPointerLock && !DEBUG) { try { canvas.requestPointerLock(); } catch (err) { /* not allowed */ } }
    if (e.button === 0) inp.fire = true;
    if (e.button === 2) inp.aim = true;
    dragLook = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) inp.fire = false; if (e.button === 2) inp.aim = false; dragLook = null; });
  let dragLook = null;
  window.addEventListener('mousemove', (e) => {
    if (S.state !== 'play' || isTouch) return;
    let dx = 0, dy = 0;
    if (pointerLocked) { dx = e.movementX; dy = e.movementY; }
    else if (dragLook) { dx = e.clientX - dragLook.x; dy = e.clientY - dragLook.y; dragLook = { x: e.clientX, y: e.clientY }; }
    else return;
    turnCamera(dx, dy);
  });
  document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });
  canvas.addEventListener('wheel', (e) => { if (S.state === 'play') switchWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
  function turnCamera(dx, dy) {
    camYaw -= dx * sens();
    camPitch = clamp(camPitch + dy * sens(), -0.35, 1.1);
    lookIdle = 0;
  }
  // touch: a stick on the left, drag on the right to look, buttons
  const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
  const lookT = { id: null, x: 0, y: 0 };
  if (isTouch) document.body.classList.add('touch');
  $('touch').addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      const tgt = t.target.closest && t.target.closest('[data-btn]');
      if (tgt) { touchButton(tgt.dataset.btn, true); tgt.classList.add('on'); continue; }
      if (t.clientX < window.innerWidth * 0.42 && stick.id === null) {
        Object.assign(stick, { id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0 });
        const s = $('stick');
        s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px';
        s.classList.add('on');
      } else if (lookT.id === null) Object.assign(lookT, { id: t.identifier, x: t.clientX, y: t.clientY });
    }
    e.preventDefault();
  }, { passive: false });
  $('touch').addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) {
        let dx = t.clientX - stick.x0, dy = t.clientY - stick.y0;
        const d = Math.hypot(dx, dy), R = 55;
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        stick.x = dx / R; stick.y = -dy / R;
        $('knob').style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (t.identifier === lookT.id) {
        turnCamera((t.clientX - lookT.x) * 1.6, (t.clientY - lookT.y) * 1.6);
        lookT.x = t.clientX; lookT.y = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const touchEnd = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').classList.remove('on'); $('knob').style.transform = ''; }
      if (t.identifier === lookT.id) lookT.id = null;
      const tgt = t.target.closest && t.target.closest('[data-btn]');
      if (tgt) { touchButton(tgt.dataset.btn, false); tgt.classList.remove('on'); }
    }
  };
  $('touch').addEventListener('touchend', touchEnd);
  $('touch').addEventListener('touchcancel', touchEnd);
  function touchButton(b, down) {
    if (b === 'fire') inp.fire = down;
    if (b === 'jump') inp.jump = down, inp.hand = down;
    if (b === 'sprint') inp.sprint = down, inp.boost = down;
    if (!down) return;
    if (b === 'enter') actionEnter();
    if (b === 'weapon') switchWeapon(1);
    if (b === 'map') toggleMap();
  }
  function readInput() {
    const k = keys;
    let mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let my = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    if (stick.id !== null) { mx = stick.x; my = stick.y; }
    inp.mx = mx; inp.my = my;
    if (!isTouch) {
      inp.sprint = !!(k.ShiftLeft || k.ShiftRight);
      inp.boost = inp.sprint;
      inp.jump = !!k.Space;
      inp.hand = !!k.Space;
    }
  }

  // ---------- the player ----------
  let player = null;
  const run = { ammo: {}, weapons: ['fists'], cur: 0 }; // what the player carries in this run
  let camMode = 0; // 0 = chase, 1 = far
  function makePlayer(x, z, rot) {
    const o = OUTFITS.find((q) => q.id === save.outfit) || OUTFITS[0];
    player = makePerson(o.id, o.body, { kind: 'player', hp: 100 });
    Object.assign(player, { x, z, rot, y: CITY.groundY(x, z) });
    camYaw = rot;
    placePerson(player);
  }
  const curWeapon = () => WEAPON[run.weapons[run.cur]] || WEAPON.fists;
  function giveWeapon(id, ammo) {
    if (!run.weapons.includes(id)) run.weapons.push(id);
    run.ammo[id] = (run.ammo[id] || 0) + (ammo || WEAPON[id].ammo || 0);
    selectWeapon(run.weapons.indexOf(id));
  }
  function selectWeapon(i) {
    if (i < 0 || i >= run.weapons.length) return;
    run.cur = i;
    if (player) setWeapon(player, curWeapon().id === 'fists' ? 'fists' : curWeapon().id);
    sfx.click();
    renderHud();
  }
  function switchWeapon(d) {
    if (!run.weapons.length) return;
    selectWeapon((run.cur + d + run.weapons.length) % run.weapons.length);
  }

  // walking with collisions against buildings, props and cars (used by everyone on foot)
  function stepPerson(p, dx, dz, speed, dt) {
    p.x += dx * speed * dt + p.vx * dt;
    p.z += dz * speed * dt + p.vz * dt;
    p.vx *= Math.exp(-4 * dt); p.vz *= Math.exp(-4 * dt);
    const r = 0.38;
    for (const b of CITY.boxesNear(p.x, p.z, 1.5)) {
      if (p.y > b.h - 0.2) continue;
      const px = clamp(p.x, b.x0, b.x1), pz = clamp(p.z, b.z0, b.z1);
      let ex = p.x - px, ez = p.z - pz;
      const d = Math.hypot(ex, ez);
      if (d >= r) continue;
      if (d < 1e-4) {
        const o = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, q) => a[0] - q[0])[0];
        p.x += o[1] * (o[0] + r); p.z += o[2] * (o[0] + r);
      } else { p.x += ex / d * (r - d); p.z += ez / d * (r - d); }
    }
    for (const c of cars) {
      const ddx = p.x - c.x, ddz = p.z - c.z;
      if (ddx * ddx + ddz * ddz > 16 || p.y > c.y + c.dims.hgt) continue;
      const [fx, fz] = fwdOf(c.rot);
      const along = ddx * fx + ddz * fz, side = ddx * fz - ddz * fx;
      const hl = c.dims.len / 2 + r, hw = c.dims.wid / 2 + r;
      if (Math.abs(along) >= hl || Math.abs(side) >= hw) continue;
      if (hl - Math.abs(along) < hw - Math.abs(side)) { const o = (hl - Math.abs(along)) * Math.sign(along || 1); p.x += fx * o; p.z += fz * o; }
      else { const o = (hw - Math.abs(side)) * Math.sign(side || 1); p.x += fz * o; p.z -= fx * o; }
    }
    // gravity and the ground
    const g = CITY.groundY(p.x, p.z);
    p.vy -= 22 * dt;
    p.y += p.vy * dt;
    if (p.y <= g) { p.y = g; p.vy = 0; p.grounded = true; } else p.grounded = p.y - g < 0.05;
  }

  function updatePlayer(dt) {
    const p = player;
    if (!p || !p.alive) return;
    if (p.inCar) { updateDriving(dt); return; }
    if (p.down) { stepPerson(p, 0, 0, 0, dt); placePerson(p); return; }
    const w = curWeapon();
    const aiming = (inp.aim || inp.fire) && w.id !== 'fists' || (isTouch && inp.fire && w.id !== 'fists');
    // move relative to the camera
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
    let dx = fx * inp.my + rx * inp.mx, dz = fz * inp.my + rz * inp.mx;
    const m = Math.hypot(dx, dz);
    if (m > 1) { dx /= m; dz /= m; }
    const moving = m > 0.12;
    let speed = moving ? (inp.sprint && !aiming ? 9.5 : m < 0.6 && isTouch ? 2.6 : aiming ? 3.2 : 6.6) * Math.min(1, m) : 0;
    if (moving && !aiming) p.rot += angDiff(p.rot, Math.atan2(dx, dz)) * Math.min(1, dt * 12);
    if (aiming) p.rot += angDiff(p.rot, camYaw) * Math.min(1, dt * 18);
    if (inp.jump && p.grounded && !p.jumpLock) { p.vy = 6.5; p.jumpLock = true; sfx.jump(); }
    if (!inp.jump) p.jumpLock = false;
    stepPerson(p, moving ? dx : 0, moving ? dz : 0, speed, dt);
    setUpper(p, aiming ? 'shoot_up' : p.punchT > 0 ? 'punch_up' : '');
    if (!p.grounded) setAnim(p, 'jump', 0.1);
    else if (!moving) setAnim(p, 'idle');
    else setAnim(p, speed > 4 ? 'run' : 'walk');
    // the run clip is played faster with the speed, so the feet keep up with the ground
    for (const n of ['run', 'run_legs']) if (p.actions[n]) p.actions[n].timeScale = clamp(speed / 6.2, 1, 1.55);
    p.aimPitch = aiming ? camPitch - 0.18 : 0;
    if (inp.fire) tryFire(p, w);
    placePerson(p);
    // walking distance counts as km too, a little
  }

  // getting in and out of cars (taking a car with a driver throws them out: they run)
  function actionEnter() {
    if (S.state !== 'play' || !player || player.down) return;
    if (player.inCar) { exitCar(); return; }
    // any car, bus or truck: measured from its body, not its middle, so long vehicles can be entered at their doors
    let best = null, bd = 2.4;
    for (const c of cars) {
      if (c.wrecked || c.driver === player) continue;
      const d = gapToCar(c, player.x, player.z);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return;
    enterCar(best);
  }
  function gapToCar(c, x, z) {
    const [fx, fz] = fwdOf(c.rot), dx = x - c.x, dz = z - c.z;
    const along = Math.abs(dx * fx + dz * fz) - c.dims.len / 2, side = Math.abs(dx * fz - dz * fx) - c.dims.wid / 2;
    return Math.hypot(Math.max(0, along), Math.max(0, side));
  }
  function enterCar(c) {
    if (c.driver && c.driver !== player) {
      const d = c.driver;
      d.inCar = null;
      d.root.visible = true;
      const [fx, fz] = fwdOf(c.rot);
      d.x = c.x + fz * 2; d.z = c.z - fx * 2; d.y = CITY.groundY(d.x, d.z);
      d.ai = { mode: 'flee', from: { x: player.x, z: player.z }, t: 8 };
      if (d.kind === 'cop') addHeat(2, true); else carjacked(c);
    }
    c.driver = player;
    c.ai = null;
    c.parked = false;
    player.inCar = c;
    player.root.visible = false;
    setUpper(player, '');
    if (c.kind === 'police') addHeat(1, false);
    save.stats.carsTaken++;
    onEnteredCar(c);
    sfx.door();
    renderHud();
  }
  function exitCar() {
    const c = player.inCar;
    if (!c || carSpeed(c) > 6) return;
    const [fx, fz] = fwdOf(c.rot);
    // the driver's door (left), or the other side when that is blocked
    for (const s of [1, -1]) {
      const x = c.x + fz * s * (c.dims.wid / 2 + 0.8), z = c.z - fx * s * (c.dims.wid / 2 + 0.8);
      const blocked = CITY.boxesNear(x, z, 1).some((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3);
      if (!blocked || s === -1) { player.x = x; player.z = z; break; }
    }
    player.y = CITY.groundY(player.x, player.z);
    player.rot = c.rot;
    c.driver = null;
    player.inCar = null;
    player.root.visible = true;
    camYaw = c.rot;
    sfx.door();
    onExitedCar(c);
    renderHud();
  }
  function updateDriving(dt) {
    const c = player.inCar;
    if (c.wrecked && c.burn < 2.5) { exitCar(); if (player.inCar) { c.vx = c.vz = 0; exitCar(); } }
    const throttle = Math.max(0, inp.my), brake = Math.max(0, -inp.my);
    driveCar(c, { throttle, brake, steer: -inp.mx, handbrake: inp.hand, boost: inp.boost && nitro > 0 }, dt);
    if (inp.boost && nitro > 0 && carFwdSpeed(c) > 3) nitro = Math.max(0, nitro - dt * 0.35);
    else nitro = Math.min(1, nitro + dt * 0.06);
    player.x = c.x; player.z = c.z; player.y = c.y;
    if (c.lightA) siren(c, dt, sirenOn);
    // drive-by: the gun fires through the crosshair
    if (inp.fire && curWeapon().id !== 'fists') tryFire(player, curWeapon());
  }
  let nitro = 1, sirenOn = false;
  function siren(c, dt, on) {
    c.sirenT += dt;
    const k = Math.floor(c.sirenT * 6) % 2;
    c.lightA.visible = on && k === 0;
    c.lightB.visible = on && k === 1;
  }
  function horn() {
    if (!player || !player.inCar) return;
    sfx.horn();
    // people nearby jump out of the way
    for (const p of people) if (p !== player && !p.inCar && !p.down && Math.hypot(p.x - player.x, p.z - player.z) < 14 && p.kind === 'ped') scare(p, player.x, player.z, 3);
  }

  // ---------- camera ----------
  const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3();
  let shakeT = 0;
  function shake(a) { if (save.settings.shake) shakeT = Math.max(shakeT, a); }
  function updateCamera(dt) {
    lookIdle += dt;
    if (S.freeCam) return; // the tests place the camera themselves
    if (!player) return;
    let dist, height, tx, ty, tz, fov = 62;
    if (player.inCar) {
      const c = player.inCar, sp = carSpeed(c);
      // follow the car's heading unless the player looked around just now
      if (lookIdle > 1.2) {
        const back = carFwdSpeed(c) < -2 ? Math.PI : 0;
        camYaw += angDiff(camYaw, c.rot + back) * Math.min(1, dt * 3);
        camPitch = lerp(camPitch, 0.22, dt * 2);
      }
      dist = (camMode ? 11 : 7.2) + sp * 0.06;
      tx = c.x; ty = c.y + 1.6; tz = c.z;
      fov = 62 + Math.min(14, sp * 0.3);
    } else {
      const w = curWeapon();
      const aiming = (inp.aim || inp.fire) && w.id !== 'fists';
      dist = aiming ? (w.zoom && inp.aim ? 1.4 : 2.4) : camMode ? 6.5 : 4.4;
      if (aiming && w.zoom && inp.aim) fov = 24;
      else if (aiming) fov = 52;
      // over the right shoulder
      const side = aiming ? 0.62 : 0.35;
      tx = player.x - Math.cos(camYaw) * side; ty = player.y + 1.55; tz = player.z + Math.sin(camYaw) * side;
    }
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const cp = Math.cos(camPitch), sp2 = Math.sin(camPitch);
    let d = dist;
    // pull the camera in front of walls
    for (let k = 0.5; k <= dist; k += 0.5) {
      const x = tx - fx * cp * k, y = ty + sp2 * k, z = tz - fz * cp * k;
      if (CITY.boxesNear(x, z, 0.3).some((b) => y < b.h && x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25)) { d = Math.max(0.6, k - 0.5); break; }
    }
    camTarget.set(tx, ty, tz);
    camPos.set(tx - fx * cp * d, Math.max(CITY.groundY(tx, tz) + 0.4, ty + sp2 * d), tz - fz * cp * d);
    const k = player.inCar ? Math.min(1, dt * 10) : 1;
    camera.position.lerp(camPos, S.camSnap ? 1 : k);
    S.camSnap = false;
    camera.lookAt(camTarget.x + fx * 6, camTarget.y + 0.2 - camPitch * 2.2, camTarget.z + fz * 6);
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 8)); camera.updateProjectionMatrix(); }
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      camera.position.x += (Math.random() - 0.5) * shakeT;
      camera.position.y += (Math.random() - 0.5) * shakeT;
    }
    // shadows and headlights follow the player
    const L = look.sunDir;
    sun.position.set(player.x + L[0] * 80, L[1] * 80, player.z + L[2] * 80);
    sun.target.position.set(player.x, 0, player.z);
    if (player.inCar && headlight.intensity > 0) {
      const c = player.inCar, [cfx, cfz] = fwdOf(c.rot);
      headlight.position.set(c.x + cfx * 2, c.y + 1, c.z + cfz * 2);
      headlight.target.position.set(c.x + cfx * 20, 0, c.z + cfz * 20);
      headlight.visible = true;
    } else headlight.visible = false;
  }

  // ---------- AI drivers ----------
  const N = CITY.nodes;
  // line of sight at chest height: no building between the two points
  function los(ax, az, bx, bz, y = 1.4) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 2.5);
    for (let k = 1; k < n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      for (const b of CITY.boxesNear(x, z, 0.5)) if (b.kind === 'b' && b.h > y && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return false;
    }
    return true;
  }
  // steer and pedal towards a point at a wanted speed; backs up when stuck
  function steerTo(c, tx, tz, want, dt, opts = {}) {
    const ai = c.ai;
    const ang = angDiff(c.rot, Math.atan2(tx - c.x, tz - c.z));
    const vf = carFwdSpeed(c);
    if (ai.reverse > 0) {
      ai.reverse -= dt;
      driveCar(c, { throttle: 0, brake: 1, steer: -Math.sign(ang) || 1, handbrake: false }, dt);
      return;
    }
    let steer = clamp(ang * 2.2, -1, 1);
    const sharp = Math.abs(ang) > 0.9;
    const target = sharp ? Math.min(want, 9) : want;
    let throttle = vf < target ? 1 : 0, brake = vf > target + 2 ? 1 : 0;
    if (opts.stop) { throttle = 0; brake = vf > 0.5 ? 1 : 0; }
    driveCar(c, { throttle, brake, steer, handbrake: sharp && vf > 16, boost: !!opts.boost }, dt);
    // stuck against something: back up a little
    if (!opts.stop && want > 2 && Math.abs(vf) < 1) { ai.stuck = (ai.stuck || 0) + dt; if (ai.stuck > 1.6) { ai.reverse = 1.1; ai.stuck = 0; } }
    else ai.stuck = 0;
  }
  // is something in front of this car (cars, people, the player)? returns the distance or Infinity
  function blockedAhead(c, range) {
    const [fx, fz] = fwdOf(c.rot);
    let best = Infinity;
    const check = (x, z, w) => {
      const dx = x - c.x, dz = z - c.z, along = dx * fx + dz * fz;
      if (along < 1 || along > range) return;
      const side = Math.abs(dx * fz - dz * fx);
      if (side < c.dims.wid / 2 + w) best = Math.min(best, along);
    };
    for (const o of cars) if (o !== c) check(o.x, o.z, o.dims.wid / 2);
    for (const p of people) if (!p.inCar && !p.down) check(p.x, p.z, 0.5);
    return best;
  }
  // traffic: follow the lanes of the road graph, turning at crossroads; slow down for what is ahead
  function nextNode(from, to, prefer) {
    const opts = N[to].nb.filter((id) => id !== from);
    if (!opts.length) return from;
    if (prefer) return prefer(opts);
    return opts[Math.floor(Math.random() * opts.length)];
  }
  function laneTarget(c, ahead) {
    const ai = c.ai, A = N[ai.from], B = N[ai.to];
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    const ux = (B.x - A.x) / L, uz = (B.z - A.z) / L;
    let s = (c.x - A.x) * ux + (c.z - A.z) * uz;
    if (ai.next == null && s > L * 0.4) ai.next = nextNode(ai.from, ai.to, ai.prefer);
    if (s > L - 7.5 && ai.next != null) {
      // into the next road
      ai.from = ai.to; ai.to = ai.next; ai.next = null;
      return laneTarget(c, ahead);
    }
    s += ahead;
    if (s <= L - 6 || ai.next == null) { const p = CITY.lanePoint(ai.from, ai.to, clamp(s / L, 0, 1)); return { x: p.x, z: p.z, turn: false }; }
    const p = CITY.lanePoint(ai.to, ai.next, clamp((s - L + 6) / L, 0, 1));
    return { x: p.x, z: p.z, turn: true };
  }
  function aiTraffic(c, dt) {
    const ai = c.ai;
    const sp = carSpeed(c);
    const tgt = laneTarget(c, 8 + sp * 0.3);
    let want = ai.cruise * (tgt.turn ? 0.55 : 1);
    const ahead = blockedAhead(c, 5 + sp * 1.3);
    if (ahead < Infinity) want = Math.min(want, Math.max(0, (ahead - 5) * 0.8));
    if (ai.scared > 0) { ai.scared -= dt; want = ai.cruise * 1.5; }
    steerTo(c, tgt.x, tgt.z, want, dt, { stop: want < 0.5 });
    if (want < 0.5 && ahead < 7 && (ai.honk = (ai.honk || 0) + dt) > 3 && Math.random() < 0.01) sfx.horn(0.35);
  }
  // fleeing car (chase missions): drives the roads, always turning away from the player
  function aiFlee(c, dt) {
    const ai = c.ai;
    ai.prefer = (opts) => opts.sort((a, b) => Math.hypot(N[b].x - player.x, N[b].z - player.z) - Math.hypot(N[a].x - player.x, N[a].z - player.z))[Math.random() < 0.75 ? 0 : opts.length - 1];
    const sp = carSpeed(c);
    const tgt = laneTarget(c, 9 + sp * 0.35);
    let want = c.st.top * ai.speed * (tgt.turn ? 0.6 : 1);
    const ahead = blockedAhead(c, 4 + sp * 0.6);
    if (ahead < 8) want *= 0.6;
    steerTo(c, tgt.x, tgt.z, want, dt);
  }
  // racing rivals: through every waypoint (the crossroads and the checkpoints)
  function aiRace(c, dt) {
    const ai = c.ai;
    const wp = ai.pts[ai.i];
    if (!wp || S.freeze > 0) { steerTo(c, c.x, c.z, 0, dt, { stop: true }); return; }
    const d = Math.hypot(wp.x - c.x, wp.z - c.z);
    if (d < (wp.cp ? 9 : 7)) { ai.i++; if (wp.cp) ai.cps++; }
    const sp = carSpeed(c);
    let want = c.st.top * ai.skill;
    const nxt = ai.pts[ai.i + 1];
    if (nxt && d < 22) { const turn = Math.abs(angDiff(Math.atan2(wp.x - c.x, wp.z - c.z), Math.atan2(nxt.x - wp.x, nxt.z - wp.z))); if (turn > 0.8) want = Math.min(want, 13 + (1 - ai.skill) * -10); }
    const ahead = blockedAhead(c, 4 + sp * 0.5);
    if (ahead < 6) want *= 0.5;
    steerTo(c, wp.x, wp.z, want, dt);
  }
  // police cars: drive the grid towards the player, then straight at them when close
  function aiPolice(c, dt) {
    const ai = c.ai;
    const px = player.x, pz = player.z;
    const d = Math.hypot(px - c.x, pz - c.z);
    ai.losT = (ai.losT || 0) - dt;
    if (ai.losT <= 0) { ai.see = d < 45 && los(c.x, c.z, px, pz); ai.losT = 0.4; }
    let tx, tz;
    if (ai.see || d < 18) {
      const pc = player.inCar;
      tx = px + (pc ? pc.vx * 0.5 : 0); tz = pz + (pc ? pc.vz * 0.5 : 0);
    } else {
      ai.pathT = (ai.pathT || 0) - dt;
      if (ai.pathT <= 0 || !ai.path) {
        const a = CITY.nearestNode(c.x, c.z), b = CITY.nearestNode(px, pz);
        ai.path = CITY.path(a.id, b.id); ai.pi = 0; ai.pathT = 1.5;
      }
      let n = N[ai.path[ai.pi]];
      if (n && Math.hypot(n.x - c.x, n.z - c.z) < 9 && ai.pi < ai.path.length - 1) { ai.pi++; n = N[ai.path[ai.pi]]; }
      tx = n ? n.x : px; tz = n ? n.z : pz;
    }
    const onFoot = !player.inCar;
    const want = onFoot && d < 14 ? 0 : c.st.top * (0.72 + wanted.stars * 0.05);
    steerTo(c, tx, tz, want, dt, { stop: want === 0 });
    // the officers get out to chase a player on foot
    if (onFoot && d < 16 && carSpeed(c) < 3 && !ai.out && c.driver) {
      ai.out = true;
      const cop = c.driver;
      c.driver = null;
      cop.inCar = null; cop.root.visible = true;
      const [fx, fz] = fwdOf(c.rot);
      cop.x = c.x + fz * 2; cop.z = c.z - fx * 2; cop.y = CITY.groundY(cop.x, cop.z);
      cop.ai = { mode: 'cop' };
      if (wanted.stars >= 2) { const p2 = spawnCop(c.x - fz * 2, c.z + fx * 2); p2.ai = { mode: 'cop' }; }
      c.ai = { mode: 'parkedCop' };
    }
  }

  function updateCarAI(dt) {
    for (const c of cars.slice()) {
      if (c.wrecked) {
        if (c.driver === player) { c.burn -= dt; continue; }
        c.burn -= dt;
        if (c.burn <= 0 && !c.exploded) { c.exploded = true; if (c.horses) burst(c.x, c.y + 0.4, c.z, '#c9a26b', 18, 4); else explode(c.x, c.y, c.z); }
        driveCar(c, { throttle: 0, brake: 0, steer: 0 }, dt);
        if (c.exploded && c.burn < -20) removeCar(c);
        continue;
      }
      if (c.driver === player) continue;
      const ai = c.ai;
      if (!ai || !c.driver) {
        // nobody drives: roll to a stop
        if (carSpeed(c) > 0.05 || c.y > CITY.groundY(c.x, c.z) + 0.05) driveCar(c, { throttle: 0, brake: 0.3, steer: 0 }, dt);
        continue;
      }
      if (ai.mode === 'traffic') aiTraffic(c, dt);
      else if (ai.mode === 'flee') aiFlee(c, dt);
      else if (ai.mode === 'race') aiRace(c, dt);
      else if (ai.mode === 'police') aiPolice(c, dt);
      else steerTo(c, c.x, c.z, 0, dt, { stop: true });
      if (c.lightA) siren(c, dt, ai.mode === 'police');
    }
  }

  // ---------- people on foot ----------
  function scare(p, fx, fz, t = 6) {
    if (p.kind !== 'ped' || p.down) return;
    p.ai = { mode: 'flee', from: { x: fx, z: fz }, t };
  }
  function scareAround(x, z, r) {
    for (const p of people) if (p.kind === 'ped' && !p.inCar && Math.hypot(p.x - x, p.z - z) < r) scare(p, x, z, 6 + Math.random() * 3);
    for (const c of cars) if (c.ai && c.ai.mode === 'traffic' && Math.hypot(c.x - x, c.z - z) < r) c.ai.scared = 4;
  }
  function pedWalk(p, dt) {
    const ai = p.ai;
    if (ai.mode === 'flee') {
      ai.t -= dt;
      let dx = p.x - ai.from.x, dz = p.z - ai.from.z;
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      p.rot += angDiff(p.rot, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
      stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), 5.2, dt);
      setAnim(p, 'run');
      if (ai.t <= 0) p.ai = { mode: 'walk', ring: null };
      return;
    }
    if (ai.mode === 'idle') {
      ai.t -= dt;
      setAnim(p, 'idle');
      stepPerson(p, 0, 0, 0, dt);
      if (ai.t <= 0) p.ai = { mode: 'walk', ring: null };
      return;
    }
    // walk around the block on the pavement
    if (!ai.ring) {
      const b = CITY.blockAt(p.x, p.z) || CITY.blocks[0];
      const r = 1.0;
      ai.ring = [[b.x0 + r, b.z0 + r], [b.x1 - r, b.z0 + r], [b.x1 - r, b.z1 - r], [b.x0 + r, b.z1 - r]];
      ai.dir = Math.random() < 0.5 ? 1 : -1;
      let bi = 0, bd = 1e9;
      ai.ring.forEach(([x, z], i) => { const d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; bi = i; } });
      ai.i = bi;
      ai.speed = 1.2 + Math.random() * 0.5;
    }
    // blocked (a building's base, a kiosk, another walker): turn round, and after a few tries walk somewhere else
    ai.chk = (ai.chk || 0) + dt;
    if (ai.chk > 1.5) {
      if (ai.lx != null && Math.hypot(p.x - ai.lx, p.z - ai.lz) < 0.5 && ai.mode === 'walk') {
        ai.stuck = (ai.stuck || 0) + 1;
        if (ai.stuck >= 3) { p.ai = { mode: 'flee', from: { x: p.x + Math.random() - 0.5, z: p.z + Math.random() - 0.5 }, t: 1.2 }; return; }
        ai.dir = -ai.dir;
        ai.i = (ai.i + ai.dir + 4) % 4;
      } else ai.stuck = 0;
      ai.chk = 0; ai.lx = p.x; ai.lz = p.z;
    }
    const [tx, tz] = ai.ring[ai.i];
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.8) { ai.i = (ai.i + ai.dir + 4) % 4; if (Math.random() < 0.15) p.ai = { mode: 'idle', t: 2 + Math.random() * 4, ring: ai.ring }; return; }
    p.rot += angDiff(p.rot, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
    stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), ai.speed, dt);
    setAnim(p, 'walk');
  }
  // police on foot: run at the player, arrest when close, shoot at 2+ stars when the player is armed (always at 3+)
  function copOnFoot(p, dt) {
    const d = Math.hypot(player.x - p.x, player.z - p.z);
    if (wanted.stars === 0) { p.ai = { mode: 'walk', ring: null }; p.kind = 'copIdle'; pedWalk(p, dt); return; }
    p.rot += angDiff(p.rot, Math.atan2(player.x - p.x, player.z - p.z)) * Math.min(1, dt * 8);
    const armed = curWeapon().id !== 'fists';
    const shoot = wanted.stars >= 3 || (wanted.stars >= 2 && armed) || player.inCar;
    if (shoot && d < 22 && d > 4) {
      setUpper(p, 'shoot_up');
      stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), d > 12 ? 3 : 0, dt);
      setAnim(p, d > 12 ? 'walk' : 'idle');
      npcShoot(p, dt, wanted.stars >= 4 ? 0.9 : 0.7);
    } else {
      setUpper(p, '');
      const sp = d > 1.2 ? 7 : 0;
      stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), sp, dt);
      setAnim(p, sp ? 'run' : 'idle');
      if (d < 1.5 && !player.inCar && !player.down) tryArrest(dt);
    }
  }
  // gang members: keep a fighting distance, strafe, shoot
  function gangFight(p, dt) {
    const ai = p.ai;
    const tx = player.x, tz = player.z;
    const d = Math.hypot(tx - p.x, tz - p.z);
    if (!ai.alert) {
      setAnim(p, 'idle');
      stepPerson(p, 0, 0, 0, dt);
      if (d < 30 || p.hp < p.maxHp) { ai.alert = true; for (const q of people) if (q.ai && q.ai.mode === 'gang' && q.ai.group === ai.group) q.ai.alert = true; }
      return;
    }
    p.rot += angDiff(p.rot, Math.atan2(tx - p.x, tz - p.z)) * Math.min(1, dt * 7);
    ai.strafe = (ai.strafe || (Math.random() < 0.5 ? 1 : -1));
    ai.st = (ai.st || 0) - dt;
    if (ai.st <= 0) { ai.strafe = -ai.strafe; ai.st = 1.5 + Math.random() * 2; }
    let mx = 0, mz = 0, sp = 0;
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
    if (d > 16) { mx = fx; mz = fz; sp = 4.5; }
    else if (d < 6) { mx = -fx; mz = -fz; sp = 2.5; }
    else { mx = fz * ai.strafe; mz = -fx * ai.strafe; sp = 1.8; }
    stepPerson(p, mx, mz, sp, dt);
    setAnim(p, sp > 3 ? 'run' : sp > 0 ? 'walk' : 'idle');
    if (p.weapon !== 'fists') { setUpper(p, d < 30 ? 'shoot_up' : ''); if (d < 30) npcShoot(p, dt, ai.skill || 0.7); }
    else {
      updatePunch(p, dt);
      if (d < 1.6) npcPunch(p, dt);
      setUpper(p, p.punchT > 0 ? 'punch_up' : '');
    }
  }
  function updatePeople(dt) {
    for (const p of people.slice()) {
      if (p === player) continue;
      if (p.inCar) { p.mixer.update(0); continue; }
      if (p.down) {
        p.downT += dt;
        stepPerson(p, 0, 0, 0, dt);
        if (p.kind === 'cop' && p.downT > 5 && wanted.stars > 0) { p.down = false; p.hp = p.maxHp * 0.5; setAnim(p, 'idle', 0.3); }
        else if (p.downT > 5) {
          p.fade -= dt * 0.8;
          p.root.position.y = p.y - (1 - p.fade) * 0.6;
          if (p.fade <= 0) { removePerson(p); continue; }
          placePersonFade(p);
          continue;
        }
      } else if (p.ai) {
        if (p.ai.mode === 'cop') copOnFoot(p, dt);
        else if (p.ai.mode === 'gang') gangFight(p, dt);
        else if (p.ai.mode === 'board') boardCar(p, dt);
        else if (p.ai.mode === 'thief') thiefRun(p, dt);
        else pedWalk(p, dt);
      }
      placePerson(p);
    }
  }
  // a bag thief: runs crossroad to crossroad, always the way that leads away from the player
  function thiefRun(p, dt) {
    const ai = p.ai;
    ai.t = (ai.t || 0) + dt;
    if (ai.wait > 0) { ai.wait -= dt; setAnim(p, 'idle'); stepPerson(p, 0, 0, 0, dt); return; }
    if (!ai.to || Math.hypot(ai.to.x - p.x, ai.to.z - p.z) < 2.5) {
      const n = ai.to || CITY.nearestNode(p.x, p.z);
      let best = null, bs = -1e9;
      for (const id of n.nb) {
        const q = CITY.nodes[id];
        const sc = Math.hypot(q.x - player.x, q.z - player.z) + Math.random() * 30 - (ai.prev === id ? 60 : 0);
        if (sc > bs) { bs = sc; best = q; }
      }
      ai.prev = n.id;
      ai.to = best || n;
    }
    const dx = ai.to.x - p.x, dz = ai.to.z - p.z;
    p.rot += angDiff(p.rot, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
    // they tire: a burst, then a slower stretch
    const sp = ai.speed * (0.82 + 0.18 * Math.cos(ai.t * 0.7));
    stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), sp, dt);
    setAnim(p, 'run');
  }
  function spawnThief(s, near) {
    const ss = M.ss;
    let x = near.x, z = near.z;
    const a = Math.random() * Math.PI * 2;
    const rs = CITY.roadSpotNear(x + Math.cos(a) * (ss.caught ? 30 : 12), z + Math.sin(a) * (ss.caught ? 30 : 12));
    if (rs) { x = rs.x; z = rs.z; }
    const p = makePerson('criminal', bodyFor('criminal'), { kind: 'thief', hp: 30 });
    Object.assign(p, { x, z, y: CITY.groundY(x, z), rot: Math.atan2(x - player.x, z - player.z), mission: true });
    p.ai = { mode: 'thief', speed: 8.4 * (s.speed || 0.9), wait: ss.caught ? 0 : 0.8 };
    placePerson(p);
    arrowOver(p, '#ff4f6a');
    ss.thief = p;
    ss.lostT = 0;
  }
  function placePersonFade(p) { p.root.rotation.y = p.rot; p.root.position.x = p.x; p.root.position.z = p.z; }
  // a passenger walks to the player's car and gets in
  function boardCar(p, dt) {
    const c = player.inCar;
    if (!c) { setAnim(p, 'idle'); return; }
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    p.rot += angDiff(p.rot, Math.atan2(c.x - p.x, c.z - p.z)) * Math.min(1, dt * 8);
    if (d < c.dims.wid / 2 + 0.9) { p.ai.done = true; p.root.visible = false; p.inCar = c; return; }
    stepPerson(p, Math.sin(p.rot), Math.cos(p.rot), 3.2, dt);
    setAnim(p, 'run');
  }

  // ---------- populating the streets around the player ----------
  const PED_SKINS = ['humanF', 'humanM', 'civ1', 'civ2', 'civ3', 'civ4', 'civ5', 'civ6', 'civ7', 'civ8', 'skaterF', 'skaterM', 'adventurer'];
  const bodyFor = (skin) => (/F$|civ3|civ4|civ5|cyborg/.test(skin) && skin !== 'humanM' ? 'feminine' : skin === 'criminal' || skin.startsWith('police') || skin === 'swat' ? 'large' : 'medium');
  function spawnPed(x, z) {
    const skin = PED_SKINS[Math.floor(Math.random() * PED_SKINS.length)];
    const p = makePerson(skin, bodyFor(skin), { kind: 'ped', hp: 40 });
    Object.assign(p, { x, z, y: CITY.groundY(x, z), rot: Math.random() * 6.28 });
    p.ai = { mode: 'walk', ring: null };
    placePerson(p);
    return p;
  }
  function spawnCop(x, z) {
    const skin = wanted.stars >= 4 ? 'swat' : Math.random() < 0.5 ? 'police' : 'police2';
    const p = makePerson(skin, skin === 'police2' ? 'medium' : 'large', { kind: 'cop', hp: wanted.stars >= 4 ? 90 : 70, weapon: wanted.stars >= 4 ? 'smg' : 'pistol' });
    Object.assign(p, { x, z, y: CITY.groundY(x, z), rot: 0 });
    placePerson(p);
    return p;
  }
  function spawnTrafficCar(n, m, t, kind, mode = 'traffic') {
    const p = CITY.lanePoint(n, m, t);
    const c = makeCar(kind, p.x, p.z, Math.atan2(p.dx, p.dz));
    c.ai = { mode, from: n, to: m, next: null, cruise: 10 + Math.random() * 4 };
    const skin = PED_SKINS[Math.floor(Math.random() * PED_SKINS.length)];
    const d = makePerson(kind === 'police' ? 'police' : skin, kind === 'police' ? 'large' : bodyFor(skin), { kind: kind === 'police' ? 'cop' : 'ped', hp: 40 });
    d.inCar = c; d.root.visible = false;
    c.driver = d;
    const [fx, fz] = fwdOf(c.rot);
    c.vx = fx * 6; c.vz = fz * 6;
    return c;
  }
  // a lane point some distance from the player, out of their sight when possible
  function laneSpotAround(minD, maxD) {
    for (let k = 0; k < 25; k++) {
      const n = N[Math.floor(Math.random() * N.length)];
      const m = n.nb[Math.floor(Math.random() * n.nb.length)];
      const t = 0.2 + Math.random() * 0.6;
      const p = CITY.lanePoint(n.id, m, t);
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d < minD || d > maxD) continue;
      if (cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9)) continue;
      return { n: n.id, m, t, x: p.x, z: p.z };
    }
    return null;
  }
  const parkedCars = new Map(); // parking spot index -> its car while near
  let popT = 0;
  function populate(dt) {
    popT -= dt;
    if (popT > 0 || !player) return;
    popT = 0.5;
    const px = player.x, pz = player.z;
    const quiet = S.mode === 'mission' && M && M.quiet;
    // people
    const peds = people.filter((p) => p.kind === 'ped' && !p.inCar);
    for (const p of peds) if (Math.hypot(p.x - px, p.z - pz) > 95 && !p.mission) removePerson(p);
    const wantPeds = Math.round((quiet ? 6 : save.settings.quality === 'low' ? 14 : 22) * (THEME.peds || 1));
    for (let k = 0; k < 3 && peds.length + k < wantPeds; k++) {
      const b = CITY.blocks[Math.floor(Math.random() * CITY.blocks.length)];
      const ring = CITY.sidewalkRing(b), i = Math.floor(Math.random() * 4), j = (i + 1) % 4, t = Math.random();
      const x = lerp(ring[i][0], ring[j][0], t), z = lerp(ring[i][1], ring[j][1], t);
      const d = Math.hypot(x - px, z - pz);
      if (d < 30 || d > 80) continue;
      spawnPed(x, z);
    }
    // traffic
    const traffic = cars.filter((c) => c.ai && c.ai.mode === 'traffic');
    for (const c of traffic) if (Math.hypot(c.x - px, c.z - pz) > 170) removeCar(c);
    const wantCars = Math.round((quiet ? 4 : save.settings.quality === 'low' ? 10 : 16) * (THEME.traffic || 1));
    if (traffic.length < wantCars) {
      const s = laneSpotAround(70, 140);
      if (s) spawnTrafficCar(s.n, s.m, s.t, TRAFFIC_KINDS[Math.floor(Math.random() * TRAFFIC_KINDS.length)]);
    }
    // parked cars near the player
    CITY.parked.forEach((spot, i) => {
      const d = Math.hypot(spot.x - px, spot.z - pz);
      const c = parkedCars.get(i);
      if (c && (!cars.includes(c) || !c.parked)) { parkedCars.delete(i); spot.taken = true; return; }
      if (!c && d < 85 && !spot.taken && !(M && M.reservedSpots && M.reservedSpots.has(i))) {
        const kind = spot.kind || TRAFFIC_KINDS[(i * 7) % TRAFFIC_KINDS.length];
        const car = makeCar(kind, spot.x, spot.z, spot.rot, { parked: true });
        parkedCars.set(i, car);
      } else if (c && d > 120 && !c.driver) { removeCar(c); parkedCars.delete(i); }
    });
    // spots free up again once the player is far away
    if (Math.random() < 0.05) CITY.parked.forEach((s) => { if (s.taken && Math.hypot(s.x - px, s.z - pz) > 200) s.taken = false; });
    updatePolice();
  }

  // ---------- wanted level ----------
  const wanted = { stars: 0, heat: 0, lostT: 0, seen: false, flash: 0, max: 0 };
  // add to the heat; `seen`: a police officer saw it (stars at once), otherwise half of it
  function addHeat(stars, seen) {
    if (S.mode === 'mission' && M && M.noPolice) return;
    const before = wanted.stars;
    wanted.heat = Math.min(5.99, wanted.heat + (seen ? stars : stars * 0.5));
    wanted.stars = Math.max(wanted.stars, Math.floor(wanted.heat));
    wanted.max = Math.max(wanted.max, wanted.stars);
    wanted.lostT = 0;
    if (wanted.stars > before) { sfx.siren(); renderHud(); }
  }
  function setStars(n) {
    wanted.stars = n; wanted.heat = n + 0.5; wanted.lostT = 0; wanted.max = Math.max(wanted.max, n);
    renderHud();
  }
  const copNear = (x, z, r) => people.some((p) => (p.kind === 'cop') && !p.down && Math.hypot(p.x - x, p.z - z) < r) || cars.some((c) => c.kind === 'police' && c.ai && Math.hypot(c.x - x, c.z - z) < r);
  // crimes the player commits
  function crime(kind, x, z) {
    const seen = copNear(x, z, 45);
    if (kind === 'shoot') { scareAround(x, z, 40); if (seen || Math.random() < 0.03) addHeat(1, seen); }
    if (kind === 'hit') addHeat(1, seen);
    if (kind === 'cop') addHeat(1, true);
    if (kind === 'carjack') addHeat(seen ? 1 : 0.6, seen);
    if (kind === 'copcar') addHeat(1, true);
  }
  function carjacked(c) { crime('carjack', c.x, c.z); }
  // police cars on the streets: as many as the stars ask for; losing them: out of sight long enough
  function updatePolice() {
    const chasers = cars.filter((c) => c.ai && c.ai.mode === 'police');
    const want = [0, 1, 2, 3, 4, 5][wanted.stars];
    if (chasers.length < want) {
      const s = laneSpotAround(70, 130);
      if (s) {
        const c = spawnTrafficCar(s.n, s.m, s.t, wanted.stars >= 4 && Math.random() < 0.4 ? 'suv' : 'police', 'police');
        if (c.kind !== 'police') { c.driver.kind = 'cop'; }
        c.ai = { mode: 'police' };
        c.driver.kind = 'cop';
      }
    }
    if (wanted.stars === 0) {
      for (const c of chasers) { c.ai = { mode: 'traffic', from: CITY.nearestNode(c.x, c.z).id, to: CITY.nearestNode(c.x, c.z).nb[0], next: null, cruise: 11 }; }
    }
    for (const c of chasers) if (Math.hypot(c.x - player.x, c.z - player.z) > 230) removeCar(c);
  }
  function updateWanted(dt) {
    if (wanted.stars === 0) return;
    // seen by any officer or police car?
    wanted.chk = (wanted.chk || 0) - dt;
    if (wanted.chk <= 0) {
      wanted.chk = 0.4;
      wanted.seen = people.some((p) => p.kind === 'cop' && !p.down && !p.inCar && Math.hypot(p.x - player.x, p.z - player.z) < 40 && los(p.x, p.z, player.x, player.z))
        || cars.some((c) => c.ai && c.ai.mode === 'police' && (c.ai.see || Math.hypot(c.x - player.x, c.z - player.z) < 22));
    }
    if (wanted.seen) wanted.lostT = 0;
    else wanted.lostT += dt;
    const need = 6 + wanted.stars * 3;
    if (wanted.lostT > need) {
      const n = wanted.stars;
      wanted.stars = 0; wanted.heat = 0; wanted.lostT = 0;
      onEscaped(n);
      renderHud();
    }
    wanted.flash = wanted.seen ? 0 : 1;
  }
  let arrestT = 0;
  function tryArrest(dt) {
    arrestT += dt;
    if (arrestT > 1.3) { arrestT = 0; onArrested(); }
  }

  // ---------- particles: sparks, smoke, the blast ----------
  const PMAX = 700;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false;
  scene.add(pts);
  const parts = [];
  const _col = new THREE.Color();
  function burst(x, y, z, color, n, speed, life = 0.7, grav = 9) {
    _col.set(color);
    for (let k = 0; k < n; k++) {
      if (parts.length >= PMAX) parts.shift();
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = speed * (0.3 + Math.random() * 0.7), r = Math.sqrt(1 - u * u);
      parts.push({ x, y, z, vx: Math.cos(a) * r * s, vy: Math.abs(u) * s + speed * 0.2, vz: Math.sin(a) * r * s, life: life * (0.6 + Math.random() * 0.6), max: life, r: _col.r, g: _col.g, b: _col.b, grav });
    }
  }
  const spark = (x, y, z) => burst(x, y, z, '#ffd27a', 8, 4, 0.35);
  function smoke(x, y, z, dark) {
    if (parts.length >= PMAX) return;
    parts.push({ x: x + rand(-0.3, 0.3), y, z: z + rand(-0.3, 0.3), vx: rand(-0.3, 0.3), vy: 1.6, vz: rand(-0.3, 0.3), life: 1.4, max: 1.4, r: dark ? 0.12 : 0.35, g: dark ? 0.12 : 0.35, b: dark ? 0.14 : 0.38, grav: -0.5 });
  }
  function updateParts(dt) {
    let n = 0;
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt;
      if (q.life <= 0) { parts.splice(i, 1); continue; }
      q.vy -= q.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.14) { q.y = 0.14; q.vy *= -0.3; q.vx *= 0.7; q.vz *= 0.7; }
    }
    for (const q of parts) {
      const f = Math.min(1, q.life / q.max * 1.5);
      pPos[n * 3] = q.x; pPos[n * 3 + 1] = q.y; pPos[n * 3 + 2] = q.z;
      pCol[n * 3] = q.r * f; pCol[n * 3 + 1] = q.g * f; pCol[n * 3 + 2] = q.b * f;
      n++;
    }
    pGeo.setDrawRange(0, n);
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }
  // bullet tracers: short bright lines that fade fast
  const TMAX = 48;
  const tGeo = new THREE.BufferGeometry();
  const tPos = new Float32Array(TMAX * 6), tCol = new Float32Array(TMAX * 6);
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const tracerLines = new THREE.LineSegments(tGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  tracerLines.frustumCulled = false;
  scene.add(tracerLines);
  const tracers = [];
  function tracer(ax, ay, az, bx, by, bz, col = '#ffe08a') {
    if (tracers.length >= TMAX) tracers.shift();
    _col.set(col);
    tracers.push({ a: [ax, ay, az], b: [bx, by, bz], life: 0.09, r: _col.r, g: _col.g, bl: _col.b });
  }
  function updateTracers(dt) {
    let n = 0;
    for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].life -= dt; if (tracers[i].life <= 0) tracers.splice(i, 1); }
    for (const t of tracers) {
      const f = t.life / 0.09;
      tPos.set(t.a, n * 6); tPos.set(t.b, n * 6 + 3);
      for (const o of [0, 3]) { tCol[n * 6 + o] = t.r * f; tCol[n * 6 + o + 1] = t.g * f; tCol[n * 6 + o + 2] = t.bl * f; }
      n++;
    }
    tGeo.setDrawRange(0, n * 2);
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.color.needsUpdate = true;
  }

  // ---------- hitscan: what a ray hits first (people, cars, buildings, the ground) ----------
  function rayCast(ox, oy, oz, dx, dy, dz, range, skip) {
    let best = { t: range, what: null, obj: null };
    // the ground
    if (dy < -1e-4) { const t = -oy / dy; if (t > 0 && t < best.t) best = { t, what: 'ground', obj: null }; }
    // people: upright cylinders
    for (const p of people) {
      if (p === skip || p.inCar || p.down || !p.alive) continue;
      const fx = p.x - ox, fz = p.z - oz;
      const a = dx * dx + dz * dz;
      if (a < 1e-8) continue;
      const tc = (fx * dx + fz * dz) / a;
      if (tc < 0 || tc > best.t + 1) continue;
      const cx = ox + dx * tc - p.x, cz = oz + dz * tc - p.z;
      const r = 0.42, d2 = cx * cx + cz * cz;
      if (d2 > r * r) continue;
      const t = tc - Math.sqrt((r * r - d2) / a);
      const y = oy + dy * t;
      if (t > 0 && t < best.t && y > p.y && y < p.y + PERSON_H) best = { t, what: 'person', obj: p };
    }
    // cars: boxes turned with the car
    for (const c of cars) {
      if (skip && (c === skip || c === skip.inCar)) continue;
      const rx = ox - c.x, rz = oz - c.z;
      if (rx * rx + rz * rz > (range + 6) * (range + 6)) continue;
      const s = Math.sin(c.rot), co = Math.cos(c.rot);
      // into the car's frame: forward axis (s, co), side axis (co, -s)
      const lo = [rx * co - rz * s, oy - c.y, rx * s + rz * co];
      const ld = [dx * co - dz * s, dy, dx * s + dz * co];
      const hw = c.dims.wid / 2, hl = c.dims.len / 2;
      const mn = [-hw, 0, -hl], mx = [hw, c.dims.hgt * 0.85, hl];
      let t0 = 0, t1 = best.t, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(ld[k]) < 1e-8) { if (lo[k] < mn[k] || lo[k] > mx[k]) ok = false; continue; }
        let ta = (mn[k] - lo[k]) / ld[k], tb = (mx[k] - lo[k]) / ld[k];
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) ok = false;
      }
      if (ok && t0 > 0 && t0 < best.t) best = { t: t0, what: 'car', obj: c };
    }
    // buildings and props: boxes along the ray
    const seenB = new Set();
    for (let s = 0; s < best.t; s += 6) {
      for (const b of CITY.boxesNear(ox + dx * s, oz + dz * s, 4)) {
        if (seenB.has(b) || b.kind === 'w') continue;
        seenB.add(b);
        const lo = [ox, oy, oz], ld = [dx, dy, dz], mn = [b.x0, 0, b.z0], mx = [b.x1, b.h, b.z1];
        let t0 = 0, t1 = best.t, ok = true;
        for (let k = 0; k < 3 && ok; k++) {
          if (Math.abs(ld[k]) < 1e-8) { if (lo[k] < mn[k] || lo[k] > mx[k]) ok = false; continue; }
          let ta = (mn[k] - lo[k]) / ld[k], tb = (mx[k] - lo[k]) / ld[k];
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) ok = false;
        }
        if (ok && t0 > 0 && t0 < best.t) best = { t: t0, what: 'box', obj: b };
      }
    }
    return best;
  }
  // is this person a fair target for the aim assist?
  const hostile = (p) => p.kind === 'cop' && wanted.stars > 0 || (p.ai && p.ai.mode === 'gang') || p.target;
  const _dir = new THREE.Vector3(), _gp = new THREE.Vector3();
  function gunPoint(p) {
    if (p.inCar) return [p.inCar.x, p.inCar.y + 1.3, p.inCar.z];
    if (p.gun) { p.gun.getWorldPosition(_gp); return [_gp.x, _gp.y, _gp.z]; }
    return [p.x + Math.sin(p.rot) * 0.4, p.y + 1.35, p.z + Math.cos(p.rot) * 0.4];
  }
  // the player fires: from the camera through the crosshair (with the weapon's spread); fists punch what is in front
  function tryFire(p, w) {
    if (S.time < (p.nextShot || 0)) return;
    if (w.id === 'fists') { if (!p.inCar) punch(p); return; }
    if (!(run.ammo[w.id] > 0)) {
      p.nextShot = S.time + 0.4;
      sfx.click();
      // out of ammo: back to the fists
      selectWeapon(run.weapons.indexOf('fists'));
      toast(T('ndt_noammo'));
      return;
    }
    p.nextShot = S.time + 1 / w.rate;
    run.ammo[w.id]--;
    camera.getWorldDirection(_dir);
    const ox = camera.position.x, oy = camera.position.y, oz = camera.position.z;
    // skip what is between the camera and the player
    const tMin = Math.hypot(ox - p.x, oz - p.z) + 0.6;
    // aim assist on touch screens: the closest hostile near the crosshair
    if (isTouch || p.inCar) {
      let bestA = 0.09, aim = null;
      for (const q of people) {
        if (q === p || q.down || q.inCar || !hostile(q)) continue;
        const vx = q.x - ox, vy = q.y + 1.2 - oy, vz = q.z - oz, d = Math.hypot(vx, vy, vz);
        if (d > w.range) continue;
        const ang = Math.acos(clamp((vx * _dir.x + vy * _dir.y + vz * _dir.z) / d, -1, 1));
        if (ang < bestA) { bestA = ang; aim = [vx / d, vy / d, vz / d]; }
      }
      if (aim) _dir.set(aim[0], aim[1], aim[2]);
    }
    const [gx, gy, gz] = gunPoint(p);
    for (let k = 0; k < (w.pellets || 1); k++) {
      const sp = w.spread * (inp.aim ? 0.5 : 1) * (p.inCar ? 1.6 : 1);
      const dx = _dir.x + rand(-sp, sp), dy = _dir.y + rand(-sp, sp), dz = _dir.z + rand(-sp, sp);
      const L = Math.hypot(dx, dy, dz);
      const h = rayCast(ox + dx / L * tMin, oy + dy / L * tMin, oz + dz / L * tMin, dx / L, dy / L, dz / L, w.range, p);
      const hx = ox + dx / L * (tMin + h.t), hy = oy + dy / L * (tMin + h.t), hz = oz + dz / L * (tMin + h.t);
      tracer(gx, gy, gz, hx, hy, hz);
      if (h.what === 'person') { hurtPerson(h.obj, w.dmg * (hy > h.obj.y + 1.45 ? 1.6 : 1), p.x, p.z, 'shot', p); spark(hx, hy, hz); }
      else if (h.what === 'car') { damageCar(h.obj, w.dmg * 0.35, p); spark(hx, hy, hz); carShot(h.obj); }
      else if (h.what) spark(hx, hy, hz);
    }
    burst(gx, gy, gz, '#ffcf6a', 3, 1.5, 0.08, 0);
    sfx.shoot(w.id);
    crime('shoot', p.x, p.z);
    if (!p.inCar) shake(w.id === 'shotgun' || w.id === 'sniper' ? 0.12 : 0.04);
    renderHud();
  }
  function carShot(c) {
    if (c.ai && c.ai.mode === 'traffic') c.ai.scared = 5;
    if (c.kind === 'police' && c.driver) crime('cop', c.x, c.z);
  }
  function punch(p) {
    p.nextShot = S.time + 1 / WEAPON.fists.rate;
    startPunch(p);
    sfx.swing();
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
    setTimeout(() => {
      for (const q of people) {
        if (q === p || q.inCar || q.down) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d > WEAPON.fists.range || (dx * fx + dz * fz) / (d || 1) < 0.5) continue;
        hurtPerson(q, WEAPON.fists.dmg, p.x, p.z, 'punch', p);
        sfx.thud();
        break;
      }
    }, 180);
  }
  // people (and the player) take damage
  function hurtPerson(p, dmg, fx, fz, how, by) {
    if (!p.alive || p.down || p.invuln) return;
    if (p === player) { hurtPlayer(dmg, fx, fz, how); return; }
    p.hp -= dmg;
    if (by === player || (by && by.driver === player) || how === 'boom') {
      if (p.kind === 'cop') crime('cop', p.x, p.z);
      else if (p.kind === 'ped') crime('hit', p.x, p.z);
      if (p.ai && p.ai.mode === 'gang') p.ai.alert = true;
    }
    if (p.kind === 'ped') scare(p, fx, fz, 8);
    if (p.hp <= 0) {
      knockDown(p, fx, fz, how === 'car' ? 6 : how === 'boom' ? 8 : 3);
      sfx.thud(0.5);
      if (by === player || (by && by === player.inCar) || how === 'car' && player.inCar) save.stats.knockouts++;
      onPersonDown(p);
    } else if (how === 'punch' && Math.random() < 0.5) { p.vx += (p.x - fx) * 2; p.vz += (p.z - fz) * 2; }
  }
  let hurtFlash = 0;
  function hurtPlayer(dmg, fx, fz, how) {
    if (S.state !== 'play' || player.down || S.god) return;
    if (player.armor > 0) { const a = Math.min(player.armor, dmg * 0.7); player.armor -= a; dmg -= a; }
    player.hp -= dmg;
    hurtFlash = 0.35;
    if (how !== 'shot') shake(0.15);
    if (player.hp <= 0) {
      player.hp = 0;
      knockDown(player, fx, fz, 3);
      sfx.thud();
      setTimeout(() => endRun('wasted'), 1800);
    }
    renderHud();
  }
  function onPersonDown(p) {
    if (p.target || (p.ai && p.ai.mode === 'gang')) missionEvent('down', p);
    if (S.mode === 'free' && p.ai && p.ai.mode === 'gang') addFreeScore(150, T('ndt_sc_takedown'));
  }
  // NPCs shoot at the player: the chance to hit falls with distance and the player's speed
  function npcShoot(p, dt, skill) {
    p.cool -= dt;
    if (p.cool > 0) return;
    const w = WEAPON[p.weapon] || WEAPON.pistol;
    p.cool = 1 / (w.rate * 0.35) + Math.random() * 0.6;
    const tx = player.x, tz = player.z, ty = player.y + (player.inCar ? 0.9 : 1.2);
    const d = Math.hypot(tx - p.x, tz - p.z);
    if (d > w.range * 0.8 || !los(p.x, p.z, tx, tz, 1.2)) return;
    const moving = player.inCar ? carSpeed(player.inCar) / 30 : Math.hypot(inp.mx, inp.my) * 0.3;
    const chance = skill * clamp(1.1 - d / 35, 0.15, 1) * (1 - Math.min(0.6, moving)) * (S.mode === 'mission' && M && M.def.ch <= 4 ? 0.75 : 1);
    const hit = Math.random() < chance;
    const [gx, gy, gz] = gunPoint(p);
    const miss = hit ? 0 : 1.2;
    tracer(gx, gy, gz, tx + rand(-miss, miss), ty + rand(-miss * 0.5, miss), tz + rand(-miss, miss), '#ff9a6a');
    sfx.shoot(p.weapon, clamp(1 - d / 60, 0.15, 0.7));
    if (!hit) return;
    if (player.inCar) damageCar(player.inCar, w.dmg * 0.25, p);
    else hurtPlayer(w.dmg * 0.4, p.x, p.z, 'shot');
  }
  function npcPunch(p, dt) {
    p.cool -= dt;
    if (p.cool > 0) return;
    p.cool = 1.1;
    startPunch(p);
    setTimeout(() => { if (!p.down && Math.hypot(player.x - p.x, player.z - p.z) < 1.8) hurtPlayer(8, p.x, p.z, 'punch'); }, 200);
  }
  // a punch is an upper-body pose over legs-only clips (like aiming): played on top of the full idle or walk,
  // the two mixed half and half and the fist went out to the side
  function startPunch(p) {
    p.punchT = 0.45;
    if (p.upper === 'punch_up') p.actions.punch_up.reset().setEffectiveWeight(1).play();
    else setUpper(p, 'punch_up');
  }
  // the punch pose ends by itself (the player's moves and the fighters' AI drop the pose when punchT runs out)
  function updatePunch(p, dt) {
    if (p.punchT > 0) p.punchT -= dt;
  }

  // ---------- car events ----------
  function onCarHit(a, b, force) {
    const mine = a.driver === player ? a : b.driver === player ? b : null;
    if (!mine) return;
    const other = mine === a ? b : a;
    if (other.kind === 'police' && other.ai && force > 6) crime('cop', other.x, other.z);
    else if (force > 10 && other.driver) crime('hit', other.x, other.z);
    if (other.ai && other.ai.mode === 'traffic') other.ai.scared = 3;
    if (other.target) missionEvent('ram', other, force);
  }
  function onCarWrecked(c, by) {
    if (c.target || c.mid) missionEvent('wreck', c);
    if (by === player || (by && by === player)) {
      if (c.kind === 'police') crime('cop', c.x, c.z);
      if (S.mode === 'free') addFreeScore(200, T('ndt_sc_wreck'));
    }
    if (c.driver && c.driver !== player) {
      // the driver gets out dazed
      const d = c.driver;
      c.driver = null;
      d.inCar = null; d.root.visible = true;
      const [fx, fz] = fwdOf(c.rot);
      d.x = c.x + fz * 2.2; d.z = c.z - fx * 2.2; d.y = CITY.groundY(d.x, d.z);
      d.ai = d.kind === 'cop' ? { mode: 'cop' } : { mode: 'flee', from: { x: c.x, z: c.z }, t: 8 };
    }
  }
  // airtime in the player's car: a stunt
  function onLanding(c, air) {
    if (c.driver !== player) return;
    const dist = Math.round(carSpeed(c) * air);
    if (dist < 8) return;
    save.stats.stunts++;
    save.stats.bestJump = Math.max(save.stats.bestJump, dist);
    bump('stunts', 1);
    const pts = dist * 12;
    addFreeScore(pts, T('ndt_sc_stunt', { m: dist }));
    missionEvent('stunt', c, dist);
  }
  // near misses: passing close to a car at speed
  function checkNearMiss(dt) {
    const c = player.inCar;
    if (!c || carSpeed(c) < 17) return;
    const [fx, fz] = fwdOf(c.rot);
    for (const o of cars) {
      if (o === c || o.wrecked) continue;
      o.nearCool = Math.max(0, (o.nearCool || 0) - dt);
      const dx = o.x - c.x, dz = o.z - c.z;
      if (dx * dx + dz * dz > 49 || o.nearCool > 0) continue;
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      const gap = side - (c.dims.wid + o.dims.wid) / 2;
      if (Math.abs(along) < 1.5 && gap > 0.05 && gap < 1.3) {
        o.nearCool = 4;
        save.stats.nearMiss++;
        bump('nearMiss', 1);
        addFreeScore(50, T('ndt_sc_near'));
      }
    }
  }
  function onEscaped(n) {
    save.stats.escapes++;
    save.stats.maxEscape = Math.max(save.stats.maxEscape, n);
    bump('escapes', 1);
    addFreeScore(400 * n, T('ndt_sc_escape', { n }));
    sfx.win();
    toast('😎 ' + T('ndt_escaped'));
    missionEvent('escaped', null, n);
  }
  function onArrested() {
    if (S.state !== 'play') return;
    save.stats.arrests++;
    player.down = true;
    setAnim(player, 'crouch', 0.2);
    setTimeout(() => endRun('busted'), 1200);
  }
  function onEnteredCar(c) {
    if (M && !M.job && M.def.foot && S.mode === 'mission' && S.state === 'play') { missionFail('ndt_fail_foot'); return; }
    if (c.mid) missionEvent('getin', c);
    sirenOn = false;
  }
  function onExitedCar(c) { missionEvent('exit', c); }

  // ---------- markers: light beams, arrows over targets, packages ----------
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  })();
  const marks = [];
  function beacon(x, z, r, color, dim) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, map: beamTex, transparent: true, opacity: dim ? 0.25 : 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 26, 28, 1, true), mat);
    beam.position.y = 13;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.35, r, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dim ? 0.3 : 0.9, depthWrite: false, fog: false }));
    ring.position.y = 0.08;
    g.add(beam, ring);
    g.position.set(x, CITY.groundY(x, z), z);
    scene.add(g);
    marks.push(g);
    return g;
  }
  const arrowGeo = new THREE.ConeGeometry(0.45, 1.0, 4).rotateX(Math.PI);
  function arrowOver(obj, color = '#ffd23f') {
    const a = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color, fog: false }));
    a.userData.follow = obj;
    scene.add(a);
    marks.push(a);
    return a;
  }
  const pkgGeo = new THREE.OctahedronGeometry(0.55);
  function pkgMark(x, z) {
    const m = new THREE.Mesh(pkgGeo, new THREE.MeshStandardMaterial({ color: '#53ff9a', emissive: '#2bff7a', emissiveIntensity: 1.4 }));
    m.position.set(x, CITY.groundY(x, z) + 1.1, z);
    scene.add(m);
    marks.push(m);
    return m;
  }
  function dropMark(m) { scene.remove(m); const i = marks.indexOf(m); if (i >= 0) marks.splice(i, 1); }
  function clearMarks() { for (const m of marks) scene.remove(m); marks.length = 0; }
  function updateMarks(dt) {
    for (const m of marks) {
      const f = m.userData.follow;
      if (f) {
        if (f.down || f.alive === false || (f.wrecked && !f.keepArrow)) { m.visible = false; continue; }
        m.visible = !f.inCar;
        m.position.set(f.x, f.y + (f.dims ? f.dims.hgt + 1.6 : 2.6) + Math.sin(S.time * 4) * 0.2, f.z);
        m.rotation.y += dt * 2;
      } else if (m.geometry === pkgGeo) { m.rotation.y += dt * 2; m.position.y += Math.sin(S.time * 3) * 0.004; }
    }
  }

  // ---------- the mission runtime: one step at a time ----------
  let M = null;
  const MH = window.NDT_MISSIONS;
  const stepOf = () => (M ? M.def.steps[M.i] : null);
  const distTo = (p) => Math.hypot(p.x - player.x, p.z - player.z);
  const GANG_SKINS = ['gangRed', 'gangPurple', 'gangGreen'];
  function spawnMissionCar(d) {
    const c = makeCar(d.kind, d.x, d.z, d.rot || 0, { mission: true });
    c.mid = d.id;
    M.cars[d.id] = c;
    if (d.parkedIndex != null) M.reservedSpots.add(d.parkedIndex);
    return c;
  }
  function startMission(def) {
    M = { def, i: -1, cars: {}, reservedSpots: new Set(), riders: [], ss: {}, job: def.tpl === 'job', quiet: false, noPolice: false, ride: null };
    for (const d of def.cars) spawnMissionCar(d);
    nextStep();
  }
  function nextStep() {
    M.i++;
    clearMarks();
    const s = stepOf();
    if (!s) { stepsDone(); return; }
    M.ss = { t: 0 };
    const ss = M.ss;
    if (M.i > 0) sfx.cp();
    switch (s.t) {
      case 'goto': beacon(s.at.x, s.at.z, s.r ? Math.min(s.r, 9) : 5, '#ffd23f'); break;
      case 'getin': { const c = M.cars[s.car.id]; if (c) arrowOver(c, '#53ff9a'); break; }
      case 'pickup': {
        beacon(s.at.x, s.at.z, 4, '#4fd1ff');
        const skin = s.crew ? GANG_SKINS[M.def.ch % 3] : PED_SKINS[Math.floor(Math.random() * PED_SKINS.length)];
        const p = makePerson(skin, bodyFor(skin), { kind: 'ped', hp: 999 });
        Object.assign(p, { x: s.at.x, z: s.at.z, y: CITY.groundY(s.at.x, s.at.z), rot: 0, mission: true, invuln: true });
        p.ai = { mode: 'idle', t: 1e9 };
        placePerson(p);
        arrowOver(p, '#4fd1ff');
        ss.rider = p;
        break;
      }
      case 'dropoff': beacon(s.at.x, s.at.z, 5, s.cargo ? '#ffd23f' : '#4fd1ff'); break;
      case 'checkpoints': case 'race': {
        ss.k = 0;
        showCheckpoint(s);
        if (s.t === 'race') startRace(s);
        break;
      }
      case 'chase': {
        const c = M.cars.target;
        c.hp = c.maxHp = 55 * (s.hp || 1);
        c.target = true;
        const skin = GANG_SKINS[M.def.ch % 3];
        const d = makePerson(skin, bodyFor(skin), { kind: 'gang', hp: 60 });
        d.inCar = c; d.root.visible = false; d.mission = true;
        c.driver = d;
        c.ai = { mode: 'flee', speed: s.speed || 0.85, from: CITY.nearestNode(c.x, c.z).id, to: CITY.nearestNode(c.x, c.z).nb[0], next: null };
        const rp = CITY.roadSpotNear(c.x, c.z);
        if (rp) { c.ai.from = rp.from; c.ai.to = rp.to; c.rot = rp.rot; c.x = rp.x; c.z = rp.z; }
        ss.shooters = s.shooters ? { x: 0, z: 0, y: 0, rot: 0, cool: 1.5, weapon: 'smg' } : null;
        arrowOver(c, '#ff4f6a');
        ss.lostT = 0;
        break;
      }
      case 'stars': setStars(s.n); toast('🚨 ' + T('ndt_o_stars')); nextStep(); return;
      case 'lose': if (wanted.stars === 0) setStars(s.n || 1); break;
      case 'takedown': spawnGang(s); break;
      case 'catch': ss.caught = 0; spawnThief(s, s.at); if (!s.hint) showHint(T('ndt_hint_catch')); break;
      case 'collect': ss.items = s.pts.map((p) => ({ x: p.x, z: p.z, m: pkgMark(p.x, p.z) })); ss.n = 0; break;
      case 'deliverCar': beacon(s.at.x, s.at.z, 5, '#53ff9a'); break;
      case 'survive': ss.left = s.s; ss.wave = 0; break;
      case 'give': {
        giveWeapon(s.w, s.ammo);
        toast(WEAPON[s.w].icon + ' ' + T('ndt_got_weapon', { w: T('ndt_w_' + s.w) }));
        nextStep();
        return;
      }
    }
    if (s.hint) showHint(T(isTouch && EN[s.hint + '_touch'] ? s.hint + '_touch' : s.hint));
    renderObjective();
  }
  function showCheckpoint(s) {
    const r = s.r || 8;
    const a = s.pts[M.ss.k], b = s.pts[M.ss.k + 1];
    if (a) beacon(a.x, a.z, r, M.ss.k === s.pts.length - 1 ? '#ff4fd8' : '#ffd23f');
    if (b) beacon(b.x, b.z, r, '#ffd23f', true);
  }
  // racing rivals next to the start; a 3-second countdown
  function startRace(s) {
    const wps = [];
    const n0 = CITY.nearestNode(M.def.start.x, M.def.start.z);
    wps.push({ x: n0.x, z: n0.z });
    s.pts.forEach((p, k) => {
      wps.push({ x: p.x, z: p.z, cp: true });
      const q = s.pts[k + 1];
      if (q) { const n = CITY.nearestNode((p.x + q.x) / 2, (p.z + q.z) / 2); wps.push({ x: n.x, z: n.z }); }
    });
    const me = player.inCar;
    const [fx, fz] = fwdOf(me.rot);
    M.ss.rivals = [];
    for (let k = 0; k < s.rivals; k++) {
      const row = Math.floor(k / 2) + (k % 2 ? 0 : 1), side = k % 2 ? 1 : -1;
      const x = me.x - fx * 7 * row + fz * side * 2.6 * (k % 2 ? 1 : 0), z = me.z - fz * 7 * row - fx * side * 2.6 * (k % 2 ? 1 : 0);
      const c = makeCar(s.rivalCar, x, z, me.rot, { mission: true, paint: ['#c8141e', '#1f6fe0', '#e0b21c', '#6a2fc0'][k % 4] });
      const skin = PED_SKINS[k % PED_SKINS.length];
      const d = makePerson(skin, bodyFor(skin), { kind: 'ped', hp: 60 });
      d.inCar = c; d.root.visible = false; d.mission = true;
      c.driver = d;
      c.ai = { mode: 'race', pts: wps, i: 0, cps: 0, skill: s.skill * (0.96 + k * 0.03) };
      c.rival = true;
      M.ss.rivals.push(c);
    }
    S.freeze = 3.2;
    sfx.count();
  }
  function spawnGang(s) {
    const group = 'g' + M.i;
    const skin = GANG_SKINS[(M.def.ch + M.i) % 3];
    const ss = M.ss;
    ss.gang = [];
    const spots = MH.scatter(Math.random, s.at, s.n + (s.boss ? 1 : 0), 10);
    spots.forEach((p, k) => {
      const boss = s.boss && k === 0;
      const sk = boss ? 'criminal' : s.guards ? 'gangPurple' : skin;
      const g = makePerson(sk, bodyFor(sk), { kind: 'gang', hp: boss ? s.hp * 3 : s.hp, weapon: boss ? 'rifle' : s.weapon || 'pistol' });
      Object.assign(g, { x: p.x, z: p.z, y: CITY.groundY(p.x, p.z), rot: Math.random() * 6.28, mission: true, cool: 1 + Math.random() });
      g.ai = { mode: 'gang', group, alert: false, skill: 0.45 + M.def.ch * 0.06 + (boss ? 0.15 : 0) };
      placePerson(g);
      arrowOver(g, '#ff4f6a');
      ss.gang.push(g);
    });
  }
  function gangWave(s) {
    const n = s.n || 3;
    const skin = GANG_SKINS[M.i % 3];
    const ang = Math.random() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      let x = player.x + Math.cos(ang + k * 0.3) * 32, z = player.z + Math.sin(ang + k * 0.3) * 32;
      const rs = CITY.roadSpotNear(x, z);
      if (rs) { x = rs.x + rand(-2, 2); z = rs.z + rand(-2, 2); }
      const g = makePerson(skin, bodyFor(skin), { kind: 'gang', hp: 55, weapon: s.weapon || 'pistol' });
      Object.assign(g, { x, z, y: CITY.groundY(x, z), mission: true, cool: 2 });
      g.ai = { mode: 'gang', group: 'w', alert: true, skill: 0.5 };
      placePerson(g);
      arrowOver(g, '#ff4f6a');
    }
  }
  // events from the world (cars wrecked, people down, the police lost)
  function missionEvent(type, obj, val) {
    if (!M || S.state !== 'play') return;
    const s = stepOf();
    if (!s) return;
    if (type === 'wreck' && obj.mid && obj.mid !== 'target') {
      // a car the player needs is gone
      const need = M.def.steps.slice(M.i).some((q) => (q.t === 'getin' && M.cars[q.car.id] === obj) || (q.t === 'deliverCar' && M.ride === obj));
      if (need) { missionFail('ndt_fail_car'); return; }
    }
    if (s.t === 'chase' && type === 'wreck' && obj === M.cars.target) { addFreeScore(300, null); nextStep(); }
    if (s.t === 'getin' && type === 'getin' && obj === M.cars[s.car.id]) { M.ride = obj; nextStep(); }
  }
  function updateMission(dt) {
    if (!M) return;
    const s = stepOf();
    if (!s) return;
    const ss = M.ss;
    ss.t += dt;
    const car = player.inCar;
    // the clock
    if (M.def.limit && S.t > M.def.limit && !M.job) { missionFail('ndt_fail_time'); return; }
    switch (s.t) {
      case 'goto': {
        const r = s.r || 6;
        if (distTo(s.at) < r && (!s.car || car) && (!s.onFoot || !car)) nextStep();
        else if (s.onFoot && car && distTo(s.at) < 30 && !ss.h) { ss.h = 1; showHint(T('ndt_hint_onfoot')); }
        break;
      }
      case 'getin': break; // the enter event moves on
      case 'pickup': {
        const p = ss.rider;
        if (!car) { if (distTo(s.at) < 25 && !ss.h) { ss.h = 1; showHint(T('ndt_hint_needcar')); } break; }
        if (p.ai.mode === 'board') {
          if (p.ai.done) { M.riders.push(p); p.mission = true; nextStep(); }
        } else if (Math.hypot(car.x - p.x, car.z - p.z) < 10 && carSpeed(car) < 4) { p.ai = { mode: 'board' }; sfx.click(); }
        break;
      }
      case 'dropoff': {
        if (!car) break;
        if (distTo(s.at) < 7 && carSpeed(car) < 4) {
          for (const p of M.riders) {
            p.inCar = null; p.root.visible = true;
            const [fx, fz] = fwdOf(car.rot);
            p.x = car.x + fz * 2; p.z = car.z - fx * 2; p.y = CITY.groundY(p.x, p.z);
            p.ai = { mode: 'walk', ring: null };
            p.mission = false;
          }
          M.riders = [];
          if (M.job || S.mode !== 'mission') addFreeScore(150, null);
          nextStep();
        }
        break;
      }
      case 'checkpoints': case 'race': {
        if (S.freeze > 0) break;
        const p = s.pts[ss.k];
        const r = (s.r || 8) + 1;
        if (s.onFoot && car && !ss.h) { ss.h = 1; showHint(T('ndt_hint_onfoot')); }
        if (p && Math.hypot(p.x - player.x, p.z - player.z) < r && (s.t !== 'race' || car) && (!s.onFoot || !car)) {
          ss.k++;
          sfx.cp();
          clearMarks();
          if (ss.k >= s.pts.length) {
            if (s.t === 'race') {
              const ahead = ss.rivals.filter((c) => c.ai && c.ai.cps >= s.pts.length).length;
              if (ahead > 0) { missionFail('ndt_fail_race'); return; }
              save.stats.races++;
              bump('wins', 1);
              for (const c of ss.rivals) c.ai = null;
            }
            nextStep();
            return;
          }
          showCheckpoint(s);
          if (S.mode === 'daily') addFreeScore(0, null);
        }
        if (s.t === 'race') {
          // a rival that finished first ends it
          if (ss.rivals.some((c) => c.ai && c.ai.cps >= s.pts.length)) { missionFail('ndt_fail_race'); return; }
          // the player's place
          const mine = ss.k * 1000 - (p ? Math.hypot(p.x - player.x, p.z - player.z) : 0);
          ss.place = 1 + ss.rivals.filter((c) => {
            const q = s.pts[c.ai.cps];
            return c.ai.cps * 1000 - (q ? Math.hypot(q.x - c.x, q.z - c.z) : 0) > mine;
          }).length;
        }
        renderObjective();
        break;
      }
      case 'chase': {
        const c = M.cars.target;
        const d = Math.hypot(c.x - player.x, c.z - player.z);
        if (d > 170) { ss.lostT += dt; if (ss.lostT > 6) { missionFail('ndt_fail_lost'); return; } } else ss.lostT = 0;
        if (ss.shooters && !c.wrecked && d < 40) {
          Object.assign(ss.shooters, { x: c.x, z: c.z, y: c.y + 0.3, rot: c.rot });
          npcShoot(ss.shooters, dt * (s.shooters || 1), 0.45 + M.def.ch * 0.05);
        }
        renderObjective();
        break;
      }
      case 'lose': if (wanted.stars === 0) nextStep(); break;
      case 'catch': {
        const p = ss.thief;
        if (!p) break;
        const d = Math.hypot(p.x - player.x, p.z - player.z);
        if (!p.down && d < 1.7 && !car && !player.down) { knockDown(p, player.x, player.z, 2.5); sfx.thud(0.5); }
        if (p.down) {
          ss.caught++;
          clearMarks();
          burst(p.x, p.y + 1, p.z, '#53ff9a', 16, 3, 0.5);
          p.ai = null;
          if (ss.caught >= (s.n || 1)) { addFreeScore(300, null); nextStep(); return; }
          spawnThief(s, player);
          renderObjective();
          break;
        }
        if (d > 90) { ss.lostT += dt; if (ss.lostT > 6) { missionFail('ndt_fail_lost'); return; } } else ss.lostT = 0;
        break;
      }
      case 'takedown': {
        const left = ss.gang.filter((g) => !g.down).length;
        if (left !== ss.left) { ss.left = left; renderObjective(); }
        if (left === 0) { addFreeScore(500, null); nextStep(); }
        break;
      }
      case 'collect': {
        if (s.onFoot && car) { if (!ss.h) { ss.h = 1; showHint(T('ndt_hint_onfoot')); } break; }
        for (const it of ss.items) {
          if (it.got) continue;
          if (Math.hypot(it.x - player.x, it.z - player.z) < (car ? 4 : 2.2)) {
            it.got = true; dropMark(it.m); ss.n++; sfx.coin();
            burst(it.x, CITY.groundY(it.x, it.z) + 1, it.z, '#53ff9a', 14, 3, 0.5);
            renderObjective();
          }
        }
        if (ss.n >= ss.items.length) nextStep();
        break;
      }
      case 'deliverCar': {
        const ride = M.ride;
        if (!ride || ride.wrecked) { missionFail('ndt_fail_car'); return; }
        if (car === ride && distTo(s.at) < 7 && carSpeed(ride) < 5) {
          if (1 - ride.hp / ride.maxHp > s.maxDamage) { missionFail('ndt_fail_damage'); return; }
          nextStep();
        } else if (car !== ride && Math.hypot(ride.x - player.x, ride.z - player.z) > 25 && !ss.h) { ss.h = 1; showHint(T('ndt_hint_backtocar')); }
        renderObjective();
        break;
      }
      case 'survive': {
        ss.left -= dt;
        if (s.gang && ss.t > ss.wave * 15) { ss.wave++; gangWave(s); }
        if (ss.left <= 0) {
          for (const p of people.slice()) if (p.ai && p.ai.mode === 'gang' && p.mission) { p.ai = { mode: 'flee', from: { x: player.x, z: player.z }, t: 20 }; p.kind = 'ped'; }
          nextStep();
        }
        renderObjective();
        break;
      }
    }
  }
  function stepsDone() {
    clearMarks();
    if (M.job) { jobDone(); return; }
    endRun('win');
  }
  function missionFail(key) {
    if (M && M.job) { jobFailed(key); return; }
    endRun('fail', key);
  }

  // ---------- free roam: "Street Hustle": jobs one after another, 8 minutes ----------
  const FREE_TIME = 480;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function makeJob() {
    const at = { x: player.x, z: player.z };
    const type = pick(['deliver', 'taxi', 'sprint', 'collect', 'taxi', 'deliver']);
    let steps;
    if (type === 'deliver') {
      steps = [];
      let p = at;
      for (let k = 0; k < 2; k++) { p = MH.spotAway(Math.random, p, 2, 3); steps.push({ t: 'dropoff', at: p, cargo: true }); }
    } else if (type === 'taxi') {
      const a = MH.kerbSpot(Math.random, MH.blockNear(Math.random, at, 20, 110));
      const b = MH.kerbSpot(Math.random, MH.blockNear(Math.random, a, 120, 300));
      steps = [{ t: 'pickup', at: a }, { t: 'dropoff', at: b }];
    } else if (type === 'sprint') {
      steps = [{ t: 'checkpoints', pts: MH.route(Math.random, at, 6, { mid: true }) }];
    } else {
      const b = MH.blockNear(Math.random, at, 40, 180);
      steps = [{ t: 'collect', pts: MH.scatter(Math.random, { x: b.cx, z: b.cz }, 4, 30), car: false }];
    }
    // the time for the job: distance along the steps at an easy speed
    let d = 0, p = at;
    for (const s of steps) for (const q of s.pts || [s.at]) { d += Math.hypot(q.x - p.x, q.z - p.z) * 1.35; p = q; }
    return { id: 'job', tpl: 'job', job: type, ch: 1, key: 'ndt_job_' + type, start: at, cars: [], steps, limit: Math.round(d / 11 + 25) };
  }
  function startJob() {
    const def = makeJob();
    S.jobT = def.limit;
    startMission(def);
    M.job = true;
    toast('💼 ' + T(def.key));
  }
  function jobDone() {
    const bonus = 400 + Math.round(Math.max(0, S.jobT) * 12);
    addFreeScore(bonus, T('ndt_sc_job'));
    save.stats.jobs++;
    bump('jobs', 1);
    sfx.win();
    M = null;
    S.jobWait = 2.5;
  }
  function jobFailed(key) {
    toast('⌛ ' + T(key === 'ndt_fail_time' ? 'ndt_job_late' : key));
    for (const p of (M ? M.riders : [])) removePerson(p);
    clearMarks();
    M = null;
    S.jobWait = 2.5;
  }
  function updateFree(dt) {
    if (S.mode !== 'free') return;
    if (!M) { S.jobWait -= dt; if (S.jobWait <= 0) startJob(); return; }
    S.jobT -= dt;
    if (S.jobT <= 0) jobFailed('ndt_fail_time');
  }
  function addFreeScore(n, label) {
    if (S.state !== 'play' || S.mode === 'daily') return;
    S.score += n;
    if (label && n) popScore(`+${fmt(n)} ${label}`);
    renderHud();
  }

  // ---------- HUD ----------
  function renderHud() {
    if (!player) return;
    const st = wanted.stars;
    $('wanted').innerHTML = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= st ? 'on' : ''} ${i <= st && !wanted.seen ? 'blink' : ''}">★</i>`).join('');
    $('wanted').classList.toggle('active', st > 0);
    $('hp-bar').style.width = clamp(player.hp, 0, 100) + '%';
    $('armor-bar').style.width = clamp(player.armor, 0, 100) + '%';
    $('armor-row').style.display = player.armor > 0 ? '' : 'none';
    const w = curWeapon();
    $('wpn').innerHTML = `<span class="ic">${w.icon}</span><b>${T('ndt_w_' + w.id)}</b>${w.id === 'fists' ? '' : `<small>${fmt(run.ammo[w.id] || 0)}</small>`}`;
    $('cross').classList.toggle('hidden', !!player.inCar || w.id === 'fists');
    $('score').textContent = fmt(S.score);
    $('scorebox').style.display = S.mode === 'free' ? '' : 'none';
    $('hud-coins').textContent = fmt(save.coins);
    $('car-box').classList.toggle('hidden', !player.inCar);
    const ba = $('b-armor').querySelector('.n'), br = $('b-repair').querySelector('.n');
    ba.textContent = save.boosters.armor > 0 ? save.boosters.armor : ARMOR_COST;
    ba.classList.toggle('cost', save.boosters.armor <= 0);
    br.textContent = save.boosters.repair > 0 ? save.boosters.repair : REPAIR_COST;
    br.classList.toggle('cost', save.boosters.repair <= 0);
    $('b-repair').style.display = player.inCar ? '' : 'none';
    document.body.classList.toggle('driving', !!player.inCar);
  }
  // the objective box: what to do now, and how far along
  function renderObjective() {
    const s = stepOf();
    let main = '', sub = '';
    if (!s) {
      if (S.mode === 'free') { main = T('ndt_o_free'); sub = T('ndt_o_free_s'); }
    } else {
      const ss = M.ss;
      switch (s.t) {
        case 'goto': main = T(s.parcel ? 'ndt_o_parcel' : s.onFoot ? 'ndt_o_walk' : s.car ? 'ndt_o_drive' : 'ndt_o_goto'); break;
        case 'catch': main = T('ndt_o_catch'); if ((s.n || 1) > 1) sub = `${ss.caught || 0}/${s.n}`; break;
        case 'getin': main = T('ndt_o_getin'); break;
        case 'pickup': main = T(s.crew ? 'ndt_o_crew' : 'ndt_o_pickup'); break;
        case 'dropoff': main = T(s.cargo ? 'ndt_o_deliver' : s.crew ? 'ndt_o_hideout' : 'ndt_o_dropoff'); break;
        case 'checkpoints': main = T(s.onFoot ? 'ndt_o_run' : 'ndt_o_cp'); sub = `${ss.k}/${s.pts.length}`; break;
        case 'race': main = T('ndt_o_race'); sub = T('ndt_o_place', { p: ss.place || 1, n: (s.rivals || 0) + 1 }) + ` · ${ss.k}/${s.pts.length}`; break;
        case 'chase': { const c = M.cars.target; main = T('ndt_o_chase'); sub = `<span class="tbar"><i style="width:${Math.max(0, c.hp / c.maxHp * 100)}%"></i></span>`; break; }
        case 'lose': main = T('ndt_o_lose'); break;
        case 'takedown': main = T('ndt_o_takedown', { n: ss.left != null ? ss.left : s.n }); break;
        case 'collect': main = T('ndt_o_collect'); sub = `${ss.n}/${s.pts.length}`; break;
        case 'deliverCar': { const r = M.ride; main = T('ndt_o_garage'); if (r) sub = `🔧 ${Math.max(0, Math.round(r.hp / r.maxHp * 100))}%`; break; }
        case 'survive': main = T('ndt_o_survive'); sub = fmtTime(ss.left); break;
      }
    }
    if ($('obj-t').innerHTML !== main) $('obj-t').innerHTML = main;
    if ($('obj-s').innerHTML !== sub) $('obj-s').innerHTML = sub;
    $('obj').classList.toggle('hidden', !main);
  }
  function showHint(text, secs = 6) {
    const h = $('hint');
    clearTimeout(showHint.t);
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text;
    h.classList.remove('hidden');
    showHint.t = setTimeout(() => h.classList.add('hidden'), secs * 1000);
  }
  function banner(text, cls = '', secs = 1.6) {
    const el = $('banner');
    el.textContent = text;
    el.className = cls;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(banner.t);
    banner.t = setTimeout(() => el.classList.remove('show'), secs * 1000);
  }
  function popScore(text) {
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    $('pops').appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
    setTimeout(() => el.remove(), 3300);
  }
  // per frame: the clock, the speedometer, the car's health, the minimap (10 times a second)
  let hudT = 0;
  // "Press F / E to get in": shown on foot next to any car
  let enterShown = null;
  function updateEnterHint() {
    let near = null;
    if (S.state === 'play' && player && !player.inCar && !player.down) {
      for (const c of cars) if (!c.wrecked && c.driver !== player && gapToCar(c, player.x, player.z) < 2.4) { near = c; break; }
    }
    const want = near ? (isTouch ? 't' : 'k') + (near.horses ? 'r' : '') : '';
    if (want === enterShown) return;
    enterShown = want;
    const el = $('enterhint');
    el.classList.toggle('hidden', !want);
    const ride = want.endsWith('r') ? 'ndt_ride_' : 'ndt_enter_';
    if (want[0] === 'k') el.innerHTML = T(ride + 'key', { k: '<kbd>F</kbd> / <kbd>E</kbd>' });
    else if (want[0] === 't') el.textContent = T(ride + 'touch');
  }
  function updateHudFrame(dt) {
    hurtFlash = Math.max(0, hurtFlash - dt);
    $('hurt').style.opacity = Math.max(hurtFlash * 2, player && player.hp < 30 ? 0.35 + Math.sin(S.time * 6) * 0.1 : 0);
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.1;
    // the clock: the mission's limit, the job's time, the free roam's time left, or the time so far
    let clock = '', low = false;
    if (S.mode === 'free') {
      clock = fmtTime(FREE_TIME - S.t);
      low = FREE_TIME - S.t < 30;
      if (M && M.job) $('job-t').textContent = '💼 ' + fmtTime(S.jobT);
    } else if (M && M.def.limit) { clock = fmtTime(M.def.limit - S.t); low = M.def.limit - S.t < 20; }
    else clock = fmtTime(S.t);
    $('timer').textContent = '⏱ ' + clock;
    $('timer').classList.toggle('low', low);
    $('job-t').style.display = S.mode === 'free' && M && M.job ? '' : 'none';
    const c = player && player.inCar;
    if (c) {
      $('spd').textContent = Math.round(carSpeed(c) * 3.6);
      $('car-hp').style.width = Math.max(0, c.hp / c.maxHp * 100) + '%';
      $('nitro').style.width = nitro * 100 + '%';
    }
    // wanted stars blink while the police can't see the player
    if (wanted.stars) renderHud();
    drawMinimap();
    if (!$('bigmap').classList.contains('hidden')) drawBigMap();
  }

  // ---------- maps ----------
  const BLOCK_COL = { downtown: '#3b3f5e', city: '#3d4660', commercial: '#45475a', suburb: '#3a5240', industrial: '#4d4a44', park: '#2f6a3a', plaza: '#5a5f7a',
    stunt: '#5b4a2e', parking: '#44464f', hospital: '#4d5f78', police: '#3b4f7a', home: '#6a4a7a', towers: '#3b3f5e', rows: '#45475a', houses: '#3a5240' };
  const GUIDE_PL = [['plaza', '⛲'], ['park', '🌳'], ['stunt', '🛹'], ['parking', '🅿️'], ['hospital', '🏥'], ['police', '🚓'], ['home', '🏠']];
  const MAP_PAD = 16, MAP_W = Math.ceil(CITY.EDGE2 - CITY.EDGE) + MAP_PAD * 2;
  const cityMap = document.createElement('canvas');
  cityMap.width = cityMap.height = MAP_W;
  {
    const g = cityMap.getContext('2d');
    const X = (x) => x - CITY.EDGE + MAP_PAD;
    g.fillStyle = '#26402b';
    g.fillRect(0, 0, MAP_W, MAP_W);
    for (const b of CITY.blocks) { g.fillStyle = BLOCK_COL[b.kind] || BLOCK_COL[b.district] || '#444'; g.fillRect(X(b.x0), X(b.z0), b.x1 - b.x0, b.z1 - b.z0); }
    g.fillStyle = 'rgba(15,18,30,.55)';
    for (const b of CITY.boxes) if (b.kind === 'b') g.fillRect(X(b.x0), X(b.z0), b.x1 - b.x0, b.z1 - b.z0);
    g.strokeStyle = '#8a8fa6';
    g.lineWidth = CITY.TILE * 0.85;
    g.lineCap = 'square';
    for (const n of CITY.nodes) for (const m of n.nb) if (m > n.id) {
      const o = CITY.nodes[m];
      g.beginPath(); g.moveTo(X(n.x), X(n.z)); g.lineTo(X(o.x), X(o.z)); g.stroke();
    }
    // places on the map
    g.font = '22px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const P = CITY.pois;
    if (P.hospital) g.fillText('🏥', X(P.hospital.x), X(P.hospital.z));
    if (P.police) g.fillText('🚓', X(P.police.x), X(P.police.z));
    if (P.home) g.fillText('🏠', X(P.home.x), X(P.home.z));
  }
  // what to show on the maps: the mission's targets, police, the gangs
  function blips() {
    const out = [];
    const s = stepOf();
    if (s) {
      const ss = M.ss;
      const add = (p, col, big) => p && out.push({ x: p.x, z: p.z, col, big, goal: true });
      if (s.t === 'goto' || s.t === 'dropoff' || s.t === 'deliverCar') add(s.at, '#ffd23f', true);
      if (s.t === 'pickup') add(s.at, '#4fd1ff', true);
      if ((s.t === 'checkpoints' || s.t === 'race') && ss.k != null) { add(s.pts[ss.k], '#ffd23f', true); add(s.pts[ss.k + 1], 'rgba(255,210,63,.5)', false); }
      if (s.t === 'getin' && M.cars[s.car.id]) add(M.cars[s.car.id], '#53ff9a', true);
      if (s.t === 'chase' && M.cars.target) add(M.cars.target, '#ff4f6a', true);
      if (s.t === 'catch' && ss.thief && !ss.thief.down) add(ss.thief, '#ff4f6a', true);
      if (s.t === 'collect' && ss.items) for (const it of ss.items) if (!it.got) add(it, '#53ff9a', false);
      if (s.t === 'race' && ss.rivals) for (const c of ss.rivals) out.push({ x: c.x, z: c.z, col: '#ff9a3f' });
    }
    for (const p of people) if (p.ai && p.ai.mode === 'gang' && !p.down) out.push({ x: p.x, z: p.z, col: '#ff4f6a' });
    const blink = Math.floor(S.time * 4) % 2;
    for (const c of cars) if (c.ai && c.ai.mode === 'police') out.push({ x: c.x, z: c.z, col: blink ? '#ff3b5c' : '#3b8bff', car: true });
    for (const p of people) if (p.kind === 'cop' && !p.inCar && !p.down && wanted.stars) out.push({ x: p.x, z: p.z, col: blink ? '#ff3b5c' : '#3b8bff' });
    return out;
  }
  const mini = $('mini'), mctx = mini.getContext('2d');
  function drawMinimap() {
    if (!player) return;
    const W = mini.width, R = W / 2, zoom = player.inCar ? 1.05 + Math.min(0.5, carSpeed(player.inCar) / 60) : 1.25;
    const scale = R / (70 * zoom);
    const yaw = camYaw;
    mctx.save();
    mctx.clearRect(0, 0, W, W);
    mctx.beginPath(); mctx.arc(R, R, R - 1, 0, Math.PI * 2); mctx.clip();
    mctx.translate(R, R);
    mctx.rotate(yaw + Math.PI);
    mctx.scale(scale, scale);
    mctx.drawImage(cityMap, -(player.x - CITY.EDGE + MAP_PAD), -(player.z - CITY.EDGE + MAP_PAD));
    mctx.restore();
    // blips (rotated the same way, clamped to the edge when far)
    const cs = Math.cos(yaw + Math.PI), sn = Math.sin(yaw + Math.PI);
    for (const b of blips()) {
      const dx = (b.x - player.x) * scale, dz = (b.z - player.z) * scale;
      let x = dx * cs - dz * sn, y = dx * sn + dz * cs;
      const d = Math.hypot(x, y), edge = R - 8;
      if (d > edge) { if (!b.goal) continue; x = x / d * edge; y = y / d * edge; }
      mctx.fillStyle = b.col;
      mctx.strokeStyle = '#000';
      mctx.lineWidth = 1.5;
      mctx.beginPath(); mctx.arc(R + x, R + y, b.big ? 6 : 4, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
    }
    // the player: an arrow
    const heading = player.inCar ? player.inCar.rot : player.rot;
    mctx.save();
    mctx.translate(R, R);
    mctx.rotate(-(heading - yaw));
    mctx.fillStyle = '#fff';
    mctx.strokeStyle = '#000';
    mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }
  // the big map: the whole city, +z up (as the camera sees it facing +z)
  const big = $('bigmap-c'), bctx = big.getContext('2d');
  function toggleMap() {
    const el = $('bigmap');
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) {
      const s = Math.min(window.innerWidth, window.innerHeight) * 0.9;
      big.width = big.height = Math.round(s);
      drawBigMap();
    }
  }
  $('bigmap').addEventListener('pointerdown', () => toggleMap());
  function drawBigMap() {
    const W = big.width, k = W / MAP_W;
    bctx.save();
    bctx.clearRect(0, 0, W, W);
    bctx.translate(W, W);
    bctx.rotate(Math.PI);
    bctx.scale(k, k);
    bctx.drawImage(cityMap, 0, 0);
    bctx.restore();
    const P = (x, z) => [W - (x - CITY.EDGE + MAP_PAD) * k, W - (z - CITY.EDGE + MAP_PAD) * k];
    for (const b of blips()) {
      const [x, y] = P(b.x, b.z);
      bctx.fillStyle = b.col;
      bctx.strokeStyle = '#000';
      bctx.beginPath(); bctx.arc(x, y, b.big ? 8 : 5, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
    }
    const [px, py] = P(player.x, player.z);
    const h = player.inCar ? player.inCar.rot : player.rot;
    bctx.save();
    bctx.translate(px, py);
    bctx.rotate(-h + Math.PI);
    bctx.rotate(Math.PI);
    bctx.fillStyle = '#fff'; bctx.strokeStyle = '#000'; bctx.lineWidth = 2;
    bctx.beginPath(); bctx.moveTo(0, -11); bctx.lineTo(8, 8); bctx.lineTo(0, 4); bctx.lineTo(-8, 8); bctx.closePath(); bctx.fill(); bctx.stroke();
    bctx.restore();
  }

  // ---------- sound: synth effects, an engine hum, a siren, a soft loop ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0, noiseBuf = null;
    let eng = null, sir = null;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    function init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = save.settings.sound ? 0.5 : 0;
      master.connect(ctx.destination);
      musicBus = ctx.createGain();
      musicBus.gain.value = save.settings.music ? 0.22 : 0;
      musicBus.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      if (save.settings.music) startMusic();
    }
    function tone(f, dur, type = 'sine', vol = 0.2, delay = 0, f2 = null, bus = null) {
      if (!ctx) return;
      const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus || master);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    function noise(dur, freq, q, vol, delay = 0, type = 'bandpass') {
      if (!ctx) return;
      const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf;
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(master);
      s.start(t, Math.random() * 0.5);
      s.stop(t + dur + 0.05);
    }
    // a driving bass line in a minor key
    const prog = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8;
        const t = nextT - ctx.currentTime;
        if (s % 2 === 0) tone(mtof(ch[0] - 24), 0.22, 'sawtooth', 0.05, t, null, musicBus);
        if (s === 0) for (const m of ch) tone(mtof(m), 1.6, 'triangle', 0.025, t, null, musicBus);
        if (s === 3 || s === 6) tone(mtof(ch[(s + bar) % 3] + 12), 0.3, 'square', 0.018, t, null, musicBus);
        step++;
        nextT += 0.21;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.22 : 0; if (on) startMusic(); else stopMusic(); },
      // the engine: a low hum whose pitch follows the speed
      engine(on, speed, gas) {
        if (!ctx) return;
        if (!eng) {
          const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
          o.type = 'sawtooth'; o2.type = 'square';
          f.type = 'lowpass'; f.frequency.value = 420;
          g.gain.value = 0;
          o.connect(f); o2.connect(f); f.connect(g).connect(master);
          o.start(); o2.start();
          eng = { o, o2, g, f };
        }
        const t = ctx.currentTime;
        const gear = speed % 14 / 14;
        const fq = 38 + speed * 1.6 + gear * 30;
        eng.o.frequency.setTargetAtTime(fq, t, 0.05);
        eng.o2.frequency.setTargetAtTime(fq * 0.5, t, 0.05);
        eng.f.frequency.setTargetAtTime(300 + gas * 500 + speed * 8, t, 0.05);
        eng.g.gain.setTargetAtTime(on ? 0.05 + gas * 0.04 : 0, t, 0.08);
      },
      siren(on) {
        if (!ctx) return;
        if (on === undefined) { tone(700, 0.25, 'square', 0.05, 0, 1100); tone(1100, 0.25, 'square', 0.05, 0.25, 700); return; }
        if (!sir) {
          const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
          o.type = 'triangle'; o.frequency.value = 850;
          lfo.frequency.value = 1.6; lg.gain.value = 260;
          lfo.connect(lg).connect(o.frequency);
          g.gain.value = 0;
          o.connect(g).connect(master);
          o.start(); lfo.start();
          sir = { g };
        }
        sir.g.gain.setTargetAtTime(on ? 0.025 : 0, ctx.currentTime, 0.3);
      },
      shoot(id, vol = 1) {
        const big = id === 'shotgun' || id === 'sniper';
        noise(big ? 0.35 : 0.14, big ? 900 : 1600, 0.8, (big ? 0.5 : 0.32) * vol);
        tone(big ? 90 : 150, 0.12, 'square', 0.12 * vol, 0, 50);
      },
      swing() { noise(0.12, 2500, 1.5, 0.08); },
      thud(v = 1) { tone(110, 0.15, 'sine', 0.25 * v, 0, 55); noise(0.1, 400, 1, 0.12 * v); },
      crash(v = 1) { noise(0.4, 700, 0.6, 0.45 * v, 0, 'lowpass'); tone(80, 0.25, 'square', 0.1 * v, 0, 40); },
      boom() { noise(1.2, 300, 0.5, 0.8, 0, 'lowpass'); tone(70, 0.9, 'sine', 0.4, 0, 30); },
      jump() { tone(300, 0.12, 'triangle', 0.08, 0, 520); },
      door() { tone(220, 0.06, 'square', 0.08); tone(160, 0.08, 'square', 0.08, 0.07); },
      horn(v = 1) { tone(392, 0.4, 'sawtooth', 0.09 * v); tone(494, 0.4, 'sawtooth', 0.07 * v); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
      bad() { tone(160, 0.15, 'sawtooth', 0.1, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      cp() { tone(880, 0.1, 'triangle', 0.14); tone(1320, 0.16, 'triangle', 0.12, 0.08); },
      count() { tone(660, 0.15, 'square', 0.1); },
      go() { tone(1320, 0.4, 'square', 0.12); },
      win() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.16, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | paused | over
    mode: 'free', // free | mission | daily
    def: null, time: 0, t: 0, score: 0, freeze: 0, jobT: 0, jobWait: 0, god: false, camSnap: true, kmAcc: 0,
  };
  const home = CITY.pois.home;

  // empty the world: every car, person, marker and particle
  function clearWorld() {
    for (const c of cars.slice()) removeCar(c);
    for (const p of people.slice()) removePerson(p);
    clearMarks();
    parts.length = 0;
    tracers.length = 0;
    parkedCars.clear();
    CITY.parked.forEach((s) => { s.taken = false; });
    player = null;
    M = null;
    Object.assign(wanted, { stars: 0, heat: 0, lostT: 0, seen: false, max: 0 });
    $('bigmap').classList.add('hidden');
  }
  function beginRun(mode, def) {
    sfx.init();
    clearWorld();
    S.mode = mode;
    S.def = def || null;
    S.t = 0; S.score = 0; S.freeze = 0; S.jobWait = 1.5; S.jobT = 0; S.camSnap = true; S.kmAcc = 0;
    run.ammo = {}; run.weapons = ['fists']; run.cur = 0;
    nitro = 1;
    arrestT = 0;
    setLook(mode === 'mission' ? CHAPTERS[def.ch - 1].look : mode === 'daily' ? 'day' : NEON ? 'evening' : THEME.look);
    let start;
    if (mode === 'free') start = { x: home.x - 4, z: home.z - 1.5, rot: Math.PI / 2, car: null };
    else start = def.start;
    makePlayer(start.x, start.z, start.rot || 0);
    for (const id of save.owned.weapon) if (id !== 'fists') giveWeapon(id, WEAPON[id].ammo);
    run.cur = 0;
    setWeapon(player, 'fists');
    let car = null;
    if (start.car) {
      let rot = start.rot || 0;
      const first = def && def.steps[0];
      const firstPt = first && first.pts ? first.pts[0] : null;
      if (firstPt) rot = Math.atan2(firstPt.x - start.x, firstPt.z - start.z);
      car = makeCar(start.car, start.x, start.z, rot, { mission: true });
      car.driver = player; player.inCar = car; player.root.visible = false;
      camYaw = rot;
    } else if (mode === 'free') {
      // the player's own ride, parked by the garage
      const ride = makeCar(save.ride, home.x + 4, home.z + 4, Math.PI / 2, { parked: true });
      ride.own = true;
    }
    if (mode !== 'free') { startMission(def); if (car) M.ride = car; }
    S.state = 'play';
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('panel').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('touch').classList.toggle('hidden', !isTouch);
    renderHud();
    renderObjective();
    const title = mode === 'mission' ? `${mLabel(def)} · ${T(def.key)}` : mode === 'daily' ? T('ndt_daily_t') : T('ndt_free_t');
    banner(title, 'title', 2.2);
    if (mode === 'free') showHint(T(isTouch ? 'ndt_hint_free_touch' : 'ndt_hint_free'), 7);
    else if (def.ch === 1 && def.n === 1) showHint(T(isTouch ? 'ndt_tut_move_touch' : 'ndt_tut_move'), 7);
    for (let i = 0; i < 4; i++) populate(0.6);
    cullCity(true);
  }
  const startMissionRun = (m) => beginRun('mission', m);
  const startFree = () => beginRun('free');
  // the Daily Sprint is run on Neon Downtown's map, so everyone races the same course
  const startDaily = () => { if (!NEON) { location.href = '?city=neon&daily=1'; return; } beginRun('daily', dailySprint(hash('ndt' + dayStr()))); };
  function goCity(id) {
    if (id === THEME.id) { closePanel(); return; }
    try { localStorage.setItem('ndt_city', id); } catch (e) { /* private mode */ }
    location.href = '?city=' + id;
  }

  // ---------- the end of a run ----------
  function endRun(kind, reasonKey) {
    if (S.state !== 'play') return;
    S.state = 'over';
    sfx.engine(false, 0, 0);
    sfx.siren(false);
    showHint(null);
    if (document.pointerLockElement) document.exitPointerLock();
    const def = S.def;
    const win = kind === 'win';
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    const reason = kind === 'wasted' ? 'ndt_fail_wasted' : kind === 'busted' ? 'ndt_fail_busted' : reasonKey;
    if (S.mode === 'mission') {
      if (win) {
        stars = starsFor(def, S.t);
        save.stats.missions++;
        const old = save.stars[def.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          const n = stars - old;
          save.stars[def.id] = stars;
          save.stats.starsEarned += n;
          bump('starsEarned', n);
          coins += n * 40;
          lines.push(T('ndt_stars_new', { n, c: n * 40 }));
        }
        coins += 40 + def.ch * 10 + stars * 15;
        xp += 80 + def.ch * 15 + stars * 25;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('ndt_unlocked_ch', { t: T(c.key) })); });
        lines.push(T('ndt_par', { t: fmtTime(def.par), y: fmtTime(S.t) }));
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        sfx.lose();
      }
    } else if (S.mode === 'daily') {
      if (win) S.score = Math.max(100, Math.round(40000 - 200 * S.t));
      else S.score = (M && M.ss.k ? M.ss.k : 0) * 300;
      coins += Math.floor(S.score / 150) + 10;
      xp += Math.floor(S.score / 100) + 20;
      const today = dayStr();
      if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
      if (win && !save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 150; lines.push(T('ndt_daily_bonus', { c: 150 })); }
      save.daily.best = Math.max(save.daily.best, S.score);
      if (win) sfx.win(); else sfx.lose();
    } else {
      coins += Math.floor(S.score / 50) + 10;
      xp += Math.floor(S.score / 30) + 20;
      save.stats.free++;
      save.stats.bestFree = Math.max(save.stats.bestFree, S.score);
      bump('freeScore', S.score);
      if (kind === 'busted') lines.push(T('ndt_busted_line'));
      sfx.win();
    }
    const isBest = S.mode === 'free' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('ndt_level_up', { n: up.level, c: up.bonus }));
    checkAchievements();
    saveGame();

    // the result screen
    const label = $('r-label');
    if (S.mode === 'mission') { label.textContent = win ? T('ndt_passed') : T(reason || 'ndt_failed'); label.className = 'label ' + (win ? 'win' : 'lose'); }
    else if (S.mode === 'daily') { label.textContent = win ? T('ndt_daily_done') : T(reason || 'ndt_failed'); label.className = 'label ' + (win ? 'win' : 'lose'); }
    else { label.textContent = kind === 'time' ? T('ndt_free_over') : T(reason || 'ndt_free_over'); label.className = 'label'; }
    $('stars').style.display = S.mode === 'mission' && win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'mission' ? (win ? fmtTime(S.t) : '') : fmt(S.score);
    $('r-best').textContent = isBest ? '🏆 ' + T('ndt_new_best') : S.mode === 'daily' ? T('ndt_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'free' ? T('ndt_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'mission' && win ? MISSIONS[MISSIONS.indexOf(def) + 1] : null;
    const canNext = nx && missionOpen(nx);
    $('r-next').textContent = T('ndt_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startMissionRun(nx); };
    $('r-again').textContent = S.mode === 'mission' && !win ? T('ndt_retry') : T('ndt_again');
    $('r-board').style.display = S.mode !== 'mission' && window.NeonProgress ? '' : 'none';
    const delay = kind === 'wasted' || kind === 'busted' ? 400 : win ? 900 : 700;
    if (win && S.mode !== 'free') banner(S.mode === 'mission' ? T('ndt_passed') : T('ndt_daily_done'), 'win', 2);
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('touch').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(win, stars);
    }, delay);
  }
  // hub progress and leaderboards (only when the page runs inside the hub)
  function reportRun(win, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'free') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: Math.floor(S.score), board: 'neon-downtown-daily', boardName: 'Neon Hustle · ' + T('ndt_daily_t'), win: true });
      else NP.report({ stars: win ? stars : 0, win: !!win, final: !win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('ndt_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-downtown-daily', name: 'Neon Hustle · ' + T('ndt_daily_t') } : { id: 'neon-downtown', name: 'Neon Hustle' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); restartRun(); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };
  function restartRun() {
    if (S.mode === 'mission') startMissionRun(S.def);
    else if (S.mode === 'daily') startDaily();
    else startFree();
  }

  // ---------- boosters ----------
  function useBooster(kind) {
    if (S.state !== 'play' || !player) return;
    if (kind === 'repair' && !player.inCar) return;
    if (kind === 'armor' && player.armor >= 100) return;
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else {
      const cost = kind === 'armor' ? ARMOR_COST : REPAIR_COST;
      if (save.coins < cost) { toast(T('ndt_not_enough')); sfx.bad(); return; }
      save.coins -= cost;
    }
    if (kind === 'armor') player.armor = 100;
    else { const c = player.inCar; c.hp = c.maxHp; }
    sfx.coin();
    saveGame();
    renderHud();
  }
  $('b-armor').onclick = () => useBooster('armor');
  $('b-repair').onclick = () => useBooster('repair');

  // ---------- menu: a slow flight over the city with traffic ----------
  let menuAng = 0;
  function menuTraffic() {
    const c0 = CITY.nearestNode(0, 0);
    for (let k = 0; k < 14; k++) {
      const n = CITY.nodes[c0.id + Math.round(rand(-3, 3)) + Math.round(rand(-3, 3)) * (CITY.NB + 1)];
      if (!n) continue;
      const m = n.nb[Math.floor(Math.random() * n.nb.length)];
      const t = Math.random() * 0.8 + 0.1;
      const p = CITY.lanePoint(n.id, m, t);
      if (cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 10)) continue;
      spawnTrafficCar(n.id, m, t, TRAFFIC_KINDS[k % TRAFFIC_KINDS.length]);
    }
    CITY.parked.forEach((spot) => { if (Math.hypot(spot.x, spot.z) < 110) makeCar(spot.kind || TRAFFIC_KINDS[Math.floor(Math.random() * 8)], spot.x, spot.z, spot.rot, { parked: true }); });
  }
  function showMenu() {
    S.state = 'menu';
    clearWorld();
    sfx.engine(false, 0, 0);
    sfx.siren(false);
    document.body.classList.remove('playing', 'driving');
    setLook(NEON ? ['day', 'evening', 'night', 'neon'][new Date().getDay() % 4] : THEME.look);
    menuTraffic();
    $('hud').classList.add('hidden');
    $('touch').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('ndt_level_short', { n: li.level });
    $('m-xp').textContent = T('ndt_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${cityStars(THEME.id)}/${MISSIONS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('ndt_tagline');
    const m = nextMission();
    $('play-t').textContent = T('ndt_play');
    $('play-s').textContent = `${mLabel(m)} · ${T(m.key)}`;
    renderHub();
    $('free-btn').textContent = '🌆 ' + T('ndt_free_t');
    $('daily-btn').textContent = '📅 ' + T('ndt_daily');
    $('nav-missions-t').textContent = T('ndt_nav_missions');
    $('nav-quests-t').textContent = T('ndt_nav_quests');
    $('nav-shop-t').textContent = T('ndt_nav_shop');
    $('nav-awards-t').textContent = T('ndt_nav_awards');
    $('nav-board-t').textContent = T('ndt_nav_board');
    $('nav-guide-t').textContent = T('ndt_nav_guide');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('ndt_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('ndt_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('ndt_gift_t');
    $('c-gift-s').textContent = g.ready ? T('ndt_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('ndt_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('ndt_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('ndt_daily_best', { n: fmt(save.daily.best) }) : T('ndt_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('ndt_credits');
    $('p-title').textContent = T('ndt_pause');
    $('p-resume').textContent = T('ndt_resume');
    $('p-restart').textContent = T('ndt_restart');
    $('p-quit').textContent = T('ndt_quit');
    $('p-end').textContent = T('ndt_end_run');
    $('p-keys').innerHTML = isTouch ? '' : T('ndt_keys');
    for (const [id, key] of [['home-btn', 'ndt_home'], ['hub-btn', 'ndt_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('ndt_menu');
    $('free-l').textContent = T('ndt_score');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startMissionRun(nextMission()); };
  $('free-btn').onclick = () => { sfx.init(); sfx.click(); startFree(); };
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('c-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('c-gift').onclick = () => { sfx.init(); claimGift(); };
  $('c-quests').onclick = () => openPanel('quests');
  $('nav-quests').onclick = () => openPanel('quests');
  $('nav-missions').onclick = () => openPanel('missions');
  $('nav-shop').onclick = () => openPanel('shop');
  $('nav-awards').onclick = () => openPanel('awards');
  $('nav-board').onclick = () => openBoard(false);
  $('nav-guide').onclick = () => openPanel('guide');
  $('city-all').onclick = () => openPanel('cities');
  $('mis-all').onclick = () => openPanel('missions', { ch: nextMission().ch });
  document.querySelectorAll('#cityrow .arr').forEach((b) => { b.onclick = () => { $('citytiles').scrollLeft += +b.dataset.arr * 240; }; });
  // the main screen: every city in a row, then the missions of this city (Neon Downtown: of the current chapter)
  const DRIVE_STEPS = ['getin', 'race', 'chase', 'pickup', 'dropoff', 'deliverCar'];
  const onFootMission = (m) => !!m.foot || !m.steps.some((q) => q.car || DRIVE_STEPS.includes(q.t) || (q.t === 'checkpoints' && !q.onFoot) || q.t === 'stars');
  const howTag = (m) => (onFootMission(m) ? '🚶' : '🚗');
  function renderHub() {
    $('city-h').innerHTML = `🏙️ ${T('ndt_pick_city')} <small>· ${CITIES.ORDER.indexOf(THEME.id) + 1}/${CITIES.ORDER.length}</small>`;
    $('city-all').textContent = T('ndt_all_cities') + ' ›';
    let h = '';
    for (const id of CITIES.ORDER) {
      const c = CITIES.T[id], open = cityOpen(id);
      h += `<button class="ct ${id === THEME.id ? 'on' : ''} ${open ? '' : 'locked'}" data-hc="${id}" title="${T(c.key)}"><i>${open ? c.icon : '🔒'}</i><b>${T(c.key)}</b>
        <small>${open ? `⭐ ${cityStars(id)}/${cityMax(id)}` : `${c.needStars} ⭐`}</small></button>`;
    }
    const ct = $('citytiles');
    ct.innerHTML = h;
    ct.querySelectorAll('[data-hc]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.hc;
        if (!cityOpen(id)) { sfx.init(); sfx.bad(); toast('🔒 ' + T('ndt_city_locked', { n: CITIES.T[id].needStars })); return; }
        sfx.init(); sfx.click(); goCity(id);
      };
    });
    const on = ct.querySelector('.on');
    if (on) ct.scrollLeft = on.offsetLeft - ct.clientWidth / 2 + on.clientWidth / 2;
    const nx = nextMission(), c = CHAPTERS[nx.ch - 1];
    const list = MISSIONS.filter((m) => m.ch === nx.ch), done = list.filter((m) => save.stars[m.id]).length;
    $('mis-h').innerHTML = `${c.icon} ${T(c.key)} <small>· ${T('ndt_guide_done', { a: done, b: list.length })} · 🚗 ${T('ndt_tag_car')} · 🚶 ${T('ndt_tag_foot')}</small>`;
    $('mis-all').textContent = T('ndt_all_missions') + ' ›';
    $('mtiles').innerHTML = list.map((m) => {
      const st = save.stars[m.id] || 0, open = missionOpen(m);
      return `<button class="mt ${m === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-hm="${m.id}" title="${mLabel(m)} · ${T(m.key)}"><span class="n">${m.n}</span><span class="how">${howTag(m)}</span>
        <i>${open ? TPL_ICON[m.tpl] || '⭐' : '🔒'}</i><b>${T(m.key)}</b><small>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</small></button>`;
    }).join('');
    $('mtiles').querySelectorAll('[data-hm]').forEach((b) => {
      b.onclick = () => {
        const m = MISSIONS.find((x) => x.id === b.dataset.hm);
        sfx.init();
        if (!missionOpen(m)) { sfx.bad(); return; }
        sfx.click();
        startMissionRun(m);
      };
    });
    const nb = $('mtiles').querySelector('.next');
    if (nb) $('mtiles').scrollLeft = nb.offsetLeft - $('mtiles').clientWidth / 2;
  }
  $('settings-btn').onclick = () => openPanel('settings');

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', ch: 0 };
  function openPanel(kind, opt = {}) {
    sfx.init();
    sfx.click();
    panelState = Object.assign({ kind, tab: panelState.kind === kind ? panelState.tab : '', ch: panelState.ch }, opt);
    $('panel').classList.remove('hidden');
    renderPanel();
  }
  function closePanel() { $('panel').classList.add('hidden'); renderMenu(); }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  const TPL_ICON = { run: '🏃', parcel: '📮', thief: '🦹', footCollect: '🚶', footFight: '👊', escape: '🏃‍♂️', tutorial: '🚗', deliveries: '📦', taxi: '🚕', checkpoints: '🏁', stuntRun: '🛹', collect: '💎', race: '🏎️', chase: '🚨', heat: '🚔', steal: '🔑',
    getaway: '💨', takedown: '🔫', survive: '🛡️', heist: '💰', finale: '👑' };
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'missions') {
      if (!panelState.ch) panelState.ch = nextMission().ch;
      const ch = panelState.ch;
      let h = `<h2>🗺️ ${T('ndt_nav_missions')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ndt_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextMission();
      h += '<div class="mlist">';
      for (const m of MISSIONS.filter((x) => x.ch === ch)) {
        const st = save.stars[m.id] || 0, open = missionOpen(m);
        h += `<button class="ms ${m === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-m="${m.id}"><span class="ic">${open ? TPL_ICON[m.tpl] || '⭐' : '🔒'}</span><span class="grow"><b>${mLabel(m)} · ${T(m.key)}<span class="how">${howTag(m)} ${T(onFootMission(m) ? 'ndt_tag_foot' : 'ndt_tag_car')}</span></b><small>${T('ndt_par_s', { t: fmtTime(m.par) })}</small></span><span class="st">${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</span></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { panelState.ch = +b.dataset.ch; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-m]').forEach((b) => {
        b.onclick = () => {
          const m = MISSIONS.find((x) => x.id === b.dataset.m);
          if (!missionOpen(m)) { sfx.bad(); return; }
          $('panel').classList.add('hidden');
          sfx.click();
          startMissionRun(m);
        };
      });
    } else if (k === 'cities') {
      let h = `<h2>🏙️ ${T('ndt_cities_title')}</h2><p class="note">${T('ndt_cities_note', { n: totalStars() })}</p><div class="cgrid">`;
      for (const id of CITIES.ORDER) {
        const c = CITIES.T[id], open = cityOpen(id);
        h += `<button class="ccard ${id === THEME.id ? 'on' : ''} ${open ? '' : 'locked'}" data-city="${id}"><span class="cic">${open ? c.icon : '🔒'}</span><b>${T(c.key)}</b>
          <small>${T(c.key + '_d')}</small><span class="cst">${open ? `⭐ ${cityStars(id)}/${cityMax(id)}` : T('ndt_city_locked', { n: c.needStars })}</span></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-city]').forEach((b) => { b.onclick = () => { if (!cityOpen(b.dataset.city)) { sfx.bad(); return; } sfx.click(); goCity(b.dataset.city); }; });
    } else if (k === 'guide') {
      const tab = panelState.tab || 'story';
      let h = `<h2>📖 ${T('ndt_guide_title')}</h2><div class="tabs">`;
      for (const t of ['story', 'city', 'modes']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('ndt_gtab_' + t)}</button>`;
      h += '</div>';
      if (tab === 'story') {
        h += `<p class="note">${NEON ? T('ndt_guide_story_note', { n: CHAPTERS[1].needStars }) : T('ndt_guide_city_story', { c: T(THEME.key) })}</p>`;
        for (const c of CHAPTERS) {
          const list = MISSIONS.filter((m) => m.ch === c.id), done = list.filter((m) => save.stars[m.id]).length, open = chapterOpen(c.id);
          const icons = [...new Set(list.map((m) => TPL_ICON[m.tpl] || '⭐'))].join(' ');
          h += `<button class="gch ${open ? '' : 'locked'}" data-gch="${c.id}"><span class="gic">${open ? c.icon : '🔒'}</span><span class="grow">
            <b>${c.id}. ${T(c.key)} <span class="look">${T('ndt_look_' + c.look)}</span></b><small>${T(NEON ? 'ndt_ch' + c.id + '_d' : THEME.key + '_d')}</small>
            <small class="tpl">${icons}</small><span class="bar"><i style="width:${done / PER * 100}%"></i></span></span>
            <span class="st">${chapterStars(c.id)}/${PER * 3} ⭐<br><small>${T('ndt_guide_done', { a: done, b: PER })}</small></span></button>`;
        }
      } else if (tab === 'city') {
        h += `<p class="note">${NEON ? T('ndt_guide_city_note') : T('ndt_guide_city_note2', { c: T(THEME.key) })}</p><div class="gcity"><canvas id="guide-map" width="${MAP_W}" height="${MAP_W}"></canvas><div class="legend">`;
        for (const d of NEON ? ['downtown', 'city', 'commercial', 'suburb', 'industrial'] : [...new Set(THEME.rings)]) h += `<div><i style="background:${BLOCK_COL[d]}"></i>${T('ndt_dist_' + d)}</div>`;
        const PL = GUIDE_PL;
        for (const [id, em] of PL) h += `<div><i style="background:${BLOCK_COL[id]}">${em}</i>${T('ndt_place_' + id)}</div>`;
        h += '</div></div>';
      } else {
        const md = [['🗺️', T('ndt_mode_story'), T('ndt_mode_story_d'), 'story'], ['🌃', T('ndt_free_t'), T('ndt_mode_free_d'), 'free'],
          ['📅', T('ndt_daily_t'), T('ndt_mode_daily_d'), 'daily'], ['🛍️', T('ndt_mode_shop'), T('ndt_mode_shop_d'), 'shop']];
        for (const [em, t, d, id] of md) h += `<button class="gch" data-gmode="${id}"><span class="gic">${em}</span><span class="grow"><b>${t}</b><small>${d}</small></span><span class="st">›</span></button>`;
        h += `<p class="gcred">${T('ndt_credits')}</p>`;
      }
      body.innerHTML = h;
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-gch]').forEach((b) => { b.onclick = () => openPanel('missions', { ch: +b.dataset.gch, tab: '' }); });
      body.querySelectorAll('[data-gmode]').forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.gmode;
          if (id === 'story') openPanel('missions', { tab: '' });
          else if (id === 'shop') openPanel('shop', { tab: '' });
          else { $('panel').classList.add('hidden'); (id === 'free' ? $('free-btn') : $('daily-btn')).click(); }
        };
      });
      const gm = $('guide-map');
      if (gm) {
        const g = gm.getContext('2d');
        g.drawImage(cityMap, 0, 0);
        // district names over the map, at the middle of each district's blocks
        const X = (x) => x - CITY.EDGE + MAP_PAD, mid = {};
        for (const b of CITY.blocks) { const m = (mid[b.district] = mid[b.district] || { x: 0, z: 0, n: 0, best: null }); m.x += b.cx; m.z += b.cz; m.n++; }
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '40px sans-serif';
        const EM = Object.fromEntries(GUIDE_PL);
        for (const b of CITY.blocks) if (EM[b.kind]) { g.fillStyle = 'rgba(8,10,20,.55)'; g.beginPath(); g.arc(X(b.cx), X(b.cz), 26, 0, 7); g.fill(); g.fillText(EM[b.kind], X(b.cx), X(b.cz) + 2); }
        g.font = 'bold 30px sans-serif';
        g.textBaseline = 'middle';
        g.lineWidth = 6;
        g.strokeStyle = 'rgba(8,10,20,.85)';
        g.fillStyle = '#fff';
        for (const d in mid) {
          const m = mid[d];
          // the middle of a ring of blocks falls on downtown: put the label on the nearest block of that district instead
          let bx = m.x / m.n, bz = m.z / m.n, best = Infinity, px = bx, pz = bz;
          for (const b of CITY.blocks) if (b.district === d && b.kind === d) { const dd = Math.hypot(b.cx - bx, b.cz - (bz - 1)); if (dd < best) { best = dd; px = b.cx; pz = b.cz; } }
          const label = T('ndt_dist_' + d).split(/[:：]/)[0];
          g.strokeText(label, X(px), X(pz));
          g.fillText(label, X(px), X(pz));
        }
      }
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('ndt_claimed') : T('ndt_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('ndt_quests_title')}</h2><h3>${T('ndt_daily_q')} <small style="opacity:.6;font-size:12px">${T('ndt_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('ndt_weekly_q')} <small style="opacity:.6;font-size:12px">${T('ndt_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
      body.querySelectorAll('[data-q]').forEach((b) => {
        b.onclick = () => {
          const week = b.dataset.q[0] === 'w', q = (week ? save.weekly.list : save.quests.list)[+b.dataset.q.slice(1)];
          claimQuest(q, week);
          sfx.coin();
          toast(`+${questCoins(q, week)} <span class="coin"></span>`);
          renderPanel();
        };
      });
    } else if (k === 'shop') {
      const tab = panelState.tab || 'rides';
      let h = `<h2>🛍️ ${T('ndt_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['rides', 'outfits', 'weapons', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('ndt_tab_' + t)}</button>`;
      h += '</div>';
      if (tab === 'rides' || tab === 'outfits') h += `<p class="note">${T(tab === 'rides' ? 'ndt_shop_rides_note' : 'ndt_shop_outfits_note')}</p>`;
      if (tab === 'weapons') h += `<p class="note">${T('ndt_shop_weapons_note')}</p>`;
      h += '<div class="grid">';
      const item = (type, it, name, icon, extra = '') => {
        const owned = save.owned[type].includes(it.id), on = type !== 'weapon' && save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}"><span class="em">${icon}</span>${name}${extra}<br><small>${on ? T('ndt_in_use') : owned ? (type === 'weapon' ? T('ndt_owned') : T('ndt_use')) : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'rides') for (const r of RIDES) { const s = CAR_STATS[r.id]; h += item('ride', r, T('ndt_car_' + r.id), '🚗', `<div class="stat"><i style="width:${s.top / 60 * 100}%"></i></div>`); }
      if (tab === 'outfits') for (const o of OUTFITS) h += item('outfit', o, T('ndt_fit_' + o.id), o.body === 'feminine' ? '👩' : '🧑');
      if (tab === 'weapons') for (const w of WEAPONS.filter((x) => x.id !== 'fists')) h += item('weapon', w, T('ndt_w_' + w.id), w.icon);
      if (tab === 'boosters') {
        h += `<button class="item" data-booster="armor"><span class="em">🛡️</span>${T('ndt_boost_armor')}<br><small><span class="coin"></span> 300 · ${T('ndt_you_have', { n: save.boosters.armor })}</small></button>`;
        h += `<button class="item" data-booster="repair"><span class="em">🔧</span>${T('ndt_boost_repair')}<br><small><span class="coin"></span> 250 · ${T('ndt_you_have', { n: save.boosters.repair })}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { ride: RIDES, outfit: OUTFITS, weapon: WEAPONS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('ndt_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('ndt_bought'));
            checkAchievements();
          }
          if (type !== 'weapon') save[type] = id;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
      body.querySelectorAll('[data-booster]').forEach((b) => {
        b.onclick = () => {
          const kind = b.dataset.booster, price = kind === 'armor' ? 300 : 250;
          if (save.coins < price) { toast(T('ndt_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('ndt_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('ndt_on'), b = T('ndt_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('ndt_settings_title')}</h2>${row('sound', T('ndt_sound'), st.sound)}${row('music', T('ndt_music'), st.music)}
        ${row('quality', T('ndt_quality'), st.quality === 'high', T('ndt_high'), T('ndt_low'))}${row('shake', T('ndt_shake'), st.shake)}
        <div class="set">${T('ndt_sens')}<input type="range" id="sens" min="0.4" max="2.5" step="0.1" value="${st.sens}"></div>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('ndt_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') st.quality = st.quality === 'high' ? 'low' : 'high';
          else st[key] = !st[key];
          if (key === 'sound') sfx.setSound(st.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(st.music); }
          if (key === 'quality') applyQuality();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('sens').oninput = (e) => { st.sens = +e.target.value; saveGame(); };
      $('reset-btn').onclick = () => {
        if (!confirm(T('ndt_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        closePanel();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.25 : 1.75));
    composer.setPixelRatio(renderer.getPixelRatio());
    renderer.shadowMap.enabled = !low;
    sun.castShadow = !low;
    bloom.enabled = !low;
    scene.fog.near = low ? 90 : 120;
    scene.fog.far = low ? 175 : 250;
    camera.far = low ? 200 : 320;
    camera.updateProjectionMatrix();
    resize();
  }
  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play') return;
    S.state = 'paused';
    sfx.engine(false, 0, 0);
    sfx.siren(false);
    for (const k in keys) keys[k] = false;
    inp.fire = inp.aim = false;
    if (document.pointerLockElement) document.exitPointerLock();
    $('p-end').style.display = S.mode === 'free' ? '' : 'none';
    $('pause').classList.remove('hidden');
  }
  function resumeGame() {
    if (S.state !== 'paused') return;
    S.state = 'play';
    $('pause').classList.add('hidden');
  }
  $('pause-btn').onclick = pauseGame;
  // straight to the main menu; asks first when there is progress to lose
  $('home-btn').onclick = () => {
    if (S.state !== 'play' && S.state !== 'paused') return;
    if (S.t > 5 && !confirm(T('ndt_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; restartRun(); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  $('p-end').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; endRun('time'); };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('bigmap').classList.contains('hidden')) toggleMap();
      else if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play' && !(e.code === 'Escape' && pointerLocked)) pauseGame();
      else if (S.state === 'paused') resumeGame();
    }
  });
  // leaving pointer lock with Esc pauses too
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && S.state === 'play') pauseGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  $('mapbtn').onclick = () => toggleMap();

  // ---------- main loop ----------
  function stepPlay(dt) {
    readInput();
    if (S.freeze > 0) {
      S.freeze -= dt;
      inp.mx = inp.my = 0; inp.fire = false; inp.boost = false;
      const n = Math.ceil(S.freeze - 0.2);
      if (n !== lastCount) { lastCount = n; if (n > 0) { banner(String(n), 'count', 0.8); sfx.count(); } else { banner(T('ndt_go'), 'count', 0.8); sfx.go(); } }
    } else S.t += dt;
    const ox = player.x, oz = player.z;
    updatePlayer(dt);
    updatePunch(player, dt);
    updateCarAI(dt);
    collideCars(dt);
    carsHitPeople();
    updatePeople(dt);
    populate(dt);
    updateWanted(dt);
    checkNearMiss(dt);
    updateMission(dt);
    updateFree(dt);
    // distance driven
    if (player.inCar) {
      const d = Math.hypot(player.x - ox, player.z - oz) / 1000;
      if (d < 0.01) { save.stats.km += d; S.kmAcc += d; if (S.kmAcc > 0.1) { bump('km', S.kmAcc); S.kmAcc = 0; } }
      const c = player.inCar;
      sfx.engine(true, carSpeed(c), Math.max(0, inp.my));
    } else sfx.engine(false, 0, 0);
    sfx.siren(wanted.stars > 0 && cars.some((c) => c.ai && c.ai.mode === 'police' && Math.hypot(c.x - player.x, c.z - player.z) < 70));
    if (S.mode === 'free' && S.t >= FREE_TIME) endRun('time');
    // smoke from damaged cars, fire from wrecks
    for (const c of cars) {
      if (Math.abs(c.x - player.x) > 60 || Math.abs(c.z - player.z) > 60) continue;
      const [fx, fz] = fwdOf(c.rot);
      if (c.wrecked && c.horses) continue;
      if (c.wrecked && !c.exploded) { if (Math.random() < 0.5) burst(c.x + fx * c.dims.len * 0.35, c.y + c.dims.hgt * 0.6, c.z + fz * c.dims.len * 0.35, '#ff7a2f', 1, 1.5, 0.5, -2); smoke(c.x, c.y + c.dims.hgt, c.z, true); }
      else if (c.hp < c.maxHp * 0.4 && Math.random() < 0.3) smoke(c.x + fx * c.dims.len * 0.4, c.y + c.dims.hgt * 0.7, c.z + fz * c.dims.len * 0.4, c.hp < c.maxHp * 0.2);
    }
    updateCamera(dt);
  }
  const clock = new THREE.Clock();
  let lastCount = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    S.time += dt;
    if (S.state === 'play') {
      stepPlay(dt);
    } else if (S.state === 'menu') {
      updateCarAI(dt);
      collideCars(dt);
      // traffic that wanders off comes back on the other side
      for (const c of cars) if (c.ai && Math.hypot(c.x, c.z) > 140) removeCar(c);
      if (cars.filter((c) => c.ai).length < 10) menuTraffic();
      menuAng += dt * 0.05;
      camera.position.set(Math.sin(menuAng) * 100, 72, Math.cos(menuAng) * 100);
      camera.lookAt(0, 10, 0);
      if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
      const L = look.sunDir;
      sun.position.set(L[0] * 80, L[1] * 80, L[2] * 80);
      sun.target.position.set(0, 0, 0);
      headlight.visible = false;
    }
    if (S.state !== 'paused') {
      // animate only the people near the camera
      for (const p of people) {
        if (p.inCar) continue;
        const d = Math.abs(p.x - camera.position.x) + Math.abs(p.z - camera.position.z);
        if (d < 120) { p.mixer.update(dt); if (d < 70) poseArms(p); }
      }
      for (const c of cars) if (c.driver !== player || S.state !== 'play') placeCar(c);
      if (player && player.inCar) placeCar(player.inCar);
      if (MOUNTS) updateMounts(dt);
      updateParts(dt);
      updateTracers(dt);
      updateMarks(dt);
    }
    cullCity();
    if (S.state === 'play' || S.state === 'paused') updateHudFrame(dt);
    updateEnterHint();
    composer.render();
    drawHero(dt);
  }

  // ---------- the menu hero: the player's outfit on a neon pad in the middle of the main screen ----------
  // its own little scene, drawn over the city into the #hero box, so the city's light and post effects are untouched
  const hero = { skin: '', model: null, mixer: null, t: 0, scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(30, 1, 0.1, 40) };
  {
    const H = hero.scene;
    H.add(new THREE.HemisphereLight('#e8eeff', '#3a2a5a', 1.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(2, 3, 4); H.add(key);
    const pink = new THREE.DirectionalLight('#ff4fd8', 2.2); pink.position.set(-3, 2, -2); H.add(pink);
    const cyan = new THREE.DirectionalLight('#22e6ff', 1.8); cyan.position.set(3, 1.5, -2); H.add(cyan);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 64), new THREE.MeshBasicMaterial({ color: '#ff4fd8', transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshBasicMaterial({ color: '#22e6ff', transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2;
    H.add(ring, disc);
    hero.cam.position.set(0, 1.35, 4.6);
    hero.cam.lookAt(0, 0.92, 0);
  }
  function drawHero(dt) {
    if (S.state !== 'menu' || !$('panel').classList.contains('hidden')) return;
    const r = $('hero').getBoundingClientRect();
    if (r.height < 120 || r.width < 90) return;
    if (hero.skin !== save.outfit || !hero.model) {
      if (hero.model) hero.scene.remove(hero.model);
      const m = SkeletonUtils.clone(kit.people[save.outfit] || kit.people.humanM);
      m.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      hero.scene.add(m);
      hero.model = m; hero.skin = save.outfit;
      hero.mixer = new THREE.AnimationMixer(m);
      hero.mixer.clipAction((FEMALE.has(save.outfit) ? clipSets.f : clipSets.m).idle).play();
    }
    hero.t += dt;
    hero.mixer.update(dt);
    hero.model.rotation.y = Math.sin(hero.t * 0.45) * 0.45;
    // keep the 1.9 m figure inside the box whatever its shape
    const asp = r.width / r.height;
    hero.cam.aspect = asp;
    hero.cam.fov = asp < 0.55 ? 30 * 0.55 / asp : 30;
    hero.cam.updateProjectionMatrix();
    const y = window.innerHeight - r.bottom;
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    renderer.setViewport(r.left, y, r.width, r.height);
    renderer.setScissor(r.left, y, r.width, r.height);
    renderer.clearDepth();
    renderer.render(hero.scene, hero.cam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    renderer.autoClear = true;
  }

  // ---------- start ----------
  applyQuality();
  window.addEventListener('resize', resize);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();
  // ?daily=1 (sent from another city's Daily button) starts the Daily Sprint right away
  if (NEON && /[?&]daily=1/.test(location.search)) {
    try { history.replaceState(null, '', location.pathname + '?city=neon'); } catch (e) { /* file:// */ }
    setTimeout(() => { if (S.state === 'menu') startDaily(); }, 400);
  }

  if (DEBUG) {
    window.NDT_DEBUG = {
      S, save, CITY, MISSIONS, CHAPTERS, cars, people, wanted, beginRun, startMissionRun, startFree, startDaily, endRun, showMenu, openPanel, setLook,
      saveGame, setStars, giveWeapon, gapToCar, updateEnterHint, toggleMap, setAnim, setUpper, setWeapon, hurtPerson, damageCar, wreckCar, stepOf, renderer, scene, camera, kit, clips, makeCar, makePerson, enterCar, exitCar, nextStep, inp, keys,
      get player() { return player; }, get M() { return M; }, get camYaw() { return camYaw; }, set camYaw(v) { camYaw = v; lookIdle = 0; }, set camPitch(v) { camPitch = v; },
      // run the game for some seconds without drawing (the tests' software renderer is slow)
      sim(secs, fn) { for (let t = 0; t < secs && S.state === 'play'; t += 1 / 30) { if (fn) fn(t); S.time += 1 / 30; stepPlay(1 / 30); for (const p of people) if (!p.inCar) { p.mixer.update(1 / 30); poseArms(p); } for (const c of cars) placeCar(c); } updateCamera(1); cullCity(); return S.state; },
      teleport(x, z) { const o = player.inCar || player; o.x = x; o.z = z; o.y = CITY.groundY(x, z); S.camSnap = true; },
    };
  }
})();
