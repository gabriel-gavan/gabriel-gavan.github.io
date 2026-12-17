// Neon Nonogram: fill the cells that the row and column numbers ask for; the finished picture turns into the 3D model it was drawn from.
// 6 chapters of 15 puzzles, a Rush mode and a Daily Puzzle.
// 3D models: Kenney's Food, Holiday, Survival, Pirate, Car, Space, Furniture and City Roads Kits, Quaternius' Ultimate Animated Animals and
// Ultimate Spaceships, Kay Lousberg's Block Bits (CC0) and Comrade1280's civil service vehicles (CC BY 4.0, as converted for Neon Downtown).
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
  const EN = window.NNG_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nng_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, nameKey } = window.NNG_LEVELS;
  const PUZ = window.NNG_PUZZLES;
  const G = window.NNG_CORE; // the rules (ng.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, LINE_COST = 100, HEART_COST = 60;
  const HEARTS = 3, MAX_HEARTS = 5;
  // the colour of the filled cells (the shop sells them)
  const STYLES = [
    { id: 'neon', price: 0, c: '#22d8ff', glow: 0.35 },
    { id: 'candy', price: 400, c: '#ff5fae', glow: 0.25 },
    { id: 'lime', price: 600, c: '#8cff3a', glow: 0.3 },
    { id: 'gold', price: 1200, c: '#ffc933', glow: 0.15, metal: 0.8 },
    { id: 'violet', price: 1800, c: '#a46bff', glow: 0.45 },
  ];
  // the board's paper: background, clue area, cells, lines, numbers
  const BOARDS = [
    { id: 'paper', price: 0, bg: '#f3efe4', clue: '#e8e2d2', cell: '#fbf9f3', line: '#cfc7b4', thick: '#6d6457', text: '#2c2a33', done: '#b7af9f', hl: 'rgba(34,216,255,.16)', x: '#8c8475' },
    { id: 'slate', price: 300, bg: '#262c39', clue: '#1e2330', cell: '#2f3646', line: '#465064', thick: '#9aa6bd', text: '#eef3fb', done: '#5b667d', hl: 'rgba(120,200,255,.16)', x: '#8d98ad' },
    { id: 'wood', price: 700, bg: '#c49866', clue: '#b5895a', cell: '#d8b183', line: '#9c7246', thick: '#5a3a1b', text: '#2a1709', done: '#8e6a44', hl: 'rgba(255,240,200,.25)', x: '#6e4a26' },
    { id: 'blueprint', price: 1000, bg: '#1d4f91', clue: '#184480', cell: '#22599f', line: '#4f86cc', thick: '#cfe5ff', text: '#f0f7ff', done: '#5f8ec8', hl: 'rgba(255,255,255,.14)', x: '#a9c9f0' },
    { id: 'neon', price: 2500, bg: '#120d28', clue: '#0d0920', cell: '#19123a', line: '#3b2a78', thick: '#ff4fd8', text: '#7ff6ff', done: '#4a3d80', hl: 'rgba(255,79,216,.16)', x: '#9a7bff', glow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonNonogramSave';
  const STAT_KEYS = ['cells', 'solved', 'perfect', 'mistakes', 'hints', 'lines', 'hearts', 'xmarks', 'big', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'waves'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, times: {}, style: 'neon', board: 'paper',
      owned: { style: ['neon'], board: ['paper'] }, boosters: { hint: 3, line: 1, heart: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, autox: true },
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
    { id: 'cells', stat: 'cells', n: [40, 120, 250], key: 'nng_q_cells' },
    { id: 'perfect', stat: 'perfect', n: [1, 2, 4], key: 'nng_q_perfect' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nng_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nng_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [300, 800, 1600], key: 'nng_q_rush', max: true },
    { id: 'xmarks', stat: 'xmarks', n: [15, 50, 100], key: 'nng_q_xmarks' },
    { id: 'big', stat: 'big', n: [1, 2, 3], key: 'nng_q_big' },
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
    for (const e of done) toast('✅ ' + T('nng_quest_done', { t: questText(e.q) }));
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
  const puzzleOf = (L) => PUZ[LEVELS.indexOf(L)];

  const ACH = [
    ['first', (s) => s.solved >= 1, 20], ['cells1000', (s) => s.cells >= 1000, 100], ['cells10000', (s) => s.cells >= 10000, 400],
    ['xmarks500', (s) => s.xmarks >= 500, 150], ['big10', (s) => s.big >= 10, 150], ['perfect25', (s) => s.perfect >= 25, 200],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars200', () => totalStars() >= 200, 200], ['stars270', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r6000', (s) => s.bestRush >= 6000, 500], ['waves10', (s) => s.waves >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nng_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nng_ach_chapter_d') : T('nng_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nng_ach_done', { t: achName(a), c: a[2] }));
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
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd4ff');
  scene.fog = new THREE.Fog('#9fd4ff', 40, 120);
  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.3, 300);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.4, 0.5, 2.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#e6eeff', '#5a4a6a', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 14, 40, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 14, 40, 1.6);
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
  // the three civil service trucks are Draco-compressed (as packed for Neon Downtown)
  gltfLoader.setDRACOLoader(new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/'));
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NNG_KIT) return resolve(window.NNG_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NNG_KIT ? resolve(window.NNG_KIT) : reject(new Error('kit-data')));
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
  const LIGHT_K = 0.55; // lights are scaled by this and the exposure by its inverse (see setLook)
  const kit = {};
  const kitLoading = {};
  function loadBundle(name) {
    if (kit[name]) return Promise.resolve(kit[name]);
    if (!kitLoading[name]) {
      kitLoading[name] = loadGlb(name).then((gl) => {
        const k = {};
        for (const c of gl.scene.children) k[c.name.replace(/_\d+$/, '')] = c;
        for (const c of Object.values(k)) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I * LIGHT_K; });
        kit[name] = k;
        return k;
      });
    }
    return kitLoading[name];
  }
  const firstBundle = nextLevelEarly();
  try {
    await Promise.all([loadBundle('common'), loadBundle(firstBundle)]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  // the chapter of the next puzzle, before the rest of the game is set up
  function nextLevelEarly() { try { return CHAPTERS[nextLevel().ch - 1].bundle; } catch (e) { return 'snack'; } }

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
    const s = opts.scale || size / (opts.byHeight ? dy : opts.byMax ? Math.max(dx, dy, dz) : Math.max(dx, dz));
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
  const labelCache = new Map();
  function labelTex(text, fg = '#ffffff', bg = null) {
    const k = text + fg + bg;
    if (labelCache.has(k)) return labelCache.get(k);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = fg;
    g.font = 'bold 84px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    labelCache.set(k, t);
    return t;
  }
  const sprite = (tex, size) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, transparent: true })); sp.scale.setScalar(size); sp.renderOrder = 6; return sp; };

  // ---------- the chapter scenes: a table in a themed place ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group(); // ground, the table and the props around it
  world.add(room);
  const TABLE_H = 2.4; // the board lies on a table: its top is y = 0, the floor y = -TABLE_H
  const LOOKS = {
    snack: { bg: '#ffd7b0', ground: '#d9b48c', hemi: 0.95, hemiSky: '#fff0dc', hemiGround: '#8a5a3a', sun: '#fff0d8', sunI: 1.8, a: '#ff7ab8', b: '#ffd34d', acc: 10, exp: 0.95,
      props: [['kitchenCabinet', 2.4], ['kitchenFridge', 4.2], ['kitchenStove', 2.4], ['kitchenCoffeeMachine', 1.0], ['stoolBar', 1.8], ['kitchenBar', 2.3]], small: [['plate', 0.25], ['mug', 0.5], ['cup-coffee', 0.45], ['pot-stew', 0.6], ['cutting-board', 0.2], ['bottle-ketchup', 0.6]] },
    holiday: { bg: '#cfe4ff', ground: '#eef4fb', hemi: 1.0, hemiSky: '#eaf3ff', hemiGround: '#8aa0c0', sun: '#ffffff', sunI: 1.7, a: '#ff5a5a', b: '#5affb0', acc: 10, exp: 0.9,
      props: [['tree-snow-a', 5.5], ['tree-snow-b', 4.5], ['tree-snow-c', 5], ['snow-pile', 1.0], ['rocks-small', 0.8], ['lantern-hanging', 2.2], ['bench', 1.1]], small: [['present-b-cube', 0.6], ['snow-pile', 0.6]] },
    meadow: { bg: '#a6dcff', ground: '#78b955', hemi: 0.95, hemiSky: '#dff2ff', hemiGround: '#4a6a3a', sun: '#fff3dc', sunI: 2.0, a: '#ffd34d', b: '#6bff9e', acc: 8, exp: 0.9,
      props: [['tree', 5.5], ['tree-tall', 7], ['rock-a', 1.2], ['rock-b', 1.0], ['tent', 2.4], ['fence', 1.0], ['campfire-pit', 0.6]], small: [['grass-large', 0.6], ['resource-wood', 0.5]] },
    pirate: { bg: '#8fd8ff', ground: '#ecd39a', hemi: 0.95, hemiSky: '#e6f6ff', hemiGround: '#8a7040', sun: '#fff1d0', sunI: 2.0, a: '#ff9a3c', b: '#3ce0ff', acc: 9, exp: 0.9,
      props: [['palm-straight', 6.5], ['barrel', 1.1], ['crate', 1.0], ['rocks-sand-a', 1.2], ['rocks-sand-b', 1.0], ['structure-platform-dock', 1.0]], small: [['cannon-ball', 0.3], ['patch-sand', 0.2]], sea: '#2aa7d8' },
    road: { bg: '#a9c6e6', ground: '#5d6472', hemi: 0.9, hemiSky: '#e0ecff', hemiGround: '#4a4a56', sun: '#fff1dc', sunI: 1.9, a: '#ff4fd8', b: '#22e6ff', acc: 12, exp: 0.9,
      props: [['light-square', 5], ['construction-barrier', 1.0], ['construction-cone', 0.9], ['cone', 0.7], ['box', 0.8], ['debris-tire', 0.5]], small: [['construction-cone', 0.6]] },
    space: { bg: '#0d0b26', ground: '#3b3456', hemi: 0.55, hemiSky: '#9aa8ff', hemiGround: '#231a3a', sun: '#d8dcff', sunI: 1.5, a: '#ff4fd8', b: '#22e6ff', acc: 18, exp: 0.85, stars: true,
      props: [['rock_largeA', 2.2], ['rock_largeB', 1.8], ['crater', 0.5], ['machine_generator', 1.6], ['barrels', 1.1], ['rock_crystals', 1.4], ['platform_large', 0.5]], small: [['rocks_smallA', 0.4]] },
  };
  let starField = null;
  function buildRoom(look, rw, rd) {
    room.clear();
    const L = LOOKS[look];
    const K = Object.assign({}, kit.common || {}, kit[look] || {});
    const rng = seeded(hash(look + rw + 'x' + rd));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(140, 48), new THREE.MeshStandardMaterial({ color: L.ground, roughness: 0.95, envMapIntensity: LIGHT_K }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -TABLE_H;
    ground.receiveShadow = true;
    room.add(ground);
    if (L.sea) {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(300, 120), new THREE.MeshStandardMaterial({ color: L.sea, roughness: 0.15, metalness: 0.1, envMapIntensity: LIGHT_K }));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, -TABLE_H + 0.03, -rd / 2 - 72);
      room.add(sea);
    }
    // the table: its top a little larger than the board
    if (K.table) {
      const t = modelCopy(K.table, 1, { byHeight: true });
      const s = t.userData.size;
      t.scale.set((rw + 1.2) / s.x, TABLE_H / s.y, (rd + 1.2) / s.z);
      t.position.y = -TABLE_H;
      room.add(t);
    }
    if (K.rugRound) { const r = modelCopy(K.rugRound, Math.max(rw, rd) * 1.9); r.position.y = -TABLE_H + 0.01; room.add(r); }
    // props in a ring around the table; only small ones on the camera's side (+z), where they would stand in front of the board
    const placed = [];
    const free = (x, z, r) => placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r);
    const hx = rw / 2 + 1.6, hz = rd / 2 + 1.6;
    for (let i = 0, tries = 0; i < 26 && tries < 400; tries++) {
      const a = rng() * Math.PI * 2, d = rand(1.5, 11);
      const x = Math.cos(a) * (hx + d), z = Math.sin(a) * (hz + d);
      const near = z > hz - 1; // the camera's side
      const list = near ? L.small : L.props;
      const [name, h] = list[Math.floor(rng() * list.length)];
      if (!K[name]) continue;
      const r = Math.max(0.6, h * 0.35);
      if (!free(x, z, r)) continue;
      const o = modelCopy(K[name], h, { byHeight: true });
      o.position.set(x, -TABLE_H, z);
      o.rotation.y = rng() * Math.PI * 2;
      room.add(o);
      placed.push({ x, z, r });
      i++;
    }
    // a lamp, books and a plant on the table's back corners
    const deco = [['lampRoundTable', 1.3, -1], ['books', 0.4, 1], ['plantSmall1', 0.9, 1]];
    deco.forEach(([n, h, side], i) => {
      if (!K[n]) return;
      const o = modelCopy(K[n], h, { byHeight: true });
      o.position.set(side * (rw / 2 + 0.25) + (i === 2 ? -0.5 : 0), 0, -rd / 2 - 0.2);
      o.visible = false; // shown only when the table has room for them (the menu)
      o.userData.deco = true;
      room.add(o);
    });
    if (starField) { scene.remove(starField); starField = null; }
    if (L.stars) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 700; i++) { const a = rand(0, Math.PI * 2), e = rand(0.05, 1.3), r = 140; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.snack;
    S.look = name;
    scene.background.set(L.bg);
    scene.fog.color.set(L.bg);
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    // the lights are kept low and the exposure raised to match, so the bloom only catches what glows (lit paper stays under its threshold)
    hemi.intensity = L.hemi * LIGHT_K;
    sun.color.set(L.sun);
    sun.intensity = L.sunI * LIGHT_K;
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    accentA.intensity = accentB.intensity = L.acc * LIGHT_K;
    renderer.toneMappingExposure = L.exp / LIGHT_K;
  }

  // ---------- the board: clues and cells drawn on paper, filled cells as blocks ----------
  const boardGroup = new THREE.Group();
  world.add(boardGroup);
  const Q = 0.62; // the width of one clue number
  const PX = 64; // canvas pixels per cell
  const MARGIN = 0.3;
  let B = null; // { p, W, H, cw, ch, canvas, ctx, tex, mesh, blocks, cols }
  let st = null; // the puzzle being played: { p, g, x (0 none, 1 mark, 2 auto, 3 mistake), given, col, pal, m, v, b }
  const cellCenter = (i) => new THREE.Vector3((i % st.p.W) + 0.5, 0, Math.floor(i / st.p.W) + 0.5);
  function boardRect() {
    // the board's corners in world space, with the clue areas
    const { W, H, cw, ch } = B;
    const ox = boardGroup.position.x, oz = boardGroup.position.z;
    return { x0: ox - cw - MARGIN, x1: ox + W + MARGIN, z0: oz - ch - MARGIN, z1: oz + H + MARGIN };
  }
  function makeBoard() {
    if (B) { boardGroup.clear(); B.tex.dispose(); B.mesh.geometry.dispose(); }
    const p = st.p, W = p.W, H = p.H;
    const rmax = Math.max(1, ...p.rows.map((r) => r.length)), cmax = Math.max(1, ...p.cols.map((c) => c.length));
    const cw = rmax * Q + 0.35, ch = cmax * Q + 0.35;
    const tw = cw + W + MARGIN * 2, th = ch + H + MARGIN * 2;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2048 / (Math.max(tw, th) * PX));
    canvas.width = Math.round(tw * PX * scale); canvas.height = Math.round(th * PX * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const look = BOARDS.find((b) => b.id === save.board) || BOARDS[0];
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, envMapIntensity: LIGHT_K });
    if (look.glow) { mat.emissiveMap = tex; mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 0.5; }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(-cw - MARGIN + tw / 2, 0.01, -ch - MARGIN + th / 2);
    mesh.receiveShadow = true;
    boardGroup.add(mesh);
    // the filled cells
    const style = STYLES.find((s) => s.id === save.style) || STYLES[0];
    const bmat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38, metalness: style.metal || 0.05, envMapIntensity: LIGHT_K });
    bmat.emissive = new THREE.Color(style.c);
    bmat.emissiveIntensity = style.glow * LIGHT_K;
    const geo = kit.common.colored_block_blue ? blockGeometry(kit.common.colored_block_blue, 0.9, 0.3, 0.9) : new THREE.BoxGeometry(0.9, 0.3, 0.9);
    const blocks = new THREE.InstancedMesh(geo, bmat, W * H);
    blocks.castShadow = true;
    blocks.receiveShadow = true;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const base = new THREE.Color(style.c);
    for (let i = 0; i < W * H; i++) { blocks.setMatrixAt(i, zero); blocks.setColorAt(i, base); }
    blocks.instanceMatrix.needsUpdate = true;
    blocks.instanceColor.needsUpdate = true;
    boardGroup.add(blocks);
    boardGroup.position.set(-(W - cw) / 2, 0, -(H - ch) / 2);
    B = { p, W, H, cw, ch, canvas, ctx, tex, mesh, blocks, look, style, base, anim: new Map(), hl: -1 };
    for (let i = 0; i < W * H; i++) if (st.g[i] === 1) setBlock(i, 1);
    drawBoard();
  }
  // a block appears (k = 1) or is gone (0); pop plays a little drop-in
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  function setBlock(i, k, y = 0.16) {
    const c = cellCenter(i);
    v3.set(c.x, y, c.z);
    s3.set(k, k, k);
    m4.compose(v3, q4, s3);
    B.blocks.setMatrixAt(i, m4);
    B.blocks.instanceMatrix.needsUpdate = true;
  }
  function popBlock(i, delay = 0) { B.anim.set(i, { t: -delay, dur: 0.22 }); setBlock(i, 0.001); }
  function updateBlocks(dt) {
    if (!B) return;
    for (const [i, a] of B.anim) {
      a.t += dt;
      if (a.t < 0) continue;
      const k = Math.min(1, a.t / a.dur);
      setBlock(i, 0.6 + 0.4 * k + Math.sin(k * Math.PI) * 0.18, 0.16 + (1 - k) * 0.5);
      if (k >= 1) B.anim.delete(i);
    }
  }
  function drawBoard() {
    if (!B) return;
    const { p, W, H, cw, ch, ctx, look } = B;
    const tw = cw + W + MARGIN * 2, th = ch + H + MARGIN * 2;
    const X = (x) => (x + cw + MARGIN) * PX, Y = (y) => (y + ch + MARGIN) * PX;
    ctx.fillStyle = look.bg;
    ctx.fillRect(0, 0, tw * PX, th * PX);
    ctx.fillStyle = look.clue;
    ctx.fillRect(X(-cw), Y(0), cw * PX, H * PX);
    ctx.fillRect(X(0), Y(-ch), W * PX, ch * PX);
    ctx.fillStyle = look.cell;
    ctx.fillRect(X(0), Y(0), W * PX, H * PX);
    // the row and column under the finger
    if (B.hl >= 0) {
      const hx = B.hl % W, hy = Math.floor(B.hl / W);
      ctx.fillStyle = look.hl;
      ctx.fillRect(X(-cw), Y(hy), (cw + W) * PX, PX);
      ctx.fillRect(X(hx), Y(-ch), PX, (ch + H) * PX);
    }
    // marks: x for empty cells, a red x for mistakes
    for (let i = 0; i < W * H; i++) {
      const m = st.x[i];
      if (!m) continue;
      const cx = X(i % W) + PX / 2, cy = Y(Math.floor(i / W)) + PX / 2, r = PX * (m === 2 ? 0.16 : 0.22);
      ctx.strokeStyle = m === 3 ? '#ff3b5c' : look.x;
      ctx.globalAlpha = m === 2 ? 0.55 : 1;
      ctx.lineWidth = m === 3 ? 7 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // grid lines, thicker every 5
    for (let x = 0; x <= W; x++) {
      const thick = x === 0 || x === W || x % 5 === 0;
      ctx.strokeStyle = thick ? look.thick : look.line;
      ctx.lineWidth = thick ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(X(x), Y(thick ? -ch : 0)); ctx.lineTo(X(x), Y(H)); ctx.stroke();
    }
    for (let y = 0; y <= H; y++) {
      const thick = y === 0 || y === H || y % 5 === 0;
      ctx.strokeStyle = thick ? look.thick : look.line;
      ctx.lineWidth = thick ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(X(thick ? -cw : 0), Y(y)); ctx.lineTo(X(W), Y(y)); ctx.stroke();
    }
    // the clues: right-aligned before each row, bottom-aligned above each column; finished lines fade
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(PX * 0.5)}px "Segoe UI", system-ui, sans-serif`;
    for (let y = 0; y < H; y++) {
      const cl = p.rows[y].length ? p.rows[y] : [0], done = G.lineDone(p, st.g, true, y);
      ctx.fillStyle = done ? look.done : look.text;
      cl.forEach((n, j) => ctx.fillText(String(n), X(-(cl.length - j) * Q - 0.05 + Q / 2), Y(y + 0.52)));
    }
    for (let x = 0; x < W; x++) {
      const cl = p.cols[x].length ? p.cols[x] : [0], done = G.lineDone(p, st.g, false, x);
      ctx.fillStyle = done ? look.done : look.text;
      cl.forEach((n, j) => ctx.fillText(String(n), X(x + 0.5), Y(-(cl.length - j) * Q - 0.05 + Q / 2 + 0.04)));
    }
    B.tex.needsUpdate = true;
  }

  // ---------- the model behind the picture ----------
  const showcase = new THREE.Group(); // the solved model, or the menu's mystery silhouette
  world.add(showcase);
  const silhouetteMat = new THREE.MeshStandardMaterial({ color: '#0d0820', roughness: 0.6, metalness: 0.2, emissive: '#3a1670', emissiveIntensity: 0.2, envMapIntensity: LIGHT_K });
  // turn the model so that the side the picture shows faces the camera
  const VIEW_TURN = { front: 0, back: Math.PI, side: -Math.PI / 2, sideL: Math.PI / 2, iso: -Math.PI / 4, isoL: Math.PI / 4, top: 0, topN: 0 };
  function showModel(b, m, v, size, opts = {}) {
    showcase.clear();
    const src = kit[b] && kit[b][m];
    if (!src) return null;
    const o = modelCopy(src, size, { byMax: true, material: opts.material });
    const spin = new THREE.Group();
    spin.add(o);
    o.rotation.y = VIEW_TURN[v] || 0;
    if (v === 'top' || v === 'topN') { o.rotation.x = 0; }
    showcase.add(spin);
    showcase.userData.spin = spin;
    showcase.userData.h = o.userData.size.y;
    return spin;
  }

  // ---------- layout: the board framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 20, camSnap = true, camPitch = THREE.MathUtils.degToRad(62);
  const viewTarget = new THREE.Vector3();
  let viewDist = 20, viewPitch = camPitch, menuShift = 0;
  const PLAY_PITCH = THREE.MathUtils.degToRad(64), SHOW_PITCH = THREE.MathUtils.degToRad(24);
  function framePoints() {
    if (S.state === 'menu' || S.reveal) {
      const h = Math.max(2.5, showcase.userData.h || 3), r = Math.max(2.4, S.showR || 3);
      const pts = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, h]) pts.push(new THREE.Vector3(sx * r, y, sz * r));
      return pts;
    }
    const r = boardRect(), pts = [];
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) for (const y of [0, 0.3]) pts.push(new THREE.Vector3(x, y, z));
    return pts;
  }
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const menu = S.state === 'menu';
    camPitch = menu || S.reveal ? SHOW_PITCH : PLAY_PITCH;
    const pts = framePoints();
    camTarget.set(0, menu || S.reveal ? (showcase.userData.h || 3) * 0.35 : 0, 0);
    // on a phone the menu's notebook covers the bottom: the model goes between the title and the notebook
    const phoneMenu = menu && (w <= 760 || aspect <= 1);
    const top = 1 - 2 * (phoneMenu ? 150 : menu ? 70 : S.reveal ? 120 : isTouch && aspect < 1 ? 112 : 92) / h;
    const bottom = -1 + 2 * (phoneMenu ? Math.min(h * 0.56, 470) : menu ? 40 : S.reveal ? 120 : aspect < 1 ? 92 : 86) / h;
    const side = menu && !phoneMenu ? 0.9 : 0.97;
    const fits = (d) => {
      placeCam(d, camPitch);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      // the size has to fit the free band; where it sits in the band is set by moving the target below
      return { ok: maxY - minY <= top - bottom && maxX <= side && minX >= -side, minY, maxY };
    };
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 4; pass++) {
      let lo = 2, hi = 160;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = Math.max(hi, menu ? 7 : 6);
      const f = fits(camDist);
      // move the target so the board sits in the middle of the free band (a target nearer the camera puts the board higher on the screen)
      const shift = ((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH;
      camTarget.z += shift / Math.sin(camPitch);
    }
    sun.position.set(-10, 26, 14);
    sun.target.position.set(0, 0, 0);
    const r = B ? Math.max(B.W + B.cw, B.H + B.ch) / 2 + 8 : 12;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
    sun.shadow.camera.updateProjectionMatrix();
    accentA.position.set(-r * 0.7, 5, r * 0.3);
    accentB.position.set(r * 0.7, 5, -r * 0.3);
    for (const o of room.children) if (o.userData.deco) o.visible = menu;
  }
  function placeCam(d, pitch, tg = camTarget) {
    camera.position.set(tg.x, tg.y + Math.sin(pitch) * d, tg.z + Math.cos(pitch) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    if (camSnap) { viewDist = camDist; viewTarget.copy(camTarget); viewPitch = camPitch; camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 4); viewDist += (camDist - viewDist) * k; viewTarget.lerp(camTarget, k); viewPitch += (camPitch - viewPitch) * k; }
    placeCam(viewDist, viewPitch, viewTarget);
    // the menu's notebook sits at the left of wide screens: move the model to the right
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 1 : 0;
    menuShift += (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    if (menuShift > 0.002) camera.setViewOffset(w, h, -menuShift * w * 0.2, 0, w, h);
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
  const MAXP = 1200;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.26, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 3, up = [2, 5], grav = 12) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(up[0], up[1]), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.9), t: 0, grav,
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
  const worldOfCell = (i) => cellCenter(i).add(boardGroup.position);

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

  // ---------- sound: pencil ticks, chimes and a soft loop ----------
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
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start(t);
    }
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
    const melody = [0, 4, 2, 5, 4, 7, 5, 4, 2, 4, 0, 2, 4, 2, 1, 0];
    const bass = [48, 45, 41, 43];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 8 === 0) tone(mtof(bass[bar]), 1.1, 'sine', 0.07, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(bass[bar] + 19), 0.3, 'triangle', 0.025, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(72 + SCALE[melody[(s + bar * 5) % 16]]), 0.35, 'triangle', 0.022, t, null, musicBus);
        step++;
        nextT += 0.21;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      // a filled cell: a soft block tap that climbs along a stroke
      fill(n) { const f = mtof(64 + SCALE[Math.min(7, n % 8)]); tone(f, 0.09, 'triangle', 0.09); noise(0.04, 0.05, 0, 2400); },
      mark() { noise(0.05, 0.08, 0, 3800); },
      line() { tone(mtof(79), 0.18, 'sine', 0.08); tone(mtof(86), 0.22, 'sine', 0.07, 0.07); },
      bad() { tone(190, 0.22, 'sawtooth', 0.09, 0, 120); noise(0.12, 0.12, 0, 600); },
      hint() { tone(1320, 0.12, 'sine', 0.12); tone(1760, 0.18, 'sine', 0.1, 0.1); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      reveal() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.4, 'triangle', 0.11, i * 0.07)); tone(mtof(43), 1.2, 'sine', 0.12); },
      win() { [0, 2, 4, 5, 7, 9, 12].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.14, i * 0.09)); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | rush | daily
    level: null, look: 'snack', time: 0, limit: 0, started: false, score: 0, shake: 0, rescued: false, over: false, paused: false,
    wave: 0, hearts: HEARTS, mistakes: 0, xmode: false, reveal: false, showR: 3, run: 0, usedHint: false,
  };

  // a puzzle from its picture: the level's own, or a mirrored one for Rush and the Daily Puzzle
  function setPuzzle(P, L, mirrored) {
    const px = mirrored ? G.mirror(P.px) : P.px;
    const d = G.decode(px);
    const p = G.make(d.W, d.H, d.sol);
    const giv = mirrored ? G.givens(p, hash(px)) : P.giv;
    st = { p, g: new Int8Array(d.W * d.H).fill(-1), x: new Uint8Array(d.W * d.H), given: new Set(giv), col: d.col, pal: P.pal, m: L.m, v: L.v, b: L.b, ch: L.ch, N: L.N };
    for (const i of giv) { st.g[i] = p.sol[i]; if (!p.sol[i]) st.x[i] = 1; }
  }

  // ---------- input: tap or drag along a row or column ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  function cellAt(e, clamp = false) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(plane, hitPt)) return -1;
    let x = Math.floor(hitPt.x - boardGroup.position.x), y = Math.floor(hitPt.z - boardGroup.position.z);
    if (clamp) { x = Math.max(0, Math.min(st.p.W - 1, x)); y = Math.max(0, Math.min(st.p.H - 1, y)); }
    if (x < 0 || y < 0 || x >= st.p.W || y >= st.p.H) return -1;
    return y * st.p.W + x;
  }
  let stroke = null; // { action, start, axis, last }
  const canPlay = () => S.state === 'play' && !S.over && !S.paused && B;
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!canPlay()) return;
    sfx.init();
    const i = cellAt(e);
    if (i < 0) return;
    const xm = S.xmode !== (e.button === 2);
    let action = null;
    if (st.g[i] === -1) action = xm ? 'x' : 'fill';
    else if (st.x[i] === 1 && !st.given.has(i)) action = 'unx';
    if (!action) return;
    renderer.domElement.setPointerCapture(e.pointerId);
    stroke = { action, start: i, axis: null, last: i, n: 0 };
    if (!S.started) S.started = true;
    applyCell(i);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!canPlay()) return;
    if (!stroke) {
      if (e.pointerType === 'mouse') { const i = cellAt(e); if (i !== B.hl) { B.hl = i; drawBoard(); } }
      return;
    }
    let i = cellAt(e, true);
    if (i < 0 || i === stroke.last) return;
    const W = st.p.W, sx = stroke.start % W, sy = Math.floor(stroke.start / W);
    let x = i % W, y = Math.floor(i / W);
    if (!stroke.axis) stroke.axis = Math.abs(x - sx) >= Math.abs(y - sy) ? 'x' : 'y';
    if (stroke.axis === 'x') y = sy; else x = sx;
    i = y * W + x;
    if (i === stroke.last) return;
    // every cell between the last one and this one
    const lx = stroke.last % W, ly = Math.floor(stroke.last / W);
    const dx = Math.sign(x - lx), dy = Math.sign(y - ly);
    let cx = lx, cy = ly;
    while ((cx !== x || cy !== y) && stroke) { cx += dx; cy += dy; applyCell(cy * W + cx); }
    if (stroke) stroke.last = i;
  });
  const endStroke = () => { stroke = null; };
  renderer.domElement.addEventListener('pointerup', endStroke);
  renderer.domElement.addEventListener('pointercancel', endStroke);
  renderer.domElement.addEventListener('pointerleave', () => { if (B && B.hl >= 0 && !stroke) { B.hl = -1; drawBoard(); } });

  function applyCell(i) {
    if (!stroke || !st) return;
    const sol = st.p.sol[i];
    if (stroke.action === 'unx') {
      if (st.x[i] === 1 && !st.given.has(i)) { st.x[i] = 0; st.g[i] = -1; sfx.mark(); drawBoard(); }
      return;
    }
    if (st.g[i] !== -1) return;
    if (stroke.action === 'fill') {
      if (sol === 1) {
        st.g[i] = 1;
        popBlock(i);
        sfx.fill(stroke.n++);
        save.stats.cells++;
        bump('cells', 1);
        if (S.mode === 'rush') S.score += 2;
      } else { mistake(i, 0); return; }
    } else {
      if (sol === 0) {
        st.g[i] = 0;
        st.x[i] = 1;
        sfx.mark();
        save.stats.xmarks++;
        bump('xmarks', 1);
      } else { mistake(i, 1); return; }
    }
    afterCell(i);
  }
  // a wrong cell: it shows what it really is, and costs a heart (in Rush, time)
  function mistake(i, truth) {
    stroke = null;
    st.g[i] = truth;
    if (truth) { popBlock(i); flashBlock(i, '#ff3b5c'); } else st.x[i] = 3;
    S.mistakes++;
    save.stats.mistakes++;
    sfx.bad();
    if (save.settings.shake) S.shake = 0.16;
    const p = worldOfCell(i).setY(0.4);
    burst(p, '#ff4b6b', 12, 2, [1.5, 3]);
    showPop(p, S.mode === 'rush' ? '-5s' : '💔', '#ff7a8a');
    if (S.mode === 'rush') S.limit -= 5;
    else S.hearts--;
    afterCell(i);
    renderHud();
    if (S.mode !== 'rush' && S.hearts <= 0 && !G.won(st.p, st.g)) { S.over = true; setTimeout(() => offerRescue(), 500 * ANIM + 50); }
  }
  function flashBlock(i, color) {
    const c = new THREE.Color(color);
    tween(0.7, (k) => { B.blocks.setColorAt(i, c.clone().lerp(B.base, ease(k))); B.blocks.instanceColor.needsUpdate = true; });
  }
  // a finished row or column: the rest of it is crossed out
  function afterCell(i) {
    const W = st.p.W, x = i % W, y = Math.floor(i / W);
    let lines = 0;
    for (const [horiz, k] of [[true, y], [false, x]]) {
      if (!G.lineDone(st.p, st.g, horiz, k)) continue;
      const n = horiz ? W : st.p.H;
      let fresh = false;
      for (let a = 0; a < n; a++) {
        const j = horiz ? k * W + a : a * W + k;
        if (st.g[j] === -1 && save.settings.autox) { st.g[j] = 0; st.x[j] = 2; fresh = true; }
      }
      if (fresh || lineJustDone(horiz, k)) lines++;
    }
    if (lines) sfx.line();
    drawBoard();
    renderHud();
    if (G.won(st.p, st.g) && !S.over) { S.over = true; stroke = null; setTimeout(() => solved(), 250 * ANIM); }
  }
  const doneLines = new Set();
  function lineJustDone(horiz, k) { const key = (horiz ? 'r' : 'c') + k; if (doneLines.has(key)) return false; doneLines.add(key); return true; }

  // a short text that floats up from a point of the scene
  function showPop(pos, text, color) {
    const v = pos.clone().setY(pos.y + 0.6).project(camera);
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
  function useHint() {
    if (!canPlay()) return;
    const news = G.deduce(st.p, st.g);
    if (!news.length) { toast(T('nng_hint_none')); sfx.bad(); return; }
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    S.usedHint = true;
    save.stats.hints++;
    revealCells(news.slice(0, 6).map((n) => n.i));
    sfx.hint();
  }
  function useLine() {
    if (!canPlay()) return;
    // the row or column with the most cells still open
    const { W, H } = st.p;
    let best = null, bestN = 0;
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += st.g[y * W + x] === -1; if (n > bestN) { bestN = n; best = Array.from({ length: W }, (_, x) => y * W + x); } }
    for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) n += st.g[y * W + x] === -1; if (n > bestN) { bestN = n; best = Array.from({ length: H }, (_, y) => y * W + x); } }
    if (!best) return;
    if (!payBooster('line', LINE_COST)) return;
    if (!S.started) S.started = true;
    save.stats.lines++;
    revealCells(best.filter((i) => st.g[i] === -1));
    sfx.hint();
  }
  function useHeart() {
    if (S.state !== 'play' || S.over) return;
    if (S.mode === 'rush') { toast(T('nng_heart_rush')); sfx.bad(); return; }
    if (S.hearts >= MAX_HEARTS) { toast(T('nng_heart_full')); sfx.bad(); return; }
    if (!payBooster('heart', HEART_COST)) return;
    S.hearts++;
    save.stats.hearts++;
    sfx.coin();
    showCombo('+❤️', '#ff7a8a');
    renderHud();
  }
  // the answer for some cells: filled cells drop in, empty ones are crossed out
  function revealCells(list) {
    list.forEach((i, k) => {
      if (st.g[i] !== -1) return;
      st.g[i] = st.p.sol[i];
      if (st.g[i]) { popBlock(i, k * 0.05); setTimeout(() => flashBlock(i, '#ffe066'), k * 50); } else st.x[i] = 1;
      burst(worldOfCell(i).setY(0.4), '#ffe066', 4, 1, [1, 2]);
    });
    for (const i of list) afterCell(i);
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('nng_not_enough')); sfx.bad(); return false; }
    saveGame();
    renderHud();
    return true;
  }
  function toggleMode(on = !S.xmode) {
    S.xmode = on;
    $('mode-btn').classList.toggle('x', on);
    $('mode-btn').setAttribute('aria-pressed', on ? 'true' : 'false');
    sfx.click();
    renderHud();
  }
  $('b-hint').onclick = () => useHint();
  $('b-line').onclick = () => useLine();
  $('b-heart').onclick = () => useHeart();
  $('mode-btn').onclick = () => toggleMode();

  // ---------- starting runs ----------
  // Rush: small pictures from the whole campaign, mirrored at random, growing wave by wave
  function rushLevel(wave) {
    const maxN = Math.min(11, 5 + Math.floor(wave / 2));
    const pool = LEVELS.filter((L) => L.N <= maxN && L.N >= Math.min(maxN, 5 + Math.floor((wave - 1) / 3)));
    return pool[Math.floor(Math.random() * pool.length)] || LEVELS[0];
  }
  function dailyLevel() {
    const pool = LEVELS.filter((L) => L.N >= 10 && L.N <= 13);
    const h = hash('daily' + dayStr());
    return { L: pool[h % pool.length], mirrored: (h >> 8) % 2 === 1 };
  }
  async function beginRun(mode, L) {
    let mirrored = false;
    if (mode === 'rush') { L = rushLevel(1); mirrored = Math.random() < 0.5; }
    else if (mode === 'daily') ({ L, mirrored } = dailyLevel());
    $('loading').classList.remove('hidden');
    try { await loadBundle(L.b); } catch (e) { console.error(e); }
    $('loading').classList.add('hidden');
    Object.assign(S, { state: 'play', mode, level: mode === 'level' ? L : null, time: 0, started: false, score: 0, rescued: false, over: false, paused: false,
      wave: 1, hearts: HEARTS, mistakes: 0, reveal: false, usedHint: false, run: L.ch });
    S.limit = mode === 'rush' ? 90 : 0;
    setPuzzle(puzzleOf(L), L, mirrored);
    setBoard(L.b);
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    toggleMode(false);
    renderHud();
    sfx.init();
  }
  function setBoard(look) {
    if (S.look !== look) setLook(look);
    S.look = look;
    showcase.clear();
    showcase.userData.h = 0;
    doneLines.clear();
    for (let y = 0; y < st.p.H; y++) if (G.lineDone(st.p, st.g, true, y)) doneLines.add('r' + y);
    for (let x = 0; x < st.p.W; x++) if (G.lineDone(st.p, st.g, false, x)) doneLines.add('c' + x);
    makeBoard();
    boardGroup.visible = true;
    buildRoom(look, B.W + B.cw + MARGIN * 2, B.H + B.ch + MARGIN * 2);
    room.position.set(boardGroup.position.x + (B.W - B.cw) / 2, 0, boardGroup.position.z + (B.H - B.ch) / 2);
    layout();
    camSnap = true;
    // the given cells drop in
    let k = 0;
    for (let i = 0; i < st.g.length; i++) if (st.g[i] === 1) popBlock(i, 0.2 + (k++) * 0.03);
  }
  async function nextWave() {
    S.wave++;
    save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
    const L = rushLevel(S.wave);
    try { await loadBundle(L.b); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    setPuzzle(puzzleOf(L), L, Math.random() < 0.5);
    S.reveal = false;
    setBoard(L.b);
    S.over = false;
    renderHud();
  }
  // the picture is complete: the cells take its colours, then the model rises out of the board
  function solved() {
    if (S.state !== 'play') return;
    save.stats.solved++;
    if (Math.max(st.p.W, st.p.H) >= 12) { save.stats.big++; bump('big', 1); }
    const { W, H } = st.p;
    sfx.reveal();
    const pal = st.pal.map((c) => new THREE.Color(c));
    for (let i = 0; i < W * H; i++) {
      if (st.p.sol[i] !== 1) continue;
      const d = ((i % W) + Math.floor(i / W)) * 0.035;
      const c = pal[st.col[i]] || B.base;
      tween(0.35, (k) => { B.blocks.setColorAt(i, B.base.clone().lerp(c, k)); B.blocks.instanceColor.needsUpdate = true; }, null, d);
    }
    tween(0.5, (k) => { B.blocks.material.emissiveIntensity = B.style.glow * LIGHT_K * (1 - k); }, null, 0.1);
    for (let n = 0; n < 4; n++) setTimeout(() => burst(new THREE.Vector3(rand(-2, 2), 0.6, rand(-2, 2)).add(boardGroup.position).add(new THREE.Vector3(B.W / 2, 0, B.H / 2)), ['#22e6ff', '#ff4fd8', '#ffe066', '#6bff9e'][n], 26, 4, [3, 6]), n * 140);
    const rushing = S.mode === 'rush', run = st;
    if (rushing) {
      const bonus = 50 + 5 * Math.max(W, H);
      S.score += bonus;
      S.limit += 10 + Math.max(W, H);
      showCombo(T('nng_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      setTimeout(() => { if (S.state === 'play') nextWave(); }, 1300 * ANIM);
      return;
    }
    // the model rises over the board and the camera comes down to look at it (timed on the tween clock, so the result never comes before the reveal on a slow device)
    tween(0, () => {}, () => {
      if (S.state !== 'play' || st !== run) return;
      const size = Math.max(3, Math.min(6.5, Math.max(W, H) * 0.42));
      const spin = showModel(st.b, st.m, st.v, size);
      S.showR = size * 0.62;
      if (spin) {
        showcase.position.set(0, 0.3, 0);
        spin.scale.setScalar(0.01);
        tween(0.8, (k) => { spin.scale.setScalar(Math.max(0.01, 1.7 * k / (1 + 0.7 * k))); }, null);
        burst(new THREE.Vector3(0, 1, 0), '#ffffff', 40, 4, [3, 7]);
      }
      tween(0.6, (k) => { boardGroup.position.y = -k * 0.05; B.blocks.scale.y = 1 - 0.7 * k; });
      S.reveal = true;
      layout();
      showCombo(T('nng_found', { t: T(nameKey(st.m)) }), '#ffe066');
    }, 0.9);
    tween(0, () => {}, () => { if (S.state === 'play' && st === run) finish({ win: true }); }, 3.9);
  }
  function introHint() {
    const L = S.level;
    if (!L || S.mistakes || st.g.filter((v) => v === 1).length > 6) return null;
    if (L.tutorial) return T(isTouch ? 'nng_tut1_touch' : 'nng_tut1');
    if (L.ch === 1 && L.n === 2) return T(isTouch ? 'nng_tut2_touch' : 'nng_tut2');
    if (L.ch === 1 && L.n === 3) return T('nng_tut3');
    if (L.n > 1) return null;
    return T('nng_intro' + L.ch);
  }
  const startLevel = (L) => beginRun('level', L);

  // ---------- the end of a run ----------
  function finish(o) {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    stroke = null;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0, newStars = 0;
    const lines = [];
    const secs = Math.floor(S.time);
    const perfect = o.win && !S.mistakes;
    if (perfect) { save.stats.perfect++; bump('perfect', 1); }
    if (o.win && st) lines.push('🔍 ' + T('nng_found', { t: T(nameKey(st.m)) }));
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(S.mistakes);
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nng_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.times[L.id] || secs < save.times[L.id]) save.times[L.id] = secs;
        lines.push(perfect ? '✨ ' + T('nng_perfect') : T('nng_mistakes_n', { n: S.mistakes }));
        coins += 20 + stars * 10;
        xp += 60 + stars * 20 + L.N * 3;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nng_unlocked_ch', { t: T(c.key) })); });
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
      save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
      bump('rushScore', S.score);
      lines.push(T('nng_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nng_daily_bonus', { c: 100 })); }
        if (!save.daily.best || dailyScore() < save.daily.best) save.daily.best = dailyScore();
        lines.push(perfect ? '✨ ' + T('nng_perfect') : T('nng_daily_penalty', { n: S.mistakes, s: S.mistakes * 15 }));
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nng_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nng_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('nng_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('nng_daily_done') : T('nng_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? (S.mode === 'daily' ? fmtTime(dailyScore()) : fmtTime(secs)) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('nng_new_best') : S.mode === 'daily' && save.daily.best ? T('nng_daily_best', { t: fmtTime(save.daily.best) })
      : S.mode === 'rush' ? T('nng_best', { n: fmt(save.best) }) : L && save.times[L.id] ? T('nng_best_time', { t: fmtTime(save.times[L.id]) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nng_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nng_retry') : T('nng_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.toggle('reveal', !!(o.win && S.reveal));
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars);
    }, o.win ? 300 : 900);
  }
  // the Daily Puzzle's time: seconds, plus 15 for each mistake
  const dailyScore = () => Math.max(1, Math.floor(S.time)) + S.mistakes * 15;
  // no hearts left: one more for free, once
  function offerRescue() {
    if (S.state !== 'play') return;
    if (S.rescued) { finish({ win: false, reason: T('nng_no_hearts') }); return; }
    $('rs-title').textContent = T('nng_no_hearts');
    $('rs-text').textContent = T('nng_rescue_text');
    $('rs-yes').textContent = T('nng_rescue_yes');
    $('rs-no').textContent = T('nng_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    S.rescued = true;
    S.over = false;
    S.hearts = 1;
    renderHud();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('nng_no_hearts') });
  };
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: dailyScore(), board: 'neon-nonogram-daily', boardName: 'Neon Nonogram · ' + T('nng_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nng_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-nonogram-daily', name: 'Neon Nonogram · ' + T('nng_daily_t') } : { id: 'neon-nonogram', name: 'Neon Nonogram' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const hearts = S.mode === 'rush' ? '' : '❤️'.repeat(Math.max(0, S.hearts)) + '🖤'.repeat(Math.max(0, HEARTS - S.hearts));
    if (S.mode === 'level') {
      $('goal').innerHTML = `<span class="hearts">${hearts}</span>`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id} · ${st.p.W}×${st.p.H}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('nng_rush')} · ${T('nng_wave', { n: S.wave })}`;
      $('lvl-name').textContent = `${st.p.W}×${st.p.H}`;
    } else {
      $('goal').innerHTML = `<span class="hearts">${hearts}</span>`;
      $('lvl-name').textContent = `📅 ${T('nng_daily_t')} · ${st.p.W}×${st.p.H}`;
    }
    if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('best').textContent = T('nng_best', { n: fmt(save.best) });
    } else {
      $('clock').textContent = fmtTime(S.time);
      $('clock').classList.remove('low');
      $('score').textContent = T('nng_mistakes_n', { n: S.mistakes });
      $('best').textContent = S.mode === 'level' ? (save.times[L.id] ? T('nng_best_time', { t: fmtTime(save.times[L.id]) }) : T('nng_stars_rule'))
        : save.daily.date === dayStr() && save.daily.best ? T('nng_daily_best', { t: fmtTime(save.daily.best) }) : T('nng_daily_rule');
    }
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-line', 'line', LINE_COST);
    set('b-heart', 'heart', HEART_COST);
    $('b-heart').classList.toggle('used', S.mode === 'rush');
    $('mode-t').textContent = S.xmode ? T('nng_mode_x') : T('nng_mode_fill');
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

  // ---------- menu: a puzzle notebook, a sticky note and a mystery model on the table ----------
  async function decorateMenu() {
    const L = nextLevel();
    try { await loadBundle(L.b); } catch (e) { /* keeps the last scene */ }
    if (S.state !== 'menu') return;
    if (S.look !== L.b) setLook(L.b);
    S.look = L.b;
    boardGroup.visible = false;
    room.position.set(0, 0, 0);
    buildRoom(L.b, 7, 5);
    const spin = showModel(L.b, L.m, L.v, 3.6, { material: save.stars[L.id] ? null : silhouetteMat });
    showcase.position.set(0, 0, 0);
    S.showR = 2.8;
    if (spin && !save.stars[L.id]) {
      const qm = sprite(labelTex('?', '#ffe066'), 1.3);
      qm.position.set(0, (showcase.userData.h || 3) + 0.9, 0);
      showcase.add(qm);
      showcase.userData.q = qm;
    }
    layout();
    camSnap = true;
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.reveal = false;
    stroke = null;
    document.body.classList.remove('playing');
    $('hud').classList.add('hidden');
    $('boosters').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('rescue').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
    decorateMenu();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nng_level_short', { n: li.level });
    $('m-xp').textContent = T('nng_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nng_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nng_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nng_level_n', { id: L.id })}`;
    $('play-clue').textContent = `${L.N}×${L.N}`;
    $('endless-t').textContent = T('nng_rush');
    $('daily-t').textContent = T('nng_daily');
    $('endless-s').textContent = save.best ? T('nng_best', { n: fmt(save.best) }) : T('nng_rush_s');
    $('daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nng_daily_best', { t: fmtTime(save.daily.best) }) : T('nng_daily_s');
    $('settings-t').textContent = T('nng_settings_title');
    $('nav-levels-t').textContent = T('nng_nav_levels');
    $('nav-quests-t').textContent = T('nng_nav_quests');
    $('nav-shop-t').textContent = T('nng_nav_shop');
    $('nav-awards-t').textContent = T('nng_nav_awards');
    $('nav-board-t').textContent = T('nng_nav_board');
    $('mystery').textContent = save.stars[L.id] ? T(nameKey(L.m)) : T('nng_mystery');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('note-t').textContent = T('nng_note');
    $('c-quests-t').textContent = '📋 ' + T('nng_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nng_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nng_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nng_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nng_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nng_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nng_daily_best', { t: fmtTime(save.daily.best) }) : T('nng_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nng_credits');
    $('p-title').textContent = T('nng_pause');
    $('p-resume').textContent = T('nng_resume');
    $('p-restart').textContent = T('nng_restart');
    $('p-quit').textContent = T('nng_quit');
    for (const [id, key] of [['home-btn', 'nng_home'], ['hub-btn', 'nng_all_games'], ['b-hint', 'nng_boost_hint'], ['b-line', 'nng_boost_line'], ['b-heart', 'nng_boost_heart'], ['mode-btn', 'nng_mode_help']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nng_menu');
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

  // a small picture of a solved puzzle, for the levels panel
  const thumbCache = new Map();
  function thumb(P) {
    if (thumbCache.has(P.id)) return thumbCache.get(P.id);
    const rows = P.px.split('/'), H = rows.length, W = rows[0].length, cs = 4;
    const c = document.createElement('canvas');
    c.width = W * cs; c.height = H * cs;
    const g = c.getContext('2d');
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = P.pal[ch.charCodeAt(0) - 97]; g.fillRect(x * cs, y * cs, cs, cs); } }));
    const url = c.toDataURL();
    thumbCache.set(P.id, url);
    return url;
  }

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
      let h = `<h2>🗺️ ${T('nng_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('nng_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nng_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L), P = puzzleOf(L);
        const face = s ? `<img src="${thumb(P)}" alt="">` : open ? `<b>${L.n}</b><i class="sz">${P.W}×${P.H}</i>` : '🔒';
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-lv="${L.id}" title="${s ? T(nameKey(L.m)) : ''}">${face}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nng_claimed') : T('nng_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nng_quests_title')}</h2><h3>${T('nng_daily_q')} <small style="opacity:.6;font-size:12px">${T('nng_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nng_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nng_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'styles';
      let h = `<h2>🛍️ ${T('nng_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['styles', 'boards', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nng_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nng_in_use') : owned ? T('nng_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'styles') for (const s of STYLES) h += item('style', s, T('nng_style_' + s.id), `<div class="sw">${[1, 0, 1, 1, 0].map((f) => `<i style="background:${f ? s.c : 'transparent'};box-shadow:${f ? `0 0 ${s.glow * 30}px ${s.c}` : 'none'};border:1px solid ${s.c}"></i>`).join('')}</div>`);
      if (tab === 'boards') for (const b of BOARDS) h += item('board', b, T('nng_board_' + b.id), `<div class="sw" style="background:${b.cell};border:2px solid ${b.thick}"><span style="color:${b.text};font-weight:900">3 1 2</span></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price, n] of [['hint', '💡', 100, 3], ['line', '📏', 250, 1], ['heart', '❤️', 150, 3]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}" data-n="${n}"><span class="em">${em}</span>${T('nng_boost_' + kind)} ×${n}<br><small><span class="coin"></span> ${price} · ${T('nng_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { style: STYLES, board: BOARDS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nng_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nng_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
      body.querySelectorAll('[data-booster]').forEach((b) => {
        b.onclick = () => {
          const kind = b.dataset.booster, price = +b.dataset.price;
          if (save.coins < price) { toast(T('nng_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += +b.dataset.n;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nng_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nng_on'), b = T('nng_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nng_settings_title')}</h2>${row('sound', T('nng_sound'), se.sound)}${row('music', T('nng_music'), se.music)}
        ${row('autox', T('nng_autox'), se.autox)}${row('quality', T('nng_quality'), se.quality === 'high', T('nng_high'), T('nng_low'))}${row('shake', T('nng_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nng_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nng_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('nng_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        closePanel();
        showMenu();
      };
    }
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
    stroke = null;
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
    if (S.started && !S.over && !confirm(T('nng_home_confirm'))) return;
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
      else if (e.code === 'KeyR') useLine();
      else if (e.code === 'KeyE') useHeart();
      else if (e.code === 'KeyX' || e.code === 'Space') { e.preventDefault(); toggleMode(); }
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
    updateBlocks(dt);
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) { S.over = true; finish({ win: false, reason: T('nng_time_up') }); }
      const txt = S.limit ? '⏳ ' + fmtTime(S.limit - S.time) : fmtTime(S.time);
      if ($('clock').textContent !== txt) $('clock').textContent = txt;
      if (S.limit) $('clock').classList.toggle('low', S.limit - S.time <= 10);
    }
    // the model on show turns slowly; the menu's mystery one bobs under its question mark
    const spin = showcase.userData.spin;
    if (spin && showcase.children.length) {
      spin.rotation.y += dt * (S.state === 'menu' ? 0.5 : 0.8);
      if (showcase.userData.q) showcase.userData.q.position.y = (showcase.userData.h || 3) + 0.9 + Math.sin(t * 2.2) * 0.15;
    }
    if (starField) starField.rotation.y = t * 0.004;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook(firstBundle);
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();
  // the other chapters load in the background
  for (const c of CHAPTERS) loadBundle(c.bundle).catch(() => { /* loaded again when needed */ });

  if (DEBUG) {
    window.NNG_DEBUG = {
      S, save, LEVELS, bloom, hemi, sun, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, useHint, useLine, useHeart, toggleMode, offerRescue,
      cellScreen(i) { const v = worldOfCell(i).setY(0.2).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      // fill every cell but one, then the last one through the normal path
      solveAll() {
        const last = st.p.sol.findIndex((v, i) => v === 1 && st.g[i] !== 1);
        for (let i = 0; i < st.g.length; i++) if (st.p.sol[i] === 1 && st.g[i] !== 1 && i !== last) { st.g[i] = 1; setBlock(i, 1); }
        if (last >= 0) { stroke = { action: 'fill', start: last, last, n: 0 }; S.started = true; applyCell(last); stroke = null; }
        return S.mistakes;
      },
      miss() { const i = st.p.sol.findIndex((v, j) => v === 0 && st.g[j] === -1); stroke = { action: 'fill', start: i, last: i, n: 0 }; S.started = true; applyCell(i); stroke = null; return S.hearts; },
    };
  }
})();
