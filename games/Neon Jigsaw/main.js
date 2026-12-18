// Neon Jigsaw: drag the pieces onto the board until the picture is whole; the finished picture rises from the board as the 3D diorama it was
// rendered from. 6 chapters of 10 pictures (16 to 100 pieces), a Rush mode and a Daily Jigsaw.
// 3D models: Kenney's Nature, Pirate, Space and Furniture Kits, Quaternius' Stylized Nature MegaKit, Ultimate Animated Animals and Ultimate
// Spaceships, Kay Lousberg's Medieval Hexagon and Dungeon packs (all CC0), packed into models/ by scripts/pack_models.py.
// A classic script that loads Three.js with import(), so it also runs from disk.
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
  const EN = window.NJG_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('njg_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor } = window.NJG_LEVELS;
  const G = window.NJG_CORE; // the cutting rules (jig.js)
  const SC = window.NJG_SCENES; // the dioramas (scenes.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, SORT_COST = 80, PEEK_COST = 30;
  const BW = 8, BH = 6; // the board (the picture) in world units, 4:3 like the render
  const THICK = 0.07, BEVEL = 0.012, TOP = THICK + BEVEL * 2; // a piece's height
  const RUSH_TIME = 120, DAILY_PIECES = 48, DAILY_HINT = 20;
  // the colour of the pieces' sides (the shop sells them)
  const STYLES = [
    { id: 'card', price: 0, c: '#efe4c8' },
    { id: 'gold', price: 400, c: '#ffc933', metal: 0.8 },
    { id: 'neon', price: 700, c: '#22d8ff', glow: 0.6 },
    { id: 'candy', price: 1000, c: '#ff5fae', glow: 0.25 },
    { id: 'lime', price: 1500, c: '#8cff3a', glow: 0.35 },
  ];
  // the mat under the board
  const BOARDS = [
    { id: 'felt', price: 0, mat: '#2f6b4f', frame: '#1d4433', glow: false },
    { id: 'navy', price: 300, mat: '#24365f', frame: '#151f3a' },
    { id: 'wine', price: 600, mat: '#6b2638', frame: '#3e1420' },
    { id: 'cork', price: 900, mat: '#b98a5a', frame: '#7a5634' },
    { id: 'neon', price: 2000, mat: '#140d2e', frame: '#ff4fd8', glow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonJigsawSave';
  const STAT_KEYS = ['pieces', 'solved', 'three', 'hints', 'sorts', 'peeks', 'turns', 'big', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'pics'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, times: {}, style: 'card', board: 'felt',
      owned: { style: ['card'], board: ['felt'] }, boosters: { hint: 3, sort: 1, peek: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', ghost: true },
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
    { id: 'pieces', stat: 'pieces', n: [60, 150, 300], key: 'njg_q_pieces' },
    { id: 'three', stat: 'three', n: [1, 2, 3], key: 'njg_q_three' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'njg_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'njg_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [250, 600, 1200], key: 'njg_q_rush', max: true },
    { id: 'big', stat: 'big', n: [1, 2, 3], key: 'njg_q_big' },
    { id: 'turns', stat: 'turns', n: [15, 40, 80], key: 'njg_q_turns' },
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
    for (const e of done) toast('✅ ' + T('njg_quest_done', { t: questText(e.q) }));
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
  const sceneSeed = (L) => L.ch * 100 + L.scene + 1; // the same diorama everywhere (picture, thumbnail, menu, reveal)

  const ACH = [
    ['first', (s) => s.solved >= 1, 20], ['pieces1000', (s) => s.pieces >= 1000, 100], ['pieces10000', (s) => s.pieces >= 10000, 400],
    ['big10', (s) => s.big >= 10, 150], ['three25', (s) => s.three >= 25, 200], ['turns500', (s) => s.turns >= 500, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars150', () => totalStars() >= 150, 200], ['stars180', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r1500', (s) => s.bestRush >= 1500, 150], ['r4000', (s) => s.bestRush >= 4000, 500], ['pics8', (s) => s.pics >= 8, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('njg_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('njg_ach_chapter_d') : T('njg_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('njg_ach_done', { t: achName(a), c: a[2] }));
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
  gltfLoader.setDRACOLoader(new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/'));
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NJG_KIT) return resolve(window.NJG_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NJG_KIT ? resolve(window.NJG_KIT) : reject(new Error('kit-data')));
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
        // the packed names are exact (CommonTree_1); a copy without a number the loader may have added is kept as well
        for (const c of gl.scene.children) k[c.name] = c;
        for (const c of gl.scene.children) { const b = c.name.replace(/_\d+$/, ''); if (!(b in k)) k[b] = c; }
        for (const c of Object.values(k)) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I * LIGHT_K; });
        // the twisted tree's leaves (shared by the bushes) are a red picture: a green copy of their shape
        for (const c of Object.values(k)) c.traverse((o) => { if (o.isMesh && o.material && /^Leaves_TwistedTree/.test(o.material.name)) greenLeaves(o.material); });
        kit[name] = k;
        return k;
      });
    }
    return kitLoading[name];
  }
  const greened = new WeakSet();
  function greenLeaves(m) {
    if (greened.has(m) || !m.map || !m.map.image) return;
    greened.add(m);
    const img = m.map.image, c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = m.map.flipY;
    t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT;
    m.map = t;
    m.color.set('#5f9e3c');
    m.needsUpdate = true;
  }
  const firstBundle = nextLevelEarly();
  try {
    await Promise.all([loadBundle('common'), loadBundle(firstBundle)]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  function nextLevelEarly() { try { return CHAPTERS[nextLevel().ch - 1].bundle; } catch (e) { return 'forest'; } }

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
  const kitFor = (bundle) => Object.assign({}, kit.common || {}, kit[bundle] || {});
  function buildDiorama(bundle, idx, seed) {
    return SC.build({ THREE, K: kitFor(bundle), copy: modelCopy, seeded, warn: (n) => console.warn('njg: no model', n) }, bundle, idx, seed);
  }
  // the size of a diorama without the parts that only fill the background (the sea, a cloud)
  function fitBox(root) {
    root.updateMatrixWorld(true);
    const b = new THREE.Box3();
    for (const c of root.children) if (!c.userData.noFit) b.expandByObject(c);
    return b;
  }

  // ---------- the table in a themed place ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group(); // ground, the table and the props around it
  world.add(room);
  const TABLE_H = 2.4; // the board lies on a table: its top is y = 0, the floor y = -TABLE_H
  const LOOKS = {
    forest: { bg: '#bfe6c2', ground: '#5f9a4a', hemi: 0.95, hemiSky: '#e6f6ff', hemiGround: '#4a6a3a', sun: '#fff3dc', sunI: 2.0, a: '#ffd34d', b: '#6bff9e', acc: 8, exp: 0.9,
      props: [['CommonTree_1', 6], ['Pine_1', 7], ['Pine_2', 6], ['Bush_Common', 1.2], ['Rock_Medium_1', 1.0], ['Fern_1', 0.9]], small: [['Mushroom_Common', 0.4], ['Flower_3_Group', 0.4], ['Clover_1', 0.3]] },
    country: { bg: '#ffe2b8', ground: '#86b85a', hemi: 0.95, hemiSky: '#fff0dc', hemiGround: '#6a5a3a', sun: '#fff0d8', sunI: 2.0, a: '#ff9a3c', b: '#ffd34d', acc: 8, exp: 0.9,
      props: [['tree_default', 6], ['tree_oak', 5], ['tree_fat', 5], ['tent_detailedOpen', 2.5], ['log_stack', 1.0], ['rock_tallB', 1.4]], small: [['crop_pumpkin', 0.5], ['flower_redA', 0.5], ['grass_large', 0.4]] },
    village: { bg: '#b9dcff', ground: '#7db85c', hemi: 0.95, hemiSky: '#e6f2ff', hemiGround: '#5a6a3a', sun: '#fff3dc', sunI: 1.9, a: '#4fa8ff', b: '#ff6b6b', acc: 8, exp: 0.9,
      props: [['building_windmill_blue', 5], ['tree_single_A', 4], ['tree_single_B', 4], ['building_well_blue', 2], ['building_home_A_red', 3]], small: [['sack', 0.3], ['crate_A_big', 0.5], ['barrel', 0.6]] },
    dungeon: { bg: '#1c1426', ground: '#3a3440', hemi: 0.6, hemiSky: '#b9a6d8', hemiGround: '#2a1f26', sun: '#ffd2a0', sunI: 1.4, a: '#ff9a3c', b: '#a46bff', acc: 16, exp: 0.95,
      props: [['pillar', 6], ['barrel_large', 1.6], ['crates_stacked', 2], ['chest', 1.2], ['keg_decorated', 1.8]], small: [['candle_triple', 0.6], ['coin_stack_large', 0.5], ['bottle_A_green', 0.4]] },
    pirate: { bg: '#8fd8ff', ground: '#ecd39a', hemi: 0.95, hemiSky: '#e6f6ff', hemiGround: '#8a7040', sun: '#fff1d0', sunI: 2.0, a: '#ff9a3c', b: '#3ce0ff', acc: 9, exp: 0.9,
      props: [['palm-straight', 6.5], ['palm-bend', 6], ['barrel', 1.1], ['crate', 1.0], ['rocks-sand-a', 1.2], ['cannon', 1.2]], small: [['cannon-ball', 0.3], ['bottle-large', 0.5]], sea: '#2aa7d8' },
    space: { bg: '#0d0b26', ground: '#3b3456', hemi: 0.55, hemiSky: '#9aa8ff', hemiGround: '#231a3a', sun: '#d8dcff', sunI: 1.5, a: '#ff4fd8', b: '#22e6ff', acc: 18, exp: 0.85, stars: true,
      props: [['rock_largeA', 2.2], ['rock_largeB', 1.8], ['hangar_smallA', 2.4], ['machine_generatorLarge', 1.4], ['barrels', 1.0], ['rock_crystalsLargeA', 1.4]], small: [['rocks_smallA', 0.4], ['crater', 0.4]] },
  };
  let starField = null;
  function buildRoom(look, rw, rd) {
    room.clear();
    const L = LOOKS[look];
    const K = kitFor(look);
    const rng = seeded(hash(look + Math.round(rw) + 'x' + Math.round(rd)));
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
    // the table: its top a little larger than the board and the pieces around it
    if (K.table) {
      const t = modelCopy(K.table, 1, { byHeight: true });
      const s = t.userData.size;
      t.scale.set((rw + 1.0) / s.x, TABLE_H / s.y, (rd + 1.0) / s.z);
      t.position.y = -TABLE_H - 0.015; // just under the mat, so the two never flicker
      room.add(t);
    }
    // props in a ring around the table; only small ones on the camera's side (+z)
    const placed = [];
    const free = (x, z, r) => placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r);
    const hx = rw / 2 + 1.6, hz = rd / 2 + 1.6;
    for (let i = 0, tries = 0; i < 24 && tries < 400; tries++) {
      const a = rng() * Math.PI * 2, d = 1.5 + rng() * 10;
      const x = Math.cos(a) * (hx + d), z = Math.sin(a) * (hz + d);
      const near = z > hz - 1;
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
    // a lamp, books and a plant on the table's back corners (shown in the menu)
    const deco = [['lampRoundTable', 1.3, -1], ['books', 0.4, 1], ['plantSmall1', 0.9, 1]];
    deco.forEach(([n, h, side], i) => {
      if (!K[n]) return;
      const o = modelCopy(K[n], h, { byHeight: true });
      o.position.set(side * (rw / 2 + 0.1) + (i === 2 ? -0.5 : 0), 0, -rd / 2 - 0.1);
      o.visible = false;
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
    const L = LOOKS[name] || LOOKS.forest;
    S.look = name;
    scene.background.set(L.bg);
    scene.fog.color.set(L.bg);
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemi * LIGHT_K;
    sun.color.set(L.sun);
    sun.intensity = L.sunI * LIGHT_K;
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    accentA.intensity = accentB.intensity = L.acc * LIGHT_K;
    renderer.toneMappingExposure = L.exp / LIGHT_K;
  }

  // ---------- the picture: a diorama rendered into a texture ----------
  // The render stays linear (no tone mapping into a render target), so the pieces show it through the same tone mapping as the table.
  const PIC_W = 1024, PIC_H = 768;
  const picScene = new THREE.Scene();
  const picCam = new THREE.PerspectiveCamera(30, PIC_W / PIC_H, 0.1, 500);
  const picHemi = new THREE.HemisphereLight('#ffffff', '#444444', 0.5);
  const picSun = new THREE.DirectionalLight('#ffffff', 1);
  picSun.castShadow = true;
  picSun.shadow.mapSize.set(2048, 2048);
  picSun.shadow.bias = -0.0005;
  picSun.shadow.normalBias = 0.03;
  picScene.add(picHemi, picSun, picSun.target);
  // the same kinds of lights (and a fog too far to see) as the table scene, so both use the same shader programs
  const picLamps = [0, 1].map(() => { const l = new THREE.PointLight('#ffb35a', 0, 14, 1.3); picScene.add(l); return l; });
  picScene.fog = new THREE.Fog('#000000', 1e4, 2e4);
  const picRT = new THREE.WebGLRenderTarget(PIC_W, PIC_H, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  picRT.texture.anisotropy = 8;
  const skyCache = new Map();
  function skyTex(name, L) {
    if (skyCache.has(name)) return skyCache.get(name);
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, L.sky[0]); gr.addColorStop(1, L.sky[1]);
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    if (L.stars || name === 'night') {
      const rng = seeded(hash(name));
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.7})`; const r = rng() < 0.1 ? 1.4 : 0.7; g.beginPath(); g.arc(rng() * 256, rng() * 190, r, 0, 7); g.fill(); }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    skyCache.set(name, t);
    return t;
  }
  let picRoot = null;
  // build the diorama into the picture scene and aim the picture camera at it
  function stagePicture(bundle, idx, seed) {
    if (picRoot) picScene.remove(picRoot);
    const res = buildDiorama(bundle, idx, seed);
    picRoot = res.root;
    picScene.add(picRoot);
    picScene.environment = scene.environment;
    const L = res.light;
    picScene.background = skyTex(res.lightName, L);
    picScene.backgroundIntensity = LIGHT_K * 1.25;
    picHemi.color.set(L.hs); picHemi.groundColor.set(L.hg); picHemi.intensity = L.hI * LIGHT_K * 1.4;
    picSun.color.set(L.sun); picSun.intensity = L.sunI * LIGHT_K * 1.2;
    const box = fitBox(picRoot), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const az = THREE.MathUtils.degToRad(res.az), el = THREE.MathUtils.degToRad(res.el);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const target = new THREE.Vector3(c.x, Math.max(0, box.max.y) * 0.25, c.z);
    const corners = [], ix = size.x * 0.03, iz = size.z * 0.03;
    for (const x of [box.min.x + ix, box.max.x - ix]) for (const z of [box.min.z + iz, box.max.z - iz]) corners.push(new THREE.Vector3(x, 0, z));
    for (const x of [c.x - size.x * 0.3, c.x + size.x * 0.3]) corners.push(new THREE.Vector3(x, box.max.y * 0.8, box.min.z + size.z * 0.3));
    picCam.clearViewOffset();
    const bounds = (d) => {
      picCam.position.copy(target).addScaledVector(dir, d);
      picCam.lookAt(target);
      picCam.updateMatrixWorld(true);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of corners) { const v = p.clone().project(picCam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      return { x0, x1, y0, y1 };
    };
    // the diorama a little larger than the frame: the corners of its box are empty sky anyway
    const K = 1.12;
    let lo = 0.5, hi = 400;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, b = bounds(m); if ((b.x1 - b.x0) / 2 <= K && (b.y1 - b.y0) / 2 <= K) hi = m; else lo = m; }
    const b = bounds(hi);
    picCam.setViewOffset(PIC_W, PIC_H, (b.x0 + b.x1) / 2 * PIC_W / 2, -(b.y0 + b.y1) / 2 * PIC_H / 2, PIC_W, PIC_H);
    picCam.near = Math.max(0.05, hi * 0.05);
    picCam.far = hi * 4 + 50;
    picCam.updateProjectionMatrix();
    // the sun from the front left, its shadow box around the diorama
    const r = size.length() / 2 + 1;
    const sa = az + 0.9, se = THREE.MathUtils.degToRad(L.alt);
    picSun.position.set(c.x + Math.sin(sa) * Math.cos(se) * r * 3, c.y + Math.sin(se) * r * 3, c.z + Math.cos(sa) * Math.cos(se) * r * 3);
    picSun.target.position.copy(c);
    Object.assign(picSun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 6 });
    picSun.shadow.camera.updateProjectionMatrix();
    const lamps = picRoot.userData.lamps || [];
    picLamps.forEach((l, i) => {
      const p = lamps[i];
      l.intensity = p ? 30 * LIGHT_K : 0;
      if (p) l.position.copy(p);
    });
    return res;
  }
  function renderPicture() {
    renderer.setRenderTarget(picRT);
    renderer.clear();
    renderer.render(picScene, picCam);
    renderer.setRenderTarget(null);
  }
  // a small finished picture as an image: rendered into a small target like the big picture, drawn tone mapped into a corner of the
  // canvas through one flat quad, and copied out at once
  const thumbCache = new Map();
  const thumbRT = new THREE.WebGLRenderTarget(480, 360, { type: THREE.HalfFloatType, samples: 4 });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: thumbRT.texture }));
  quadScene.add(quad);
  function snapshot(w, h) {
    const pr = renderer.getPixelRatio(), cv = renderer.domElement;
    w = Math.min(w, cv.width, 480); h = Math.min(h, cv.height, 360);
    thumbRT.setSize(w, h);
    renderer.setRenderTarget(thumbRT);
    renderer.clear();
    renderer.render(picScene, picCam);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, w / pr, h / pr);
    renderer.setScissor(0, 0, w / pr, h / pr);
    renderer.render(quadScene, quadCam);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    return c.toDataURL('image/jpeg', 0.85);
  }
  async function thumbFor(L, w = 320) {
    const key = L.id + ':' + w;
    if (thumbCache.has(key)) return thumbCache.get(key);
    await loadBundle(L.b);
    const keep = picRoot;
    if (keep) picScene.remove(keep);
    picRoot = null;
    stagePicture(L.b, L.scene, sceneSeed(L));
    const url = snapshot(w, Math.round(w * 0.75));
    picScene.remove(picRoot);
    picRoot = keep;
    if (keep) picScene.add(keep);
    thumbCache.set(key, url);
    return url;
  }

  // ---------- the board and the pieces ----------
  const boardGroup = new THREE.Group(); // the mat, the frame and the faint guide picture
  world.add(boardGroup);
  const pieceGroup = new THREE.Group();
  world.add(pieceGroup);
  let st = null; // the puzzle being played: { cut, pieces, n, placed, ghost, rot, rects, ... }
  const picMat = new THREE.MeshBasicMaterial({ map: picRT.texture });
  let sideMat = new THREE.MeshStandardMaterial({ color: '#efe4c8', roughness: 0.7, envMapIntensity: LIGHT_K });
  let ghostMesh = null;
  function styleMat() {
    const s = STYLES.find((x) => x.id === save.style) || STYLES[0];
    const m = new THREE.MeshStandardMaterial({ color: s.c, roughness: s.metal ? 0.35 : 0.7, metalness: s.metal || 0, envMapIntensity: LIGHT_K });
    if (s.glow) { m.emissive = new THREE.Color(s.c); m.emissiveIntensity = s.glow * LIGHT_K; }
    return m;
  }
  function pieceGeometry(pc, cut) {
    const ox = pc.cx, oy = pc.cy, W = cut.W, H = cut.H;
    const shape = new THREE.Shape();
    const p0 = pc.sides[0][0];
    shape.moveTo(p0[0] - ox, p0[1] - oy);
    for (const s of pc.sides) {
      if (s.length === 2) shape.lineTo(s[1][0] - ox, s[1][1] - oy);
      else for (let k = 1; k < 10; k += 3) shape.bezierCurveTo(s[k][0] - ox, s[k][1] - oy, s[k + 1][0] - ox, s[k + 1][1] - oy, s[k + 2][0] - ox, s[k + 2][1] - oy);
    }
    const UV = {
      generateTopUV(g, v, a, b, c) { return [a, b, c].map((i) => new THREE.Vector2((v[i * 3] + ox) / W, (v[i * 3 + 1] + oy) / H)); },
      generateSideWallUV() { return [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()]; },
    };
    const geo = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: 0.014, bevelOffset: -0.014, bevelSegments: 1, curveSegments: 7, UVGenerator: UV });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, BEVEL, 0);
    return geo;
  }
  function clearPuzzle() {
    if (st) for (const p of st.pieces) p.mesh.geometry.dispose();
    pieceGroup.clear();
    boardGroup.clear();
    ghostMesh = null;
  }
  // a new puzzle: cut the rendered picture into n pieces and scatter them around the board
  function makePuzzle(o) {
    clearPuzzle();
    const { cols, rows } = G.grid(o.n, BW / BH);
    const cut = G.cut(cols, rows, BW, BH, o.cutSeed);
    sideMat = styleMat();
    const pieces = cut.pieces.map((pc) => {
      const mesh = new THREE.Mesh(pieceGeometry(pc, cut), [picMat, sideMat]);
      mesh.castShadow = true;
      mesh.userData.i = pc.i;
      pieceGroup.add(mesh);
      return { i: pc.i, r: pc.r, c: pc.c, edge: pc.edge, corner: pc.corner, home: new THREE.Vector3(pc.cx - BW / 2, 0, BH / 2 - pc.cy), mesh, x: 0, z: 0, ty: 0,
        rot: 0, ang: 0, jit: 0, placed: false, lifted: false };
    });
    st = { cut, pieces, n: pieces.length, placed: 0, ghost: o.ghost, rot: o.rot, cw: cut.cw, ch: cut.ch, aspect: 0, rects: null };
    const rng = seeded(o.scatterSeed);
    for (const p of pieces) {
      p.rot = o.rot && rng() < 0.8 ? 1 + Math.floor(rng() * 3) : 0;
      p.ang = -p.rot * Math.PI / 2;
    }
    makeBoardMat(o.ghost);
    arrangeTable(true);
  }
  function makeBoardMat(ghost) {
    const b = BOARDS.find((x) => x.id === save.board) || BOARDS[0];
    const matMat = new THREE.MeshStandardMaterial({ color: b.mat, roughness: 0.95, envMapIntensity: LIGHT_K });
    const mat = new THREE.Mesh(new THREE.BoxGeometry(BW + 0.5, 0.04, BH + 0.5), matMat);
    mat.position.y = -0.02;
    mat.receiveShadow = true;
    boardGroup.add(mat);
    const fm = new THREE.MeshStandardMaterial({ color: b.frame, roughness: 0.6, envMapIntensity: LIGHT_K });
    if (b.glow) { fm.emissive = new THREE.Color(b.frame); fm.emissiveIntensity = 0.9 * LIGHT_K; }
    const bar = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), fm); m.position.set(x, 0.025, z); m.castShadow = true; m.receiveShadow = true; boardGroup.add(m); };
    bar(BW + 0.5, 0.12, 0, -BH / 2 - 0.19); bar(BW + 0.5, 0.12, 0, BH / 2 + 0.19);
    bar(0.12, BH + 0.26, -BW / 2 - 0.19, 0); bar(0.12, BH + 0.26, BW / 2 + 0.19, 0);
    // the faint picture: always there, shown on levels with a guide and while peeking
    ghostMesh = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), new THREE.MeshBasicMaterial({ map: picRT.texture, transparent: true, opacity: 0, depthWrite: false }));
    ghostMesh.rotation.x = -Math.PI / 2;
    ghostMesh.position.y = 0.004;
    ghostMesh.userData.base = ghost && save.settings.ghost ? 0.26 : 0;
    ghostMesh.material.opacity = ghostMesh.userData.base;
    ghostMesh.visible = ghostMesh.userData.base > 0;
    boardGroup.add(ghostMesh);
    // a thin grid of the piece cells when there is no guide picture, so the size of the pieces can be read off the board
    if (!ghost) {
      const lines = [], { cols, rows, cw, ch } = st.cut;
      for (let c = 1; c < cols; c++) lines.push(-BW / 2 + c * cw, 0.003, -BH / 2, -BW / 2 + c * cw, 0.003, BH / 2);
      for (let r = 1; r < rows; r++) lines.push(-BW / 2, 0.003, -BH / 2 + r * ch, BW / 2, 0.003, -BH / 2 + r * ch);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      boardGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 })));
    }
  }
  // where the loose pieces lie: bands left and right of the board on wide screens, below it on tall ones
  const cellOf = () => Math.max(st.cw, st.ch) * 1.22; // one spot for a loose piece (its tabs may overlap the next one a little)
  function tableRects() {
    const cell = cellOf();
    if (window.innerWidth >= window.innerHeight * 0.95) {
      const d = BH + 1.6, rows = Math.max(1, Math.floor(d / cell)), cols = Math.ceil(st.n / (2 * rows));
      const gap = 0.5, bw = Math.min(9.5, Math.max(cell, cols * cell));
      return [{ x0: -BW / 2 - gap - bw, z0: -d / 2, x1: -BW / 2 - gap, z1: d / 2 }, { x0: BW / 2 + gap, z0: -d / 2, x1: BW / 2 + gap + bw, z1: d / 2 }];
    }
    const w = BW + 1.0, cols = Math.max(1, Math.floor(w / cell)), rows = Math.ceil(st.n / cols), bd = Math.min(14, Math.max(cell, rows * cell));
    return [{ x0: -w / 2, z0: BH / 2 + 0.55, x1: w / 2, z1: BH / 2 + 0.55 + bd }];
  }
  function tableBounds() {
    const b = { x0: -BW / 2 - 0.35, x1: BW / 2 + 0.35, z0: -BH / 2 - 0.35, z1: BH / 2 + 0.35 };
    for (const r of st.rects) { b.x0 = Math.min(b.x0, r.x0); b.x1 = Math.max(b.x1, r.x1); b.z0 = Math.min(b.z0, r.z0); b.z1 = Math.max(b.z1, r.z1); }
    return b;
  }
  // (re)lay the table for the screen's shape; the loose pieces are scattered again when the shape changed
  function arrangeTable(force) {
    if (!st) return;
    const wide = window.innerWidth >= window.innerHeight * 0.95;
    if (!force && st.wide === wide) return;
    st.wide = wide;
    st.rects = tableRects();
    scatterLoose(Math.random() * 1e9 >>> 0, false);
    const tb = tableBounds();
    buildRoom(S.look, tb.x1 - tb.x0, tb.z1 - tb.z0);
    room.position.set((tb.x0 + tb.x1) / 2, 0, (tb.z0 + tb.z1) / 2);
  }
  function scatterLoose(seed, sorted, glide) {
    const loose = st.pieces.filter((p) => !p.placed);
    const cell = cellOf();
    let spots = G.scatter(loose.length, st.rects, cell, seed);
    if (sorted) {
      // nearest the board first, and the edge pieces get those
      spots = spots.sort((a, b) => spotDist(a) - spotDist(b));
      loose.sort((a, b) => (b.edge - a.edge) || (a.i - b.i));
    } else for (let i = loose.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [loose[i], loose[j]] = [loose[j], loose[i]]; }
    loose.forEach((p, k) => {
      const s = spots[k];
      p.x = s.x; p.z = s.z; p.jit = sorted || st.rot ? 0 : s.turn;
      p.ty = 0;
    });
    settle();
    if (!glide) for (const p of loose) { p.mesh.position.set(p.x, p.ty, p.z); p.mesh.rotation.y = p.ang + p.jit; }
  }
  const spotDist = (s) => Math.max(0, Math.abs(s.x) - BW / 2) + Math.max(0, Math.abs(s.z) - BH / 2);
  // loose pieces lie on the table or on the pieces under them
  function settle() {
    const loose = st.pieces.filter((p) => !p.placed && !p.lifted).sort((a, b) => a.ty - b.ty);
    const R = Math.max(st.cw, st.ch) * 0.95;
    const done = [];
    for (const p of loose) {
      let y = 0;
      for (const q of done) if (Math.abs(q.x - p.x) < R && Math.abs(q.z - p.z) < R) y = Math.max(y, q.ty + TOP);
      p.ty = y;
      done.push(p);
    }
  }
  const pieceAt = (i) => st.pieces[i];

  // ---------- the finished diorama on the board ----------
  const showcase = new THREE.Group();
  world.add(showcase);
  function showDiorama(L, fitW, fitD) {
    showcase.clear();
    const res = buildDiorama(L.b, L.scene, sceneSeed(L));
    const box = fitBox(res.root), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const s = Math.min(fitW / size.x, fitD / size.z);
    const spin = new THREE.Group();
    res.root.position.set(-c.x, -box.min.y, -c.z);
    spin.add(res.root);
    spin.scale.setScalar(s);
    // the sea only as large as the board
    for (const ch of res.root.children) if (ch.userData.sea) ch.scale.set(Math.min(1, (fitW / s) / 15), Math.min(1, (fitD / s) / 11), 1);
    (res.root.userData.lamps || []).slice(0, 3).forEach((p) => {
      const l = new THREE.PointLight('#ffb35a', 20 * LIGHT_K, 12 * s, 1.3);
      l.position.copy(p).add(res.root.position);
      spin.add(l);
    });
    showcase.add(spin);
    showcase.userData.spin = spin;
    showcase.userData.h = size.y * s;
    S.showR = Math.max(fitW, fitD) * 0.52;
    return spin;
  }

  // ---------- layout: the table framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 20, camSnap = true, camPitch = THREE.MathUtils.degToRad(60);
  const viewTarget = new THREE.Vector3();
  let viewDist = 20, viewPitch = camPitch, menuShift = 0;
  const PLAY_PITCH = THREE.MathUtils.degToRad(62), SHOW_PITCH = THREE.MathUtils.degToRad(30);
  function framePoints() {
    if (S.state === 'menu' || S.reveal) {
      const h = Math.max(1.5, showcase.userData.h || 2), r = Math.max(2.4, S.showR || 3);
      const pts = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, h]) pts.push(new THREE.Vector3(sx * r, y, sz * r * 0.8));
      return pts;
    }
    const b = tableBounds(), pts = [];
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of [0, 0.2]) pts.push(new THREE.Vector3(x, y, z));
    return pts;
  }
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (st && S.state !== 'menu' && !S.reveal) arrangeTable(false);
    const menu = S.state === 'menu';
    camPitch = menu || S.reveal ? SHOW_PITCH : PLAY_PITCH;
    const pts = framePoints();
    camTarget.set(0, menu || S.reveal ? (showcase.userData.h || 2) * 0.3 : 0, 0);
    const phoneMenu = menu && (w <= 760 || aspect <= 1);
    const top = 1 - 2 * (phoneMenu ? 150 : menu ? 70 : S.reveal ? 120 : isTouch && aspect < 1 ? 112 : 92) / h;
    const bottom = -1 + 2 * (phoneMenu ? Math.min(h * 0.52, 440) : menu ? 40 : S.reveal ? 150 : aspect < 1 ? 92 : 86) / h;
    const side = menu && !phoneMenu ? 0.9 : 0.97;
    const fits = (d) => {
      placeCam(d, camPitch);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY - minY <= top - bottom && maxX - minX <= side * 2, minY, maxY, minX, maxX };
    };
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 4; pass++) {
      let lo = 2, hi = 200;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = Math.max(hi, 6);
      const f = fits(camDist);
      // the table in the middle of the free band, left to right as well
      const shift = ((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH;
      camTarget.z += shift / Math.sin(camPitch);
      camTarget.x += (f.maxX + f.minX) / 2 * camDist * tanH * aspect;
    }
    const b = st && !menu ? tableBounds() : { x0: -8, x1: 8, z0: -6, z1: 6 };
    const r = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 6;
    sun.position.set(-10, 26, 14);
    sun.target.position.set(0, 0, 0);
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
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 1 : 0;
    if (camSnap) { viewDist = camDist; viewTarget.copy(camTarget); viewPitch = camPitch; camSnap = false; menuShift = want; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 4); viewDist += (camDist - viewDist) * k; viewTarget.lerp(camTarget, k); viewPitch += (camPitch - viewPitch) * k; }
    placeCam(viewDist, viewPitch, viewTarget);
    // the menu's box lid sits at the left of wide screens: move the diorama to the right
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
  const MAXP = 1200;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.22, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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

  // ---------- sound: cardboard clicks, chimes and a soft loop ----------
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
    const melody = [0, 2, 4, 2, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 1, 0];
    const bass = [45, 41, 43, 40];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 8 === 0) tone(mtof(bass[bar]), 1.2, 'sine', 0.07, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(bass[bar] + 19), 0.3, 'triangle', 0.022, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(69 + SCALE[melody[(s + bar * 3) % 16]]), 0.4, 'sine', 0.024, t, null, musicBus);
        step++;
        nextT += 0.24;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { noise(0.035, 0.07, 0, 2600); },
      drop() { noise(0.05, 0.08, 0, 900); },
      turn() { noise(0.04, 0.06, 0, 3200); tone(880, 0.05, 'triangle', 0.04); },
      // a piece clicks into place: a little higher each time in a run
      snap(n) { noise(0.04, 0.12, 0, 1500); tone(mtof(72 + SCALE[n % 8]), 0.16, 'triangle', 0.1, 0.02); },
      bad() { tone(190, 0.22, 'sawtooth', 0.08, 0, 120); },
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
    level: null, pic: null, look: 'forest', time: 0, limit: 0, started: false, score: 0, shake: 0, over: false, paused: false,
    wave: 0, hints: 0, reveal: false, showR: 3, streak: 0, peekT: 0,
  };

  // ---------- input: drag pieces, tap to turn them ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  const LIFT = 0.35;
  function rayAt(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }
  function tablePoint(e, y = 0) {
    rayAt(e);
    plane.constant = -y;
    return raycaster.ray.intersectPlane(plane, hitPt) ? hitPt.clone() : null;
  }
  function pickPiece(e) {
    rayAt(e);
    const meshes = st.pieces.filter((p) => !p.placed && !p.flying).map((p) => p.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length) return pieceAt(hits[0].object.userData.i);
    // a near miss on a touch screen: the closest piece within reach of the finger
    const pt = tablePoint(e, TOP);
    if (!pt) return null;
    let best = null, bd = Math.min(st.cw, st.ch) * (isTouch ? 0.75 : 0.5);
    for (const p of st.pieces) {
      if (p.placed || p.flying) continue;
      const d = Math.hypot(p.x - pt.x, p.z - pt.z);
      if (d < bd || (best && Math.abs(d - bd) < 0.01 && p.ty > best.ty)) { bd = d; best = p; }
    }
    return best;
  }
  let drag = null; // { p, ox, oz, sx, sy, moved }
  const canPlay = () => S.state === 'play' && !S.over && !S.paused && st;
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!canPlay() || drag) return;
    sfx.init();
    const p = pickPiece(e);
    if (!p) return;
    if (e.button === 2) { turnPiece(p); return; }
    const pt = tablePoint(e, LIFT);
    if (!pt) return;
    renderer.domElement.setPointerCapture(e.pointerId);
    // on a touch screen the piece rides a little above the finger, so it stays in sight
    drag = { p, ox: p.x - pt.x, oz: p.z - pt.z - (isTouch ? 0.25 : 0), sx: e.clientX, sy: e.clientY, moved: false, id: e.pointerId };
    p.lifted = true;
    p.ty = LIFT + topHeight();
    p.jit = 0;
    if (!S.started) S.started = true;
    sfx.pick();
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!canPlay()) { endDrag(false); return; }
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 7) drag.moved = true;
    if (!drag.moved) return;
    const pt = tablePoint(e, LIFT);
    if (!pt) return;
    const tb = tableBounds();
    drag.p.x = Math.max(tb.x0, Math.min(tb.x1, pt.x + drag.ox));
    drag.p.z = Math.max(tb.z0, Math.min(tb.z1, pt.z + drag.oz));
  });
  renderer.domElement.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) endDrag(true); });
  renderer.domElement.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) endDrag(false); });
  const topHeight = () => st.pieces.reduce((m, p) => (p.placed || p.lifted ? m : Math.max(m, p.ty)), 0);
  function endDrag(ok) {
    const d = drag;
    drag = null;
    if (!d) return;
    const p = d.p;
    p.lifted = false;
    if (ok && !d.moved && st.rot) { turnPiece(p); }
    else if (ok && d.moved) tryPlace(p);
    if (!p.placed) {
      p.ty = 999; // sorted last: it lands on top of whatever it was dropped on
      settle();
      sfx.drop();
    }
  }
  function turnPiece(p) {
    if (!st.rot || p.placed) return;
    p.rot = (p.rot + 1) % 4;
    p.ang -= Math.PI / 2;
    save.stats.turns++;
    bump('turns', 1);
    sfx.turn();
    if (!S.started) S.started = true;
  }
  // close enough and the right way up: the piece clicks into place
  function tryPlace(p) {
    const snapR = Math.min(st.cw, st.ch) * 0.42 + 0.05;
    const d = Math.hypot(p.x - p.home.x, p.z - p.home.z);
    if (d > snapR) return false;
    if (p.rot % 4 !== 0) {
      if (d < snapR * 0.7) { showPop(p.home, '↻', '#ffe066'); sfx.bad(); }
      return false;
    }
    place(p);
    return true;
  }
  function place(p, quiet) {
    p.placed = true;
    p.flying = false;
    p.x = p.home.x; p.z = p.home.z; p.ty = 0; p.jit = 0;
    p.ang = Math.round(p.ang / (Math.PI * 2)) * Math.PI * 2;
    st.placed++;
    S.streak++;
    save.stats.pieces++;
    bump('pieces', 1);
    if (S.mode === 'rush') S.score += 5;
    if (!quiet) {
      sfx.snap(S.streak);
      burst(new THREE.Vector3(p.home.x, 0.15, p.home.z), p.edge ? '#ffe066' : '#7ff6ff', 8, 1.2, [1, 2.5]);
    }
    renderHud();
    if (st.placed >= st.n && !S.over) { S.over = true; tween(0, () => {}, () => solved(), 0.25); }
  }

  // a short text that floats up from a point of the scene
  function showPop(pos, text, color) {
    const v = pos.clone().setY(pos.y + 0.4).project(camera);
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
  // Hint: one piece flies to its place (one next to a placed piece, or an edge piece, if there is one)
  function useHint() {
    if (!canPlay()) return;
    const loose = st.pieces.filter((p) => !p.placed && !p.lifted && !p.flying);
    if (!loose.length) return;
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    save.stats.hints++;
    S.hints++;
    const cols = st.cut.cols;
    const next = (p) => [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dr, dc]) => { const r = p.r + dr, c = p.c + dc; return r >= 0 && c >= 0 && r < st.cut.rows && c < cols && st.pieces[r * cols + c].placed; });
    const p = loose.find(next) || loose.find((q) => q.edge) || loose[0];
    p.flying = true;
    p.rot = 0;
    const a0 = p.ang, a1 = Math.round(p.ang / (Math.PI * 2)) * Math.PI * 2, x0 = p.x, z0 = p.z;
    sfx.hint();
    tween(0.5, (k) => {
      const e = ease(k);
      p.x = x0 + (p.home.x - x0) * e; p.z = z0 + (p.home.z - z0) * e; p.ty = Math.sin(k * Math.PI) * 0.8; p.ang = a0 + (a1 - a0) * e;
    }, () => { if (S.state === 'play' && p.flying) place(p); });
    if (S.mode === 'daily') showPop(p.home, '+' + DAILY_HINT + 's', '#ff7a8a');
  }
  // Sort: every loose piece the right way up, the edge pieces nearest the board
  function useSort() {
    if (!canPlay()) return;
    if (!payBooster('sort', SORT_COST)) return;
    if (!S.started) S.started = true;
    save.stats.sorts++;
    for (const p of st.pieces) if (!p.placed) { p.rot = 0; p.ang = Math.round(p.ang / (Math.PI * 2)) * Math.PI * 2; }
    const from = new Map(st.pieces.map((p) => [p, [p.x, p.z]]));
    scatterLoose(hash('sort' + st.placed), true, true);
    for (const p of st.pieces) {
      if (p.placed) continue;
      const [x0, z0] = from.get(p), x1 = p.x, z1 = p.z;
      p.x = x0; p.z = z0;
      p.flying = true;
      tween(0.45, (k) => { const e = ease(k); p.x = x0 + (x1 - x0) * e; p.z = z0 + (z1 - z0) * e; }, () => { p.flying = false; }, Math.random() * 0.15);
    }
    sfx.hint();
  }
  // Peek: the picture shows on the board for a few seconds
  function usePeek() {
    if (!canPlay()) return;
    if (S.peekT > 0) return;
    if (!payBooster('peek', PEEK_COST)) return;
    save.stats.peeks++;
    S.peekT = 5;
    sfx.hint();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('njg_not_enough')); sfx.bad(); return false; }
    saveGame();
    renderHud();
    return true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-sort').onclick = () => useSort();
  $('b-peek').onclick = () => usePeek();

  // ---------- starting runs ----------
  // Rush: small puzzles of the pictures whose chapter is loaded, a little bigger every time
  function rushPick(wave) {
    const ready = LEVELS.filter((L) => kit[L.b]);
    const L = ready[Math.floor(Math.random() * ready.length)] || LEVELS[0];
    return { L, n: Math.min(24, 10 + wave * 2) };
  }
  function dailyLevel() {
    const h = hash('daily' + dayStr());
    return LEVELS[h % LEVELS.length];
  }
  async function beginRun(mode, L) {
    let n = 0, ghost, rot;
    if (mode === 'rush') ({ L, n } = rushPick(1));
    else if (mode === 'daily') L = dailyLevel();
    $('loading').classList.remove('hidden');
    try { await loadBundle(L.b); } catch (e) { console.error(e); }
    $('loading').classList.add('hidden');
    if (mode === 'level') { n = L.pieces; ghost = L.ghost; rot = L.rot; }
    else if (mode === 'rush') { ghost = true; rot = false; }
    else { n = DAILY_PIECES; ghost = false; rot = false; }
    Object.assign(S, { state: 'play', mode, level: mode === 'level' ? L : null, pic: L, time: 0, started: false, score: 0, over: false, paused: false,
      wave: 1, hints: 0, reveal: false, streak: 0, peekT: 0 });
    S.limit = mode === 'rush' ? RUSH_TIME : 0;
    setupPuzzle(L, n, ghost, rot, mode === 'daily' ? hash('cut' + dayStr()) : hash(L.id + ':' + n));
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
  }
  function setupPuzzle(L, n, ghost, rot, cutSeed) {
    if (S.look !== L.b) setLook(L.b);
    S.look = L.b;
    showcase.clear();
    showcase.userData.h = 0;
    showcase.userData.spin = null;
    stagePicture(L.b, L.scene, sceneSeed(L));
    renderPicture();
    makePuzzle({ n, ghost, rot, cutSeed, scatterSeed: Math.random() * 1e9 >>> 0 });
    boardGroup.visible = true;
    pieceGroup.visible = true;
    boardGroup.position.y = pieceGroup.position.y = 0;
    picMat.color.setScalar(1);
    layout();
    camSnap = true;
  }
  async function nextWave() {
    S.wave++;
    const { L, n } = rushPick(S.wave);
    try { await loadBundle(L.b); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    S.pic = L;
    S.reveal = false;
    setupPuzzle(L, n, true, false, Math.random() * 1e9 >>> 0);
    S.over = false;
    renderHud();
  }
  // the picture is whole: the diorama behind it rises out of the board
  function solved() {
    if (S.state !== 'play') return;
    save.stats.solved++;
    if (st.n >= 60) { save.stats.big++; bump('big', 1); }
    sfx.reveal();
    for (let n = 0; n < 4; n++) tween(0, () => {}, () => burst(new THREE.Vector3(rand(-3, 3), 0.4, rand(-2, 2)), ['#22e6ff', '#ff4fd8', '#ffe066', '#6bff9e'][n], 26, 4, [3, 6]), n * 0.14);
    const run = st;
    if (S.mode === 'rush') {
      const bonus = 40 + 2 * st.n;
      S.score += bonus;
      S.limit += 15 + st.n;
      save.stats.pics = Math.max(save.stats.pics, S.wave);
      showCombo(T('njg_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      tween(0, () => {}, () => { if (S.state === 'play' && st === run) nextWave(); }, 1.3);
      return;
    }
    // the board shines once, then the diorama grows out of it and the camera comes down to look (on the tween clock)
    tween(0.6, (k) => { picMat.color.setScalar(1 + Math.sin(k * Math.PI) * 0.6); });
    tween(0, () => {}, () => {
      if (S.state !== 'play' || st !== run) return;
      const spin = showDiorama(S.pic, BW * 0.95, BH * 0.95);
      spin.scale.multiplyScalar(0.01);
      const full = spin.scale.x * 100;
      tween(0.9, (k) => { spin.scale.setScalar(Math.max(0.0001, full * (1.7 * k / (1 + 0.7 * k)))); }, null);
      tween(0.5, (k) => { pieceGroup.position.y = -k * 0.1; }, () => { pieceGroup.visible = false; });
      burst(new THREE.Vector3(0, 1, 0), '#ffffff', 40, 4, [3, 7]);
      S.reveal = true;
      layout();
    }, 0.9);
    tween(0, () => {}, () => { if (S.state === 'play' && st === run) finish({ win: true }); }, 4.0);
  }
  function introHint() {
    const L = S.level;
    if (S.mode === 'daily' && st.placed < 3) return T('njg_daily_rule');
    if (!L || st.placed > 2) return null;
    if (L.tutorial) return T(isTouch ? 'njg_tut1_touch' : 'njg_tut1');
    if (L.ch === 1 && L.n === 2) return T('njg_tut2');
    if (L.n > 1) return null;
    if (L.ch === 4 || L.ch === 6) return T(isTouch ? 'njg_intro' + L.ch + '_touch' : 'njg_intro' + L.ch);
    return T('njg_intro' + L.ch);
  }
  const startLevel = (L) => beginRun('level', L);

  // ---------- the end of a run ----------
  function finish(o) {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    drag = null;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0, newStars = 0;
    const lines = [];
    const secs = Math.floor(S.time);
    if (S.mode === 'level') {
      stars = starsFor(secs, L.par);
      if (stars === 3) { save.stats.three++; bump('three', 1); }
      bump('wins', 1);
      const old = save.stars[L.id] || 0;
      const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
      if (stars > old) {
        newStars = stars - old;
        save.stars[L.id] = stars;
        save.stats.starsEarned += newStars;
        bump('starsEarned', newStars);
        coins += newStars * 30;
        lines.push(T('njg_stars_new', { n: newStars, c: newStars * 30 }));
      }
      if (!save.times[L.id] || secs < save.times[L.id]) save.times[L.id] = secs;
      lines.push(stars === 3 ? '⚡ ' + T('njg_fast', { t: fmtTime(L.par) }) : T('njg_par_miss', { t: fmtTime(L.par) }));
      coins += 20 + stars * 10;
      xp += 60 + stars * 20 + Math.round(L.pieces / 2);
      CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('njg_unlocked_ch', { t: T(c.key) })); });
      sfx.win();
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 12) + 5;
      xp += Math.floor(S.score / 6) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('njg_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      const today = dayStr();
      if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
      if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('njg_daily_bonus', { c: 100 })); }
      if (!save.daily.best || dailyScore() < save.daily.best) save.daily.best = dailyScore();
      if (S.hints) lines.push(T('njg_daily_penalty', { n: S.hints, s: S.hints * DAILY_HINT }));
      coins += 30;
      xp += 80;
      sfx.win();
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('njg_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('njg_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('njg_over'); label.className = 'label'; }
    else { label.textContent = S.mode === 'daily' ? T('njg_daily_done') : T('njg_win'); label.className = 'label win'; }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : S.mode === 'daily' ? fmtTime(dailyScore()) : fmtTime(secs);
    $('r-best').textContent = isBest ? '🏆 ' + T('njg_new_best') : S.mode === 'daily' && save.daily.best ? T('njg_daily_best', { t: fmtTime(save.daily.best) })
      : S.mode === 'rush' ? T('njg_best', { n: fmt(save.best) }) : L && save.times[L.id] ? T('njg_best_time', { t: fmtTime(save.times[L.id]) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('njg_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('njg_retry') : T('njg_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    tween(0, () => {}, () => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.toggle('reveal', !!S.reveal);
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars);
    }, 0.3);
  }
  // the Daily Jigsaw's time: seconds, plus 20 for each hint
  const dailyScore = () => Math.max(1, Math.floor(S.time)) + S.hints * DAILY_HINT;
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: dailyScore(), board: 'neon-jigsaw-daily', boardName: 'Neon Jigsaw · ' + T('njg_daily_t'), lower: true, win: true });
      else NP.report({ stars, win: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('njg_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-jigsaw-daily', name: 'Neon Jigsaw · ' + T('njg_daily_t') } : { id: 'neon-jigsaw', name: 'Neon Jigsaw' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    if (!st) return;
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    $('goal').innerHTML = `🧩 <b>${st.placed}</b>/${st.n}`;
    if (S.mode === 'level') $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    else if (S.mode === 'rush') $('lvl-name').textContent = `⚡ ${T('njg_rush')} · ${T('njg_wave', { n: S.wave })}`;
    else $('lvl-name').textContent = `📅 ${T('njg_daily_t')}`;
    if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('best').textContent = T('njg_best', { n: fmt(save.best) });
    } else {
      $('clock').textContent = fmtTime(S.mode === 'daily' ? S.time + S.hints * DAILY_HINT : S.time);
      $('clock').classList.remove('low');
      $('score').textContent = S.mode === 'level' ? '★★★ ≤ ' + fmtTime(L.par) : '';
      $('best').textContent = S.mode === 'level' ? (save.times[L.id] ? T('njg_best_time', { t: fmtTime(save.times[L.id]) }) : T('njg_stars_rule'))
        : save.daily.date === dayStr() && save.daily.best ? T('njg_daily_best', { t: fmtTime(save.daily.best) }) : T('njg_daily_rule');
    }
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-sort', 'sort', SORT_COST);
    set('b-peek', 'peek', PEEK_COST);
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

  // ---------- menu: a puzzle box lid with the next picture on it, the diorama on the table ----------
  let menuRun = 0;
  async function decorateMenu() {
    const run = ++menuRun;
    const L = nextLevel();
    try { await loadBundle(L.b); } catch (e) { /* keeps the last scene */ }
    if (S.state !== 'menu' || run !== menuRun) return;
    if (S.look !== L.b) setLook(L.b);
    S.look = L.b;
    clearPuzzle();
    st = null;
    boardGroup.visible = false;
    pieceGroup.visible = false;
    pieceGroup.position.y = 0;
    boardGroup.position.y = 0;
    room.position.set(0, 0, 0);
    buildRoom(L.b, 7, 5.4);
    showDiorama(L, 5.4, 4.2);
    showcase.position.set(0, 0, 0);
    layout();
    camSnap = true;
    try {
      const url = await thumbFor(L, 480);
      if (run === menuRun) $('lid-img').src = url;
    } catch (e) { console.error(e); }
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.reveal = false;
    drag = null;
    document.body.classList.remove('playing');
    $('hud').classList.add('hidden');
    $('boosters').classList.add('hidden');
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
    $('m-level').textContent = T('njg_level_short', { n: li.level });
    $('m-xp').textContent = T('njg_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('njg_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('njg_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('njg_level_n', { id: L.id })}`;
    $('lid-pcs').textContent = T('njg_pieces_n', { n: L.pieces });
    $('lid-ch').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)}`;
    $('endless-t').textContent = T('njg_rush');
    $('daily-t').textContent = T('njg_daily');
    $('endless-s').textContent = save.best ? T('njg_best', { n: fmt(save.best) }) : T('njg_rush_s');
    $('daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('njg_daily_best', { t: fmtTime(save.daily.best) }) : T('njg_daily_s');
    $('settings-t').textContent = T('njg_settings_title');
    $('nav-levels-t').textContent = T('njg_nav_levels');
    $('nav-quests-t').textContent = T('njg_nav_quests');
    $('nav-shop-t').textContent = T('njg_nav_shop');
    $('nav-awards-t').textContent = T('njg_nav_awards');
    $('nav-board-t').textContent = T('njg_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('label-t').textContent = T('njg_label');
    $('c-quests-t').textContent = '📋 ' + T('njg_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('njg_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('njg_gift_t');
    $('c-gift-s').textContent = g.ready ? T('njg_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('njg_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('njg_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('njg_daily_best', { t: fmtTime(save.daily.best) }) : T('njg_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('label-code').textContent = `${totalStars()}★ · ${Object.keys(save.stars).length}/${LEVELS.length}`;
    $('credits').textContent = T('njg_credits');
    $('p-title').textContent = T('njg_pause');
    $('p-resume').textContent = T('njg_resume');
    $('p-restart').textContent = T('njg_restart');
    $('p-quit').textContent = T('njg_quit');
    for (const [id, key] of [['home-btn', 'njg_home'], ['hub-btn', 'njg_all_games'], ['b-hint', 'njg_boost_hint'], ['b-sort', 'njg_boost_sort'], ['b-peek', 'njg_boost_peek']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('njg_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('lid-win').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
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
  let panelRun = 0;
  function openPanel(kind, opt = {}) {
    sfx.init();
    sfx.click();
    panelState = Object.assign({ kind, tab: panelState.kind === kind ? panelState.tab : '', ch: panelState.ch }, opt);
    $('panel').classList.remove('hidden');
    renderPanel();
  }
  function closePanel() { $('panel').classList.add('hidden'); panelRun++; renderMenu(); }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    const run = ++panelRun;
    if (k === 'levels') {
      if (!panelState.ch) panelState.ch = nextLevel().ch;
      const ch = panelState.ch;
      let h = `<h2>🗺️ ${T('njg_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('njg_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('njg_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const face = s ? `<img data-th="${L.id}" alt=""><b class="on-img">${L.n}</b>` : open ? `<b>${L.n}</b>` : '🔒';
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-lv="${L.id}">${face}<i class="sz">🧩 ${L.pieces}</i><small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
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
      // the solved pictures, one after another so the menu stays smooth
      (async () => {
        for (const img of body.querySelectorAll('img[data-th]')) {
          const L = LEVELS.find((x) => x.id === img.dataset.th);
          await new Promise((r) => requestAnimationFrame(r));
          if (run !== panelRun) return;
          try { img.src = await thumbFor(L, 160); } catch (e) { /* no picture */ }
        }
      })();
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('njg_claimed') : T('njg_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('njg_quests_title')}</h2><h3>${T('njg_daily_q')} <small style="opacity:.6;font-size:12px">${T('njg_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('njg_weekly_q')} <small style="opacity:.6;font-size:12px">${T('njg_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('njg_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['styles', 'boards', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('njg_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('njg_in_use') : owned ? T('njg_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'styles') for (const s of STYLES) h += item('style', s, T('njg_style_' + s.id), `<div class="sw"><span class="pz" style="--c:${s.c};box-shadow:0 0 ${(s.glow || 0) * 24}px ${s.c}"></span></div>`);
      if (tab === 'boards') for (const b of BOARDS) h += item('board', b, T('njg_board_' + b.id), `<div class="sw" style="background:${b.mat};border:3px solid ${b.frame};${b.glow ? `box-shadow:0 0 14px ${b.frame}` : ''}"></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price, n] of [['hint', '💡', 100, 3], ['sort', '🧲', 200, 1], ['peek', '👁️', 80, 3]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}" data-n="${n}"><span class="em">${em}</span>${T('njg_boost_' + kind)} ×${n}<br><small><span class="coin"></span> ${price} · ${T('njg_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { style: STYLES, board: BOARDS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('njg_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('njg_bought'));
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
          if (save.coins < price) { toast(T('njg_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += +b.dataset.n;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('njg_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('njg_on'), b = T('njg_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('njg_settings_title')}</h2>${row('sound', T('njg_sound'), se.sound)}${row('music', T('njg_music'), se.music)}
        ${row('ghost', T('njg_ghost'), se.ghost)}${row('quality', T('njg_quality'), se.quality === 'high', T('njg_high'), T('njg_low'))}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('njg_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('njg_reset')}</button></div>`;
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
        if (!confirm(T('njg_reset_confirm'))) return;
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
    sun.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play') return;
    S.state = 'paused';
    if (drag) endDrag(false);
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
    if (S.started && !S.over && !confirm(T('njg_home_confirm'))) return;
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
      else if (e.code === 'KeyS') useSort();
      else if (e.code === 'KeyV') usePeek();
      else if ((e.code === 'KeyR' || e.code === 'Space') && drag) { e.preventDefault(); turnPiece(drag.p); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function updatePieces(dt) {
    if (!st) return;
    const k = 1 - Math.exp(-dt * 16), kr = 1 - Math.exp(-dt * 14);
    for (const p of st.pieces) {
      const m = p.mesh;
      if (drag && drag.p === p) { m.position.x += (p.x - m.position.x) * Math.min(1, k * 2); m.position.z += (p.z - m.position.z) * Math.min(1, k * 2); }
      else if (p.flying) { m.position.x = p.x; m.position.z = p.z; }
      else { m.position.x += (p.x - m.position.x) * k; m.position.z += (p.z - m.position.z) * k; }
      m.position.y += ((p.flying ? p.ty + TOP : p.ty) - m.position.y) * k;
      m.rotation.y += (p.ang + p.jit - m.rotation.y) * kr;
    }
  }
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    updateTweens(dt);
    updateParticles(dt);
    updatePieces(dt);
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) { S.over = true; finish({ win: false, reason: T('njg_time_up') }); }
      const txt = S.limit ? '⏳ ' + fmtTime(S.limit - S.time) : fmtTime(S.mode === 'daily' ? S.time + S.hints * DAILY_HINT : S.time);
      if ($('clock').textContent !== txt) $('clock').textContent = txt;
      if (S.limit) $('clock').classList.toggle('low', S.limit - S.time <= 10);
      // 3 stars slip away: the par turns red
      if (S.mode === 'level') $('score').classList.toggle('late', S.time > S.level.par);
    }
    // the guide picture: its own strength, brighter while peeking
    if (ghostMesh) {
      if (S.peekT > 0 && S.state === 'play') S.peekT -= dt;
      const want = S.peekT > 0 ? 0.7 : ghostMesh.userData.base;
      const o = ghostMesh.material.opacity + (want - ghostMesh.material.opacity) * (1 - Math.exp(-dt * 8));
      ghostMesh.material.opacity = o;
      ghostMesh.visible = o > 0.01;
      $('b-peek').classList.toggle('active', S.peekT > 0);
    }
    const spin = showcase.userData.spin;
    if (spin && showcase.children.length) spin.rotation.y += dt * (S.state === 'menu' ? 0.25 : 0.35);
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
    window.NJG_DEBUG = {
      S, save, LEVELS, bloom, hemi, sun, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, useHint, useSort, usePeek, picScene, picCam, stagePicture, renderPicture, thumbFor, snapshot,
      screenOf(v) { const p = v.clone().project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; },
      pieceScreen(i) { const p = st.pieces[i]; return this.screenOf(new THREE.Vector3(p.x, TOP, p.z)); },
      homeScreen(i) { return this.screenOf(st.pieces[i].home.clone().setY(TOP)); },
      // every piece but one into place, the last one through the normal drop
      solveAll() {
        const left = st.pieces.filter((p) => !p.placed);
        const last = left.pop();
        for (const p of left) place(p, true);
        if (last) { last.rot = 0; last.ang = 0; last.x = last.home.x + 0.03; last.z = last.home.z; S.started = true; tryPlace(last); }
        return st.placed;
      },
      placeSome(frac) { const left = st.pieces.filter((p) => !p.placed); const n = Math.floor(left.length * frac); for (let i = 0; i < n; i++) place(left[Math.floor(Math.random() * left.length)].placed ? left.find((p) => !p.placed) : left[i], true); return st.placed; },
      // a picture of every diorama for review, as data URLs
      async sheet(w = 320) { const out = []; for (const L of LEVELS) out.push(await thumbFor(L, w)); return out; },
    };
  }
})();
