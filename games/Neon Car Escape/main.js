// Neon Car Escape: tap the cars out of a packed parking lot. Each car drives the way its nose points; a blocked one bumps and rolls back.
// 6 chapters of 20 lots, a Rush mode and a Daily Lot.
// 3D models: Traffic Car Pack by MaG80 and Generic civil service vehicles by Comrade1280 (CC BY 4.0, as converted for Neon Downtown),
// Kenney's City Kits, Factory and Pirate Kits, Quaternius' building pack and Kay Lousberg's City Builder Bits and Block Bits (CC0).
// All packed into models/ by scripts/pack_models.py. A classic script that loads Three.js with import(), so it also runs from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, DRACOLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment;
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
      import('three/addons/loaders/DRACOLoader.js'),
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    ({ RGBELoader } = mods[2]);
    ({ EffectComposer } = mods[3]);
    ({ RenderPass } = mods[4]);
    ({ UnrealBloomPass } = mods[5]);
    ({ OutputPass } = mods[6]);
    ({ RoomEnvironment } = mods[7]);
    ({ DRACOLoader } = mods[8]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NCE_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nce_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, specOf, timeLimit, starsFor } = window.NCE_LEVELS;
  const G = window.NCE_CORE; // the rules (ce.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, CRANE_COST = 120, TIME_COST = 60;
  // car paint sets (the shop sells them); the civil vehicles keep their own liveries
  const PAINTS = [
    { id: 'city', price: 0, metal: 0.35, rough: 0.28, c: ['#f2f2f2', '#b9bec4', '#6d7277', '#1c1d20', '#a3171c', '#1f4fa8', '#264d36', '#c9b48f', '#1a2747', '#e0b21c'] },
    { id: 'candy', price: 500, metal: 0.15, rough: 0.32, c: ['#ff6b81', '#ffa45b', '#ffe066', '#b8f35a', '#4cd98a', '#5ee6d8', '#74c0fc', '#b197fc', '#f783ac'] },
    { id: 'neon', price: 900, glow: true, metal: 0.3, rough: 0.3, c: ['#ff2244', '#ff7700', '#ffee00', '#88ff00', '#00ffee', '#00aaff', '#aa33ff', '#ff33cc'] },
    { id: 'luxe', price: 1500, metal: 0.9, rough: 0.16, c: ['#d4af37', '#c0c0c8', '#b87333', '#18181c', '#f5f5f0', '#7a0019'] },
  ];
  // the lot's surface and its painted lines
  const LOTS = [
    { id: 'asphalt', price: 0, col: '#3b3e45', line: '#f4f4f4' },
    { id: 'concrete', price: 300, col: '#9b9a95', line: '#f2c400' },
    { id: 'brick', price: 600, col: '#7d4034', line: '#f4f0e8' },
    { id: 'blue', price: 800, col: '#1f3558', line: '#7ff0ff' },
    { id: 'neon', price: 2500, col: '#120d28', line: '#ff4fd8', glow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonCarEscapeSave';
  const STAT_KEYS = ['cars', 'trucks', 'honks', 'perfect', 'cranes', 'hints', 'levels', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'waves', 'bumps'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, moves: {}, paint: 'city', lot: 'asphalt',
      owned: { paint: ['city'], lot: ['asphalt'] }, boosters: { hint: 3, crane: 1, time: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, arrows: true },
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
    { id: 'cars', stat: 'cars', n: [15, 40, 80], key: 'nce_q_cars' },
    { id: 'perfect', stat: 'perfect', n: [1, 2, 4], key: 'nce_q_perfect' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nce_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nce_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [300, 800, 1600], key: 'nce_q_rush', max: true },
    { id: 'honks', stat: 'honks', n: [3, 8, 15], key: 'nce_q_honks' },
    { id: 'trucks', stat: 'trucks', n: [4, 10, 20], key: 'nce_q_trucks' },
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
    for (const e of done) toast('✅ ' + T('nce_quest_done', { t: questText(e.q) }));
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
  const chapterStars = (ch) => LEVELS.filter((L) => L.ch === ch).reduce((a, L) => a + (save.stars[L.id] || 0), 0);
  const chapterOpen = (ch) => ch === 1 || (chapterOpen(ch - 1) && chapterStars(ch - 1) >= CHAPTERS[ch - 1].needStars && !!save.stars[`${ch - 1}-${PER}`]);
  const chapterDone = (ch) => LEVELS.filter((L) => L.ch === ch).every((L) => save.stars[L.id]);
  function levelOpen(L) {
    if (!chapterOpen(L.ch)) return false;
    if (L.n === 1) return true;
    return !!save.stars[`${L.ch}-${L.n - 1}`];
  }
  function nextLevel() {
    for (const L of LEVELS) if (levelOpen(L) && !save.stars[L.id]) return L;
    for (const L of LEVELS) if (levelOpen(L) && save.stars[L.id] < 3) return L;
    return LEVELS[LEVELS.length - 1];
  }

  const ACH = [
    ['first', (s) => s.cars >= 1, 20], ['cars500', (s) => s.cars >= 500, 100], ['cars5000', (s) => s.cars >= 5000, 400],
    ['honk100', (s) => s.honks >= 100, 150], ['trucks200', (s) => s.trucks >= 200, 150], ['perfect25', (s) => s.perfect >= 25, 200],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars200', () => totalStars() >= 200, 200], ['stars360', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r6000', (s) => s.bestRush >= 6000, 500], ['waves10', (s) => s.waves >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nce_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nce_ach_chapter_d') : T('nce_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nce_ach_done', { t: achName(a), c: a[2] }));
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
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd4ff');
  scene.fog = new THREE.Fog('#9fd4ff', 50, 130);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 320);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.4, 0.5, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 20, 50, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 20, 50, 1.6);
  scene.add(accentA, accentB);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  if (location.protocol !== 'file:') {
    new RGBELoader().load('models/room.hdr', (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    }, undefined, () => { /* keep the generated room */ });
  }

  // ---------- 3D models: bundles loaded when first needed ----------
  const gltfLoader = new GLTFLoader();
  // the car models are Draco-compressed (as packed for Neon Downtown)
  gltfLoader.setDRACOLoader(new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/'));
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NCE_KIT) return resolve(window.NCE_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NCE_KIT ? resolve(window.NCE_KIT) : reject(new Error('kit-data')));
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return kitData;
  }
  function loadGlb(name) {
    return new Promise((resolve, reject) => {
      const fallback = () => loadKitData().then((all) => {
        const bin = Uint8Array.from(atob(all[name]), (ch) => ch.charCodeAt(0));
        gltfLoader.parse(bin.buffer, '', resolve, reject);
      }).catch(reject);
      if (location.protocol === 'file:') return fallback();
      gltfLoader.load(`models/${name}.glb`, resolve, undefined, fallback);
    });
  }
  const ENV_I = 0.6;
  const kit = {};
  const kitLoading = {};
  function loadBundle(name) {
    if (kit[name]) return Promise.resolve(kit[name]);
    if (!kitLoading[name]) {
      kitLoading[name] = loadGlb(name).then((gl) => {
        const k = {};
        for (const c of gl.scene.children) k[c.name.replace(/_\d+$/, '')] = c;
        for (const c of Object.values(k)) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });
        kit[name] = k;
        return k;
      });
    }
    return kitLoading[name];
  }
  try {
    await Promise.all([loadBundle('common'), loadBundle('mall')]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  const model = (name) => (kit.common && kit.common[name]) || (kit.trucks && kit.trucks[name]) || null;

  // one model as geometries with the node transforms baked in
  function bakeGeometry(root) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      parts.push({ g, m: o.material });
    });
    return parts;
  }
  const bakeCache = new Map();
  const baked = (src) => { if (!bakeCache.has(src)) bakeCache.set(src, bakeGeometry(src)); return bakeCache.get(src); };
  // a copy of a model scaled to `size` (its height with byHeight, else its largest side), standing on y = 0 and centred
  function modelCopy(src, size, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of baked(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || m);
      mesh.castShadow = opts.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(g);
    const dx = box.max.x - box.min.x, dy = box.max.y - box.min.y, dz = box.max.z - box.min.z;
    const s = opts.scale || size / (opts.byHeight ? dy : Math.max(dx, dz));
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.size = new THREE.Vector3(dx * s, dy * s, dz * s);
    return wrap;
  }
  function blockGeometry(src, w, h, d = w) {
    const parts = bakeGeometry(src);
    const g = parts[0].g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    const fit = (want, have) => (have > 1e-4 ? want / have : 1);
    g.scale(fit(w, b.max.x - b.min.x), fit(h, b.max.y - b.min.y), fit(d, b.max.z - b.min.z));
    g.computeVertexNormals();
    return g;
  }
  // a small label texture: Zz over sleeping drivers, ! on bumps, the hint arrow
  const labelCache = new Map();
  function labelTex(text, fg = '#ffffff', bg = null) {
    const k = text + fg + bg;
    if (labelCache.has(k)) return labelCache.get(k);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = fg;
    g.font = 'bold 78px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    labelCache.set(k, t);
    return t;
  }
  const sprite = (tex, size) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, transparent: true })); sp.scale.setScalar(size); sp.renderOrder = 6; return sp; };
  // the arrow painted on each car's roof: which way it drives
  const arrowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(32, 6); g.lineTo(60, 44); g.lineTo(43, 44); g.lineTo(43, 90); g.lineTo(21, 90); g.lineTo(21, 44); g.lineTo(4, 44); g.closePath();
    g.stroke(); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const arrowGeo = new THREE.PlaneGeometry(0.42, 0.63);
  const arrowMat = new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false, opacity: 0.92 });

  // ---------- the chapter scenes ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group(); // ground, streets and buildings
  world.add(room);
  const CELL = 1.5; // one parking cell
  const SW = 0.7; // the sidewalk between the lot and the streets
  const RW = 3.4; // street width
  const OUT = 2.6; // the outer sidewalk, before the buildings
  const EXT = 80; // how far the streets run
  // per look: sky, light, ground, buildings (tall) and small things on the sidewalks
  const LOOKS = {
    mall: { bg: '#a8dcff', hemiSky: '#ffffff', hemiGround: '#8a8478', hemi: 0.8, sun: '#fff4e0', sunI: 1.7, a: '#ffb347', b: '#7fd6ff', acc: 0, exp: 0.82, ground: '#8f8b82', bundle: 'mall',
      tall: [['building-a', 7], ['building-b', 8], ['building-c', 9], ['building-d', 7], ['building-e', 10], ['building-f', 8], ['building-g', 9], ['building-h', 7]],
      small: [['tree-large', 3.2], ['tree-small', 2.4], ['planter', 0.9], ['bench', 0.9], ['bush', 1.1], ['trash-a', 0.8], ['detail-parasol-a', 2.4], ['detail-parasol-b', 2.4]], lamp: ['streetlight', 4.2] },
    depot: { bg: '#c8d4dc', hemiSky: '#eef4ff', hemiGround: '#6a6458', hemi: 0.8, sun: '#ffe8c8', sunI: 1.9, a: '#ffb020', b: '#22e6ff', acc: 0, exp: 0.9, ground: '#87847c', bundle: 'depot',
      tall: [['low-detail-building-wide-a', 8], ['low-detail-building-wide-b', 9], ['structure-yellow-tall', 9], ['hopper-high-round', 9], ['crane', 12], ['watertower', 10], ['machine', 5], ['low-detail-building-c', 10], ['structure-tall', 8]],
      small: [['box-large', 1.4], ['box-long', 1.2], ['dumpster', 1.4], ['electricity-pole', 5]], lamp: ['streetlight', 4.2] },
    site: { bg: '#ffd9a8', hemiSky: '#fff3e0', hemiGround: '#8a6a48', hemi: 0.8, sun: '#ffe2b8', sunI: 2.0, a: '#ffb020', b: '#ff7a3a', acc: 0, exp: 0.88, ground: '#a58a64', bundle: 'site',
      tall: [['scaffolding-structure', 7], ['crane', 13], ['building-skyscraper-a', 14], ['building-c', 9], ['building-e', 10], ['low-detail-building-d', 9]],
      small: [['pallet', 0.5], ['detail-barrier-type-a', 1.1], ['box-large', 1.4], ['box-long', 1.2], ['dumpster', 1.4], ['construction-light', 1.6]], lamp: ['streetlight', 4.2] },
    downtown: { bg: '#ff9e7a', hemiSky: '#ffd9c8', hemiGround: '#4a3a50', hemi: 0.75, sun: '#ffb27a', sunI: 1.9, a: '#ff4fd8', b: '#22e6ff', acc: 10, exp: 0.86, ground: '#8f8c92', bundle: 'downtown',
      tall: [['building-skyscraper-a', 18], ['building-skyscraper-b', 22], ['building-skyscraper-c', 20], ['building-skyscraper-d', 16], ['building-skyscraper-e', 24], ['building-i', 10], ['building-j', 11], ['building-k', 10], ['building-l', 12], ['building-m', 10], ['building-n', 11]],
      small: [['bench', 0.9], ['firehydrant', 0.8], ['trash-a', 0.8]], lamp: ['light-square', 4.4, true], corner: ['traffic-light', 3] },
    night: { bg: '#0c1030', hemiSky: '#5a6aa8', hemiGround: '#181428', hemi: 0.3, sun: '#9ab0ff', sunI: 0.55, a: '#ffb347', b: '#22e6ff', acc: 30, exp: 0.6, ground: '#3c4a3a', bundle: 'night', night: true,
      tall: [['building-type-a', 6], ['building-type-b', 6], ['building-type-c', 7], ['building-type-d', 6], ['building-type-e', 7], ['building-type-f', 6], ['building-type-g', 7], ['building-type-h', 6]],
      small: [['tree-large', 3.4], ['tree-small', 2.4], ['bush', 1.1], ['planter', 0.9], ['firehydrant', 0.8], ['fence-1x3', 1]], lamp: ['streetlight', 4.2] },
    harbor: { bg: '#9fd8f0', hemiSky: '#eef8ff', hemiGround: '#7a8a96', hemi: 0.8, sun: '#fff0d0', sunI: 1.9, a: '#ffd06a', b: '#4ad8ff', acc: 0, exp: 0.86, ground: '#94918a', bundle: 'harbor', sea: '#2a8ad0',
      tall: [['2story-balcony', 8], ['2story-wide', 8], ['3story-slim', 11], ['4story', 13], ['1story-sign', 5], ['2story-gableroof', 9], ['crane', 12]],
      small: [['crate', 1], ['barrel', 1], ['bench', 0.9], ['flag-high', 4]], lamp: ['streetlight', 4.2], ships: [['ship-medium', 9], ['ship-small', 6], ['boat-row-large', 1.6]] },
  };
  const lotSize = () => ({ hx: st.W * CELL / 2, hz: st.H * CELL / 2 });
  let starField = null;
  const glowSprites = [];
  let camSide = 2; // the side of the lot the camera looks from: 2 = south (+z), 1 = east (+x)
  // the streets: road tiles around the lot, crossroads at the corners, running off to the horizon
  function buildStreets(K, hx, hz) {
    const straight = K['road-straight'], cross = K['road-crossroad'];
    if (!straight || !cross) return;
    const X = hx + SW + RW / 2, Z = hz + SW + RW / 2;
    const tiles = { straight: [], cross: [] };
    // a street along x at z = zc, and one along z at x = xc; the tiles between two corners are stretched to fit
    const run = (along, c, lo, hi) => {
      const n = Math.max(1, Math.round((hi - lo) / RW)), len = (hi - lo) / n;
      for (let i = 0; i < n; i++) tiles.straight.push({ along, c, t: lo + (i + 0.5) * len, len });
    };
    for (const zc of [-Z, Z]) { run('x', zc, -X + RW / 2, X - RW / 2); run('x', zc, X + RW / 2, X + RW / 2 + EXT); run('x', zc, -X - RW / 2 - EXT, -X - RW / 2); }
    for (const xc of [-X, X]) { run('z', xc, -Z + RW / 2, Z - RW / 2); run('z', xc, Z + RW / 2, Z + RW / 2 + EXT); run('z', xc, -Z - RW / 2 - EXT, -Z - RW / 2); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tiles.cross.push({ x: sx * X, z: sz * Z });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const inst = (src, list, place) => {
      for (const p of baked(src)) {
        const im = new THREE.InstancedMesh(p.g, p.m, list.length);
        list.forEach((t, i) => { place(t, m4); im.setMatrixAt(i, m4); });
        im.receiveShadow = true;
        room.add(im);
      }
    };
    // the road tile runs along its x: turn it for streets along z
    inst(straight, tiles.straight, (t, m) => {
      q.setFromAxisAngle(up, t.along === 'x' ? 0 : Math.PI / 2);
      const pos = t.along === 'x' ? new THREE.Vector3(t.t, 0, t.c) : new THREE.Vector3(t.c, 0, t.t);
      m.compose(pos, q, new THREE.Vector3(t.len, RW, RW));
    });
    inst(cross, tiles.cross, (t, m) => { q.identity(); m.compose(new THREE.Vector3(t.x, 0, t.z), q, new THREE.Vector3(RW, RW, RW)); });
  }
  // a row of buildings beyond the street on one side, and small things and lamps on its sidewalks
  function lineSide(K, L, side, hx, hz, rng) {
    const along = side % 2 === 0 ? 'x' : 'z';
    const half = (along === 'x' ? hx : hz) + SW + RW + OUT + 16; // run past the corners
    const edge = (along === 'x' ? hz : hx) + SW + RW; // the far kerb of the street
    const out = side === 0 || side === 3 ? -1 : 1; // which way is away from the lot
    const rot = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side]; // a front facing the lot
    const put = (o, a, d) => {
      if (along === 'x') o.position.set(a, 0, out * d); else o.position.set(out * d, 0, a);
      o.rotation.y = rot;
      o.userData.side = side;
      room.add(o);
    };
    // buildings, not on the harbour's sea side
    if (!(L.sea && side === 0)) {
      let a = -half;
      while (a < half) {
        const [name, h] = L.tall[Math.floor(rng() * L.tall.length)];
        if (!K[name]) { a += 4; continue; }
        const o = modelCopy(K[name], h * rand(0.85, 1.15), { byHeight: true });
        const w = o.userData.size.x, d = o.userData.size.z;
        put(o, a + w / 2, edge + OUT + d / 2);
        o.userData.tall = true;
        a += w + rand(0.4, 2.2);
      }
    }
    // street lamps on the outer kerb, across the street from the lot, so the cars that leave never drive through a pole
    const lamp = K[L.lamp[0]], lampAt = [];
    if (lamp) {
      const span = (along === 'x' ? hx : hz);
      for (let a = -span + 1; a <= span - 1 + 0.01; a += Math.max(4, (span * 2 - 2) / Math.max(1, Math.round((span * 2 - 2) / 6)))) lampAt.push(a);
    }
    // small things along the outer sidewalk, kept clear of the lamps
    for (let a = -half + rand(1, 4); a < half; a += rand(3, 7)) {
      const [name, h] = L.small[Math.floor(rng() * L.small.length)];
      if (!K[name] || lampAt.some((p) => Math.abs(p - a) < 1.6)) continue;
      const o = modelCopy(K[name], h, { byHeight: true });
      put(o, a, edge + OUT * 0.5);
      o.rotation.y += rand(-0.3, 0.3);
    }
    if (lamp) {
      for (const a of lampAt) {
        const o = modelCopy(lamp, L.lamp[1], { byHeight: true });
        put(o, a, edge + 0.35);
        o.userData.tall = true; // hidden on the camera's side, where it would stand in front of the cars
        if (!L.lamp[2]) o.rotation.y += Math.PI; // the arm reaches out over the street (this model's arm is on its other side)
        if (L.night) {
          const g = sprite(glowTex, 2.6);
          g.position.set(0, L.lamp[1] * 0.95, 0);
          g.material.depthTest = true;
          o.add(g);
          glowSprites.push(g);
        }
      }
    }
  }
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(0.35, 'rgba(255,210,130,.55)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  function buildRoom() {
    room.clear();
    glowSprites.length = 0;
    const L = LOOKS[S.look] || LOOKS.mall;
    const K = Object.assign({}, kit.common || {}, kit[L.bundle] || {});
    const { hx, hz } = lotSize();
    const rng = seeded(hash(S.look + st.W + 'x' + st.H));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: L.ground, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    room.add(ground);
    buildStreets(K, hx, hz);
    if (L.sea) {
      // the harbour: the sea beyond the north street, a quay and ships
      const z0 = hz + SW + RW + 1.2;
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshStandardMaterial({ color: L.sea, roughness: 0.15, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, -0.35, -z0 - 100);
      room.add(sea);
      const quay = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, 400, 0.4, 1.2), new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 0.8 }));
      quay.position.set(0, -0.2, -z0 + 0.3);
      room.add(quay);
      L.ships.forEach(([name, h], i) => {
        if (!K[name]) return;
        const o = modelCopy(K[name], h, { byHeight: true });
        o.position.set([-9, 10, 2][i] || 0, -0.5, -z0 - [12, 8, 3][i]);
        o.rotation.y = [0.4, -0.8, 1.2][i] || 0;
        room.add(o);
      });
    }
    for (let side = 0; side < 4; side++) lineSide(K, L, side, hx, hz, rng);
    if (L.corner && K[L.corner[0]]) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const o = modelCopy(K[L.corner[0]], L.corner[1], { byHeight: true });
        o.position.set(sx * (hx + SW + RW + 0.7), 0, sz * (hz + SW + RW + 0.7)); // on the far corners of the crossroads
        o.rotation.y = Math.atan2(sx, sz) + Math.PI;
        room.add(o);
      }
    }
    if (starField) { scene.remove(starField); starField = null; }
    if (L.night) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 600; i++) { const a = rand(0, Math.PI * 2), e = rand(0.05, 1.2), r = 150; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
    hideCameraSide();
  }
  // tall buildings between the camera and the lot would hide it
  function hideCameraSide() {
    for (const o of room.children) if (o.userData.tall) o.visible = o.userData.side !== camSide;
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.mall;
    S.look = name;
    scene.background.set(L.bg);
    scene.fog.color.set(L.bg);
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemi;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    accentA.intensity = accentB.intensity = L.acc;
    renderer.toneMappingExposure = L.exp;
  }

  // ---------- the parking lot ----------
  const lotGroup = new THREE.Group(); // the surface, fences and cones
  world.add(lotGroup);
  const board = new THREE.Group(); // the cars
  world.add(board);
  const cellPos = (x, y) => new THREE.Vector3((x - (st.W - 1) / 2) * CELL, 0, (y - (st.H - 1) / 2) * CELL);
  const DIRV = [new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)];
  const headingOf = (v) => Math.atan2(v.x, v.z); // the models face +z
  function lotTexture() {
    const lot = LOTS.find((x) => x.id === save.lot) || LOTS[0];
    const px = 64, pad = 8;
    const c = document.createElement('canvas');
    c.width = st.W * px + pad * 2; c.height = st.H * px + pad * 2;
    const g = c.getContext('2d');
    g.fillStyle = lot.col;
    g.fillRect(0, 0, c.width, c.height);
    // a little grain
    const rng = seeded(7);
    for (let i = 0; i < c.width * c.height / 40; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)';
      g.fillRect(rng() * c.width, rng() * c.height, 2, 2);
    }
    // the painted lines: a border, and a small cross where four bays meet
    g.strokeStyle = lot.line;
    g.globalAlpha = 0.9;
    g.lineWidth = 4;
    g.strokeRect(pad, pad, st.W * px, st.H * px);
    g.globalAlpha = 0.55;
    g.lineWidth = 3;
    for (let x = 1; x < st.W; x++) for (let y = 1; y < st.H; y++) {
      const cx = pad + x * px, cy = pad + y * px;
      g.beginPath(); g.moveTo(cx - 10, cy); g.lineTo(cx + 10, cy); g.moveTo(cx, cy - 10); g.lineTo(cx, cy + 10); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { t, lot, extra: pad / px * CELL };
  }
  function buildLot() {
    lotGroup.clear();
    const { t, lot, extra } = lotTexture();
    const w = st.W * CELL + extra * 2, d = st.H * CELL + extra * 2;
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, metalness: 0 });
    if (lot.glow) { mat.emissiveMap = t; mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 0.55; }
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    surf.rotation.x = -Math.PI / 2;
    surf.position.y = 0.035;
    surf.receiveShadow = true;
    lotGroup.add(surf);
    // cones and barriers
    st.blocks.forEach(([x, y], i) => {
      const name = i % 2 ? 'construction-barrier' : 'construction-cone';
      const src = kit.common[name];
      if (!src) return;
      const o = modelCopy(src, i % 2 ? 0.75 : 0.85, { byHeight: true });
      o.position.copy(cellPos(x, y)).setY(0.04);
      o.rotation.y = i % 2 ? Math.PI / 2 * (x % 2) : rand(0, 6);
      lotGroup.add(o);
      if (!(i % 2)) for (const k of [-1, 1]) { const o2 = modelCopy(src, 0.6, { byHeight: true }); o2.position.copy(o.position).add(new THREE.Vector3(k * 0.3, 0, k * 0.22)); lotGroup.add(o2); }
    });
    // fences across closed exits, just outside the lot
    const fsrc = kit.common['construction-fence'];
    for (const f of st.fences) {
      const [side, i] = f.split(':').map(Number);
      if (!fsrc) break;
      const o = modelCopy(fsrc, 1.1, { byHeight: true });
      const p = side % 2 === 0 ? cellPos(i, side === 0 ? -0.5 : st.H - 0.5) : cellPos(side === 3 ? -0.5 : st.W - 0.5, i);
      p.add(DIRV[side].clone().multiplyScalar(0.12));
      o.position.copy(p).setY(0.04);
      // its long side along the lot edge
      const s = o.userData.size;
      const alongX = s.x >= s.z;
      o.rotation.y = (side % 2 === 0) === alongX ? 0 : Math.PI / 2;
      o.scale.setScalar(Math.min(1.6, CELL * 0.98 / Math.max(s.x, s.z)));
      lotGroup.add(o);
    }
  }
  // paints and car materials
  const carMatCache = new Map();
  function carMaterial(src, paint, pal) {
    if (!src.name || !src.name.startsWith('paint')) return src; // glass, lights, tyres and liveries stay as they are
    const key = src.uuid + paint + pal.id;
    if (carMatCache.has(key)) return carMatCache.get(key);
    const m = src.clone();
    m.color = new THREE.Color(paint);
    m.envMapIntensity = 1.1;
    m.roughness = pal.rough;
    m.metalness = pal.metal;
    if (pal.glow) { m.emissive = new THREE.Color(paint); m.emissiveIntensity = 0.45; }
    carMatCache.set(key, m);
    return m;
  }
  const dimsCache = {};
  function dimsOf(src) {
    if (!dimsCache[src.name]) {
      // measured at the origin and at scale 1, keeping the model's own turn
      const c = src.clone(true);
      c.position.set(0, 0, 0);
      c.scale.set(1, 1, 1);
      c.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(c);
      dimsCache[src.name] = { len: b.max.z - b.min.z, wid: b.max.x - b.min.x, hgt: b.max.y - b.min.y, cx: (b.max.x + b.min.x) / 2, cz: (b.max.z + b.min.z) / 2, y0: b.min.y };
    }
    return dimsCache[src.name];
  }
  let carObjs = []; // per car: { id, root, obj, wheels, wheelR, h, arrow, zz, hit, spin, busy }
  const hitGeo = new THREE.BoxGeometry(1, 1, 1);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  function makeCar(c, paintIx) {
    const src = model(c.kind) || model('t10');
    const root = new THREE.Group();
    const o = { id: c.id, root, obj: null, wheels: [], wheelR: 0.3, h: 1, arrow: null, zz: null, spin: 0, busy: false };
    if (src) {
      const d = dimsOf(src);
      const s = Math.min((c.len * CELL - 0.34) / d.len, (CELL - 0.26) / d.wid);
      const obj = src.clone(true);
      obj.scale.setScalar(s);
      obj.position.set(-d.cx * s, -d.y0 * s, -d.cz * s);
      const pal = PAINTS.find((p) => p.id === save.paint) || PAINTS[0];
      const paint = pal.c[paintIx % pal.c.length];
      obj.traverse((m) => { if (m.isMesh) { m.material = carMaterial(m.material, paint, pal); m.castShadow = true; m.receiveShadow = true; } });
      obj.traverse((w) => { if (/^wheel-/.test(w.name) && !/^wheel-/.test(w.parent.name)) o.wheels.push(w); });
      o.wheelR = Math.max(0.12, d.hgt * s * 0.3);
      o.h = d.hgt * s;
      o.obj = obj;
      root.add(obj);
    }
    // the arrow on the roof
    const ar = new THREE.Mesh(arrowGeo, arrowMat);
    ar.rotation.x = -Math.PI / 2;
    ar.position.y = o.h + 0.04;
    ar.renderOrder = 3;
    ar.visible = save.settings.arrows;
    root.add(ar);
    o.arrow = ar;
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.scale.set(CELL * 0.94, Math.max(1, o.h + 0.3), c.len * CELL * 0.96);
    hit.position.y = hit.scale.y / 2;
    hit.userData.car = c.id;
    root.add(hit);
    o.hit = hit;
    // where it stands: the middle of its cells, facing its way
    const cs = G.cells(c);
    const p = cellPos(cs[0][0], cs[0][1]).add(cellPos(cs[c.len - 1][0], cs[c.len - 1][1])).multiplyScalar(0.5);
    root.position.copy(p).setY(0.04);
    root.rotation.y = headingOf(DIRV[c.dir]);
    o.home = root.position.clone();
    board.add(root);
    if (c.sleep) addZz(o);
    return o;
  }
  function addZz(o) {
    const zz = sprite(labelTex('💤'), 0.85);
    zz.position.y = o.h + 0.75;
    o.root.add(zz);
    o.zz = zz;
  }
  function buildBoard() {
    board.clear();
    const rng = seeded(S.paintSeed);
    carObjs = st.cars.map((c) => (c.out ? null : makeCar(c, Math.floor(rng() * 1000))));
  }
  function refreshArrows() { for (const o of carObjs) if (o) o.arrow.visible = save.settings.arrows; }

  // ---------- layout: the lot framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 20, camSnap = true, camYaw = 0;
  const viewTarget = new THREE.Vector3();
  let viewDist = 20, viewYaw = 0, menuShift = 0;
  const PITCH = THREE.MathUtils.degToRad(56);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // the long side of the lot across a wide screen, up a tall one
    const yaw = aspect > 1.05 && st.H > st.W ? Math.PI / 2 : 0;
    const side = yaw ? 1 : 2;
    if (side !== camSide) { camSide = side; hideCameraSide(); }
    camYaw = yaw;
    const { hx, hz } = lotSize();
    const m = 0.35;
    const pts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 1.2]) pts.push(new THREE.Vector3(sx * (hx + m), y, sz * (hz + m)));
    camTarget.set(0, 0, 0);
    const menu = S.state === 'menu';
    // on a phone the menu's buttons cover the bottom of the screen: the lot goes between the sign and the receipt
    const phoneMenu = menu && (w <= 760 || aspect <= 1);
    const top = 1 - 2 * (phoneMenu ? 132 : menu ? 70 : isTouch && aspect < 1 ? 118 : 96) / h;
    const bottom = -1 + 2 * (phoneMenu ? Math.min(h * 0.5, 350) : menu ? 40 : aspect < 1 ? 92 : 84) / h;
    const fits = (d) => {
      placeCam(d, yaw);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY <= top && minY >= bottom && maxX <= 0.96 && minX >= -0.96, minY, maxY };
    };
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); // from the camera toward the lot, on the ground
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 3; pass++) {
      let lo = 3, hi = 120;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = Math.max(hi, 11);
      const f = fits(camDist);
      // move the target so the lot sits in the middle of the free band (up the screen is away from the camera on the ground)
      camTarget.addScaledVector(fwd, -((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH / Math.sin(PITCH));
    }
    sun.position.set(-14, 30, 16);
    sun.target.position.set(0, 0, 0);
    const r = Math.max(hx, hz) + 6;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
    sun.shadow.camera.updateProjectionMatrix();
    accentA.position.set(-hx - 4, 6, hz * 0.5);
    accentB.position.set(hx + 4, 6, -hz * 0.5);
  }
  function placeCam(d, yaw, tg = camTarget) {
    camera.position.set(tg.x + Math.sin(yaw) * Math.cos(PITCH) * d, tg.y + Math.sin(PITCH) * d, tg.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = camYaw + (menu ? Math.sin(clock.elapsedTime * 0.12) * 0.22 : 0);
    const d = camDist * (menu ? 1.12 : 1);
    if (camSnap) { viewDist = d; viewTarget.copy(camTarget); viewYaw = yaw; camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5); viewDist += (d - viewDist) * k; viewTarget.lerp(camTarget, k); viewYaw += (yaw - viewYaw) * k; }
    placeCam(viewDist, viewYaw, viewTarget);
    // the menu's sign and buttons sit at the left of wide screens: move the lot to the right
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 1 : 0;
    menuShift += (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    if (menuShift > 0.002) camera.setViewOffset(w, h, -menuShift * w * 0.17, 0, w, h);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    if (S.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * S.shake;
      camera.position.y += (Math.random() - 0.5) * S.shake;
      S.shake = Math.max(0, S.shake - dt * 2.5);
    }
  }

  // ---------- particles ----------
  const sparkTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const MAXP = 900;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.28, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 3, up = [2, 5], grav = 12) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(up[0], up[1]), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.85), t: 0, grav,
        r: Math.min(1, c.r * 1.5), g: Math.min(1, c.g * 1.5), b: Math.min(1, c.b * 1.5) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = 1 - p.t / p.life;
      pPos[j * 3] = p.x; pPos[j * 3 + 1] = p.y; pPos[j * 3 + 2] = p.z;
      pCol[j * 3] = p.r * k; pCol[j * 3 + 1] = p.g * k; pCol[j * 3 + 2] = p.b * k;
      parts[j++] = p;
    }
    parts.length = j;
    pGeo.setDrawRange(0, j);
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---------- tweens ----------
  const tweens = [];
  let ANIM = 1;
  function tween(dur, update, done, delay = 0) { tweens.push({ t: -delay * ANIM, dur: dur * ANIM, update, done }); }
  function updateTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = tw.dur > 0 ? Math.min(1, tw.t / tw.dur) : 1;
      tw.update(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }
  const ease = (k) => k * k * (3 - 2 * k);

  // ---------- sound: engines, horns, bumps and a light loop ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0;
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
      musicBus.gain.value = save.settings.music ? 0.3 : 0;
      musicBus.connect(ctx.destination);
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
    function noise(dur, vol = 0.2, delay = 0, freq = 800) {
      if (!ctx) return;
      const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start(t);
    }
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
    const melody = [0, 2, 4, 5, 4, 2, 0, 1, 2, 4, 2, 1, 0, 2, 4, 7];
    const bass = [45, 41, 43, 40];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 4 === 0) tone(mtof(bass[bar]), 0.6, 'triangle', 0.06, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(bass[bar] + 12), 0.2, 'triangle', 0.03, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(69 + SCALE[melody[(s + bar * 3) % 16]]), 0.22, 'square', 0.018, t, null, musicBus);
        step++;
        nextT += 0.18;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      // an engine revving away, a little higher for small cars
      go(small) { const b = small ? 90 : 60; tone(b, 0.7, 'sawtooth', 0.07, 0, b * 3.2); tone(b * 2, 0.6, 'square', 0.025, 0.02, b * 5); noise(0.25, 0.08, 0, 500); },
      bump() { noise(0.18, 0.35, 0, 1400); tone(110, 0.18, 'square', 0.1, 0, 60); tone(2400, 0.05, 'square', 0.03, 0.02); },
      honk() { tone(392, 0.16, 'square', 0.08); tone(494, 0.16, 'square', 0.06); tone(392, 0.22, 'square', 0.08, 0.2); tone(494, 0.22, 'square', 0.06, 0.2); },
      bad() { tone(180, 0.15, 'sawtooth', 0.08, 0, 130); },
      crane() { tone(300, 0.6, 'sawtooth', 0.05, 0, 600); tone(1200, 0.1, 'triangle', 0.06, 0.55); },
      done() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(76 + s), 0.25, 'triangle', 0.12, i * 0.06)); },
      hint() { tone(1320, 0.12, 'sine', 0.12); tone(1760, 0.18, 'sine', 0.1, 0.1); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 2, 4, 5, 7, 9, 12].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | rush | daily
    level: null, look: 'mall', time: 0, limit: 0, started: false, score: 0, shake: 0, rescued: false, over: false,
    wave: 0, hint: -1, hintUntil: 0, usedHint: false, crane: false, usedCrane: false, tut: 0, paintSeed: 1, total: 0,
  };
  let st = { W: 6, H: 6, cars: [], blocks: [], fences: [], moves: 0, bumps: 0, par: 0 };

  // ---------- input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitCar(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(carObjs.filter((o) => o && !st.cars[o.id].out).map((o) => o.hit), false);
    return hits.length ? hits[0].object.userData.car : -1;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.over || S.paused) return;
    sfx.init();
    const i = hitCar(e);
    if (i >= 0) tapCar(i);
  });
  let hover = -1;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const i = S.state === 'play' && !S.over ? hitCar(e) : -1;
    if (i === hover) return;
    hover = i;
    renderer.domElement.style.cursor = i >= 0 ? 'pointer' : '';
  });

  // ---------- tapping cars ----------
  function tapCar(id) {
    const o = carObjs[id], c = st.cars[id];
    if (!o || !c || c.out || o.busy) return;
    if (!S.started) S.started = true;
    if (S.crane) { craneLift(id); return; }
    const res = G.tap(st, id);
    if (!res) return;
    S.hint = -1;
    S.tut = Math.max(S.tut, 1);
    if (res.woke) {
      sfx.honk();
      save.stats.honks++;
      bump('honks', 1);
      if (o.zz) { const zz = o.zz; o.zz = null; zz.material = zz.material.clone(); zz.material.map = labelTex('❗'); tween(0.5, (k) => { zz.position.y = o.h + 0.75 + k * 0.6; zz.material.opacity = 1 - k; }, () => o.root.remove(zz)); }
      wobble(o, 0.04);
    } else if (res.out) {
      driveOut(o, c);
      save.stats.cars++;
      bump('cars', 1);
      if (c.len === 3) { save.stats.trucks++; bump('trucks', 1); }
      if (S.mode === 'rush') { S.score += c.len === 3 ? 15 : 10; S.limit += 1.5; }
    } else {
      bumpInto(o, c, res);
      save.stats.bumps++;
      if (S.mode === 'rush') S.limit -= 3;
    }
    renderHud();
    afterTap();
  }
  function afterTap() {
    if (G.won(st)) { S.over = true; setTimeout(() => boardDone(), 700 * ANIM + 50); }
  }
  // the car drives straight out of the lot, turns right into the street and speeds off
  function driveOut(o, c) {
    o.busy = true;
    const fwd = DIRV[c.dir], right = DIRV[(c.dir + 1) % 4];
    const { hx, hz } = lotSize();
    const edge = (c.dir % 2 ? hx : hz) + SW + RW / 4; // the near lane of the street
    const r = 1.1;
    const p0 = o.root.position.clone();
    const a0 = p0.dot(fwd);
    const L1 = Math.max(0.01, edge - r - a0), arc = r * Math.PI / 2, L3 = 46, total = L1 + arc + L3;
    const arcStart = p0.clone().addScaledVector(fwd, L1);
    const arcEnd = arcStart.clone().addScaledVector(fwd, r).addScaledVector(right, r);
    const pos = new THREE.Vector3(), dirv = new THREE.Vector3();
    const at = (s) => {
      if (s < L1) { pos.copy(p0).addScaledVector(fwd, s); dirv.copy(fwd); }
      else if (s < L1 + arc) {
        const th = (s - L1) / r;
        pos.copy(arcStart).addScaledVector(fwd, r * Math.sin(th)).addScaledVector(right, r * (1 - Math.cos(th)));
        dirv.copy(fwd).multiplyScalar(Math.cos(th)).addScaledVector(right, Math.sin(th));
      } else { pos.copy(arcEnd).addScaledVector(right, s - L1 - arc); dirv.copy(right); }
    };
    sfx.go(c.len < 3);
    burst(o.root.position.clone().addScaledVector(fwd, -c.len * CELL * 0.5).setY(0.3), '#c8c8c8', 8, 1, [0.5, 1.5], 1);
    if (o.arrow) o.arrow.visible = false;
    if (o.zz) o.zz.visible = false;
    let last = 0;
    const dur = 1.5 + total * 0.004;
    tween(dur, (k) => {
      const s = total * Math.pow(k, 1.9);
      at(s);
      o.root.position.set(pos.x, 0.04, pos.z);
      o.root.rotation.y = headingOf(dirv);
      o.spin += (s - last) / o.wheelR;
      last = s;
      for (const w of o.wheels) w.rotation.x = o.spin;
    }, () => { board.remove(o.root); carObjs[o.id] = null; });
    const n = G.left(st);
    showPop(o.root.position, n ? '+1' : '🏁', '#6bff9e');
  }
  // blocked: the car rolls up to what is in its way, knocks it and rolls back
  function bumpInto(o, c, res) {
    o.busy = true;
    const fwd = DIRV[c.dir];
    const gap = res.dist * CELL + (res.by === -3 ? 0.14 : res.by === -2 ? 0.38 : 0.3);
    const home = o.home.clone();
    const tGo = 0.14 + 0.05 * res.dist;
    let hit = false;
    tween(tGo + 0.4, (k) => {
      const kGo = tGo / (tGo + 0.4);
      let s;
      if (k < kGo) s = gap * Math.pow(k / kGo, 1.6);
      else {
        if (!hit) {
          hit = true;
          sfx.bump();
          if (save.settings.shake) S.shake = 0.12;
          const p = home.clone().addScaledVector(fwd, gap + c.len * CELL * 0.5 - 0.1).setY(0.6);
          burst(p, '#ff6a5a', 12, 2.2, [1.5, 3]);
          showPop(p, '💥', '#ff7a8a');
          if (res.by >= 0 && carObjs[res.by]) wobble(carObjs[res.by], 0.07);
        }
        s = gap * (1 - ease((k - kGo) / (1 - kGo)));
      }
      o.root.position.copy(home).addScaledVector(fwd, s);
      o.root.rotation.x = 0;
      for (const w of o.wheels) w.rotation.x = o.spin + s / o.wheelR;
    }, () => { o.root.position.copy(home); o.busy = false; });
  }
  function wobble(o, amt) {
    const r = o.root;
    tween(0.4, (k) => { r.rotation.z = Math.sin(k * Math.PI * 5) * amt * (1 - k); }, () => { r.rotation.z = 0; });
  }
  // the crane lifts a car straight up and away
  function craneLift(id) {
    const o = carObjs[id];
    S.crane = false;
    $('b-crane').classList.remove('active');
    S.usedCrane = true;
    save.stats.cranes++;
    G.lift(st, id);
    o.busy = true;
    sfx.crane();
    const p = o.root.position.clone(), r0 = o.root.rotation.y;
    if (o.arrow) o.arrow.visible = false;
    tween(1.1, (k) => {
      o.root.position.set(p.x, p.y + ease(k) * 9, p.z);
      o.root.rotation.y = r0 + k * 1.2;
    }, () => { board.remove(o.root); carObjs[id] = null; });
    burst(p.clone().setY(0.6), '#ffd34d', 16, 1.6);
    showHint(null);
    renderHud();
    afterTap();
  }
  // a short text that floats up from a point of the scene
  function showPop(pos, text, color) {
    const v = pos.clone().setY(pos.y + 1).project(camera);
    if (v.z > 1) return;
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.color = color;
    el.style.left = ((v.x + 1) / 2 * window.innerWidth) + 'px';
    el.style.top = ((1 - v.y) / 2 * window.innerHeight) + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  // ---------- boosters ----------
  let hintSprite = null;
  function useHint() {
    if (S.state !== 'play' || S.over) return;
    const id = G.hint(st);
    if (id < 0) { toast(T('nce_hint_none')); sfx.bad(); return; }
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    S.usedHint = true;
    save.stats.hints++;
    showHintCar(id, 5);
    sfx.hint();
    renderHud();
  }
  function showHintCar(id, secs) {
    S.hint = id;
    S.hintUntil = clock.elapsedTime + secs;
  }
  function useCrane() {
    if (S.state !== 'play' || S.over) return;
    if (S.crane) { S.crane = false; $('b-crane').classList.remove('active'); showHint(null); return; }
    if (S.usedCrane) { toast(T('nce_crane_used')); sfx.bad(); return; }
    if (!payBooster('crane', CRANE_COST)) return;
    S.crane = true;
    $('b-crane').classList.add('active');
    showHint(T('nce_crane_tap'));
    sfx.click();
    renderHud();
  }
  function useTime() {
    if (S.state !== 'play' || S.over) return;
    if (!S.limit) { toast(T('nce_time_none')); sfx.bad(); return; }
    if (!payBooster('time', TIME_COST)) return;
    S.limit += 20;
    sfx.coin();
    showCombo('+20s', '#7ff6ff');
    renderHud();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('nce_not_enough')); sfx.bad(); return false; }
    saveGame();
    return true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-crane').onclick = () => useCrane();
  $('b-time').onclick = () => useTime();

  // ---------- starting runs ----------
  // Rush: bigger lots wave by wave, with trucks, cones, fences and sleepy drivers now and then
  const rushSpec = (wave) => ({ W: Math.min(8, 4 + Math.floor(wave / 2)), H: Math.min(11, 5 + wave), seed: hash('rush' + Math.random()), density: 0.82,
    long: wave > 2 ? 0.25 : 0, blocks: wave % 3 === 0 ? 2 : 0, fences: wave % 4 === 0 ? 2 : 0, sleepers: wave > 3 && wave % 2 ? 2 : 0, depth: 3,
    look: CHAPTERS[(wave - 1) % CHAPTERS.length].look });
  function dailySpec() {
    const day = Math.floor(new Date(dayStr() + 'T00:00:00').getTime() / 86400000);
    return { W: 7, H: 9, seed: hash('daily' + dayStr()), density: 0.88, long: 0.2, blocks: 2, fences: 1, sleepers: 2, depth: 7, look: CHAPTERS[day % CHAPTERS.length].look };
  }
  const bundleOf = (look) => LOOKS[look].bundle;
  async function loadFor(spec, deal) {
    const need = [bundleOf(spec.look)];
    if (deal && deal.cars.some((c) => c.len === 3)) need.push('trucks');
    await Promise.all(need.map((b) => loadBundle(b)));
  }
  async function beginRun(mode, L) {
    const spec = L ? Object.assign(specOf(L), { look: CHAPTERS[L.ch - 1].look }) : mode === 'daily' ? dailySpec() : rushSpec(1);
    const deal = G.build(spec);
    if (!deal) { toast('…'); return; }
    $('loading').classList.remove('hidden');
    try { await loadFor(spec, deal); } catch (e) { console.error(e); }
    $('loading').classList.add('hidden');
    Object.assign(S, { state: 'play', mode, level: L || null, time: 0, started: false, score: 0, rescued: false, over: false, paused: false, wave: 1,
      hint: -1, usedHint: false, crane: false, usedCrane: false, tut: 0, paintSeed: spec.seed });
    st = deal;
    S.total = st.cars.length;
    S.limit = mode === 'rush' ? 75 : L && L.timer ? timeLimit(st.par) : 0;
    $('b-crane').classList.remove('active');
    setBoard(spec.look);
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
    if (L && L.tutorial) showHintCar(G.hint(st), 999);
  }
  function setBoard(look) {
    if (S.look !== look) setLook(look);
    S.look = look;
    buildRoom();
    buildLot();
    buildBoard();
    layout();
    hideCameraSide();
    camSnap = true;
    introCars();
  }
  // the cars roll into their bays one after another
  function introCars() {
    carObjs.forEach((o, i) => {
      if (!o) return;
      const c = st.cars[o.id], back = DIRV[c.dir].clone().multiplyScalar(-1.2);
      const home = o.home.clone();
      o.root.position.copy(home).add(back);
      o.busy = true;
      tween(0.3, (k) => { o.root.position.copy(home).addScaledVector(back, (1 - k) * (1 - k)); }, () => { o.busy = false; }, i * 0.025);
    });
  }
  async function nextWave() {
    S.wave++;
    save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
    const spec = rushSpec(S.wave);
    const deal = G.build(spec);
    try { await loadFor(spec, deal); } catch (e) { console.error(e); }
    if (S.state !== 'play' || !deal) return;
    st = deal;
    S.total = st.cars.length;
    S.limit += 20;
    S.hint = -1;
    S.crane = false;
    S.usedCrane = false;
    S.paintSeed = spec.seed;
    setBoard(spec.look);
    S.over = false;
    renderHud();
  }
  function boardDone() {
    if (S.state !== 'play') return;
    if (S.mode === 'rush') {
      const bonus = 50 * S.wave;
      S.score += bonus;
      showCombo(T('nce_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      sfx.win();
      nextWave();
      return;
    }
    finish({ win: true });
  }
  function introHint() {
    const L = S.level;
    if (S.crane) return T('nce_crane_tap');
    if (!L || st.moves >= 2) return null;
    if (L.tutorial) return T(isTouch ? 'nce_tut1_touch' : 'nce_tut1');
    if (L.ch === 1 && L.n === 2) return T('nce_tut2');
    if (L.n > 2) return null;
    return T(['', '', 'nce_intro_trucks', 'nce_intro_cones', 'nce_intro_timer', 'nce_intro_sleep', 'nce_intro_mix'][L.ch]);
  }
  const startLevel = (L) => beginRun('level', L);

  // ---------- the end of a run ----------
  function finish(o) {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0, newStars = 0;
    const lines = [];
    const moves = st.moves;
    const perfect = o.win && !st.bumps;
    if (perfect) { save.stats.perfect++; bump('perfect', 1); }
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(st.par, moves);
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nce_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.moves[L.id] || moves < save.moves[L.id]) save.moves[L.id] = moves;
        lines.push(perfect ? '✨ ' + T('nce_perfect') : T('nce_bumps_n', { n: st.bumps }));
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nce_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        sfx.lose();
      }
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 15) + 5;
      xp += Math.floor(S.score / 8) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('nce_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nce_daily_bonus', { c: 100 })); }
        if (!save.daily.best || moves < save.daily.best) save.daily.best = moves;
        lines.push(perfect ? '✨ ' + T('nce_perfect') : T('nce_bumps_n', { n: st.bumps }));
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nce_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nce_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('nce_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('nce_daily_done') : T('nce_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? T('nce_moves_n', { n: moves }) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('nce_new_best') : S.mode === 'daily' && save.daily.best ? T('nce_daily_best', { n: save.daily.best })
      : S.mode === 'rush' ? T('nce_best', { n: fmt(save.best) }) : L && save.moves[L.id] ? T('nce_best_moves', { n: save.moves[L.id] }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nce_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nce_retry') : T('nce_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars, moves);
    }, o.win ? 500 : 900);
  }
  // the clock ran out in a timed lot: 20 more seconds for free, once
  function offerRescue() {
    if (S.state !== 'play') return;
    if (S.rescued || S.mode !== 'level') { finish({ win: false, reason: T('nce_time_up') }); return; }
    $('rs-title').textContent = T('nce_time_up');
    $('rs-text').textContent = T('nce_rescue_text');
    $('rs-yes').textContent = T('nce_rescue_yes');
    $('rs-no').textContent = T('nce_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    S.rescued = true;
    S.over = false;
    S.limit = S.time + 20;
    renderHud();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('nce_time_up') });
  };
  function reportRun(o, stars, moves) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: moves, board: 'neon-car-escape-daily', boardName: 'Neon Car Escape · ' + T('nce_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nce_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-car-escape-daily', name: 'Neon Car Escape · ' + T('nce_daily_t') } : { id: 'neon-car-escape', name: 'Neon Car Escape' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const left = G.left(st);
    const out = T('nce_out', { a: S.total - left, b: S.total });
    if (S.mode === 'level') {
      $('goal').innerHTML = `🚗 ${out}`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('nce_rush')} · ${T('nce_wave', { n: S.wave })}`;
      $('lvl-name').textContent = out;
    } else {
      $('goal').innerHTML = `📅 ${T('nce_daily_t')}`;
      $('lvl-name').textContent = out;
    }
    if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('best').textContent = T('nce_best', { n: fmt(save.best) });
    } else if (S.limit) {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = T('nce_moves_n', { n: st.moves });
      $('best').textContent = T('nce_par', { n: st.par });
    } else {
      $('clock').textContent = String(st.moves);
      $('clock').classList.remove('low');
      $('score').textContent = T('nce_moves');
      $('best').textContent = S.mode === 'level' ? T('nce_par', { n: st.par }) : save.daily.date === dayStr() && save.daily.best ? T('nce_daily_best', { n: save.daily.best }) : T('nce_par', { n: st.par });
    }
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-crane', 'crane', CRANE_COST);
    set('b-time', 'time', TIME_COST);
    $('b-crane').classList.toggle('used', S.usedCrane);
    $('b-time').classList.toggle('used', !S.limit);
    if (S.state === 'play') showHint(introHint());
  }
  function showHint(text) {
    const h = $('hint');
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text;
    h.classList.remove('hidden');
  }
  function showCombo(text, color) {
    const el = $('combo');
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- menu: a parking sign, a traffic light and parking tickets ----------
  function decorateMenuBoard() {
    // a full lot waits behind the menu
    const tall = window.innerWidth / window.innerHeight < 0.8;
    st = G.build({ W: tall ? 5 : 6, H: tall ? 6 : 8, seed: hash(dayStr()), density: 0.8, depth: 3 }) || st;
    S.total = st.cars.length;
    S.hint = -1;
    S.paintSeed = hash(dayStr()) + 3;
    if (S.look !== 'mall') setLook('mall');
    S.look = 'mall';
    buildRoom();
    buildLot();
    buildBoard();
    layout();
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.crane = false;
    document.body.classList.remove('playing');
    decorateMenuBoard();
    camSnap = true;
    $('hud').classList.add('hidden');
    $('boosters').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('rescue').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nce_level_short', { n: li.level });
    $('m-xp').textContent = T('nce_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nce_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nce_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nce_level_n', { id: L.id })}`;
    $('endless-t').textContent = T('nce_rush');
    $('daily-t').textContent = T('nce_daily');
    $('endless-s').textContent = save.best ? T('nce_best', { n: fmt(save.best) }) : T('nce_rush_s');
    $('daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nce_daily_best', { n: save.daily.best }) : T('nce_daily_s');
    $('settings-t').textContent = T('nce_settings_title');
    $('nav-levels-t').textContent = T('nce_nav_levels');
    $('nav-quests-t').textContent = T('nce_nav_quests');
    $('nav-shop-t').textContent = T('nce_nav_shop');
    $('nav-awards-t').textContent = T('nce_nav_awards');
    $('nav-board-t').textContent = T('nce_nav_board');
    for (const id of ['nav-levels', 'nav-quests', 'nav-shop', 'nav-awards', 'nav-board', 'settings-tag']) $(id).querySelector('.no').textContent = 'Nº ' + String(hash(id) % 9000 + 1000);
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('nce_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nce_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nce_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nce_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nce_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nce_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nce_daily_best', { n: save.daily.best }) : T('nce_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('rc-title').textContent = T('nce_receipt');
    $('rc-date').textContent = dayStr() + '  ·  ' + T('nce_level_short', { n: li.level });
    $('rc-thanks').textContent = T('nce_thanks');
    $('credits').textContent = T('nce_credits');
    $('p-title').textContent = T('nce_pause');
    $('p-resume').textContent = T('nce_resume');
    $('p-restart').textContent = T('nce_restart');
    $('p-quit').textContent = T('nce_quit');
    for (const [id, key] of [['home-btn', 'nce_home'], ['hub-btn', 'nce_all_games'], ['b-hint', 'nce_boost_hint'], ['b-crane', 'nce_boost_crane'], ['b-time', 'nce_boost_time']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nce_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('endless-btn').onclick = () => { sfx.init(); sfx.click(); beginRun('rush'); };
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); beginRun('daily'); };
  $('c-daily').onclick = () => { sfx.init(); sfx.click(); beginRun('daily'); };
  $('c-gift').onclick = () => { sfx.init(); claimGift(); };
  $('c-quests').onclick = () => openPanel('quests');
  $('nav-quests').onclick = () => openPanel('quests');
  $('nav-levels').onclick = () => openPanel('levels');
  $('nav-shop').onclick = () => openPanel('shop');
  $('nav-awards').onclick = () => openPanel('awards');
  $('nav-board').onclick = () => openBoard(false);
  $('settings-btn').onclick = () => openPanel('settings');
  $('settings-tag').onclick = () => openPanel('settings');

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
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      if (!panelState.ch) panelState.ch = nextLevel().ch;
      const ch = panelState.ch;
      let h = `<h2>🗺️ ${T('nce_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('nce_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nce_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const tag = L.timer ? '⏱️' : L.sleepers ? '💤' : L.blocks || L.fences ? '🚧' : L.long >= 0.3 ? '🚚' : '';
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}">${open ? L.n : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small>${open && tag ? `<i class="tg">${tag}</i>` : ''}</button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { panelState.ch = +b.dataset.ch; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-lv]').forEach((b) => {
        b.onclick = () => {
          const L = LEVELS.find((x) => x.id === b.dataset.lv);
          if (!levelOpen(L)) { sfx.bad(); return; }
          $('panel').classList.add('hidden');
          sfx.click();
          startLevel(L);
        };
      });
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nce_claimed') : T('nce_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nce_quests_title')}</h2><h3>${T('nce_daily_q')} <small style="opacity:.6;font-size:12px">${T('nce_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nce_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nce_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'paints';
      let h = `<h2>🛍️ ${T('nce_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['paints', 'lots', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nce_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nce_in_use') : owned ? T('nce_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'paints') for (const p of PAINTS) h += item('paint', p, T('nce_paint_' + p.id), `<div class="sw">${p.c.slice(0, 8).map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'lots') for (const r of LOTS) h += item('lot', r, T('nce_lot_' + r.id), `<div class="sw" style="background:${r.col}"><i style="flex:none;width:70%;height:3px;background:${r.line};box-shadow:0 0 ${r.glow ? 8 : 0}px ${r.line}"></i></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price, n] of [['hint', '💡', 100, 3], ['crane', '🏗️', 250, 1], ['time', '⏱️', 150, 3]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}" data-n="${n}"><span class="em">${em}</span>${T('nce_boost_' + kind)} ×${n}<br><small><span class="coin"></span> ${price} · ${T('nce_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { paint: PAINTS, lot: LOTS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nce_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nce_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          applyLookItems();
          renderPanel();
        };
      });
      body.querySelectorAll('[data-booster]').forEach((b) => {
        b.onclick = () => {
          const kind = b.dataset.booster, price = +b.dataset.price;
          if (save.coins < price) { toast(T('nce_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += +b.dataset.n;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nce_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nce_on'), b = T('nce_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nce_settings_title')}</h2>${row('sound', T('nce_sound'), se.sound)}${row('music', T('nce_music'), se.music)}
        ${row('arrows', T('nce_arrows'), se.arrows)}${row('quality', T('nce_quality'), se.quality === 'high', T('nce_high'), T('nce_low'))}${row('shake', T('nce_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nce_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nce_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          if (key === 'arrows') refreshArrows();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('nce_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  function applyLookItems() {
    carMatCache.clear();
    buildLot();
    buildBoard();
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    renderer.shadowMap.enabled = !low;
    sun.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play') return;
    S.state = 'paused';
    $('pause').classList.remove('hidden');
  }
  function resumeGame() {
    if (S.state !== 'paused') return;
    S.state = 'play';
    $('pause').classList.add('hidden');
  }
  $('pause-btn').onclick = pauseGame;
  $('home-btn').onclick = () => {
    if (S.state !== 'play') return;
    if (S.started && !confirm(T('nce_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
    } else if (S.state === 'play') {
      if (e.code === 'KeyH') useHint();
      else if (e.code === 'KeyC') useCrane();
      else if (e.code === 'KeyT') useTime();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    updateTweens(dt);
    updateParticles(dt);
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) {
        S.over = true;
        if (S.mode === 'rush') finish({ win: false, reason: T('nce_time_up') });
        else offerRescue();
      }
      if (S.limit) {
        const txt = '⏳ ' + fmtTime(S.limit - S.time);
        if ($('clock').textContent !== txt) $('clock').textContent = txt;
        $('clock').classList.toggle('low', S.limit - S.time <= 10);
      }
    }
    // the hinted car: a bouncing arrow over it
    if (S.hint >= 0 && (t > S.hintUntil || !carObjs[S.hint] || st.cars[S.hint].out)) S.hint = -1;
    if (S.hint >= 0) {
      const o = carObjs[S.hint];
      if (!hintSprite) { hintSprite = sprite(labelTex('⬇', '#ffd34d'), 1.1); scene.add(hintSprite); }
      hintSprite.visible = true;
      hintSprite.position.copy(o.root.position).setY(o.h + 1.2 + Math.abs(Math.sin(t * 5)) * 0.35);
    } else if (hintSprite) hintSprite.visible = false;
    // sleeping drivers snore
    for (const o of carObjs) if (o && o.zz) { o.zz.position.y = o.h + 0.75 + Math.sin(t * 2.4 + o.id) * 0.1; o.zz.material.rotation = Math.sin(t * 1.6 + o.id) * 0.2; }
    if (starField) starField.rotation.y = t * 0.004;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook('mall');
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();
  // the other scenes and the trucks load in the background
  for (const b of ['trucks', 'depot', 'site', 'downtown', 'night', 'harbor']) loadBundle(b).catch(() => { /* loaded again when needed */ });

  if (DEBUG) {
    window.NCE_DEBUG = {
      S, save, LEVELS, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, tapCar, useHint, useCrane, useTime, offerRescue,
      carScreen(i) { const o = carObjs[i]; if (!o) return null; const v = o.root.position.clone().setY(0.5).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      // clear the lot down to its last car without animation, then tap that one
      solveAll() {
        for (let g = 0; g < 500 && G.left(st) > 1; g++) { const h = G.hint(st); if (h < 0) return 'stuck'; G.tap(st, h); }
        buildBoard();
        const h = G.hint(st);
        if (st.cars[h].sleep) tapCar(h);
        tapCar(h);
        return st.moves;
      },
    };
  }
})();
