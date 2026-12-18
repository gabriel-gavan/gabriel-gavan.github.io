// Neon Voxel Paint: paint 3D voxel models by numbers. Pick a colour from the palette, then tap or drag over the voxels that carry its number;
// turn the model to reach every side. 8 chapters of 10 models (27 to 1,400 voxels), a Rush mode and a Daily Paint.
// Models: Mini Mike's Metro Minis by Mike Judge (CC BY 4.0), 55 Voxel Creatures, Voxel Creature Pack 1 and Voxel Buildings (CC0, OpenGameArt),
// baked into models.js by scripts/voxel_bake.py. The room around the model is built from the same packs.
// A classic script that loads Three.js with import(), so it also runs from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/environments/RoomEnvironment.js'),
    ]);
    THREE = mods[0];
    ({ EffectComposer } = mods[1]);
    ({ RenderPass } = mods[2]);
    ({ UnrealBloomPass } = mods[3]);
    ({ OutputPass } = mods[4]);
    ({ RoomEnvironment } = mods[5]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NVP_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nvp_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor } = window.NVP_LEVELS;
  const MODELS = window.NVP_MODELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, BOMB_COST = 60, FILL_COST = 90;
  const RUSH_TIME = 120, RUSH_MISS = 3, DAILY_MISS = 10, DAILY_BOOST = 20;
  const DV = 0.2; // the room's voxels, in world units
  // how painted voxels look (the shop sells them)
  const FINISHES = [
    { id: 'matte', price: 0, rough: 0.75, metal: 0, glow: 0, sw: 'linear-gradient(135deg,#ff6b6b,#ffd34d 50%,#4fa8ff)' },
    { id: 'gloss', price: 400, rough: 0.22, metal: 0, glow: 0, sw: 'linear-gradient(135deg,#ff6b6b,#fff 45%,#4fa8ff)' },
    { id: 'metal', price: 800, rough: 0.32, metal: 0.65, glow: 0, sw: 'linear-gradient(135deg,#8a8f99,#f2f4f8 45%,#6b7280)' },
    { id: 'glow', price: 1200, rough: 0.5, metal: 0, glow: 0.45, sw: 'linear-gradient(135deg,#ff4fd8,#22e6ff)' },
    { id: 'velvet', price: 1600, rough: 1, metal: 0, glow: 0.08, sw: 'linear-gradient(135deg,#7a2a5a,#c25a8a 50%,#3a2a7a)' },
  ];
  // the stand under the model
  const STANDS = [
    { id: 'tile', price: 0, c: null },
    { id: 'wood', price: 300, c: '#b07a48' },
    { id: 'marble', price: 600, c: '#f2efe8' },
    { id: 'gold', price: 1000, c: '#ffcf4a', metal: 0.8 },
    { id: 'neon', price: 2000, c: '#2a1a5e', glow: '#ff4fd8' },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonVoxelPaintSave';
  const STAT_KEYS = ['voxels', 'solved', 'three', 'hints', 'bombs', 'fills', 'cols', 'big', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'models', 'misses'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, misses: {}, finish: 'matte', stand: 'tile',
      owned: { finish: ['matte'], stand: ['tile'] }, boosters: { hint: 3, bomb: 2, fill: 1 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', highlight: true },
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
  function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- XP, levels, quests, gift, achievements ----------
  function levelInfo() {
    let L = 1, xp = save.xp;
    while (xp >= 300 + 150 * L) { xp -= 300 + 150 * L; L++; }
    return { level: L, xp, need: 300 + 150 * L };
  }
  const QUEST_POOL = [
    { id: 'voxels', stat: 'voxels', n: [300, 800, 1500], key: 'nvp_q_voxels' },
    { id: 'three', stat: 'three', n: [1, 2, 3], key: 'nvp_q_three' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nvp_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nvp_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [150, 350, 700], key: 'nvp_q_rush', max: true },
    { id: 'cols', stat: 'cols', n: [8, 20, 40], key: 'nvp_q_cols' },
    { id: 'big', stat: 'big', n: [1, 2, 3], key: 'nvp_q_big' },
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
    for (const e of done) toast('✅ ' + T('nvp_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.solved >= 1, 20], ['vox1000', (s) => s.voxels >= 1000, 100], ['vox20000', (s) => s.voxels >= 20000, 400],
    ['big10', (s) => s.big >= 10, 150], ['three25', (s) => s.three >= 25, 200], ['cols200', (s) => s.cols >= 200, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 120 + 40 * c.id, c]),
    ['stars200', () => totalStars() >= 200, 250], ['stars240', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r600', (s) => s.bestRush >= 600, 150], ['r1500', (s) => s.bestRush >= 1500, 500], ['models6', (s) => s.models >= 6, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nvp_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nvp_ach_chapter_d') : T('nvp_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nvp_ach_done', { t: achName(a), c: a[2] }));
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

  // ---------- the models: decoded once ----------
  const modelCache = new Map();
  function decode(p) {
    if (modelCache.has(p)) return modelCache.get(p);
    const bin = atob(p.v), n = bin.length / 4;
    const xs = new Uint8Array(n), ys = new Uint8Array(n), zs = new Uint8Array(n), cs = new Uint8Array(n);
    for (let i = 0; i < n; i++) { xs[i] = bin.charCodeAt(i * 4); ys[i] = bin.charCodeAt(i * 4 + 1); zs[i] = bin.charCodeAt(i * 4 + 2); cs[i] = bin.charCodeAt(i * 4 + 3); }
    const m = { w: p.w, h: p.h, d: p.d, n, xs, ys, zs, cs, pal: p.pal };
    modelCache.set(p, m);
    return m;
  }

  // ---------- renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe6ff');
  scene.fog = new THREE.Fog('#bfe6ff', 30, 70);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 200);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 2.4);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#eef6ff', '#5a4a6a', 0.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 10, 30, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 10, 30, 1.6);
  scene.add(accentA, accentB);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

  // ---------- the room's voxel models: one mesh of the open faces each, coloured per vertex ----------
  const FACES = [
    { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] }, { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
    { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] }, { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
  ];
  const geoCache = new Map();
  function voxGeometry(p) {
    if (geoCache.has(p)) return geoCache.get(p);
    const m = decode(p), key = (x, y, z) => x + y * 256 + z * 65536, occ = new Set();
    for (let i = 0; i < m.n; i++) occ.add(key(m.xs[i], m.ys[i], m.zs[i]));
    const pos = [], nor = [], col = [], idx = [];
    const pal = m.pal.map((h) => new THREE.Color(h));
    for (let i = 0; i < m.n; i++) {
      const x = m.xs[i], y = m.ys[i], z = m.zs[i], c = pal[m.cs[i]];
      for (const f of FACES) {
        if (occ.has(key(x + f.n[0], y + f.n[1], z + f.n[2]))) continue;
        const b = pos.length / 3;
        for (const v of f.c) { pos.push(x + v[0] - m.w / 2, y + v[1], z + v[2] - m.d / 2); nor.push(...f.n); col.push(c.r, c.g, c.b); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    geoCache.set(p, g);
    return g;
  }
  const decorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.55 });
  function decorMesh(name, scale = DV) {
    const p = MODELS.decor[name];
    if (!p) return null;
    const mesh = new THREE.Mesh(voxGeometry(p), decorMat);
    mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.r = Math.max(p.w, p.d) * scale / 2;
    mesh.userData.hgt = p.h * scale;
    return mesh;
  }

  // ---------- the place: ground, the stand and voxel props around it ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group();
  world.add(room);
  const LOOKS = {
    pets: { bg: '#ffe6c8', ground: '#8cc86a', sky: '#fff4e4', gr: '#6a8a4a', sun: '#fff1dc', a: '#ff9a5a', b: '#ffd34d', exp: 1.0,
      props: ['tree1', 'tree3', 'bench', 'planter', 'cat', 'dog', 'tree4', 'mailbox2', 'tree2', 'chr1'] },
    street: { bg: '#cfe4ff', ground: '#8a8f9a', sky: '#eef4ff', gr: '#5a5a6a', sun: '#fff3dc', a: '#ff4fd8', b: '#22e6ff', exp: 1.0,
      props: ['stlight', 'hydrant', 'trash', 'cone', 'busstop', 'newsbox2', 'mailbox2', 'tree1', 'cone', 'chr2'] },
    town: { bg: '#ffdcd2', ground: '#9aa0a8', sky: '#fff0ea', gr: '#6a5a5a', sun: '#ffe8d0', a: '#ff6b6b', b: '#ffd34d', exp: 1.0,
      props: ['chr1', 'chr2', 'chr3', 'chr4', 'bench', 'stlight', 'tree2', 'planter', 'bld3', 'fountain'] },
    road: { bg: '#d8ecff', ground: '#6a707a', sky: '#eef6ff', gr: '#4a4a5a', sun: '#fff3dc', a: '#ffd34d', b: '#22e6ff', exp: 1.0,
      props: ['car2', 'cab', 'suv2', 'cone', 'cone', 'stlight', 'busstop', 'hydrant', 'tree1', 'trash'] },
    park: { bg: '#d4f4ff', ground: '#7cc45a', sky: '#f0fbff', gr: '#5a8a3a', sun: '#fff3dc', a: '#6bff9e', b: '#ff9cec', exp: 1.0,
      props: ['tree1', 'tree2', 'tree3', 'playgrnd1', 'playgrnd2', 'fountain', 'bench', 'campfire', 'pumpkin', 'table3'] },
    alien: { bg: '#140f36', ground: '#2e2858', sky: '#8a7aff', gr: '#1a1236', sun: '#d8d0ff', a: '#7a5cff', b: '#22e6ff', exp: 1.05, stars: true,
      props: ['egg1', 'egg3', 'lift', 'eye1b', 'egg1', 'cone', 'stlight', 'egg3'] },
    wild: { bg: '#d8f0c8', ground: '#5f9a3f', sky: '#f4ffe8', gr: '#4a6a2a', sun: '#fff0d0', a: '#ffd34d', b: '#6bff9e', exp: 1.0,
      props: ['tree3', 'tree1', 'tree2', 'tree4', 'tree3', 'tree1', 'campfire', 'tree4', 'tree2', 'pumpkin'] },
    fantasy: { bg: '#3a2466', ground: '#4a6a4a', sky: '#c8a6ff', gr: '#2a1a3a', sun: '#ffd8f0', a: '#ff4fd8', b: '#ffd34d', exp: 1.05, stars: true,
      props: ['tree2', 'tree3', 'campfire', 'pumpkin', 'piano', 'tree1', 'tree4', 'campfire', 'tree2'] },
  };
  let starField = null;
  const props = []; // the props, hidden when they stand between the camera and the model
  function buildRoom(look) {
    room.clear();
    props.length = 0;
    const L = LOOKS[look];
    const rng = seeded(hash(look));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: L.ground, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.31;
    ground.receiveShadow = true;
    room.add(ground);
    // a ring of props
    const n = L.props.length;
    for (let i = 0; i < n; i++) {
      const o = decorMesh(L.props[i]);
      if (!o) continue;
      const a = (i / n) * Math.PI * 2 + rng() * 0.4, d = 8.5 + rng() * 6;
      o.position.set(Math.cos(a) * d, -0.31, Math.sin(a) * d);
      o.rotation.y = Math.round(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.5;
      room.add(o);
      props.push(o);
    }
    if (starField) { scene.remove(starField); starField = null; }
    if (L.stars) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 600; i++) { const a = rand(0, Math.PI * 2), e = rand(0.08, 1.3), r = 90; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.7, color: '#dfe8ff', fog: false }));
      scene.add(starField);
    }
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.pets;
    S.look = name;
    scene.background.set(L.bg);
    scene.fog.color.set(L.bg);
    hemi.color.set(L.sky);
    hemi.groundColor.set(L.gr);
    sun.color.set(L.sun);
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    renderer.toneMappingExposure = L.exp;
  }

  // ---------- the stand: a ground tile of the chapter under the model ----------
  const stand = new THREE.Group();
  world.add(stand);
  const standMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.55 });
  function buildStand(tile, size) {
    stand.clear();
    const def = STANDS.find((s) => s.id === save.stand) || STANDS[0];
    const p = MODELS.decor[tile];
    const m = new THREE.Mesh(voxGeometry(p), standMat);
    m.scale.set(size / p.w, 0.3 / p.h, size / p.d);
    m.position.y = -0.3;
    m.receiveShadow = true;
    m.castShadow = true;
    stand.add(m);
    standMat.vertexColors = !def.c;
    standMat.color.set(def.c || '#ffffff');
    standMat.metalness = def.metal || 0;
    standMat.roughness = def.metal ? 0.3 : 0.85;
    standMat.emissive.set(def.glow || '#000000');
    standMat.emissiveIntensity = def.glow ? 0.25 : 0;
    standMat.needsUpdate = true;
    // a rim of light for the neon stand
    if (def.glow) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(size + 0.08, 0.05, size + 0.08), new THREE.MeshBasicMaterial({ color: def.glow }));
      rim.position.y = -0.31;
      stand.add(rim);
    }
  }

  // ---------- the puzzle: every voxel an instance of one cube, painted in the shader ----------
  // The numbers come from a texture of digits; the voxels of the chosen colour glow a little; a painted voxel shows its colour.
  const digitTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 16; i++) {
      const col = i % 4, row = Math.floor(i / 4), s = String(i + 1);
      g.font = `900 ${s.length > 1 ? 70 : 88}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
      g.lineWidth = 5;
      g.lineJoin = 'round';
      g.strokeStyle = '#fff';
      g.strokeText(s, col * 128 + 64, row * 128 + 68);
      g.fillText(s, col * 128 + 64, row * 128 + 68);
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  })();
  const U = { sel: { value: 1 }, time: { value: 0 }, hi: { value: 1 }, glow: { value: 0 }, numbers: { value: 1 } };
  const voxMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, metalness: 0, envMapIntensity: 0.55 });
  voxMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uDigits: { value: digitTex }, uSel: U.sel, uTime: U.time, uHi: U.hi, uGlow: U.glow, uNumbers: U.numbers });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float aNum; attribute float aState; attribute float aFlash; attribute float aGlow; attribute vec2 aUv; attribute vec3 aTrue;
      varying float vNum; varying float vState; varying float vFlash; varying float vGlowA; varying vec2 vUvF; varying vec3 vTrue;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vNum = aNum; vState = aState; vFlash = aFlash; vGlowA = aGlow; vUvF = aUv; vTrue = aTrue;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uDigits; uniform float uSel; uniform float uTime; uniform float uHi; uniform float uGlow; uniform float uNumbers;
      varying float vNum; varying float vState; varying float vFlash; varying float vGlowA; varying vec2 vUvF; varying vec3 vTrue;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float painted = clamp(vState, 0.0, 1.0);
      float lum = dot(vTrue, vec3(0.299, 0.587, 0.114));
      vec3 greyC = vec3(0.5 + 0.16 * lum);
      float isSel = (1.0 - step(0.5, abs(vNum - uSel))) * (1.0 - step(0.5, vState));
      greyC = mix(greyC, vec3(0.16, 0.42, 0.95), isSel * uHi * (0.62 + 0.12 * sin(uTime * 5.0)));
      float nn = floor(vNum + 0.5) - 1.0;
      float cl = mod(nn, 4.0), rw = floor(nn / 4.0 + 0.01);
      vec2 duv = vec2((cl + vUvF.x) / 4.0, 1.0 - (rw + 1.0 - vUvF.y) / 4.0);
      float ink = texture2D(uDigits, duv).r;
      float fw = max(fwidth(vUvF.x), fwidth(vUvF.y));
      float show = (1.0 - smoothstep(1.0 / 15.0, 1.0 / 8.0, fw)) * uNumbers;
      vec3 cc = mix(greyC, vec3(0.05, 0.04, 0.12), ink * show * (1.0 - step(0.5, vState)));
      cc = mix(cc, vTrue, painted);
      vec2 ed = min(vUvF, 1.0 - vUvF);
      float edge = 1.0 - smoothstep(0.0, 0.08, min(ed.x, ed.y));
      cc *= 1.0 - edge * mix(0.3, 0.1, painted);
      cc = mix(cc, vec3(1.0, 0.16, 0.24), vFlash);
      diffuseColor.rgb = cc;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vTrue * step(0.5, vState) * uGlow + vec3(1.0, 0.75, 0.15) * vGlowA * (0.7 + 0.6 * sin(uTime * 9.0)) + vec3(1.0, 0.2, 0.25) * vFlash * 0.6;`);
  };
  voxMat.customProgramCacheKey = () => 'nvp-voxels-1';
  function applyFinish() {
    const f = FINISHES.find((x) => x.id === save.finish) || FINISHES[0];
    voxMat.roughness = f.rough;
    voxMat.metalness = f.metal;
    U.glow.value = f.glow;
  }

  const modelRoot = new THREE.Group(); // the stand and the model; turns in the menu
  world.add(modelRoot);
  modelRoot.add(stand);
  const puzzleGroup = new THREE.Group();
  modelRoot.add(puzzleGroup);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  let st = null; // the puzzle on the stand
  const dummy = new THREE.Object3D();

  function clearPuzzle() {
    if (!st) return;
    puzzleGroup.remove(st.mesh);
    st.mesh.geometry.dispose();
    st.mesh.dispose();
    st = null;
  }
  // a puzzle from a model: painted = true shows it finished (the menu, a reveal)
  function makePuzzle(p, opts = {}) {
    clearPuzzle();
    const m = decode(p);
    const n = m.n;
    const g = new THREE.BufferGeometry();
    g.index = boxGeo.index;
    for (const k of ['position', 'normal']) g.setAttribute(k, boxGeo.attributes[k]);
    g.setAttribute('aUv', boxGeo.attributes.uv);
    const aNum = new Float32Array(n), aState = new Float32Array(n), aFlash = new Float32Array(n), aGlow = new Float32Array(n), aTrue = new Float32Array(n * 3);
    const pal = m.pal.map((h) => new THREE.Color(h));
    const left = new Array(pal.length).fill(0);
    for (let i = 0; i < n; i++) {
      aNum[i] = m.cs[i] + 1;
      aState[i] = opts.painted ? 1 : 0;
      const c = pal[m.cs[i]];
      aTrue[i * 3] = c.r; aTrue[i * 3 + 1] = c.g; aTrue[i * 3 + 2] = c.b;
      left[m.cs[i]]++;
    }
    const attr = (a, s = 1) => new THREE.InstancedBufferAttribute(a, s);
    g.setAttribute('aNum', attr(aNum));
    g.setAttribute('aState', attr(aState));
    g.setAttribute('aFlash', attr(aFlash));
    g.setAttribute('aGlow', attr(aGlow));
    g.setAttribute('aTrue', attr(aTrue, 3));
    const mesh = new THREE.InstancedMesh(g, voxMat, n);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const maxD = Math.max(m.w, m.h, m.d);
    const vs = Math.min(0.45, 4.2 / maxD);
    for (let i = 0; i < n; i++) {
      dummy.position.set(m.xs[i] + 0.5 - m.w / 2, m.ys[i] + 0.5, m.zs[i] + 0.5 - m.d / 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    puzzleGroup.add(mesh);
    puzzleGroup.scale.setScalar(vs);
    // which voxel fills each cell, for picking by walking the grid
    const grid = new Int32Array(m.w * m.h * m.d).fill(-1);
    for (let i = 0; i < n; i++) grid[m.xs[i] + m.ys[i] * m.w + m.zs[i] * m.w * m.h] = i;
    st = { p, m, mesh, n, vs, grid, pal, aNum, aState, aFlash, aGlow, left, total: n, done: opts.painted ? n : 0, dirty: {}, pops: [], flashes: [], glows: [],
      R: 0.5 * Math.hypot(m.w, m.h, m.d) * vs, H: m.h * vs, colDone: left.map((c) => c === 0) };
    if (opts.painted) st.left = left.map(() => 0);
    buildStand(CHAPTERS[(opts.ch || 1) - 1].tile, Math.max(m.w, m.d) * vs + 0.9);
    return st;
  }
  const markDirty = (name) => { st.dirty[name] = true; };
  function flushDirty() {
    if (!st) return;
    for (const k in st.dirty) st.mesh.geometry.attributes[k].needsUpdate = true;
    st.dirty = {};
  }
  // the centre of voxel i in the world
  const tmpV = new THREE.Vector3();
  function voxelWorld(i, out = new THREE.Vector3()) {
    const m = st.m;
    out.set(m.xs[i] + 0.5 - m.w / 2, m.ys[i] + 0.5, m.zs[i] + 0.5 - m.d / 2);
    return puzzleGroup.localToWorld(out);
  }

  // ---------- camera: turns around the model ----------
  const cam = { yaw: 0.6, pitch: 0.42, zoom: 1, tyaw: 0.6, tpitch: 0.42, tzoom: 1, pan: new THREE.Vector2(), tpan: new THREE.Vector2(), dist: 10, snap: true };
  const camTarget = new THREE.Vector3();
  let menuShift = 0;
  function fitDist() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    const menu = S.state === 'menu';
    const R = st ? Math.max(st.R, 1.6) * (menu ? 1.25 : 1.06) : 3;
    const phoneMenu = menu && (w <= 760 || aspect <= 1);
    const top = phoneMenu ? 150 : menu ? 70 : S.reveal ? Math.min(190, h * 0.25) : 96, bottom = phoneMenu ? Math.min(h * 0.52, 440) : menu ? 40 : S.reveal ? Math.min(h * 0.36, 300) : (isTouch ? 118 : 108);
    const frac = Math.max(0.25, (h - top - bottom) / h);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * frac;
    const side = menu && !phoneMenu ? 0.6 : 0.86;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect * side;
    const t = Math.min(tanV, tanH);
    return { d: R / Math.sin(Math.atan(t)), shift: (top - bottom) / 2 };
  }
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const r = 12;
    sun.position.set(-8, 18, 10);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
    sun.shadow.camera.updateProjectionMatrix();
    accentA.position.set(-7, 5, 3);
    accentB.position.set(7, 5, -3);
  }
  function placeCamera(dt) {
    const k = cam.snap ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 9);
    cam.yaw += (cam.tyaw - cam.yaw) * k;
    cam.pitch += (cam.tpitch - cam.pitch) * k;
    cam.zoom += (cam.tzoom - cam.zoom) * k;
    cam.pan.lerp(cam.tpan, k);
    const f = fitDist();
    const d = f.d / cam.zoom;
    const H = st ? st.H : 2;
    camTarget.set(0, H * 0.5, 0);
    // pan: along the camera's right and up
    const right = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    camTarget.addScaledVector(right, cam.pan.x);
    camTarget.y += cam.pan.y;
    camera.position.set(camTarget.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d, camTarget.y + Math.sin(cam.pitch) * d, camTarget.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d);
    camera.lookAt(camTarget);
    const w = window.innerWidth, h = window.innerHeight;
    const want = S.state === 'menu' && w > 760 && w > h ? 1 : 0;
    menuShift = cam.snap ? want : menuShift + (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    cam.snap = false;
    stand.visible = camera.position.y > 0.05;
    const offY = S.state === 'menu' ? 0 : f.shift;
    if (menuShift > 0.002 || Math.abs(offY) > 0.5) camera.setViewOffset(w, h, -menuShift * w * 0.17, offY, w, h);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    // props between the camera and the model step aside
    const cx = camera.position.x, cz = camera.position.z, L2 = cx * cx + cz * cz;
    for (const o of props) {
      const px = o.position.x, pz = o.position.z;
      const t = Math.max(0, Math.min(1, (px * cx + pz * cz) / (L2 || 1)));
      const dx = px - cx * t, dz = pz - cz * t;
      const near = Math.hypot(dx, dz) < o.userData.r + 1.2 && t > 0.15;
      const tall = o.userData.hgt > camera.position.y * (1 - t) * 0.6;
      o.visible = !(near && tall) && Math.hypot(px - cx, pz - cz) > o.userData.r + 0.6;
    }
  }
  function resetView(L) {
    cam.tyaw = cam.yaw = 0.62;
    cam.tpitch = cam.pitch = 0.45;
    cam.tzoom = cam.zoom = 1;
    cam.tpan.set(0, 0); cam.pan.set(0, 0);
    cam.snap = true;
  }

  // ---------- particles ----------
  const sparkTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const MAXP = 1500;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.2, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 3, up = [2, 5], grav = 10, size = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(up[0], up[1]), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.9) * size, t: 0, grav,
        r: Math.min(1, c.r * 1.4 + 0.1), g: Math.min(1, c.g * 1.4 + 0.1), b: Math.min(1, c.b * 1.4 + 0.1) });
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

  // ---------- sound: soft pops, a brush loop and chimes ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0, lastPop = 0;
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
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const melody = [0, 4, 2, 4, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, 4];
    const bass = [48, 45, 41, 43];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 8 === 0) tone(mtof(bass[bar] - 12), 1.3, 'sine', 0.07, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(bass[bar] + 7), 0.25, 'triangle', 0.02, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(72 + SCALE[melody[(s + bar * 5) % 16]]), 0.35, 'sine', 0.022, t, null, musicBus);
        step++;
        nextT += 0.22;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      // a voxel is painted: a soft pop that climbs with the run (not more than one every 25 ms)
      paint(n) {
        if (!ctx || ctx.currentTime - lastPop < 0.025) return;
        lastPop = ctx.currentTime;
        noise(0.03, 0.06, 0, 2200);
        tone(mtof(67 + SCALE[n % 11]), 0.09, 'triangle', 0.05);
      },
      bad() { tone(200, 0.22, 'sawtooth', 0.08, 0, 120); },
      pick() { tone(880, 0.05, 'triangle', 0.06); },
      colour() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(72 + s), 0.18, 'triangle', 0.09, i * 0.06)); },
      hint() { tone(1320, 0.12, 'sine', 0.12); tone(1760, 0.18, 'sine', 0.1, 0.1); },
      bomb() { noise(0.35, 0.22, 0, 500); tone(160, 0.4, 'sine', 0.2, 0, 60); },
      fill() { [0, 2, 4, 7, 9, 12].forEach((s, i) => tone(mtof(64 + s), 0.15, 'sine', 0.08, i * 0.04)); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.4, 'triangle', 0.11, i * 0.07)); tone(mtof(43), 1.2, 'sine', 0.12); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | rush | daily
    level: null, model: 0, look: 'pets', time: 0, limit: 0, started: false, score: 0, over: false, misses: 0, boosts: 0,
    sel: 0, streak: 0, wave: 0, bomb: false, move: false, reveal: false,
  };

  // ---------- picking: walk the voxel grid along the ray ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const invM = new THREE.Matrix4();
  function pickVoxel(cx, cy) {
    if (!st) return -1;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    puzzleGroup.updateMatrixWorld(true);
    invM.copy(puzzleGroup.matrixWorld).invert();
    const o = raycaster.ray.origin.clone().applyMatrix4(invM);
    const d = raycaster.ray.direction.clone().transformDirection(invM);
    const m = st.m;
    // grid space: voxel (x, y, z) fills [x, x+1) x [y, y+1) x [z, z+1)
    o.x += m.w / 2; o.z += m.d / 2;
    // enter the grid's box
    let t0 = 0, t1 = 1e9;
    const lo = [0, 0, 0], hi = [m.w, m.h, m.d], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(dd[a]) < 1e-9) { if (oo[a] < lo[a] || oo[a] > hi[a]) return -1; continue; }
      let ta = (lo[a] - oo[a]) / dd[a], tb = (hi[a] - oo[a]) / dd[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    }
    if (t0 > t1) return -1;
    const p = [oo[0] + dd[0] * (t0 + 1e-6), oo[1] + dd[1] * (t0 + 1e-6), oo[2] + dd[2] * (t0 + 1e-6)];
    const c = p.map((v, a) => Math.min(hi[a] - 1, Math.max(0, Math.floor(v))));
    const stepA = dd.map((v) => (v > 0 ? 1 : -1));
    const tMax = dd.map((v, a) => (Math.abs(v) < 1e-9 ? 1e9 : ((v > 0 ? c[a] + 1 : c[a]) - p[a]) / v));
    const tDelta = dd.map((v) => (Math.abs(v) < 1e-9 ? 1e9 : Math.abs(1 / v)));
    for (let i = 0; i < 400; i++) {
      const idx = st.grid[c[0] + c[1] * m.w + c[2] * m.w * m.h];
      if (idx >= 0) return idx;
      const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
      c[a] += stepA[a];
      if (c[a] < 0 || c[a] >= hi[a]) return -1;
      tMax[a] += tDelta[a];
    }
    return -1;
  }

  // ---------- painting ----------
  const canPlay = () => S.state === 'play' && !S.over && st;
  function selectColour(c, quiet) {
    if (!st || c < 0 || c >= st.pal.length) return;
    S.sel = c;
    U.sel.value = c + 1;
    if (!quiet) sfx.pick();
    renderPalette();
  }
  // paint voxel i with the chosen colour: true when it was right
  function paintAt(i, tap) {
    if (i < 0 || st.aState[i] >= 0.5) return false;
    const c = st.aNum[i] - 1;
    if (c !== S.sel) {
      if (tap) miss(i);
      return false;
    }
    paint(i);
    return true;
  }
  function paint(i, quiet) {
    if (st.aState[i] >= 0.5) return;
    const c = st.aNum[i] - 1;
    st.aState[i] = 1;
    markDirty('aState');
    st.left[c]--;
    st.done++;
    S.streak++;
    save.stats.voxels++;
    bump('voxels', 1);
    if (S.mode === 'rush') S.score += 1;
    st.pops.push({ i, t: 0 });
    if (!quiet) sfx.paint(S.streak);
    if (!S.started) S.started = true;
    if (st.left[c] === 0 && !st.colDone[c]) colourDone(c);
    if (st.done >= st.total && !S.over) { S.over = true; tween(0, () => {}, () => solved(), 0.2); }
    hudDirty = true;
  }
  function miss(i) {
    S.misses++;
    S.streak = 0;
    save.stats.misses++;
    st.aFlash[i] = 1;
    st.flashes.push(i);
    markDirty('aFlash');
    sfx.bad();
    const v = voxelWorld(i);
    showPop(v, '✗', '#ff5a6e');
    if (S.mode === 'rush') { S.limit -= RUSH_MISS; showPop(v.clone().setY(v.y + 0.4), '-' + RUSH_MISS + 's', '#ff5a6e'); }
    if (S.mode === 'daily') showPop(v.clone().setY(v.y + 0.4), '+' + DAILY_MISS + 's', '#ff5a6e');
    if (!S.started) S.started = true;
    hudDirty = true;
    // a miss in the campaign costs a star: the stars at the top show it
    const el = $('scorebox'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }
  function colourDone(c) {
    st.colDone[c] = true;
    save.stats.cols++;
    bump('cols', 1);
    if (S.mode === 'rush') S.score += 10;
    if (st.done < st.total) {
      sfx.colour();
      showCombo(T('nvp_colour_done', { n: c + 1 }), st.p.pal[c]);
      // the next colour that is not done yet
      const next = st.left.findIndex((v, k) => v > 0 && k > c) >= 0 ? st.left.findIndex((v, k) => v > 0 && k > c) : st.left.findIndex((v) => v > 0);
      if (next >= 0) selectColour(next, true);
    }
    renderPalette();
  }

  // ---------- input ----------
  // A stroke that starts on the model paints; one that starts beside it (or with the move tool, the right button or two fingers) turns the view.
  const ptrs = new Map();
  let stroke = null; // { kind: 'paint' | 'orbit' | 'pan', x, y, sx, sy, first, moved }
  let pinch = null;
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (S.state !== 'play' && S.state !== 'menu') return;
    renderer.domElement.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      // two fingers: pinch to zoom, move to pan; any paint stroke stops
      stroke = null;
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: cam.tzoom };
      return;
    }
    if (ptrs.size > 2) return;
    if (S.state === 'menu') { stroke = { kind: 'orbit', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false }; return; }
    if (!canPlay()) return;
    const right = e.button === 2 || e.button === 1;
    const i = right || S.move ? -1 : pickVoxel(e.clientX, e.clientY);
    if (i >= 0) {
      stroke = { kind: 'paint', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, first: i, moved: false };
      if (S.bomb) { useBombAt(i); stroke = null; return; }
      // a wrong first voxel only counts as a miss for a tap (decided on release); a right one paints at once
      if (st.aState[i] < 0.5 && st.aNum[i] - 1 === S.sel) { paintAt(i, false); stroke.first = -1; }
    } else {
      stroke = { kind: right && e.button === 1 ? 'pan' : e.shiftKey ? 'pan' : 'orbit', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
      if (e.button === 2) stroke.kind = 'pan';
    }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.tzoom = Math.max(0.6, Math.min(4, pinch.zoom * d / Math.max(20, pinch.d)));
      panBy(mx - pinch.mx, my - pinch.my);
      pinch.mx = mx; pinch.my = my;
      return;
    }
    if (!stroke) return;
    const dx = e.clientX - stroke.x, dy = e.clientY - stroke.y;
    if (!stroke.moved && Math.hypot(e.clientX - stroke.sx, e.clientY - stroke.sy) > 6) stroke.moved = true;
    if (stroke.kind === 'orbit') {
      cam.tyaw -= dx * 0.009;
      cam.tpitch = Math.max(-0.35, Math.min(1.35, cam.tpitch + dy * 0.007));
      if (S.state === 'menu') modelRoot.rotation.y += dx * 0.009;
    } else if (stroke.kind === 'pan') panBy(dx, dy);
    else if (stroke.kind === 'paint' && canPlay()) {
      // every few pixels along the move, so a quick stroke misses nothing
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));
      for (let s = 1; s <= steps; s++) paintAt(pickVoxel(stroke.x + dx * s / steps, stroke.y + dy * s / steps), false);
    }
    stroke.x = e.clientX; stroke.y = e.clientY;
  });
  const endPtr = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) pinch = null; stroke = null; return; }
    if (stroke && stroke.kind === 'paint' && !stroke.moved && stroke.first >= 0 && canPlay() && e.type === 'pointerup') paintAt(stroke.first, true);
    stroke = null;
  };
  renderer.domElement.addEventListener('pointerup', endPtr);
  renderer.domElement.addEventListener('pointercancel', endPtr);
  renderer.domElement.addEventListener('wheel', (e) => {
    if (S.state !== 'play') return;
    e.preventDefault();
    cam.tzoom = Math.max(0.6, Math.min(4, cam.tzoom * Math.exp(-e.deltaY * 0.0015)));
  }, { passive: false });
  function panBy(dx, dy) {
    const f = fitDist(), d = f.d / cam.tzoom;
    const k = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / window.innerHeight;
    const lim = st ? st.R : 2;
    cam.tpan.x = Math.max(-lim, Math.min(lim, cam.tpan.x - dx * k));
    cam.tpan.y = Math.max(-lim, Math.min(lim, cam.tpan.y + dy * k));
  }
  function zoomBy(f) { cam.tzoom = Math.max(0.6, Math.min(4, cam.tzoom * f)); }

  // a short text that floats up from a point of the scene
  function showPop(pos, text, color) {
    const v = pos.clone().project(camera);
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
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('nvp_not_enough')); sfx.bad(); return false; }
    saveGame();
    S.boosts++;
    if (S.mode === 'daily') toast('+' + DAILY_BOOST + ' s');
    hudDirty = true;
    return true;
  }
  // Hint: the view turns to the voxels of the chosen colour that are left, and they glow
  function useHint() {
    if (!canPlay()) return;
    let c = S.sel;
    if (!st.left[c]) c = st.left.findIndex((v) => v > 0);
    if (c < 0) return;
    if (!payBooster('hint', HINT_COST)) return;
    save.stats.hints++;
    if (c !== S.sel) selectColour(c, true);
    const list = [];
    for (let i = 0; i < st.n; i++) if (st.aState[i] < 0.5 && st.aNum[i] - 1 === c) list.push(i);
    // turn towards their middle
    const mid = new THREE.Vector3();
    for (const i of list) mid.add(voxelWorld(i, tmpV));
    mid.divideScalar(list.length);
    const ctr = new THREE.Vector3(0, st.H / 2, 0);
    const dir = mid.sub(ctr);
    if (dir.length() > 0.05) {
      let yaw = Math.atan2(dir.x, dir.z);
      while (yaw - cam.tyaw > Math.PI) yaw -= Math.PI * 2;
      while (yaw - cam.tyaw < -Math.PI) yaw += Math.PI * 2;
      cam.tyaw = yaw;
      cam.tpitch = Math.max(-0.3, Math.min(1.2, Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.8 + 0.25));
    }
    cam.tpan.set(0, 0);
    for (const i of list) { st.aGlow[i] = 1; st.glows.push({ i, t: 2.6 }); }
    markDirty('aGlow');
    sfx.hint();
    if (!S.started) S.started = true;
  }
  // Bomb: the next voxel tapped and everything near it is painted right
  function useBomb() {
    if (!canPlay()) return;
    if (S.bomb) { S.bomb = false; renderBoosters(); return; }
    if (save.boosters.bomb <= 0 && save.coins < BOMB_COST) { toast(T('nvp_not_enough')); sfx.bad(); return; }
    S.bomb = true;
    showHint(T('nvp_bomb_tap'));
    renderBoosters();
  }
  function useBombAt(i) {
    S.bomb = false;
    showHint(null);
    if (!payBooster('bomb', BOMB_COST)) { renderBoosters(); return; }
    save.stats.bombs++;
    const m = st.m, x = m.xs[i], y = m.ys[i], z = m.zs[i], R = st.total > 600 ? 3.2 : 2.4;
    const hit = [];
    for (let j = 0; j < st.n; j++) {
      if (st.aState[j] >= 0.5) continue;
      const dd = Math.hypot(m.xs[j] - x, m.ys[j] - y, m.zs[j] - z);
      if (dd <= R) hit.push([j, dd]);
    }
    hit.sort((a, b) => a[1] - b[1]);
    for (const [j, dd] of hit) tween(0, () => {}, () => { if (st && S.state === 'play' && st.aState[j] < 0.5) paint(j, true); }, dd * 0.05);
    const v = voxelWorld(i);
    burst(v, '#ffb35a', 40, 5, [2, 6]);
    burst(v, '#ffffff', 20, 3, [1, 4]);
    sfx.bomb();
    renderBoosters();
  }
  // Fill: every voxel of the chosen colour that is left
  function useFill() {
    if (!canPlay()) return;
    let c = S.sel;
    if (!st.left[c]) c = st.left.findIndex((v) => v > 0);
    if (c < 0) return;
    if (!payBooster('fill', FILL_COST)) return;
    save.stats.fills++;
    if (c !== S.sel) selectColour(c, true);
    const list = [];
    for (let i = 0; i < st.n; i++) if (st.aState[i] < 0.5 && st.aNum[i] - 1 === c) list.push(i);
    list.sort((a, b) => st.m.ys[a] - st.m.ys[b]);
    const run = st;
    list.forEach((i, k) => tween(0, () => {}, () => { if (st === run && S.state === 'play' && st.aState[i] < 0.5) paint(i, true); }, Math.min(1.2, k * 0.012)));
    sfx.fill();
    if (!S.started) S.started = true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-bomb').onclick = () => useBomb();
  $('b-fill').onclick = () => useFill();
  $('b-move').onclick = () => { S.move = !S.move; sfx.click(); renderBoosters(); };
  $('b-zin').onclick = () => zoomBy(1.3);
  $('b-zout').onclick = () => zoomBy(1 / 1.3);

  // ---------- starting runs ----------
  const RUSH_POOL = LEVELS.filter((L) => L.voxels <= 260);
  function rushPick(wave) {
    const pool = RUSH_POOL.filter((L) => L.voxels <= 120 + wave * 40);
    return pool[Math.floor(Math.random() * pool.length)] || RUSH_POOL[0];
  }
  function dailyLevel() {
    const pool = LEVELS.filter((L) => L.voxels >= 300 && L.voxels <= 800);
    return pool[hash('daily' + dayStr()) % pool.length];
  }
  function beginRun(mode, L) {
    if (mode === 'rush') L = rushPick(1);
    else if (mode === 'daily') L = dailyLevel();
    Object.assign(S, { state: 'play', mode, level: mode === 'level' ? L : null, model: L, time: 0, started: false, score: 0, over: false, misses: 0, boosts: 0,
      streak: 0, wave: 1, bomb: false, reveal: false });
    S.limit = mode === 'rush' ? RUSH_TIME : 0;
    setupPuzzle(L);
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    $('palette').classList.remove('hidden');
    hudDirty = true;
    renderHud();
    sfx.init();
  }
  function setupPuzzle(L) {
    const ch = CHAPTERS[L.ch - 1];
    if (S.look !== ch.look || !room.children.length) { setLook(ch.look); buildRoom(ch.look); }
    modelRoot.rotation.y = 0;
    modelRoot.position.y = 0;
    makePuzzle(MODELS.puzzles[L.model], { ch: L.ch });
    S.model = L;
    // the first colour with the most voxels
    selectColour(0, true);
    resetView();
    layout();
    renderPalette();
    renderBoosters();
  }
  function nextWave() {
    S.wave++;
    const L = rushPick(S.wave);
    S.reveal = false;
    setupPuzzle(L);
    S.over = false;
    hudDirty = true;
  }
  // the last voxel is painted: the model hops and turns once, sparkling in its colours
  function solved() {
    if (S.state !== 'play') return;
    save.stats.solved++;
    if (st.total >= 500) { save.stats.big++; bump('big', 1); }
    sfx.win();
    const run = st;
    const pal = st.p.pal;
    for (let n = 0; n < 5; n++) tween(0, () => {}, () => burst(new THREE.Vector3(rand(-1.5, 1.5), st ? st.H * rand(0.3, 1) : 1, rand(-1.5, 1.5)), pal[n % pal.length], 30, 4, [3, 6]), n * 0.15);
    if (S.mode === 'rush') {
      const bonus = 20 + Math.round(st.total / 10);
      S.score += bonus;
      S.limit += 8 + Math.round(st.total / 12);
      save.stats.models = Math.max(save.stats.models, S.wave);
      showCombo(T('nvp_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      tween(0.7, (k) => { modelRoot.rotation.y = ease(k) * Math.PI * 2; modelRoot.position.y = Math.sin(k * Math.PI) * 0.5; });
      tween(0, () => {}, () => { if (S.state === 'play' && st === run) nextWave(); }, 1.1);
      return;
    }
    S.reveal = true;
    cam.tzoom = 1;
    cam.tpan.set(0, 0);
    cam.tpitch = 0.35;
    tween(2.0, (k) => { modelRoot.rotation.y = ease(k) * Math.PI * 2; modelRoot.position.y = Math.sin(Math.min(1, k * 2) * Math.PI) * 0.6; });
    tween(0, () => {}, () => { if (S.state === 'play' && st === run) finish({ win: true }); }, 2.4);
  }
  function introHint() {
    const L = S.level;
    if (S.mode === 'daily' && st.done < 3) return T('nvp_daily_rule');
    if (S.mode === 'rush' && S.wave === 1 && st.done < 3) return T('nvp_rush_rule');
    if (!L || st.done > 4) return null;
    if (L.tutorial) return T(isTouch ? 'nvp_tut1_touch' : 'nvp_tut1');
    if (L.ch === 1 && L.n === 2) return T(isTouch ? 'nvp_tut2_touch' : 'nvp_tut2');
    if (L.ch === 1 && L.n === 3) return T('nvp_tut3');
    if (L.n === 1 && L.ch > 1) return T('nvp_intro' + L.ch);
    return null;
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
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    if (S.mode === 'level') {
      stars = starsFor(S.misses);
      if (stars === 3) { save.stats.three++; bump('three', 1); }
      bump('wins', 1);
      const old = save.stars[L.id] || 0;
      const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
      if (stars > old) {
        const ns = stars - old;
        save.stars[L.id] = stars;
        save.stats.starsEarned += ns;
        bump('starsEarned', ns);
        coins += ns * 30;
        lines.push(T('nvp_stars_new', { n: ns, c: ns * 30 }));
      }
      if (save.misses[L.id] == null || S.misses < save.misses[L.id]) save.misses[L.id] = S.misses;
      lines.push(S.misses === 0 ? '🎯 ' + T('nvp_perfect') : T('nvp_misses_n', { n: S.misses }));
      coins += 20 + stars * 10;
      xp += 50 + stars * 20 + Math.round(L.voxels / 12);
      CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nvp_unlocked_ch', { t: T(c.key) })); });
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 8) + 5;
      xp += Math.floor(S.score / 4) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('nvp_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      const today = dayStr();
      if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
      if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nvp_daily_bonus', { c: 100 })); }
      if (!save.daily.best || dailyScore() < save.daily.best) save.daily.best = dailyScore();
      if (S.misses) lines.push(T('nvp_daily_penalty', { n: S.misses, s: S.misses * DAILY_MISS }));
      if (S.boosts) lines.push(T('nvp_daily_boosts', { n: S.boosts, s: S.boosts * DAILY_BOOST }));
      coins += 30;
      xp += 80;
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nvp_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nvp_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('nvp_over'); label.className = 'label'; }
    else { label.textContent = S.mode === 'daily' ? T('nvp_daily_done') : T('nvp_win'); label.className = 'label win'; }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : S.mode === 'daily' ? fmtTime(dailyScore()) : fmtTime(S.time);
    $('r-best').textContent = isBest ? '🏆 ' + T('nvp_new_best') : S.mode === 'daily' && save.daily.best ? T('nvp_daily_best', { t: fmtTime(save.daily.best) })
      : S.mode === 'rush' ? T('nvp_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nvp_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nvp_retry') : T('nvp_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    tween(0, () => {}, () => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('palette').classList.add('hidden');
      $('result').classList.toggle('reveal', !!S.reveal);
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars);
    }, 0.3);
  }
  // the Daily Paint's time: seconds, plus 10 for each miss and 20 for each booster
  const dailyScore = () => Math.max(1, Math.floor(S.time)) + S.misses * DAILY_MISS + S.boosts * DAILY_BOOST;
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: dailyScore(), board: 'neon-voxel-paint-daily', boardName: 'Neon Voxel Paint · ' + T('nvp_daily_t'), lower: true, win: true });
      else NP.report({ stars, win: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nvp_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-voxel-paint-daily', name: 'Neon Voxel Paint · ' + T('nvp_daily_t') } : { id: 'neon-voxel-paint', name: 'Neon Voxel Paint' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD, palette, boosters ----------
  let hudDirty = true;
  function renderHud() {
    if (!st) return;
    hudDirty = false;
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const pct = Math.floor(st.done / st.total * 100);
    $('goal').innerHTML = `🎨 <b>${pct}%</b> <small>${fmt(st.total - st.done)} ${T('nvp_left')}</small>`;
    if (S.mode === 'level') $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    else if (S.mode === 'rush') $('lvl-name').textContent = `⚡ ${T('nvp_rush')} · ${T('nvp_wave', { n: S.wave })}`;
    else $('lvl-name').textContent = `📅 ${T('nvp_daily_t')}`;
    $('progress-bar').style.width = pct + '%';
    if (S.mode === 'level') {
      const s = starsFor(S.misses);
      $('clock').innerHTML = `<span id="stars-hud">${'★'.repeat(s)}<i>${'★'.repeat(3 - s)}</i></span>`;
      $('score').textContent = T('nvp_misses_n', { n: S.misses });
      $('best').textContent = save.misses[L.id] != null ? T('nvp_best_misses', { n: save.misses[L.id] }) : T('nvp_stars_rule');
    } else if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('best').textContent = T('nvp_best', { n: fmt(save.best) });
    } else {
      $('clock').textContent = fmtTime(dailyScore());
      $('score').textContent = S.misses ? T('nvp_misses_n', { n: S.misses }) : '';
      $('best').textContent = save.daily.date === dayStr() && save.daily.best ? T('nvp_daily_best', { t: fmtTime(save.daily.best) }) : T('nvp_daily_rule');
    }
    renderBoosters();
    if (S.state === 'play' && !S.bomb) showHint(introHint());
  }
  function renderBoosters() {
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-bomb', 'bomb', BOMB_COST);
    set('b-fill', 'fill', FILL_COST);
    $('b-bomb').classList.toggle('active', S.bomb);
    $('b-move').classList.toggle('active', S.move);
    if (!S.bomb && $('hint').textContent === T('nvp_bomb_tap')) showHint(null);
  }
  function renderPalette() {
    if (!st) return;
    const el = $('palette');
    let h = '';
    st.p.pal.forEach((c, i) => {
      const total = st.left[i] + countPainted(i), done = total - st.left[i], k = total ? done / total : 1;
      const light = new THREE.Color(c).getHSL({}).l > 0.6;
      h += `<button class="sw ${i === S.sel ? 'on' : ''} ${st.left[i] === 0 ? 'done' : ''}" data-c="${i}" style="--c:${c};--k:${(k * 360).toFixed(0)}deg" aria-label="${i + 1}">
        <span class="ring"></span><span class="dot ${light ? 'light' : ''}">${st.left[i] === 0 ? '✓' : i + 1}</span></button>`;
    });
    el.innerHTML = h;
    el.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { sfx.init(); selectColour(+b.dataset.c); }; });
    const on = el.querySelector('.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const countPainted = (c) => { let n = 0; for (let i = 0; i < st.n; i++) if (st.aNum[i] - 1 === c && st.aState[i] >= 0.5) n++; return n; };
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

  // ---------- pictures of the models: an isometric drawing on a 2D canvas ----------
  const thumbCache = new Map();
  function isoThumb(p, size, painted) {
    const key = p.id + ':' + size + ':' + (painted ? 1 : 0);
    if (thumbCache.has(key)) return thumbCache.get(key);
    const m = decode(p);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const cos = 0.866;
    const sx = (m.w + m.d) * cos, sy = (m.w + m.d) * 0.5 + m.h;
    const s = (size * 0.9) / Math.max(sx, sy);
    const ox = size / 2 - ((m.w - m.d) / 2) * cos * s, oy = size / 2 - ((m.w + m.d) * 0.5 / 2 - m.h / 2) * s;
    const P = (x, y, z) => [ox + (x - z) * cos * s, oy + ((x + z) * 0.5 - y) * s];
    const order = Array.from({ length: m.n }, (_, i) => i).sort((a, b) => (m.xs[a] + m.ys[a] + m.zs[a]) - (m.xs[b] + m.ys[b] + m.zs[b]));
    const shade = (hex, k) => { const col = new THREE.Color(hex); return `rgb(${Math.round(col.r * 255 * k)},${Math.round(col.g * 255 * k)},${Math.round(col.b * 255 * k)})`; };
    const poly = (pts, fill) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = fill; g.fill(); };
    const grey = '#cfd3e0';
    for (const i of order) {
      const x = m.xs[i], y = m.ys[i], z = m.zs[i];
      const col = painted ? m.pal[m.cs[i]] : grey;
      poly([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], shade(col, 1));
      poly([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x, y, z + 1)], shade(col, 0.78));
      poly([P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x + 1, y, z)], shade(col, 0.6));
    }
    const url = c.toDataURL('image/png');
    thumbCache.set(key, url);
    return url;
  }

  // ---------- menu: an artist's palette with paint blobs for buttons, the next model on its stand ----------
  function decorateMenu() {
    const L = nextLevel();
    const ch = CHAPTERS[L.ch - 1];
    setLook(ch.look);
    buildRoom(ch.look);
    // the next model, half painted: the bottom in colour, the top still in numbers
    makePuzzle(MODELS.puzzles[L.model], { ch: L.ch });
    const cut = st.m.h * 0.45;
    for (let i = 0; i < st.n; i++) if (st.m.ys[i] < cut) st.aState[i] = 1;
    markDirty('aState');
    U.sel.value = 0;
    modelRoot.position.y = 0;
    resetView();
    cam.tpitch = cam.pitch = 0.32;
    cam.tyaw = cam.yaw = 0.5;
    layout();
    $('can-img').src = isoThumb(MODELS.puzzles[L.model], 300, false);
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.reveal = false;
    S.bomb = false;
    stroke = null;
    document.body.classList.remove('playing');
    $('hud').classList.add('hidden');
    $('boosters').classList.add('hidden');
    $('palette').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
    decorateMenu();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nvp_level_short', { n: li.level });
    $('m-xp').textContent = T('nvp_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nvp_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nvp_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nvp_level_n', { id: L.id })}`;
    $('can-vox').textContent = T('nvp_voxels_n', { n: fmt(L.voxels) });
    $('can-ch').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)}`;
    $('can-cols').innerHTML = MODELS.puzzles[L.model].pal.map((c, i) => `<i style="--c:${c}">${i + 1}</i>`).join('');
    $('endless-t').textContent = T('nvp_rush');
    $('daily-t').textContent = T('nvp_daily');
    $('endless-s').textContent = save.best ? T('nvp_best', { n: fmt(save.best) }) : T('nvp_rush_s');
    $('daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nvp_daily_best', { t: fmtTime(save.daily.best) }) : T('nvp_daily_s');
    $('settings-t').textContent = T('nvp_settings_title');
    $('nav-levels-t').textContent = T('nvp_nav_levels');
    $('nav-quests-t').textContent = T('nvp_nav_quests');
    $('nav-shop-t').textContent = T('nvp_nav_shop');
    $('nav-awards-t').textContent = T('nvp_nav_awards');
    $('nav-board-t').textContent = T('nvp_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('chips-t').textContent = T('nvp_chips');
    $('c-quests-t').textContent = '📋 ' + T('nvp_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nvp_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nvp_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nvp_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nvp_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nvp_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nvp_daily_best', { t: fmtTime(save.daily.best) }) : T('nvp_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('chips-code').textContent = `${totalStars()}★ · ${Object.keys(save.stars).length}/${LEVELS.length}`;
    $('credits').textContent = T('nvp_credits');
    $('p-title').textContent = T('nvp_pause');
    $('p-resume').textContent = T('nvp_resume');
    $('p-restart').textContent = T('nvp_restart');
    $('p-quit').textContent = T('nvp_quit');
    for (const [id, key] of [['home-btn', 'nvp_home'], ['hub-btn', 'nvp_all_games'], ['b-hint', 'nvp_boost_hint'], ['b-bomb', 'nvp_boost_bomb'], ['b-fill', 'nvp_boost_fill'],
      ['b-move', 'nvp_move'], ['b-zin', 'nvp_zoom_in'], ['b-zout', 'nvp_zoom_out']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nvp_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('canvas-card').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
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
      let h = `<h2>🖼️ ${T('nvp_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('nvp_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nvp_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const img = open ? `<img src="${isoThumb(MODELS.puzzles[L.model], 120, !!s)}" alt="">` : '';
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-lv="${L.id}">${img}<b class="num">${open ? L.n : '🔒'}</b><i class="sz">▦ ${L.voxels}</i><small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nvp_claimed') : T('nvp_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nvp_quests_title')}</h2><h3>${T('nvp_daily_q')} <small style="opacity:.6;font-size:12px">${T('nvp_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nvp_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nvp_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'finishes';
      let h = `<h2>🛍️ ${T('nvp_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['finishes', 'stands', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nvp_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nvp_in_use') : owned ? T('nvp_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'finishes') for (const f of FINISHES) h += item('finish', f, T('nvp_finish_' + f.id), `<div class="sw"><span class="cube" style="--g:${f.sw};${f.glow ? 'box-shadow:0 0 16px #ff4fd8' : ''}"></span></div>`);
      if (tab === 'stands') for (const b of STANDS) h += item('stand', b, T('nvp_stand_' + b.id), `<div class="sw"><span class="slab" style="background:${b.c || 'linear-gradient(90deg,#7cc45a,#8a8f9a)'};${b.glow ? `box-shadow:0 0 14px ${b.glow}` : ''}"></span></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price, n] of [['hint', '💡', 100, 3], ['bomb', '💣', 150, 2], ['fill', '🖌️', 200, 1]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}" data-n="${n}"><span class="em">${em}</span>${T('nvp_boost_' + kind)} ×${n}<br><small><span class="coin"></span> ${price} · ${T('nvp_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { finish: FINISHES, stand: STANDS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nvp_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nvp_bought'));
            checkAchievements();
          }
          save[type] = id;
          applyFinish();
          if (type === 'stand' && st) buildStand(CHAPTERS[(nextLevel().ch) - 1].tile, Math.max(st.m.w, st.m.d) * st.vs + 0.9);
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
      body.querySelectorAll('[data-booster]').forEach((b) => {
        b.onclick = () => {
          const kind = b.dataset.booster, price = +b.dataset.price;
          if (save.coins < price) { toast(T('nvp_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += +b.dataset.n;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nvp_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nvp_on'), b = T('nvp_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nvp_settings_title')}</h2>${row('sound', T('nvp_sound'), se.sound)}${row('music', T('nvp_music'), se.music)}
        ${row('highlight', T('nvp_highlight'), se.highlight)}${row('quality', T('nvp_quality'), se.quality === 'high', T('nvp_high'), T('nvp_low'))}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nvp_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nvp_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          U.hi.value = se.highlight ? 1 : 0;
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('nvp_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyFinish();
        closePanel();
        showMenu();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    sun.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play' || S.over) return;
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
    if (S.started && !S.over && !confirm(T('nvp_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.bomb) { S.bomb = false; renderBoosters(); }
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
      return;
    }
    if (S.state !== 'play' || !st) return;
    const dig = /^Digit(\d)$/.exec(e.code) || /^Numpad(\d)$/.exec(e.code);
    if (dig) { const n = +dig[1] || 10; selectColour(n - 1); return; }
    if (e.code === 'KeyH') useHint();
    else if (e.code === 'KeyB') useBomb();
    else if (e.code === 'KeyF') useFill();
    else if (e.code === 'KeyM') { S.move = !S.move; renderBoosters(); }
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') cam.tyaw += 0.35;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') cam.tyaw -= 0.35;
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') cam.tpitch = Math.min(1.35, cam.tpitch + 0.2);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') cam.tpitch = Math.max(-0.35, cam.tpitch - 0.2);
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBy(1.25);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBy(0.8);
    else if (e.code === 'Tab') { e.preventDefault(); const n = st.left.findIndex((v, k) => v > 0 && k > S.sel); selectColour(n >= 0 ? n : st.left.findIndex((v) => v > 0)); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function updateVoxels(dt) {
    if (!st) return;
    // painted voxels pop: a quick grow and settle
    if (st.pops.length) {
      const m = st.m;
      for (let k = st.pops.length - 1; k >= 0; k--) {
        const p = st.pops[k];
        p.t += dt;
        const u = Math.min(1, p.t / 0.22), s = 1 + Math.sin(u * Math.PI) * 0.28;
        dummy.position.set(m.xs[p.i] + 0.5 - m.w / 2, m.ys[p.i] + 0.5, m.zs[p.i] + 0.5 - m.d / 2);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        st.mesh.setMatrixAt(p.i, dummy.matrix);
        if (u >= 1) st.pops.splice(k, 1);
      }
      dummy.scale.setScalar(1);
      st.mesh.instanceMatrix.needsUpdate = true;
    }
    if (st.flashes.length) {
      for (let k = st.flashes.length - 1; k >= 0; k--) {
        const i = st.flashes[k];
        st.aFlash[i] = Math.max(0, st.aFlash[i] - dt * 2.2);
        if (st.aFlash[i] <= 0) st.flashes.splice(k, 1);
      }
      markDirty('aFlash');
    }
    if (st.glows.length) {
      for (let k = st.glows.length - 1; k >= 0; k--) {
        const g = st.glows[k];
        g.t -= dt;
        st.aGlow[g.i] = st.aState[g.i] >= 0.5 ? 0 : Math.min(1, Math.max(0, g.t));
        if (g.t <= 0 || st.aState[g.i] >= 0.5) { st.aGlow[g.i] = 0; st.glows.splice(k, 1); }
      }
      markDirty('aGlow');
    }
    flushDirty();
  }
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    U.time.value = t;
    updateTweens(dt);
    updateParticles(dt);
    updateVoxels(dt);
    if (S.state === 'play' && S.started && !S.over) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) { S.over = true; finish({ win: false, reason: T('nvp_time_up') }); }
      if (S.limit) {
        const txt = '⏳ ' + fmtTime(S.limit - S.time);
        if ($('clock').textContent !== txt) $('clock').textContent = txt;
        $('clock').classList.toggle('low', S.limit - S.time <= 10);
      } else if (S.mode === 'daily') {
        const txt = fmtTime(dailyScore());
        if ($('clock').textContent !== txt) $('clock').textContent = txt;
      }
    }
    if (hudDirty && S.state === 'play') { renderHud(); renderPaletteProgress(); }
    if (S.state === 'menu' && !stroke) modelRoot.rotation.y += dt * 0.3;
    if (starField) starField.rotation.y = t * 0.004;
    placeCamera(dt);
    composer.render();
  }
  // the rings around the swatches follow the painting without rebuilding the palette
  function renderPaletteProgress() {
    if (!st) return;
    const btns = $('palette').querySelectorAll('[data-c]');
    btns.forEach((b) => {
      const c = +b.dataset.c;
      const left = st.left[c];
      const all = left + countPaintedFast(c);
      b.style.setProperty('--k', ((all ? 1 - left / all : 1) * 360).toFixed(0) + 'deg');
      if (left === 0 && !b.classList.contains('done')) { b.classList.add('done'); b.querySelector('.dot').textContent = '✓'; }
    });
  }
  const colTotals = new WeakMap();
  function countPaintedFast(c) {
    if (!colTotals.has(st)) { const tot = new Array(st.pal.length).fill(0); for (let i = 0; i < st.n; i++) tot[st.aNum[i] - 1]++; colTotals.set(st, tot); }
    return colTotals.get(st)[c] - st.left[c];
  }

  // ---------- start ----------
  window.addEventListener('resize', () => { layout(); cam.snap = true; });
  applyFinish();
  U.hi.value = save.settings.highlight ? 1 : 0;
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();

  if (DEBUG) {
    window.NVP_DEBUG = {
      S, U, voxMat, digitTex, save, LEVELS, MODELS, bloom, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, renderer, scene, camera, layout, cam,
      set anim(v) { ANIM = v; }, get st() { return st; }, get tweens() { return tweens; }, useHint, useBomb, useFill, selectColour, pickVoxel, isoThumb,
      screenOf(v) { const p = v.clone().project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; },
      // the screen point of a voxel's centre, and whether the picker finds that voxel there
      voxelScreen(i) { const s = this.screenOf(voxelWorld(i)); return [s[0], s[1], pickVoxel(s[0], s[1])]; },
      // a visible voxel of colour c (or any): its index and screen point
      findVisible(c) {
        for (let i = 0; i < st.n; i++) {
          if (st.aState[i] >= 0.5 || (c != null && st.aNum[i] - 1 !== c)) continue;
          const s = this.screenOf(voxelWorld(i));
          if (pickVoxel(s[0], s[1]) === i) return [i, s[0], s[1]];
        }
        return null;
      },
      // every voxel but one painted, the last one through a normal tap
      paintAll(keep = 1) {
        const left = [];
        for (let i = 0; i < st.n; i++) if (st.aState[i] < 0.5) left.push(i);
        for (const i of left.slice(0, Math.max(0, left.length - keep))) paint(i, true);
        return st.done;
      },
      paintFrac(f) { let k = Math.floor(st.n * f); for (let i = 0; i < st.n && k > 0; i++) if (st.aState[i] < 0.5) { paint(i, true); k--; } return st.done; },
    };
  }
})();
