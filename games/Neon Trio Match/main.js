// Neon Trio Match: tap 3 equal items from a 3D pile into a 7-slot tray. 6 themed chapters, a Rush mode and a Daily Pile.
// 3D models: Kenney Food, Survival, Furniture, Toy Car, Mini Arcade, Space, Holiday and Platformer Kits, Quaternius animals
// and spaceships, KayKit Board Game Bits and Block Bits, a Poly Haven HDRI (all CC0), packed into models/ by scripts/pack_models.py.
// A classic script that loads Three.js with import(), so it also runs from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment;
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
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    ({ RGBELoader } = mods[2]);
    ({ EffectComposer } = mods[3]);
    ({ RenderPass } = mods[4]);
    ({ UnrealBloomPass } = mods[5]);
    ({ OutputPass } = mods[6]);
    ({ RoomEnvironment } = mods[7]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NTM_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('ntm_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, parTime, limitTime } = window.NTM_LEVELS;
  const G = window.NTM_CORE; // the rules (tm.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const UNDO_COST = 60, MAGNET_COST = 120, SHUFFLE_COST = 80;

  // the items of each theme: model names in that chapter's bundle (the first ones are used first)
  const THEMES = {
    food: ['apple', 'banana', 'burger', 'pizza', 'hot-dog', 'fries', 'taco', 'sandwich', 'carrot', 'tomato', 'cheese', 'watermelon', 'strawberry', 'pineapple', 'croissant'],
    toys: ['vehicle-racer', 'bear', 'D20_red', 'train-locomotive', 'meeple_yellow', 'vehicle-monster-truck', 'nutcracker', 'D6_A_blue', 'pawn_A_green',
      'hourglass', 'sled', 'character-oobi', 'vehicle-suv', 'vehicle-truck', 'vehicle-vintage-racer'],
    tools: ['tool-axe', 'tool-hammer', 'bucket', 'frying-pan', 'tool-shovel', 'lantern', 'whisk', 'chest', 'tool-pickaxe', 'rollingPin', 'key',
      'barrel', 'tool-hoe', 'cooking-spatula', 'pepper-mill'],
    space: ['astronautA', 'alien', 'rover', 'satelliteDish', 'craft_speederA', 'meteor_detailed', 'Bob', 'rock_crystals', 'craft_cargoA', 'machine_generator',
      'Spitfire', 'craft_miner', 'astronautB', 'craft_racer', 'craft_speederD'],
    animals: ['Horse', 'Cow', 'Fox', 'ShibaInu', 'Alpaca', 'Bull', 'Wolf', 'Deer', 'Donkey', 'fish-large', 'Husky', 'Stag'],
    sweets: ['cake-birthday', 'cupcake', 'donut-sprinkles', 'ice-cream-cne', 'lollypop', 'candy-cane-red', 'popsicle', 'cookie-chocolate', 'gingerbread-man',
      'muffin', 'sundae', 'donut-chocolate', 'waffle', 'candy-bar', 'pudding'],
  };
  const THEME_IDS = Object.keys(THEMES);
  // tile colours (the shop sells them)
  const SKINS = [
    { id: 'cream', price: 0, col: '#f4ead6', edge: '#c9b48a' },
    { id: 'mint', price: 400, col: '#c8f5e0', edge: '#5fc79c' },
    { id: 'sky', price: 600, col: '#cfe6ff', edge: '#5e8fd6' },
    { id: 'rose', price: 800, col: '#ffd3e6', edge: '#e070a2' },
    { id: 'night', price: 1200, col: '#3a3f63', edge: '#1c1f38' },
    { id: 'glass', price: 2000, col: '#d8f6ff', edge: '#7fd8ff', glass: true },
    { id: 'gold', price: 3500, col: '#ffe08a', edge: '#c99a1f', metal: true },
  ];
  const TRAYS = [
    { id: 'navy', price: 0, col: '#24305e', slot: '#3a4a8a' },
    { id: 'wood', price: 300, col: '#7a4a26', slot: '#a46a3a' },
    { id: 'white', price: 500, col: '#d9dde8', slot: '#f4f6fb' },
    { id: 'pink', price: 700, col: '#a8336f', slot: '#d0569a' },
    { id: 'neon', price: 1000, col: '#120a2a', slot: '#2a1a5a', glow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonTrioMatchSave';
  const STAT_KEYS = ['trios', 'picks', 'bombs', 'cages', 'magnets', 'fast', 'levels', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'waves'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, times: {}, skin: 'cream', tray: 'navy',
      owned: { skin: ['cream'], tray: ['navy'] }, boosters: { undo: 3, magnet: 2, shuffle: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true },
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
    { id: 'trios', stat: 'trios', n: [15, 40, 80], key: 'ntm_q_trios' },
    { id: 'picks', stat: 'picks', n: [60, 150, 300], key: 'ntm_q_picks' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'ntm_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'ntm_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [500, 1500, 3000], key: 'ntm_q_rush', max: true },
    { id: 'fast', stat: 'fast', n: [1, 2, 4], key: 'ntm_q_fast' },
    { id: 'combo', stat: 'combo', n: [3, 4, 6], key: 'ntm_q_combo', max: true },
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
  // record progress for every quest that counts this stat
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
    for (const e of done) toast('✅ ' + T('ntm_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.trios >= 1, 20], ['trios500', (s) => s.trios >= 500, 100], ['trios5000', (s) => s.trios >= 5000, 400],
    ['bombs25', (s) => s.bombs >= 25, 150], ['cages50', (s) => s.cages >= 50, 150], ['fast25', (s) => s.fast >= 25, 200], ['magnet10', (s) => s.magnets >= 10, 80],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars150', () => totalStars() >= 150, 200], ['stars450', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r10000', (s) => s.bestRush >= 10000, 500], ['waves10', (s) => s.waves >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('ntm_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('ntm_ach_chapter_d') : T('ntm_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('ntm_ach_done', { t: achName(a), c: a[2] }));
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
  scene.background = new THREE.Color('#1a1238');
  scene.fog = new THREE.Fog('#1a1238', 60, 140);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 300);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.45, 0.97); // only emissive things glow
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 70 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 30, 40, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 30, 40, 1.6);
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

  // ---------- 3D models: one bundle per chapter, loaded when first needed ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NTM_KIT) return resolve(window.NTM_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NTM_KIT ? resolve(window.NTM_KIT) : reject(new Error('kit-data')));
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
  const ENV_I = 0.5;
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
    await Promise.all([loadBundle('common'), loadBundle('food')]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }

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
  // a block as one geometry, w x h x d, centred on its middle
  function blockGeometry(src, w, h, d = w) {
    const parts = bakeGeometry(src);
    const g = parts[0].g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    const fit = (want, have) => (have > 1e-4 ? want / have : 1);
    g.scale(fit(w, b.max.x - b.min.x), fit(h, b.max.y - b.min.y), fit(d, b.max.z - b.min.z));
    g.computeVertexNormals();
    return { g, m: parts[0].m };
  }
  // the block pack's colour texture as grey shades, so a tint keeps its soft edges
  const greyMap = (() => {
    const src = kit.common.colored_block_blue.getObjectByProperty('isMesh', true).material.map;
    const img = src && src.image;
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.min(255, 60 + Math.max(d.data[i], d.data[i + 1], d.data[i + 2]) * 0.9);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    g.putImageData(d, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = src.flipY;
    tex.wrapS = src.wrapS; tex.wrapT = src.wrapT;
    return tex;
  })();

  // ---------- sizes ----------
  const TS = 1.0; // a tile is 1 x 1
  const SLAB_H = 0.2;
  const LAYER = 1.0; // one layer higher: an item on a covered tile stays under the tile above it
  const ITEM_W = 0.9, ITEM_H = 0.8; // an item lies on its tile, turned up towards the camera
  const LIE = THREE.MathUtils.degToRad(-62);
  const slabGeo = blockGeometry(kit.common.colored_block_blue, TS * 0.96, SLAB_H, TS * 0.96).g;

  // tile materials: lit (free) and dark (covered)
  const skinMats = new Map();
  function skinMat(dark, caged) {
    const sk = SKINS.find((s) => s.id === save.skin) || SKINS[0];
    const key = sk.id + (dark ? 'd' : '') + (caged ? 'c' : '');
    if (skinMats.has(key)) return skinMats.get(key);
    const col = new THREE.Color(sk.col);
    if (caged) col.lerp(new THREE.Color('#5a7cff'), 0.6);
    if (dark) col.multiplyScalar(0.45);
    let m;
    if (sk.glass) m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.08, transmission: dark ? 0 : 0.45, thickness: 0.4, clearcoat: 1 });
    else if (sk.metal) m = new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.8, roughness: 0.3, clearcoat: 0.6 });
    else m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, map: greyMap });
    m.envMapIntensity = ENV_I;
    skinMats.set(key, m);
    return m;
  }

  // an item, ready to lie on a tile: geometry baked once per model, materials cloned per copy so it can dim
  const itemProtos = new Map();
  function itemProto(theme, k) {
    const name = THEMES[theme][k % THEMES[theme].length];
    const key = theme + '|' + name;
    if (itemProtos.has(key)) return itemProtos.get(key);
    const src = (kit[theme] && kit[theme][name]) || kit.common.star;
    const parts = src ? baked(src) : [];
    // turn it (a three-quarter view, then lying back towards the camera) and fit it on a tile
    const holder = new THREE.Group(), pivot = new THREE.Group(), inner = new THREE.Group();
    for (const p of parts) inner.add(new THREE.Mesh(p.g, p.m));
    const b0 = new THREE.Box3().setFromObject(inner);
    const c0 = b0.getCenter(new THREE.Vector3());
    inner.position.set(-c0.x, -c0.y, -c0.z);
    const yawG = new THREE.Group();
    yawG.rotation.y = theme === 'animals' ? 0.9 : -0.45;
    yawG.add(inner);
    pivot.rotation.x = LIE;
    pivot.add(yawG);
    holder.add(pivot);
    holder.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(holder);
    const s = Math.min(ITEM_W / (b.max.x - b.min.x), ITEM_W / (b.max.z - b.min.z), ITEM_H / (b.max.y - b.min.y));
    const c = b.getCenter(new THREE.Vector3());
    const proto = { parts, inner: inner.position.clone(), yaw: yawG.rotation.y, scale: s, offset: new THREE.Vector3(-c.x * s, -b.min.y * s, -c.z * s) };
    itemProtos.set(key, proto);
    return proto;
  }
  function makeItem(theme, k) {
    const P = itemProto(theme, k);
    const root = new THREE.Group(), pivot = new THREE.Group(), yawG = new THREE.Group(), inner = new THREE.Group();
    const mats = [];
    for (const p of P.parts) {
      const m = p.m.clone();
      m.userData.base = m.color.clone();
      mats.push(m);
      const mesh = new THREE.Mesh(p.g, m);
      mesh.castShadow = true;
      inner.add(mesh);
    }
    inner.position.copy(P.inner);
    yawG.rotation.y = P.yaw;
    yawG.add(inner);
    pivot.rotation.x = LIE;
    pivot.add(yawG);
    const scaled = new THREE.Group();
    scaled.scale.setScalar(P.scale);
    scaled.add(pivot);
    scaled.position.copy(P.offset);
    root.add(scaled);
    root.userData.mats = mats;
    root.userData.dim = 1;
    return root;
  }
  function dimItem(o, k) {
    if (o.userData.dim === k) return;
    o.userData.dim = k;
    for (const m of o.userData.mats) m.color.copy(m.userData.base).multiplyScalar(k);
  }

  // numbers over cages and bombs
  const labelTex = new Map();
  function numberSprite(text, color) {
    const key = text + color;
    let tex = labelTex.get(key);
    if (!tex) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2);
      g.fillStyle = color; g.fill();
      g.lineWidth = 8; g.strokeStyle = 'rgba(10,6,30,.85)'; g.stroke();
      g.font = `900 ${text.length > 1 ? 60 : 72}px "Segoe UI", system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.lineWidth = 8; g.strokeStyle = 'rgba(10,6,30,.9)';
      g.strokeText(text, 64, 70); g.fillText(text, 64, 70);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      labelTex.set(key, tex);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
    sp.scale.setScalar(0.46);
    sp.renderOrder = 10;
    return sp;
  }
  function setSprite(sp, text, color) {
    const key = text + color;
    if (sp.userData.key === key) return;
    sp.userData.key = key;
    const tmp = numberSprite(text, color);
    sp.material.map = tmp.material.map;
    sp.material.needsUpdate = true;
  }

  // ---------- the scene of each chapter ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group(); // the chapter's scene around the table
  world.add(room);
  const LOOKS = {
    kitchen: { bg: '#2a2140', hemiSky: '#fff3e6', hemiGround: '#6a4a3a', hemi: 0.55, sun: '#fff1dc', sunI: 1.8, a: '#ff6ad5', b: '#43e8ff', acc: 20, exp: 0.85,
      floor: ['floorFull', 3.2], table: '#5a3a6a', room: 0.55 },
    toyroom: { bg: '#2c1d48', hemiSky: '#ffe6f6', hemiGround: '#4a3a6a', hemi: 0.65, sun: '#fff0f6', sunI: 1.9, a: '#ff6ad5', b: '#6affd5', acc: 16, exp: 0.95,
      floor: ['floorFull', 3.2], table: '#3a4aa0', room: 0.6 },
    camp: { bg: '#1d2a40', hemiSky: '#e8f6ff', hemiGround: '#3a5a2a', hemi: 0.75, sun: '#fff4d6', sunI: 2.3, a: '#ffcf6a', b: '#6ad5ff', acc: 10, exp: 0.95,
      ground: '#4f8a34', table: '#7a5230', fog: '#9fc4e8' },
    space: { bg: '#070a1e', hemiSky: '#9aa8ff', hemiGround: '#1a1030', hemi: 0.45, sun: '#d8dcff', sunI: 1.8, a: '#4f6dff', b: '#22e6ff', acc: 40, exp: 0.95,
      ground: '#a8583a', table: '#3a4070', stars: true },
    farm: { bg: '#25364a', hemiSky: '#f0fbff', hemiGround: '#4a6a2a', hemi: 0.8, sun: '#fff0cc', sunI: 2.3, a: '#ffd06a', b: '#9aff6a', acc: 8, exp: 0.95,
      ground: '#5a9a3a', table: '#8a5a32', fog: '#a8d0f0' },
    winter: { bg: '#1a2244', hemiSky: '#e6f0ff', hemiGround: '#5a6a90', hemi: 0.55, sun: '#eef4ff', sunI: 1.6, a: '#ff6a8a', b: '#6ad5ff', acc: 22, exp: 0.82,
      ground: '#aab8d4', table: '#a8446a', room: 0.62 },
  };
  // props around the table: [model, x, z, rotY, height]; the table is about 8 x 8 around the middle
  const PROPS = {
    kitchen: [['kitchenFridgeLarge', -13, -12, 0, 9], ['kitchenCabinet', -8.6, -12, 0, 4.4], ['kitchenStove', -4.3, -12, 0, 4.4], ['kitchenSink', 0, -12, 0, 4.4],
      ['kitchenCabinet', 4.3, -12, 0, 4.4], ['kitchenCabinet', 8.6, -12, 0, 4.4], ['kitchenCabinetUpper', -6.5, -12.6, 0, 3], ['kitchenCabinetUpper', 6.5, -12.6, 0, 3],
      ['kitchenCoffeeMachine', 8.6, -12, 0, 1.6, 4.4], ['toaster', -8.6, -12, 0, 1.1, 4.4], ['kitchenBlender', 4.3, -12, 0, 1.7, 4.4],
      ['pottedPlant', 13, -11, 0, 5], ['chair', -11, 3, 1.2, 4.5], ['chair', 11, 3, -1.2, 4.5], ['kitchenBar', -12, 10, Math.PI / 2, 4.4], ['kitchenBar', 12, 10, -Math.PI / 2, 4.4],
      ['wallWindow', -6, -15, 0, 14], ['wall', 6, -15, 0, 14], ['wallWindow', 18, -15, 0, 14], ['wall', -18, -15, 0, 14]],
    toyroom: [['rugRound', 0, 0, 0, 0.1, 0, 26], ['bedSingle', -14, -9, Math.PI / 2, 4], ['bookcaseOpen', 0, -15, 0, 10], ['books', 4, -14.5, 0, 1.2],
      ['lampRoundFloor', 12, -12, 0, 9], ['tableCoffee', 13, 4, 0.3, 2.4], ['cardboardBoxOpen', -12, 6, 0.4, 3.2], ['claw-machine', 14, -5, -0.6, 10],
      ['bear', 10.5, -9, -0.6, 4], ['pillowBlue', -13.5, -12.5, 0.2, 1.5], ['wall', -10, -16.5, 0, 16], ['wallWindow', 10, -16.5, 0, 16],
      ['track-road-wide-curve', -8, 9, 0, 0.6, 0, 6], ['track-road-wide-straight', -2, 10.5, Math.PI / 2, 0.6, 0, 6], ['track-road-wide-straight', 4, 10.5, Math.PI / 2, 0.6, 0, 6],
      ['vehicle-racer', -2, 10.5, Math.PI / 2, 1.3], ['vehicle-monster-truck', 9, 8, -0.8, 2.6], ['train-locomotive', -9.5, -4, 0.3, 2.4], ['train-wagon', -9.5, -0.8, 0.3, 2.2],
      ['D20_red', 7, 6.6, 0.5, 1.2], ['meeple_yellow', -6.4, 6.6, 0, 1.6]],
    camp: [['tree-tall', -14, -12, 0, 12], ['tree', -8, -15, 1, 10], ['tree-autumn', 9, -15, 2, 10], ['tree-tall', 15, -10, 0.5, 12], ['tree', 16, 2, 1.5, 9],
      ['tree-autumn', -16, 2, 0.3, 9], ['tent', -12, -4, 0.7, 5], ['campfire-pit', -8, 7, 0, 1.4], ['workbench', 11, -5, -0.4, 3], ['workbench-anvil', 12, 2, -0.6, 2.4],
      ['workbench-grind', 8, -10, 0.2, 2.6], ['fence', -4, -13, 0, 2.2], ['fence', 0, -13, 0, 2.2], ['fence', 4, -13, 0, 2.2], ['rock-a', 6, 9, 0.3, 1.6],
      ['rock-b', -12, 10, 1, 2], ['resource-wood', -5, -10, 0.4, 1.3], ['resource-planks', 5, -10, -0.3, 1.2], ['box-large', 13, 7, 0.3, 2.4],
      ['signpost', -13, 5, 0.6, 3.4], ['tree-log', 9, 10, 1.2, 1.2], ['patch-grass-large', -6, -7, 0, 0.6, 0, 5], ['patch-grass-large', 7, -7, 1, 0.6, 0, 5]],
    space: [['hangar_largeA', -13, -13, 0.4, 7], ['hangar_roundGlass', 12, -13, -0.3, 6], ['rocket_baseA', 15, -3, 0, 2.2], ['rocket_fuelA', 15, -3, 0, 2.8, 2.2],
      ['rocket_sidesA', 15, -3, 0, 2.4, 5.0], ['rocket_topA', 15, -3, 0, 2.6, 7.4], ['satelliteDish_large', -14, 2, 0.8, 6], ['craterLarge', -9, 10, 0, 0.8, 0, 7],
      ['crater', 10, 9, 0, 0.6, 0, 4], ['rock_largeA', -15, 9, 0.5, 3], ['rock_largeB', 6, -15, 1, 3.6], ['rocks_smallA', 8, 4, 0, 1], ['machine_wireless', -9, -6, 0.3, 3],
      ['structure_detailed', 0, -16, 0, 6], ['rock_crystalsLargeA', -4, -14, 0.4, 4], ['rock_crystalsLargeA', 12, 5, 1.4, 3.4]],
    farm: [['tree', -14, -12, 0, 11], ['tree-autumn', 14, -12, 1, 10], ['tree-tall', -16, 0, 0.4, 12], ['tree', 16, -1, 2, 10],
      ['fence', -6, -12, 0, 2.2], ['fence', -2, -12, 0, 2.2], ['fence-doorway', 2, -12, 0, 2.2], ['fence', 6, -12, 0, 2.2],
      ['Horse', -11, -6, 0.9, 3.6], ['Cow', 11, -7, -0.7, 3.2], ['Alpaca', 12, 3, -1.3, 3.2], ['ShibaInu', -10, 6, 0.6, 1.6], ['Donkey', -12, -1, 1.2, 3],
      ['barrel', 8, 9, 0, 1.8], ['bucket', 6.6, 9.4, 0, 0.9], ['resource-wood', -8, 10, 0.5, 1.4], ['rock-flat-grass', 10, 6.4, 0, 0.6, 0, 3],
      ['flowers', -6, -9, 0, 1.2], ['flowers-tall', 6, -9, 0, 1.6], ['hedge', -14, 8, 0.3, 2.4], ['mushrooms', 4, 10, 0, 1]],
    winter: [['tree-decorated-snow', -13, -11, 0, 11], ['tree-snow-a', 13, -12, 0.5, 10], ['tree-snow-b', -16, 1, 1, 9], ['tree-snow-a', 16, 0, 2, 9],
      ['cabin-wall', -6, -16, 0, 9], ['cabin-window-large', 0, -16, 0, 9], ['cabin-wall-wreath', 6, -16, 0, 9], ['snowman-hat', 11, 5, -0.6, 4.5],
      ['present-a-cube', -9, 6, 0.3, 1.8], ['present-b-round', -7, 8.2, 0, 1.4], ['present-a-rectangle', 8, 8, -0.4, 1.6], ['lantern', -11, -4, 0, 2.6],
      ['sled-long', 12, -5, -0.5, 1.6], ['candy-cane-green', -6.6, -3.5, 0, 3.5], ['candy-cane-red', 6.6, -3.5, 0.3, 3.5], ['gingerbread-woman', -11, 2, 0.6, 2.2],
      ['rocks-medium', 14, 9, 0, 1.4], ['lights-colored', 0, -15, 0, 1.8, 7.6, 12]],
  };
  const FLOOR_Y = -3; // the floor, well under the table
  const tableGroup = new THREE.Group(); // the table top under the pile
  world.add(tableGroup);
  let starField = null;
  function buildRoom(lookName) {
    room.clear();
    const L = LOOKS[lookName];
    const K = kit[CHAPTERS.find((c) => c.look === lookName).theme] || {};
    // the ground: a plain colour, or the chapter's floor tile many times
    if (L.ground) {
      const g = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: L.ground, roughness: 0.95 }));
      g.rotation.x = -Math.PI / 2;
      g.position.y = FLOOR_Y;
      g.receiveShadow = true;
      room.add(g);
    }
    const fsrc = L.floor && K[L.floor[0]];
    if (fsrc) {
      const parts = baked(fsrc);
      const box = new THREE.Box3();
      for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
      const sx = L.floor[1] / (box.max.x - box.min.x), sz = L.floor[1] / (box.max.z - box.min.z);
      const n = 12, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(sx, sx, sz);
      for (const p of parts) {
        const inst = new THREE.InstancedMesh(p.g, p.m, n * n);
        let k = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          m4.compose(new THREE.Vector3((i - n / 2 + 0.5) * L.floor[1] - (box.min.x + box.max.x) / 2 * sx, FLOOR_Y - box.max.y * sx, (j - n / 2 + 0.5) * L.floor[1] - (box.min.z + box.max.z) / 2 * sz), q, sc);
          inst.setMatrixAt(k++, m4);
        }
        inst.receiveShadow = true;
        room.add(inst);
      }
    }
    for (const pr of PROPS[lookName] || []) {
      const [name, x, z, rot, h, y = 0, w] = pr;
      if (!K[name]) continue;
      const o = w ? modelCopy(K[name], w) : modelCopy(K[name], h, { byHeight: true });
      o.position.set(x, FLOOR_Y + y, z);
      o.rotation.y = rot;
      room.add(o);
    }
    // the table under the pile
    if (starField) { scene.remove(starField); starField = null; }
    if (L.stars) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 500; i++) { const a = Math.random() * Math.PI * 2, e = rand(0.05, 1.2), r = 120; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.kitchen;
    S.look = name;
    scene.background.set(L.fog || L.bg);
    scene.fog.color.set(L.fog || L.bg);
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemi;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    accentA.intensity = accentB.intensity = L.acc;
    renderer.toneMappingExposure = L.exp;
    buildRoom(name);
    // the room is dimmed a little so the pile stands out
    room.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
        m.color.copy(m.userData.baseColor).multiplyScalar(L.room || 0.7);
      }
    });
  }

  // ---------- the pile and the tray ----------
  const pile = new THREE.Group(); // the tiles
  world.add(pile);
  const trayGroup = new THREE.Group();
  world.add(trayGroup);
  const flying = new THREE.Group(); // items on their way, in the tray or on the shelf
  world.add(flying);
  let tileObjs = []; // tile id -> { root, slab, item, lock, lockLabel, bomb, bombLabel, box }
  let center = { x: 0, z: 0 }, boardW = 6, boardD = 6, boardTop = 1;
  const tileWorld = (t) => new THREE.Vector3((t.x + 1 - center.x) * TS / 2, t.l * LAYER + SLAB_H / 2, (t.z + 1 - center.z) * TS / 2);
  let TRAY_Z = 5;
  let shelfRoom = false; // the rescue shelf needs room between the pile and the tray: made only once it is used
  const trayZ = () => boardD / 2 + (shelfRoom ? 2.35 : 1.25);
  const SLOT = 1.06;
  const ITEM_DZ = 0.28; // items stand up towards the camera: set them a little forward so they look centred in a slot
  const slotPos = (i) => new THREE.Vector3((i - 3) * SLOT, SLAB_H * 0.5 + 0.12, TRAY_Z + ITEM_DZ);
  const shelfPos = (i) => new THREE.Vector3((i - 1) * SLOT, SLAB_H * 0.5 + 0.12, TRAY_Z - 1.3 + ITEM_DZ);
  let shelfObj = null;

  function buildTray() {
    trayGroup.clear();
    const tr = TRAYS.find((x) => x.id === save.tray) || TRAYS[0];
    const baseM = new THREE.MeshPhysicalMaterial({ color: tr.col, roughness: 0.4, clearcoat: 0.6, map: greyMap, envMapIntensity: ENV_I });
    const slotM = new THREE.MeshPhysicalMaterial({ color: tr.slot, roughness: 0.5, map: greyMap, envMapIntensity: ENV_I });
    if (tr.glow) { slotM.emissive = new THREE.Color('#5a2aff'); slotM.emissiveIntensity = 0.35; }
    const base = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, SLOT * 7 + 0.4, 0.3, 1.4).g, baseM);
    base.position.set(0, -0.1, TRAY_Z);
    base.receiveShadow = base.castShadow = true;
    trayGroup.add(base);
    const sg = blockGeometry(kit.common.colored_block_blue, SLOT * 0.9, 0.08, 1.1).g;
    for (let i = 0; i < G.TRAY; i++) {
      const s = new THREE.Mesh(sg, slotM);
      s.position.set((i - 3) * SLOT, 0.08, TRAY_Z);
      s.receiveShadow = true;
      trayGroup.add(s);
    }
    // the shelf for the rescue: only shown once it is used
    shelfObj = new THREE.Group();
    const sb = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, SLOT * 3 + 0.3, 0.22, 1.1).g, baseM);
    sb.position.set(0, -0.05, TRAY_Z - 1.3);
    shelfObj.add(sb);
    shelfObj.visible = false;
    trayGroup.add(shelfObj);
  }

  function buildTable() {
    tableGroup.clear();
    const L = LOOKS[S.look] || LOOKS.kitchen;
    const m = new THREE.MeshPhysicalMaterial({ color: L.table, roughness: 0.55, clearcoat: 0.3, map: greyMap, envMapIntensity: ENV_I });
    const w = Math.max(boardW + 1.6, SLOT * 7 + 1.6), d = (TRAY_Z + 1.4) - (-boardD / 2 - 0.9);
    const top = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, 0.4, d).g, m);
    top.position.set(0, -0.32, (TRAY_Z + 1.4 + (-boardD / 2 - 0.9)) / 2);
    top.receiveShadow = true;
    tableGroup.add(top);
    const legM = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.table).multiplyScalar(0.6), roughness: 0.7 });
    const legH = -0.5 - FLOOR_Y;
    const legG = blockGeometry(kit.common.colored_block_blue, 0.5, legH, 0.5).g;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legG, legM);
      leg.position.set(sx * (w / 2 - 0.5), FLOOR_Y + legH / 2, top.position.z + sz * (d / 2 - 0.5));
      tableGroup.add(leg);
    }
  }

  // a tile's 3D object: the slab, its item, a lock or a bomb, a box over it while it is hidden
  function makeTile(t) {
    const root = new THREE.Group();
    root.userData.tid = t.id;
    const slab = new THREE.Mesh(slabGeo, skinMat(false));
    slab.castShadow = slab.receiveShadow = true;
    root.add(slab);
    const item = makeItem(S.theme, t.t);
    item.position.y = SLAB_H / 2;
    root.add(item);
    const o = { root, slab, item };
    if (t.cage) {
      o.lock = modelCopy(kit.common.lock, 0.55, { byHeight: true });
      o.lock.position.set(0.26, SLAB_H / 2, 0.26);
      root.add(o.lock);
      o.lockLabel = numberSprite(String(t.cage), '#5a7cff');
      o.lockLabel.position.set(0.26, SLAB_H / 2 + 0.8, 0.26);
      root.add(o.lockLabel);
    }
    if (t.fuse) {
      o.bomb = modelCopy(kit.common.bomb, 0.5, { byHeight: true });
      o.bomb.position.set(-0.3, SLAB_H / 2, 0.26);
      root.add(o.bomb);
      o.bombLabel = numberSprite(String(t.fuse), '#ff4a5a');
      o.bombLabel.position.set(-0.3, SLAB_H / 2 + 0.75, 0.26);
      root.add(o.bombLabel);
    }
    if (S.hidden) {
      o.box = modelCopy(kit.common.box, 0.9);
      o.box.traverse((m) => { if (m.material) m.material = m.material.clone(); });
      o.box.scale.y = 0.5 / Math.max(0.01, o.box.userData.size.y);
      o.box.position.y = SLAB_H / 2;
      root.add(o.box);
      item.visible = false;
    }
    root.position.copy(tileWorld(t));
    return o;
  }
  function buildPile() {
    pile.clear();
    flying.clear();
    const ts = st.tiles;
    const xs = ts.map((t) => t.x), zs = ts.map((t) => t.z);
    center = { x: (Math.min(...xs) + Math.max(...xs) + 2) / 2, z: (Math.min(...zs) + Math.max(...zs) + 2) / 2 };
    boardW = (Math.max(...xs) - Math.min(...xs) + 2) * TS / 2;
    boardD = (Math.max(...zs) - Math.min(...zs) + 2) * TS / 2;
    boardTop = (Math.max(...ts.map((t) => t.l)) + 1) * LAYER;
    shelfRoom = false;
    TRAY_Z = trayZ();
    camSnap = true;
    tileObjs = ts.map((t) => { const o = makeTile(t); pile.add(o.root); return o; });
    buildTray();
    buildTable();
    refreshTiles(true);
  }
  // dim covered tiles, show the cage and bomb numbers, open boxes over tiles that became free
  function refreshTiles(snap) {
    const bombLeft = new Map(G.bombs(st).map((b) => [b.id, b.left]));
    for (const t of st.tiles) {
      const o = tileObjs[t.id];
      if (!o || t.gone) continue;
      const free = G.isFree(st, t);
      o.slab.material = skinMat(!free, t.cage > 0);
      dimItem(o.item, free ? (t.cage ? 0.55 : 1) : 0.42);
      if (o.lock) {
        if (t.cage > 0) setSprite(o.lockLabel, String(t.cage), '#5a7cff');
        else if (o.lock.visible) {
          o.lock.visible = false; o.lockLabel.visible = false;
          if (!snap) { burst(o.root.position.clone().setY(o.root.position.y + 0.3), '#7a9cff', 14, 3); sfx.unlock(); save.stats.cages++; }
        }
      }
      if (o.bomb) {
        const left = bombLeft.get(t.id);
        setSprite(o.bombLabel, String(Math.max(0, left)), left <= 5 ? '#ff2a3a' : '#ff7a3a');
      }
      if (o.box && free && !t.revealed) {
        t.revealed = true;
        o.item.visible = true;
        const box = o.box;
        if (snap) box.visible = false;
        else tween(0.3, (k) => { box.scale.x = box.scale.z = 1 + k * 0.4; box.position.y = SLAB_H / 2 + k * 0.8; box.traverse((m) => { if (m.material) { m.material.transparent = true; m.material.opacity = 1 - k; } }); }, () => { box.visible = false; });
      }
    }
    // bombs already picked: the number follows the item in the tray
    for (const it of flying.children) {
      const t = st.tiles[it.userData.tid];
      if (it.userData.bombLabel && t) {
        const left = bombLeft.get(t.id);
        if (left == null) { it.userData.bombLabel.visible = false; continue; }
        setSprite(it.userData.bombLabel, String(Math.max(0, left)), left <= 5 ? '#ff2a3a' : '#ff7a3a');
      }
    }
  }

  // ---------- layout: the pile and the tray framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 20, camSnap = true;
  const viewTarget = new THREE.Vector3();
  let viewDist = 20;
  const PITCH = THREE.MathUtils.degToRad(56);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    // fit the pile and the tray between the HUD (top) and the boosters (bottom)
    // the real tiles (each with its item standing on it), not a box round the whole pile: a pile that is high in the middle stays big
    const pts = [];
    for (const t of st.tiles) {
      const c = tileWorld(t);
      for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
        pts.push(new THREE.Vector3(c.x + dx * TS, c.y + SLAB_H / 2 + ITEM_H * 0.75, c.z + dz * TS), new THREE.Vector3(c.x + dx * TS, c.y - SLAB_H / 2, c.z + dz * TS));
      }
    }
    const hw = SLOT * 3.5 + 0.2;
    for (const x of [-hw, hw]) {
      pts.push(new THREE.Vector3(x, 0.4, TRAY_Z + 0.7), new THREE.Vector3(x, 0, TRAY_Z + 0.7));
      if (!st.tiles.length) pts.push(new THREE.Vector3(x, boardTop, -boardD / 2), new THREE.Vector3(x, 0, -boardD / 2));
    }
    camTarget.set(0, 0.3, (TRAY_Z - boardD / 2) / 2);
    const top = 1 - 2 * (isTouch && aspect < 1 ? 118 : 96) / h, bottom = -1 + 2 * (aspect < 1 ? 96 : 84) / h;
    const fits = (d) => {
      placeCam(d, 0);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY <= top && minY >= bottom && maxX <= 0.96 && minX >= -0.96, minY, maxY };
    };
    // the closest camera that shows everything, then the picture centred in the free band (twice, as centring changes the fit)
    const up = new THREE.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH));
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 3; pass++) {
      let lo = 4, hi = 80;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = hi;
      const f = fits(camDist);
      camTarget.addScaledVector(up, -((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH);
    }
    sun.position.set(-8, 24, 14);
    sun.target.position.set(0, 0, 1);
    accentA.position.set(-9, 6, 6);
    accentB.position.set(9, 6, -6);
  }
  function placeCam(d, yaw, tg = camTarget) {
    camera.position.set(tg.x + Math.sin(yaw) * Math.cos(PITCH) * d, tg.y + Math.sin(PITCH) * d, tg.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.12) * 0.4 : 0;
    const d = camDist * (menu ? 1.35 : 1);
    // glide to a new framing (the shelf making room), jump on a new pile
    if (camSnap) { viewDist = d; viewTarget.copy(camTarget); camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5); viewDist += (d - viewDist) * k; viewTarget.lerp(camTarget, k); }
    placeCam(viewDist, yaw, viewTarget);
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
  const pMat = new THREE.PointsMaterial({ size: 0.32, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 4) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(2.5, 6), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.85), t: 0,
        r: Math.min(1, c.r * 1.6), g: Math.min(1, c.g * 1.6), b: Math.min(1, c.b * 1.6) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 14 * dt;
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
  const easeOutBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

  // ---------- sound: small synth effects and a soft loop ----------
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
    const prog = [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 67]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8;
        const t = nextT - ctx.currentTime;
        if (s === 0) for (const m of ch) tone(mtof(m - 12), 2.0, 'triangle', 0.03, t, null, musicBus);
        if (s % 2 === 1) tone(mtof(ch[(s + bar) % 4] + 12), 0.35, 'sine', 0.05, t, null, musicBus);
        if (s === 0 || s === 4) tone(mtof(ch[0] - 24), 0.6, 'sine', 0.08, t, null, musicBus);
        step++;
        nextT += 0.26;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      pick(n) { tone(mtof(72 + n * 2), 0.09, 'triangle', 0.15); tone(mtof(79 + n * 2), 0.06, 'sine', 0.06, 0.03); },
      bad() { tone(160, 0.15, 'sawtooth', 0.1, 0, 120); },
      clear(combo) {
        const base = 64 + Math.min(combo, 8) * 2;
        [0, 4, 7, 12].forEach((s, i) => tone(mtof(base + s), 0.22, 'triangle', 0.16, i * 0.05));
        tone(1400, 0.3, 'sine', 0.05, 0, 2600);
      },
      unlock() { tone(700, 0.08, 'square', 0.08); tone(1050, 0.12, 'triangle', 0.12, 0.07); },
      tick() { tone(1500, 0.03, 'triangle', 0.05); },
      magnet() { tone(300, 0.4, 'sine', 0.14, 0, 900); },
      shuffle() { for (let i = 0; i < 6; i++) tone(mtof(70 + (i % 3) * 4), 0.06, 'triangle', 0.08, i * 0.05); },
      boom() { tone(120, 0.6, 'sawtooth', 0.25, 0, 40); tone(60, 0.8, 'sine', 0.3, 0, 30); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.16, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | rush | daily
    level: null, theme: 'food', look: 'kitchen', hidden: false, time: 0, limit: 0, started: false, score: 0, combo: 0, lastClear: -9,
    shake: 0, rescued: false, over: false, wave: 0, trios: 0, bestCombo: 0, tut: 0,
  };
  let st = { tiles: [], tray: [], shelf: [], picks: 0, cleared: 0 };
  let undo = null; // the last tap, while its item is still in the tray

  // where every item in the tray and on the shelf belongs; they glide there in the frame loop
  function layoutTray() {
    st.tray.forEach((id, i) => { const it = itemObj(id); if (it) it.userData.goal = slotPos(i); });
    (st.shelf || []).forEach((id, i) => { const it = itemObj(id); if (it) it.userData.goal = shelfPos(i); });
    shelfObj.visible = !!(st.shelf && st.shelf.length);
  }
  const itemObj = (id) => flying.children.find((o) => o.userData.tid === id);
  // move a tile's item off its tile into the "flying" group, keeping where it is
  function liftItem(id) {
    const o = tileObjs[id];
    const it = o.item;
    it.updateMatrixWorld(true);
    const p = it.getWorldPosition(new THREE.Vector3());
    flying.add(it);
    it.position.copy(p);
    it.userData.tid = id;
    it.userData.arc = 0;
    it.visible = true;
    dimItem(it, 1);
    if (o.bombLabel) { it.add(o.bombLabel); o.bombLabel.position.set(-0.3, 0.6, -0.1); it.userData.bombLabel = o.bombLabel; }
    // the empty tile shrinks away
    const root = o.root;
    tween(0.2, (k) => root.scale.setScalar(Math.max(0.01, 1 - k)), () => { pile.remove(root); });
    return it;
  }

  // ---------- input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitTile(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // the shelf first (the rescued items), then the pile
    const sh = raycaster.intersectObjects(flying.children.filter((o) => st.tiles[o.userData.tid] && st.tiles[o.userData.tid].onShelf), true)[0];
    if (sh) { let o = sh.object; while (o && o.userData.tid == null) o = o.parent; if (o) return { shelf: true, id: o.userData.tid }; }
    const hits = raycaster.intersectObjects(pile.children, true);
    for (const h of hits) {
      let o = h.object;
      while (o && o.userData.tid == null) o = o.parent;
      if (!o) continue;
      const t = st.tiles[o.userData.tid];
      if (!t || t.gone) continue;
      // a ray that hits a covered tile first may still pass close to a free one on top: prefer free tiles near the hit
      if (!G.canPick(st, t)) {
        const alt = hits.map((x) => { let q = x.object; while (q && q.userData.tid == null) q = q.parent; return q && st.tiles[q.userData.tid]; })
          .find((u) => u && !u.gone && G.canPick(st, u));
        if (alt) return { id: alt.id };
      }
      return { id: t.id };
    }
    return null;
  }
  let hover = -1;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.over) return;
    sfx.init();
    const h = hitTile(e);
    if (!h) return;
    if (h.shelf) tapShelf(h.id);
    else tapTile(h.id);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const h = S.state === 'play' && !S.over ? hitTile(e) : null;
    const id = h && !h.shelf && G.canPick(st, st.tiles[h.id]) ? h.id : -1;
    if (id === hover) return;
    if (hover >= 0 && tileObjs[hover]) tileObjs[hover].root.position.y = tileWorld(st.tiles[hover]).y;
    hover = id;
    if (hover >= 0) tileObjs[hover].root.position.y = tileWorld(st.tiles[hover]).y + 0.08;
    renderer.domElement.style.cursor = hover >= 0 ? 'pointer' : '';
  });

  // ---------- tapping ----------
  function tapTile(id) {
    const t = st.tiles[id];
    if (t.cage) { sfx.bad(); wiggle(id); toast(T('ntm_caged', { n: t.cage })); return; }
    if (!G.canPick(st, t)) { sfx.bad(); wiggle(id); return; }
    if (!S.started) S.started = true;
    undo = { st: G.clone(st), id };
    const it = liftItem(id);
    const res = G.pick(st, id);
    hover = -1;
    save.stats.picks++;
    bump('picks', 1);
    sfx.pick(st.tray.length);
    afterInsert(res, it);
  }
  function tapShelf(id) {
    if (st.tray.length >= G.TRAY) { sfx.bad(); return; }
    undo = null;
    const res = G.fromShelf(st, id);
    sfx.pick(st.tray.length);
    afterInsert(res, itemObj(id));
  }
  function afterInsert(res, it) {
    if (S.tut === 0 && S.level && S.level.tutorial) S.tut = 1;
    if (res.cleared) {
      undo = null;
      clearTrio(res.cleared);
    }
    layoutTray();
    refreshTiles(false);
    renderHud();
    if (G.boomed(st)) { bombGoesOff(); return; }
    if (res.lost) {
      S.over = true;
      setTimeout(() => (S.rescued ? finish({ win: false, reason: T('ntm_lose_tray') }) : offerRescue()), 550);
      return;
    }
    if (G.won(st)) { S.over = true; setTimeout(() => waveDone(), 600); return; }
    // nothing left to tap (every free tile is caged and the shelf is empty): the run ends
    if (!st.tiles.some((t) => G.canPick(st, t)) && !(st.shelf && st.shelf.length) && G.left(st) > 0) {
      S.over = true;
      setTimeout(() => finish({ win: false, reason: T('ntm_lose_stuck') }), 700);
    }
  }
  // three equal items meet in the middle and pop
  function clearTrio(ids) {
    const objs = ids.map(itemObj).filter(Boolean);
    const now = clock.elapsedTime;
    S.combo = now - S.lastClear < 4 ? S.combo + 1 : 1;
    S.lastClear = now;
    S.bestCombo = Math.max(S.bestCombo, S.combo);
    S.trios++;
    save.stats.trios++;
    bump('trios', 1);
    bump('combo', S.combo);
    const pts = 10 * S.combo;
    S.score += pts;
    if (S.mode === 'rush') S.limit += 2;
    if (ids.some((id) => st.tiles[id].fuse)) { save.stats.bombs++; toast('💣 ' + T('ntm_defused')); }
    sfx.clear(S.combo);
    if (S.combo >= 2) showCombo(T('ntm_combo', { n: S.combo }), ['#6bff9e', '#ffd34d', '#ff6ad5', '#22e6ff'][S.combo % 4]);
    for (const o of objs) {
      o.userData.clearing = true;
      o.userData.goal = null;
    }
    // they gather over the middle one, then burst
    setTimeout(() => {
      const mid = objs.reduce((a, o) => a.add(o.position), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, objs.length));
      const from = objs.map((o) => o.position.clone());
      tween(0.16, (k) => objs.forEach((o, i) => { o.position.lerpVectors(from[i], mid, k); o.position.y = from[i].y + Math.sin(k * Math.PI) * 0.5; }), () => {
        for (const o of objs) flying.remove(o);
        burst(mid.clone().setY(mid.y + 0.3), '#ffe36a', 22, 4);
        popText('+' + pts, mid, '#ffe36a');
      });
    }, 180 * ANIM);
  }
  function wiggle(id) {
    const o = tileObjs[id];
    if (!o) return;
    const r = o.root, x0 = r.position.x;
    tween(0.25, (k) => { r.position.x = x0 + Math.sin(k * Math.PI * 4) * 0.06 * (1 - k); }, () => { r.position.x = x0; });
  }
  function bombGoesOff() {
    S.over = true;
    const b = G.bombs(st).find((x) => x.left <= 0);
    const o = b && (tileObjs[b.id] && !st.tiles[b.id].gone ? tileObjs[b.id].root : itemObj(b.id));
    const p = o ? o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
    burst(p, '#ff5a2a', 40, 6);
    burst(p, '#ffd34d', 30, 4);
    sfx.boom();
    S.shake = save.settings.shake ? 0.7 : 0;
    setTimeout(() => finish({ win: false, reason: T('ntm_lose_bomb') }), 700);
  }

  // ---------- boosters ----------
  function useUndo() {
    if (S.state !== 'play' || S.over) return;
    if (!undo) { toast(T('ntm_undo_none')); sfx.bad(); return; }
    if (!payBooster('undo', UNDO_COST)) return;
    const id = undo.id;
    st = undo.st;
    undo = null;
    // the item goes back on a new tile where it was
    const it = itemObj(id);
    if (it) flying.remove(it);
    const o = makeTile(st.tiles[id]);
    tileObjs[id] = o;
    pile.add(o.root);
    o.root.scale.setScalar(0.01);
    tween(0.2, (k) => o.root.scale.setScalar(Math.max(0.01, easeOutBack(k))));
    layoutTray();
    refreshTiles(true);
    sfx.coin();
    renderHud();
  }
  function useMagnet() {
    if (S.state !== 'play' || S.over) return;
    const ids = G.magnet(st);
    if (!ids.length || st.tray.length + ids.length > G.TRAY + 2) { sfx.bad(); return; }
    if (!payBooster('magnet', MAGNET_COST)) return;
    if (!S.started) S.started = true;
    undo = null;
    save.stats.magnets++;
    sfx.magnet();
    let res = null;
    for (const id of ids) {
      const it = liftItem(id);
      res = G.grab(st, id);
      it.userData.arc = 1.2;
    }
    afterInsert(res, null);
  }
  function useShuffle() {
    if (S.state !== 'play' || S.over) return;
    if (!payBooster('shuffle', SHUFFLE_COST)) return;
    undo = null;
    G.shuffleItems(st, Math.random);
    sfx.shuffle();
    // every tile gets its new item with a little spin
    for (const t of st.tiles) {
      if (t.gone) continue;
      const o = tileObjs[t.id];
      const old = o.item;
      const nu = makeItem(S.theme, t.t);
      nu.position.copy(old.position);
      nu.visible = old.visible;
      o.root.remove(old);
      o.root.add(nu);
      o.item = nu;
      nu.scale.setScalar(0.01);
      tween(0.3, (k) => { nu.scale.setScalar(Math.max(0.01, easeOutBack(k))); nu.rotation.y = (1 - k) * 3; }, null, Math.random() * 0.15);
    }
    refreshTiles(true);
    renderHud();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('ntm_not_enough')); sfx.bad(); return false; }
    saveGame();
    return true;
  }
  $('b-undo').onclick = () => useUndo();
  $('b-magnet').onclick = () => useMagnet();
  $('b-shuffle').onclick = () => useShuffle();

  // ---------- starting runs ----------
  function rushSpec(wave) {
    const theme = THEME_IDS[(wave - 1) % THEME_IDS.length];
    return { seed: hash('rush' + Math.random()), theme, w: 5 + Math.min(2, Math.floor(wave / 3)), h: 5 + Math.min(2, Math.floor(wave / 2)), layers: 2 + Math.min(3, Math.floor(wave / 2)),
      fill: 0.78, up: 0.85, trios: Math.min(30, 6 + wave * 3), types: Math.min(THEMES[theme].length, 4 + wave), window: wave < 3 ? 6 : 9 };
  }
  function dailySpec() {
    const d = new Date();
    const theme = THEME_IDS[Math.floor(d.getTime() / 86400000) % THEME_IDS.length];
    return { seed: hash('daily' + dayStr()), theme, w: 6, h: 6, layers: 4, fill: 0.78, up: 0.85, trios: 22, types: Math.min(THEMES[theme].length, 10), window: 9 };
  }
  const lookOf = (theme) => CHAPTERS.find((c) => c.theme === theme).look;
  async function beginRun(mode, L) {
    const spec = L || (mode === 'daily' ? dailySpec() : rushSpec(1));
    $('loading').classList.remove('hidden');
    try { await loadBundle(spec.theme); } catch (e) { console.error(e); }
    $('loading').classList.add('hidden');
    Object.assign(S, { state: 'play', mode, level: L || null, theme: spec.theme, hidden: !!spec.hidden, time: 0, started: false, score: 0, combo: 0, lastClear: -9,
      rescued: false, over: false, paused: false, wave: 1, trios: 0, bestCombo: 0, tut: 0 });
    st = G.build(spec);
    S.limit = L && L.timer ? limitTime(st.tiles.length) : mode === 'rush' ? 60 : 0;
    undo = null;
    if (S.look !== lookOf(spec.theme) || !room.children.length) setLook(lookOf(spec.theme));
    buildPile();
    layout();
    introPile();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
  }
  // the tiles drop onto the table, bottom layer first
  function introPile() {
    for (const t of st.tiles) {
      const o = tileObjs[t.id];
      const y = o.root.position.y;
      o.root.position.y = y + 6;
      tween(0.35, (k) => { o.root.position.y = y + 6 * (1 - k) * (1 - k); }, null, t.l * 0.12 + Math.random() * 0.15);
    }
  }
  // Rush: the next pile drops when one is cleared
  async function nextWave() {
    S.wave++;
    save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
    const spec = rushSpec(S.wave);
    try { await loadBundle(spec.theme); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    S.theme = spec.theme;
    st = G.build(spec);
    S.limit += 8;
    undo = null;
    if (S.look !== lookOf(spec.theme)) setLook(lookOf(spec.theme));
    buildPile();
    layout();
    introPile();
    S.over = false;
    renderHud();
  }
  function waveDone() {
    if (S.state !== 'play') return;
    if (S.mode === 'rush') {
      const bonus = 50 * S.wave;
      S.score += bonus;
      showCombo(T('ntm_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      sfx.win();
      nextWave();
      return;
    }
    finish({ win: true });
  }
  function introHint() {
    const L = S.level;
    if (!L || S.trios >= 2) return null;
    if (L.tutorial) return S.tut === 0 ? T(isTouch ? 'ntm_tut1_touch' : 'ntm_tut1') : T('ntm_tut2');
    if (L.ch === 1 && L.n === 2) return T('ntm_tut3');
    if (L.n > 2) return null;
    return T(['', '', 'ntm_intro_cage', 'ntm_intro_timer', 'ntm_intro_bomb', 'ntm_intro_hidden', 'ntm_intro_mix'][L.ch]);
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
    const secs = Math.max(1, Math.ceil(S.time));
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(st.tiles.length, S.time);
        if (stars === 3) { save.stats.fast++; bump('fast', 1); }
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('ntm_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.times[L.id] || secs < save.times[L.id]) save.times[L.id] = secs;
        lines.push(T('ntm_par', { t: fmtTime(parTime(st.tiles.length)) }));
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('ntm_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        lines.push(T('ntm_left', { n: G.left(st) }));
        sfx.lose();
      }
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 20) + 5;
      xp += Math.floor(S.score / 10) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('ntm_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('ntm_daily_bonus', { c: 100 })); }
        if (!save.daily.best || secs < save.daily.best) save.daily.best = secs;
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('ntm_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('ntm_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('ntm_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('ntm_daily_done') : T('ntm_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? '⏱ ' + fmtTime(secs) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('ntm_new_best') : S.mode === 'daily' && save.daily.best ? T('ntm_daily_best', { t: fmtTime(save.daily.best) })
      : S.mode === 'rush' ? T('ntm_best', { n: fmt(save.best) }) : L && save.times[L.id] ? T('ntm_best_time', { t: fmtTime(save.times[L.id]) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('ntm_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('ntm_retry') : T('ntm_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars, secs);
    }, o.win ? 500 : 900);
  }
  // a full tray: one free rescue per run moves three items up onto the shelf
  function offerRescue() {
    if (S.state !== 'play') return;
    $('rs-title').textContent = T('ntm_lose_tray');
    $('rs-text').textContent = T('ntm_rescue_text');
    $('rs-yes').textContent = T('ntm_rescue_yes');
    $('rs-no').textContent = T('ntm_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    S.rescued = true;
    S.over = false;
    undo = null;
    if (!shelfRoom) { shelfRoom = true; TRAY_Z = trayZ(); buildTray(); buildTable(); layout(); }
    G.toShelf(st, 3);
    layoutTray();
    sfx.magnet();
    renderHud();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('ntm_lose_tray') });
  };
  function reportRun(o, stars, secs) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: secs, board: 'neon-trio-match-daily', boardName: 'Neon Trio Match · ' + T('ntm_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('ntm_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-trio-match-daily', name: 'Neon Trio Match · ' + T('ntm_daily_t') } : { id: 'neon-trio-match', name: 'Neon Trio Match' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const left = G.left(st) + st.tray.length + (st.shelf ? st.shelf.length : 0);
    if (S.mode === 'level') {
      $('goal').innerHTML = `🧩 ${T('ntm_left_n', { n: left })}`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('ntm_rush')} · ${T('ntm_wave', { n: S.wave })}`;
      $('lvl-name').textContent = T('ntm_left_n', { n: left });
    } else {
      $('goal').innerHTML = `📅 ${T('ntm_daily_t')}`;
      $('lvl-name').textContent = T('ntm_left_n', { n: left });
    }
    $('score').textContent = S.mode === 'rush' ? fmt(S.score) : '';
    $('score').style.display = S.mode === 'rush' ? '' : 'none';
    renderClock();
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-undo', 'undo', UNDO_COST);
    set('b-magnet', 'magnet', MAGNET_COST);
    set('b-shuffle', 'shuffle', SHUFFLE_COST);
    if (S.state === 'play') showHint(introHint());
  }
  let lastClockText = '';
  function renderClock() {
    let txt, low = false;
    if (S.limit) { const rem = S.limit - S.time; txt = '⏳ ' + fmtTime(rem); low = rem <= 10; }
    else txt = '⏱ ' + fmtTime(S.time);
    if (txt !== lastClockText) { $('clock').textContent = txt; lastClockText = txt; }
    $('clock').classList.toggle('low', low);
    const L = S.level;
    $('best').textContent = S.mode === 'level' ? T('ntm_par', { t: fmtTime(parTime(st.tiles.length)) }) : S.mode === 'rush' ? T('ntm_best', { n: fmt(save.best) })
      : save.daily.date === dayStr() && save.daily.best ? T('ntm_daily_best', { t: fmtTime(save.daily.best) }) : '';
    void L;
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
  const _v = new THREE.Vector3();
  function popText(text, pos, color) {
    _v.copy(pos).project(camera);
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.color = color;
    el.style.left = ((_v.x + 1) / 2 * window.innerWidth) + 'px';
    el.style.top = ((1 - _v.y) / 2 * window.innerHeight) + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- menu ----------
  function decorateMenuBoard() {
    // a pile waiting on the table in the menu, so the scene isn't empty
    S.theme = 'food';
    S.hidden = false;
    st = G.build({ seed: hash(dayStr()), w: 5, h: 4, layers: 3, fill: 0.85, up: 0.85, trios: 15, types: 8, window: 9 });
    buildPile();
    layout();
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    if (S.look !== 'kitchen' || !room.children.length) setLook('kitchen');
    decorateMenuBoard();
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
    $('m-level').textContent = T('ntm_level_short', { n: li.level });
    $('m-xp').textContent = T('ntm_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('ntm_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('ntm_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('ntm_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '⚡ ' + T('ntm_rush');
    $('daily-btn').textContent = '📅 ' + T('ntm_daily');
    $('nav-levels-t').textContent = T('ntm_nav_levels');
    $('nav-quests-t').textContent = T('ntm_nav_quests');
    $('nav-shop-t').textContent = T('ntm_nav_shop');
    $('nav-awards-t').textContent = T('ntm_nav_awards');
    $('nav-board-t').textContent = T('ntm_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('ntm_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('ntm_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('ntm_gift_t');
    $('c-gift-s').textContent = g.ready ? T('ntm_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('ntm_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('ntm_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('ntm_daily_best', { t: fmtTime(save.daily.best) }) : T('ntm_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('ntm_credits');
    $('p-title').textContent = T('ntm_pause');
    $('p-resume').textContent = T('ntm_resume');
    $('p-restart').textContent = T('ntm_restart');
    $('p-quit').textContent = T('ntm_quit');
    for (const [id, key] of [['home-btn', 'ntm_home'], ['hub-btn', 'ntm_all_games'], ['b-undo', 'ntm_boost_undo'], ['b-magnet', 'ntm_boost_magnet'], ['b-shuffle', 'ntm_boost_shuffle']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('ntm_menu');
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
      let h = `<h2>🗺️ ${T('ntm_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('ntm_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ntm_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const tag = L.timer ? '⏳' : L.bombs ? '💣' : L.cages ? '🔒' : L.hidden ? '📦' : '';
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('ntm_claimed') : T('ntm_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('ntm_quests_title')}</h2><h3>${T('ntm_daily_q')} <small style="opacity:.6;font-size:12px">${T('ntm_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('ntm_weekly_q')} <small style="opacity:.6;font-size:12px">${T('ntm_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'tiles';
      let h = `<h2>🛍️ ${T('ntm_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['tiles', 'trays', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('ntm_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('ntm_in_use') : owned ? T('ntm_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'tiles') for (const s of SKINS) h += item('skin', s, T('ntm_skin_' + s.id), `<div class="sw" style="background:${s.col};box-shadow:inset 0 -6px 0 ${s.edge}"></div>`);
      if (tab === 'trays') for (const s of TRAYS) h += item('tray', s, T('ntm_tray_' + s.id), `<div class="sw" style="background:${s.col}">${'<i style="background:' + s.slot + '"></i>'.repeat(5)}</div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price] of [['undo', '↩️', 150], ['magnet', '🧲', 300], ['shuffle', '🔀', 200]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}"><span class="em">${em}</span>${T('ntm_boost_' + kind)}<br><small><span class="coin"></span> ${price} · ${T('ntm_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { skin: SKINS, tray: TRAYS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('ntm_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('ntm_bought'));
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
          if (save.coins < price) { toast(T('ntm_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('ntm_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('ntm_on'), b = T('ntm_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('ntm_settings_title')}</h2>${row('sound', T('ntm_sound'), se.sound)}${row('music', T('ntm_music'), se.music)}
        ${row('quality', T('ntm_quality'), se.quality === 'high', T('ntm_high'), T('ntm_low'))}${row('shake', T('ntm_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('ntm_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('ntm_reset')}</button></div>`;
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
        if (!confirm(T('ntm_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  // the shop changes the tiles and the tray
  function applyLookItems() {
    skinMats.clear();
    buildTray();
    layoutTray();
    refreshTiles(true);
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
    if (S.started && !confirm(T('ntm_home_confirm'))) return;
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
      if (e.code === 'KeyZ' || e.code === 'Backspace') useUndo();
      else if (e.code === 'KeyM') useMagnet();
      else if (e.code === 'KeyS') useShuffle();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  const _goal = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    updateTweens(dt);
    updateParticles(dt);
    // the clock runs from the first tap; time limits and Rush end the run at zero
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) {
        S.over = true;
        sfx.lose();
        finish({ win: false, reason: S.mode === 'rush' ? T('ntm_time_up') : T('ntm_lose_time') });
      }
      renderClock();
    }
    // items glide to their tray or shelf slot, with a hop
    for (const it of flying.children) {
      const g = it.userData.goal;
      if (!g) continue;
      _goal.copy(g);
      const d = it.position.distanceTo(_goal);
      const k = 1 - Math.exp(-dt * 14);
      it.position.lerp(_goal, k);
      it.position.y = THREE.MathUtils.lerp(it.position.y, _goal.y + Math.min(1.2, d * 0.35) * (1 + (it.userData.arc || 0)), k);
      if (d < 0.02) it.position.copy(_goal);
    }
    if (starField) starField.rotation.y = t * 0.005;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook('kitchen');
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();

  if (DEBUG) {
    window.NTM_DEBUG = {
      S, save, LEVELS, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, tapTile, tapShelf, useUndo, useMagnet, useShuffle, offerRescue,
      tileScreen(id) { const v = tileObjs[id].root.getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      solve() { const id = G.bestPick(st); if (id >= 0) tapTile(id); return id; },
    };
  }
})();
