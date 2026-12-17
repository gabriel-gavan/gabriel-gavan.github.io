// Neon Bolts & Nuts: spin coloured nuts from bolt to bolt until each bolt holds one colour. 5 chapters of 25 levels, a Rush mode and a Daily Mix.
// 3D models: the nut and bolt from Kenney's Car Kit, and Kenney's Survival, Factory, Pirate, Space, Toy Car, Holiday, Furniture and Platformer Kits,
// Kay Lousberg's Board Game Bits and Block Bits (all CC0). All packed into models/ by scripts/pack_models.py.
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
  const EN = window.NBN_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nbn_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, specOf, moveLimit, starsFor } = window.NBN_LEVELS;
  const G = window.NBN_CORE; // the rules (cs.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, UNDO_COST = 60, BOLT_COST = 100;
  // nut finishes (the shop sells them): 12 colours each, easy to tell apart
  const PALETTES = [
    { id: 'anodized', price: 0, metal: 0.55, rough: 0.32, c: ['#e8323f', '#ff8a1f', '#ffd21f', '#8fd62a', '#1fae55', '#17c7c0', '#2f8cff', '#3640d0', '#8f4dff', '#ff4fb8', '#e9edf2', '#8a5a2b'] },
    { id: 'candy', price: 500, metal: 0.1, rough: 0.45, c: ['#ff6b81', '#ffa45b', '#ffe066', '#b8f35a', '#4cd98a', '#5ee6d8', '#74c0fc', '#5c7cfa', '#b197fc', '#f783ac', '#fff4e6', '#a9745a'] },
    { id: 'chrome', price: 900, metal: 0.9, rough: 0.18, c: ['#d8202f', '#e8650c', '#f2c205', '#66b80f', '#088f5b', '#0bb0bb', '#1c7ed6', '#2b3fc8', '#7048e8', '#d2256c', '#f4f6f8', '#b07a3a'] },
    { id: 'glow', price: 1500, glow: true, metal: 0.3, rough: 0.35, c: ['#ff2244', '#ff7700', '#ffee00', '#88ff00', '#00ff66', '#00ffee', '#00aaff', '#3355ff', '#aa33ff', '#ff33cc', '#ffffff', '#ff9966'] },
  ];
  // the base plate the bolts stand on
  const RACKS = [
    { id: 'steel', price: 0, col: '#8a96a6', metal: true },
    { id: 'wood', price: 300, col: '#8a5a32' },
    { id: 'brass', price: 600, col: '#c9a14a', metal: true },
    { id: 'carbon', price: 800, col: '#26282e' },
    { id: 'gold', price: 2500, col: '#ffcf4a', metal: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonBoltsNutsSave';
  const STAT_KEYS = ['bolts', 'spins', 'reveals', 'locks', 'hints', 'fast', 'levels', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'waves', 'nohint'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, moves: {}, palette: 'anodized', rack: 'steel',
      owned: { palette: ['anodized'], rack: ['steel'] }, boosters: { hint: 3, undo: 5, bolt: 1 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, symbols: false },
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
    { id: 'bolts', stat: 'bolts', n: [8, 20, 40], key: 'nbn_q_bolts' },
    { id: 'spins', stat: 'spins', n: [40, 100, 200], key: 'nbn_q_spins' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nbn_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nbn_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [300, 800, 1600], key: 'nbn_q_rush', max: true },
    { id: 'fast', stat: 'fast', n: [1, 2, 4], key: 'nbn_q_fast' },
    { id: 'reveal', stat: 'reveals', n: [10, 25, 50], key: 'nbn_q_reveal' },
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
    for (const e of done) toast('✅ ' + T('nbn_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.bolts >= 1, 20], ['bolts500', (s) => s.bolts >= 500, 100], ['bolts5000', (s) => s.bolts >= 5000, 400],
    ['reveal100', (s) => s.reveals >= 100, 150], ['locks25', (s) => s.locks >= 25, 150], ['fast25', (s) => s.fast >= 25, 200], ['nohint10', (s) => s.nohint >= 10, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars200', () => totalStars() >= 200, 200], ['stars375', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r6000', (s) => s.bestRush >= 6000, 500], ['waves10', (s) => s.waves >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nbn_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nbn_ach_chapter_d') : T('nbn_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nbn_ach_done', { t: achName(a), c: a[2] }));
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
  scene.fog = new THREE.Fog('#1a1238', 40, 110);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 300);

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
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 20, 40, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 20, 40, 1.6);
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
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NBN_KIT) return resolve(window.NBN_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NBN_KIT ? resolve(window.NBN_KIT) : reject(new Error('kit-data')));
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
    await Promise.all([loadBundle('common'), loadBundle('garage')]);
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

  // ---------- the nut and the bolt ----------
  // the models' geometry turned so that the hole of the nut and the shaft of the bolt point up (y)
  function mergedGeo(src) {
    const parts = bakeGeometry(src);
    const pos = [], nor = [];
    for (const { g } of parts) {
      const gi = g.index ? g.toNonIndexed() : g;
      if (!gi.attributes.normal) gi.computeVertexNormals(); // keep the model's own smooth normals
      pos.push(...gi.attributes.position.array);
      nor.push(...gi.attributes.normal.array);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }
  // turn the geometry so that its thinnest (thin) or longest (!thin) side is y
  function axisToY(g, thin) {
    g.computeBoundingBox();
    const b = g.boundingBox, d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const ax = thin ? d.indexOf(Math.min(...d)) : d.indexOf(Math.max(...d));
    if (ax === 0) g.rotateZ(Math.PI / 2);
    if (ax === 2) g.rotateX(Math.PI / 2);
    g.computeBoundingBox();
    const c = g.boundingBox;
    g.translate(-(c.min.x + c.max.x) / 2, -c.min.y, -(c.min.z + c.max.z) / 2);
    return g;
  }
  const NUT_W = 0.92; // across the nut
  const nutGeo = (() => {
    const g = axisToY(mergedGeo(kit.common.Nut || kit.common['debris-nut']), true);
    const b = g.boundingBox, s = NUT_W / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    g.scale(s, s, s);
    g.computeBoundingBox();
    return g;
  })();
  const NUT_T = nutGeo.boundingBox.max.y; // its thickness
  const NUT_H = NUT_T + 0.03; // the step between nuts on a bolt
  const BOLT_HEAD = 0.2; // the height of the bolt head
  const NUT_Y0 = BOLT_HEAD + 0.02; // the lowest nut sits on the bolt head
  // the bolt: head at the bottom, the shaft stretched to the height a bolt of `cap` nuts needs; the head keeps its shape
  const boltSrc = (() => {
    const g = axisToY(mergedGeo(kit.common.Bolt || kit.common['debris-bolt']), false);
    const p = g.attributes.position, H = g.boundingBox.max.y;
    const radius = (lo, hi) => { let r = 0; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y >= lo && y <= hi) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); } return r; };
    // the head is the wider end: put it at the bottom
    if (radius(H * 0.85, H) > radius(0, H * 0.15)) { g.rotateX(Math.PI); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); }
    const rMax = radius(0, H);
    // the top of the head: the highest point that is still nearly as wide as the head
    let headTop = 0;
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > rMax * 0.8) headTop = Math.max(headTop, p.getY(i));
    if (headTop <= 0 || headTop > H * 0.6) headTop = H * 0.25;
    const s = NUT_W * 0.95 / (2 * rMax);
    g.scale(s, s, s);
    // a flat head, so the lowest nut sits just above it
    const ht = headTop * s, want = BOLT_HEAD;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y <= ht ? y * want / ht : want + (y - ht)); }
    return { g, headTop: want, H: want + (H * s - ht) };
  })();
  const boltGeoCache = new Map();
  function boltGeo(cap) {
    if (boltGeoCache.has(cap)) return boltGeoCache.get(cap);
    const g = boltSrc.g.clone(), p = g.attributes.position, ht = boltSrc.headTop;
    const want = NUT_Y0 + cap * NUT_H + 0.35; // the shaft stands a little above the top nut
    const k = (want - ht) / Math.max(0.01, boltSrc.H - ht);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > ht) p.setY(i, ht + (y - ht) * k); }
    g.computeBoundingBox();
    boltGeoCache.set(cap, g);
    return g;
  }
  const boltH = (cap) => NUT_Y0 + cap * NUT_H + 0.35;
  const steel = (col, em, ei) => new THREE.MeshStandardMaterial({ color: col, metalness: 0.85, roughness: 0.32, envMapIntensity: ENV_I * 1.6, emissive: em || '#000000', emissiveIntensity: ei || 0 });
  const boltMat = steel('#c6ccd4');
  const boltSel = steel('#c6ccd4', '#22e6ff', 0.55);
  const boltHint = steel('#c6ccd4', '#ffc21a', 0.6);
  const boltDone = steel('#d8f5e0', '#3dff8a', 0.35);
  const boltLocked = steel('#7c838c');
  // a material per nut colour, and the rusty one of hidden nuts
  const nutMats = new Map();
  function nutMat(c) {
    const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
    const key = pal.id + ':' + c;
    if (nutMats.has(key)) return nutMats.get(key);
    const col = new THREE.Color(pal.c[c % 12]);
    const m = new THREE.MeshPhysicalMaterial({ color: col, metalness: pal.metal, roughness: pal.rough, clearcoat: 0.4, clearcoatRoughness: 0.25,
      emissive: col, emissiveIntensity: pal.glow ? 0.45 : 0.06, envMapIntensity: ENV_I * 1.4 });
    nutMats.set(key, m);
    return m;
  }
  const rustMat = new THREE.MeshStandardMaterial({ color: '#7a4a2a', metalness: 0.35, roughness: 0.9, envMapIntensity: ENV_I });
  const palColor = (c) => (PALETTES.find((p) => p.id === save.palette) || PALETTES[0]).c[c % 12];
  // a small label texture: "?" on rusty nuts, numbers on plates, symbols for colour-blind players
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
  const SYMBOLS = ['●', '▲', '■', '◆', '★', '♥', '✚', '◐', '✿', '☾', '⬢', '✦'];
  const sprite = (tex, size) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true })); sp.scale.setScalar(size); sp.renderOrder = 4; return sp; };

  // ---------- the chapter scenes ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group();
  world.add(room);
  // walls: [model, other model, shade, height scale]
  const LOOKS = {
    garage: { bg: '#c9d3dc', hemiSky: '#ffffff', hemiGround: '#7a8590', hemi: 0.8, sun: '#fff4e0', sunI: 1.7, a: '#ffb347', b: '#7fd6ff', acc: 8, exp: 0.9, table: '#5a4636', bundle: 'garage', floor: ['floor-large', 4, 0.75], walls: ['wall', 'wallWindow', 0.8] },
    factory: { bg: '#2a2f3a', hemiSky: '#cfe0ff', hemiGround: '#3a3530', hemi: 0.7, sun: '#ffe8c8', sunI: 1.7, a: '#ffb020', b: '#22e6ff', acc: 22, exp: 0.95, table: '#3c4350', bundle: 'factory', floor: ['floor-large', 4, 0.6], walls: ['wall', 'wallWindow', 0.45] },
    shipyard: { bg: '#8fcff0', hemiSky: '#eef8ff', hemiGround: '#b89a68', hemi: 0.75, sun: '#fff0d0', sunI: 1.6, a: '#ffd06a', b: '#4ad8ff', acc: 6, exp: 0.84, table: '#7a5232', bundle: 'shipyard', ground: '#cdb486', sea: '#2a8ad0' },
    space: { bg: '#05060f', hemiSky: '#9ab0ff', hemiGround: '#141828', hemi: 0.55, sun: '#e0e8ff', sunI: 1.6, a: '#22e6ff', b: '#ff4fd8', acc: 34, exp: 0.95, table: '#3a4254', bundle: 'space', stars: true },
    toys: { bg: '#ffe6cc', hemiSky: '#fff8ee', hemiGround: '#a87a5a', hemi: 0.8, sun: '#fff0dc', sunI: 1.7, a: '#ff7ab8', b: '#7ad0ff', acc: 9, exp: 0.88, table: '#b8743e', bundle: 'toys', floor: ['floorFull', 3.2, 0.85], walls: ['wall', 'wallWindow', 0.9] },
  };
  // props: [model, x, z, rotY, height, y, glow, width]; the workbench is about 14 wide around the middle, the camera looks from +z
  const PROPS = {
    garage: [['workbench', -12, -9, 0, 3.2], ['workbench-grind', 12, -9, 0, 3.2], ['workbench-anvil', 15.5, -5, -0.4, 2.4], ['sedan', 7, -11.5, 1.25, 0, 0, null, 7], ['door-wide-closed', -4, -14.2, 0, 6.5], ['bookcaseClosed', 15, -13.4, 0, 6],
      ['tool-hammer', -12.6, -9, 0.4, 1.4, 3.2], ['tool-axe', -10.8, -9.2, -0.3, 1.6, 3.2], ['barrel', -16, -5, 0, 2.6], ['box-large', -15, -11, 0.2, 2.6],
      ['wheel-default', -6, -11, 1.57, 1.6], ['debris-tire', -4.4, -10.4, 0, 0.5], ['cone', 8, -8, 0, 1.4], ['bucket', 9.5, -7.4, 0, 1], ['tool-shovel', 17, -9, 0.2, 3.4],
      ['lever-single', 6, -12, 0, 2]],
    factory: [['conveyor-long-stripe-sides', -11, -9, 1.57, 0, 0, null, 9], ['conveyor-long', 11, -9, 1.57, 0, 0, null, 9], ['robot-arm-a', -14, -5, 0.8, 4],
      ['robot-arm-b', 14.5, -5, -0.8, 4], ['machine', 0, -14, 0, 5], ['hopper-high-round', -6, -13, 0, 6], ['crane', 7, -13, 0, 7], ['box-large', -9, -9, 0.3, 1.4, 1.2],
      ['box-small', 10, -9, 0, 1, 1.2], ['cog-a', -17, -10, 0, 3], ['structure-yellow-tall', -18, -13, 0, 8], ['structure-yellow-tall', 18, -13, 0, 8],
      ['screen-hanging-wide', 0, -9, 0, 1.6, 7.5], ['warning-orange', 16, -1, 0, 1.2], ['scanner-high', 4, -11, 0, 4]],
    shipyard: [['ship-pirate-medium', -4, -34, 0.5, 10], ['ship-small', 16, -24, -0.6, 4], ['crane', 18, -16, -0.4, 8],
      ['crate', -12, -6, 0.3, 1.8], ['crate-bottles', -13.8, -7.8, 0, 1.6], ['barrel', 11, -6, 0, 2], ['resource-planks', -9.5, -9, 0.5, 1], ['box-long', 15, -5, 0.4, 1.6],
      ['rocks-sand-a', -16, -11, 0, 1.8], ['bucket', 9, -5, 0, 1], ['flag', -8, -12, 0, 5], ['platform-planks', 0, -14, 0, 0.5, -0.3, null, 12]],
    space: [['corridor_window', -8, -12, 0, 6, 0, null, 8], ['corridor_window', 0, -12, 0, 6, 0, null, 8], ['corridor_window', 8, -12, 0, 6, 0, null, 8],
      ['desk_computer', -12, -7, 0.4, 2.6], ['desk_computerScreen', 12, -7, -0.4, 2.6], ['desk_chair', 11, -4.5, 2.6, 2.2], ['machine_generator', -16, -4, 0, 4],
      ['machine_wireless', 16, -6, 0, 4.5], ['astronautA', -13.5, -4.5, 0.6, 3], ['alien', 14.5, -3.2, -0.6, 2], ['barrels', -6, -9.5, 0, 2], ['rock_crystals', 6, -9.5, 0, 1.6, 0, 'glow'],
      ['rover', 4, -10.5, -0.4, 2], ['platform_large', 0, 0, 0, 0.6, -0.6, null, 34]],
    toys: [['train-locomotive', -11, -8.5, 0.5, 2.4], ['train-wagon', -14, -9.5, 0.5, 2], ['nutcracker', 13, -8, -0.3, 4], ['bear', -15, -4, 0.6, 2.6],
      ['vehicle-monster-truck', 10, -5, -0.6, 1.6], ['vehicle-racer', -8.5, -5.5, 0.4, 1], ['present-a-cube', 15.5, -4, 0.3, 1.4], ['present-b-round', 16.6, -6.2, 0, 1.6],
      ['bookcaseOpen', 3, -12.6, 0, 7], ['books', 3, -12.5, 0, 0.9, 3.6], ['tree-decorated-snow', -17, -11, 0, 7], ['lampRoundFloor', 17, -11, 0, 6],
      ['rugRound', 0, -2, 0, 0.1, 0, null, 18], ['D20_red', 7, -9, 0.4, 1], ['D6_A_blue', 8.2, -8.6, 0.6, 0.8], ['meeple_yellow', -6, -9, 0, 1.2], ['item-box', -4, -10, 0.3, 1.2]],
  };
  const FLOOR_Y = -4;
  const tableGroup = new THREE.Group();
  world.add(tableGroup);
  let starField = null;
  function buildRoom(lookName) {
    room.clear();
    const L = LOOKS[lookName];
    const K = Object.assign({}, kit.common || {}, kit[L.bundle] || {});
    const ground = new THREE.Mesh(new THREE.CircleGeometry(L.sea ? 30 : 140, 48), new THREE.MeshStandardMaterial({ color: L.ground || L.bg, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = FLOOR_Y - (L.floor ? 0.3 : 0);
    ground.receiveShadow = true;
    room.add(ground);
    if (L.sea) {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(300, 140), new THREE.MeshStandardMaterial({ color: L.sea, roughness: 0.2, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, FLOOR_Y - 0.15, -60);
      room.add(sea);
    }
    const fsrc = L.floor && K[L.floor[0]];
    if (fsrc) tileFloor(fsrc, L.floor[1], L.floor[2]);
    if (L.walls && K[L.walls[0]]) {
      // a back wall of wall pieces, 8 high
      for (let i = -5; i <= 5; i++) {
        const name = Math.abs(i) % 3 === 1 ? L.walls[1] : L.walls[0];
        const o = modelCopy(K[name], 4.4);
        o.scale.y = 8 / Math.max(0.5, o.userData.size.y);
        o.position.set(i * 4.4, FLOOR_Y, -14.5);
        tint(o, L.walls[2]);
        room.add(o);
      }
    }
    for (const pr of PROPS[lookName] || []) {
      const [name, x, z, rot, h, y = 0, glow, w] = pr;
      if (!K[name]) continue;
      const o = w ? modelCopy(K[name], w) : modelCopy(K[name], h, { byHeight: true });
      o.position.set(x, FLOOR_Y + y, z);
      o.rotation.y = rot;
      if (glow) o.userData.glow = true;
      room.add(o);
    }
    if (starField) { scene.remove(starField); starField = null; }
    if (L.stars) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 700; i++) { const a = rand(-2.6, -0.5), e = rand(-0.1, 1.2), r = 120; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.8, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
  }
  function tileFloor(src, size, dim) {
    const parts = baked(src);
    const box = new THREE.Box3();
    for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
    const sx = size / (box.max.x - box.min.x), sz = size / (box.max.z - box.min.z);
    const n = 14, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(sx, sx, sz);
    for (const p of parts) {
      const mat = p.m.clone();
      mat.color.multiplyScalar(dim || 1);
      const inst = new THREE.InstancedMesh(p.g, mat, n * n);
      let k = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        m4.compose(new THREE.Vector3((i - n / 2 + 0.5) * size - (box.min.x + box.max.x) / 2 * sx, FLOOR_Y - box.max.y * sx, (j - n / 2 - 2) * size - (box.min.z + box.max.z) / 2 * sz), q, sc);
        inst.setMatrixAt(k++, m4);
      }
      inst.receiveShadow = true;
      room.add(inst);
    }
  }
  function tint(o, k) {
    o.traverse((m) => {
      if (!m.isMesh) return;
      m.material = [].concat(m.material).map((x) => { const c = x.clone(); c.color.multiplyScalar(k); return c; });
      if (m.material.length === 1) m.material = m.material[0];
    });
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.garage;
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
    buildRoom(name);
    // crystals glow
    room.traverse((o) => {
      if (!o.isMesh) return;
      let glow = false;
      for (let p = o; p; p = p.parent) if (p.userData.glow) { glow = true; break; }
      if (!glow) return;
      o.material = [].concat(o.material).map((m) => m.clone());
      if (o.material.length === 1) o.material = o.material[0];
      for (const m of [].concat(o.material)) if (m.emissive) { m.emissive.copy(m.color); m.emissiveIntensity = 0.6; }
    });
    buildTable();
  }

  // ---------- the bolts on the workbench ----------
  const board = new THREE.Group(); // base plates and bolts
  world.add(board);
  let boltObjs = []; // per bolt: { i, root, bolt, nuts: [mesh], top: group of the top run, hit, base: Vector3, h, deco }
  let rowsInfo = { perRow: 1, rows: 1, w: 4, d: 2 };
  const SPACING = 1.25, ROW_DZ = 2.0, ROW_DY = 2.6;
  function tableSize() { return { w: Math.max(rowsInfo.w + 3, 10), d: Math.max(rowsInfo.d + 2.4, 4.6) }; }
  function buildTable() {
    tableGroup.clear();
    const L = LOOKS[S.look] || LOOKS.garage;
    const { w, d } = tableSize();
    const top = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, 0.45, d),
      new THREE.MeshPhysicalMaterial({ color: L.table, roughness: 0.6, clearcoat: 0.25, map: greyMap, envMapIntensity: ENV_I }));
    top.position.set(0, -0.225, -rowsInfo.d / 2 + 0.2);
    top.receiveShadow = true;
    top.castShadow = true;
    tableGroup.add(top);
    const legM = new THREE.MeshStandardMaterial({ color: '#3a3f48', roughness: 0.5, metalness: 0.6 });
    const legH = -0.45 - FLOOR_Y;
    const legG = blockGeometry(kit.common.colored_block_blue, 0.4, legH, 0.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legG, legM);
      leg.position.set(sx * (w / 2 - 0.5), FLOOR_Y + legH / 2, top.position.z + sz * (d / 2 - 0.5));
      leg.castShadow = true;
      tableGroup.add(leg);
    }
  }
  const rackMat = () => {
    const r = RACKS.find((x) => x.id === save.rack) || RACKS[0];
    return new THREE.MeshPhysicalMaterial({ color: r.col, roughness: r.metal ? 0.3 : 0.6, metalness: r.metal ? 0.85 : 0, clearcoat: 0.3, map: r.metal ? null : greyMap, envMapIntensity: ENV_I * (r.metal ? 1.6 : 1) });
  };
  // where bolt i stands: rows of up to perRow bolts, back rows higher on a step
  function layoutBolts(n) {
    const aspect = window.innerWidth / window.innerHeight;
    let perRow;
    if (aspect < 0.8) perRow = n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    else if (aspect < 1.3) perRow = n <= 6 ? n : Math.ceil(n / 2);
    else perRow = n <= 8 ? n : Math.ceil(n / 2);
    const rows = Math.ceil(n / perRow);
    rowsInfo = { perRow, rows, w: perRow * SPACING, d: (rows - 1) * ROW_DZ + 1 };
    const pos = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / perRow), inRow = Math.min(perRow, n - r * perRow), k = i - r * perRow;
      const back = rows - 1 - r; // the first row is the back row
      pos.push(new THREE.Vector3((k - (inRow - 1) / 2) * SPACING, back * ROW_DY, -back * ROW_DZ));
    }
    return pos;
  }
  function buildBoard() {
    board.clear();
    const n = st.bolts.length;
    const pos = layoutBolts(n);
    const rm = rackMat();
    // a base plate under each row, on a step for the back rows
    for (let r = 0; r < rowsInfo.rows; r++) {
      const ids = pos.map((p, i) => i).filter((i) => Math.floor(i / rowsInfo.perRow) === r);
      const back = rowsInfo.rows - 1 - r;
      const y = back * ROW_DY, z = -back * ROW_DZ;
      const xs = ids.map((i) => pos[i].x);
      const w = Math.max(...xs) - Math.min(...xs) + SPACING * 0.95;
      const plate = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, 0.18, 1.15), rm);
      plate.position.set((Math.max(...xs) + Math.min(...xs)) / 2, y + 0.09, z);
      plate.castShadow = plate.receiveShadow = true;
      board.add(plate);
      if (back > 0) {
        const step = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w * 0.96, y, 0.7),
          new THREE.MeshStandardMaterial({ color: rm.color.clone().multiplyScalar(0.8), roughness: 0.55, metalness: 0.2, map: greyMap, envMapIntensity: ENV_I }));
        step.position.set(plate.position.x, y / 2, z);
        step.castShadow = step.receiveShadow = true;
        board.add(step);
      }
    }
    boltObjs = st.bolts.map((t, i) => makeBolt(t, i, pos[i].clone().setY(pos[i].y + 0.18)));
    buildTable();
  }
  function makeBolt(t, i, base) {
    const root = new THREE.Group();
    root.position.copy(base);
    const h = boltH(t.cap);
    const bolt = new THREE.Mesh(boltGeo(t.cap), boltMat);
    bolt.castShadow = true;
    bolt.receiveShadow = true;
    root.add(bolt);
    // a wider invisible cylinder catches taps
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(SPACING * 0.48, SPACING * 0.48, h + 0.9, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = h / 2 + 0.2;
    hit.userData.bolt = i;
    root.add(hit);
    const nuts = new THREE.Group(), top = new THREE.Group();
    root.add(nuts, top);
    board.add(root);
    const o = { i, root, bolt, nutsG: nuts, top, hit, base: base.clone(), h, nuts: [], deco: new THREE.Group(), lifted: 0 };
    root.add(o.deco);
    fillBolt(o, t);
    return o;
  }
  const NUT_LIFT = 0.75; // how far the top nuts rise when picked up
  // the nuts of a bolt, from the state; the top run is in its own group so that it can be lifted
  function fillBolt(o, t) {
    o.nutsG.clear();
    o.top.clear();
    o.deco.clear();
    o.nuts = [];
    const run = t.u.length && !G.blocked(t) ? G.topRun(t) : 0;
    t.u.forEach((c, k) => {
      const hidden = t.h[k];
      const m = new THREE.Mesh(nutGeo, hidden ? rustMat : nutMat(c));
      m.castShadow = true;
      m.receiveShadow = true;
      m.position.y = NUT_Y0 + k * NUT_H;
      m.rotation.y = (c * 0.37 + k * 0.21) % (Math.PI / 3);
      (k >= t.u.length - run ? o.top : o.nutsG).add(m);
      o.nuts.push(m);
      if (hidden || save.settings.symbols) {
        const sp = sprite(labelTex(hidden ? '?' : SYMBOLS[c], hidden ? '#ffd9b0' : 'rgba(0,0,0,.6)'), NUT_T * 1.1);
        sp.position.set(0, m.position.y + NUT_T * 0.5, NUT_W * 0.5 + 0.03);
        (k >= t.u.length - run ? o.top : o.nutsG).add(sp);
      }
    });
    o.top.position.y = S.sel === o.i ? NUT_LIFT : 0;
    o.bolt.material = t.lock || t.key >= 0 ? boltLocked : S.sel >= 0 && S.sel === o.i ? boltSel : S.hint && S.hint.includes(o.i) ? boltHint : G.full(st, t) ? boltDone : boltMat;
    if (t.lock) {
      // a steel plate screwed down over the bolt; it drops off once enough bolts are done
      const plate = modelCopy(kit.common['metal-panel-screws'], SPACING * 1.08);
      const thin = plate.userData.size;
      if (thin.y > Math.min(thin.x, thin.z)) plate.children[0].rotation.x = -Math.PI / 2; // lay a standing panel flat
      plate.position.y = o.h + 0.02;
      o.deco.add(plate);
      const left = Math.max(1, t.lock - G.doneCount(st));
      const sp = sprite(labelTex(String(left), '#1a1238', '#ffd34d'), 0.55);
      sp.position.set(0, o.h + 0.55, 0.2);
      o.deco.add(sp);
      o.deco.userData.plate = plate;
    }
    if (t.key >= 0) {
      // a padlock in the colour that opens it
      const lock = modelCopy(kit.common.lock, 0.75, { byHeight: true, material: new THREE.MeshStandardMaterial({ color: palColor(t.key), metalness: 0.6, roughness: 0.35, envMapIntensity: ENV_I * 1.4 }) });
      lock.position.set(0, o.h * 0.5, NUT_W * 0.55 + 0.12);
      o.deco.add(lock);
      o.deco.userData.lock = lock;
      const sp = sprite(labelTex(SYMBOLS[t.key], '#ffffff', 'rgba(10,10,30,.75)'), 0.42);
      sp.position.set(0.36, o.h * 0.5 + 0.75, NUT_W * 0.55 + 0.25);
      o.deco.add(sp);
    }
    if (G.full(st, t)) {
      // a cap nut in the colour on a finished bolt
      const cap = new THREE.Mesh(nutGeo, nutMat(t.u[0]));
      cap.scale.set(0.8, 0.6, 0.8);
      cap.position.y = o.h - 0.1;
      o.deco.add(cap);
    }
  }
  function refreshBolts() {
    st.bolts.forEach((t, i) => { if (boltObjs[i]) fillBolt(boltObjs[i], t); });
  }

  // ---------- layout: the tubes framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 14, camSnap = true;
  const viewTarget = new THREE.Vector3();
  let viewDist = 14, menuShift = 0;
  const PITCH = THREE.MathUtils.degToRad(16);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // a new aspect may need another arrangement of the tubes
    if (st.bolts.length && S.state !== 'menu') {
      const before = rowsInfo.perRow;
      layoutBolts(st.bolts.length);
      if (rowsInfo.perRow !== before && !S.busy) buildBoard();
    }
    const pts = [];
    for (const o of boltObjs) for (const dx of [-0.5, 0.5]) for (const dy of [0, o.h + NUT_LIFT + 0.4]) pts.push(new THREE.Vector3(o.base.x + dx * SPACING, o.base.y + dy, o.base.z));
    if (!pts.length) pts.push(new THREE.Vector3(-3, 0, 0), new THREE.Vector3(3, 3, 0));
    const box = new THREE.Box3().setFromPoints(pts);
    camTarget.copy(box.getCenter(new THREE.Vector3()));
    const top = 1 - 2 * (isTouch && aspect < 1 ? 128 : 104) / h, bottom = -1 + 2 * (aspect < 1 ? 100 : 90) / h;
    const fits = (d) => {
      placeCam(d, 0);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY <= top && minY >= bottom && maxX <= 0.94 && minX >= -0.94, minY, maxY };
    };
    const up = new THREE.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH));
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 3; pass++) {
      let lo = 3, hi = 90;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = Math.max(hi, 12.5); // a board of few tubes must not fill the whole screen
      const f = fits(camDist);
      camTarget.addScaledVector(up, -((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH);
    }
    sun.position.set(-8, 22, 14);
    sun.target.position.set(0, 0, -1);
    accentA.position.set(-9, 6, 5);
    accentB.position.set(9, 6, 4);
  }
  function placeCam(d, yaw, tg = camTarget) {
    camera.position.set(tg.x + Math.sin(yaw) * Math.cos(PITCH) * d, tg.y + Math.sin(PITCH) * d, tg.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.15) * 0.25 : 0;
    const d = camDist * (menu ? 1.25 : 1);
    if (camSnap) { viewDist = d; viewTarget.copy(camTarget); camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5); viewDist += (d - viewDist) * k; viewTarget.lerp(camTarget, k); }
    placeCam(viewDist, yaw, viewTarget);
    // the menu's table of buttons sits at the bottom left of wide screens: lift the tubes up and a little to the right
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 1 : 0;
    menuShift += (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    if (menuShift > 0.002) camera.setViewOffset(w, h, -menuShift * w * 0.11, menuShift * h * 0.04, w, h);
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
  const pMat = new THREE.PointsMaterial({ size: 0.22, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 3) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(2, 5), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.85), t: 0,
        r: Math.min(1, c.r * 1.5), g: Math.min(1, c.g * 1.5), b: Math.min(1, c.b * 1.5) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 12 * dt;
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

  // ---------- sound: metal ticks, ratchet clicks and a light loop ----------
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
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
    const melody = [0, 2, 4, 2, 5, 4, 2, 1, 0, 1, 2, 4, 5, 4, 2, 0];
    const bass = [48, 45, 41, 43];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 4 === 0) tone(mtof(bass[bar]), 0.9, 'triangle', 0.05, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(72 + SCALE[melody[(s + bar * 2) % 16]]), 0.25, 'sine', 0.045, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(84 + SCALE[(bar + s) % 6]), 0.12, 'triangle', 0.02, t, null, musicBus);
        step++;
        nextT += 0.2;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      // metal ticks and ratchet clicks
      select() { tone(1900, 0.05, 'square', 0.05); tone(2600, 0.05, 'triangle', 0.05, 0.03); },
      bad() { tone(180, 0.15, 'sawtooth', 0.08, 0, 130); },
      unscrew() { for (let i = 0; i < 6; i++) tone(1300 + i * 90 + Math.random() * 80, 0.025, 'square', 0.04, i * 0.035); },
      // a ratchet that rises as the bolt fills
      screw(level) { for (let i = 0; i < 4; i++) tone(900 + level * 120 + i * 60, 0.03, 'square', 0.05, i * 0.03); tone(420 + level * 40, 0.12, 'triangle', 0.08, 0.12); },
      plate() { tone(520, 0.4, 'triangle', 0.12, 0, 380); tone(1250, 0.3, 'sine', 0.06, 0.02, 900); tone(90, 0.3, 'sawtooth', 0.05, 0.05, 60); },
      done() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(76 + s), 0.25, 'triangle', 0.12, i * 0.06)); tone(3200, 0.2, 'sine', 0.05, 0.25); },
      reveal() { tone(1500, 0.1, 'sine', 0.06); tone(2000, 0.12, 'sine', 0.05, 0.05); },
      unlock() { tone(900, 0.08, 'square', 0.06); tone(1400, 0.15, 'triangle', 0.08, 0.08); },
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
    level: null, look: 'garage', time: 0, limit: 0, started: false, score: 0, shake: 0, rescued: false, over: false,
    wave: 0, sel: -1, hint: null, hintUntil: 0, busy: false, usedHint: false, extraBolt: false, moveCap: 0, tut: 0,
  };
  let st = { C: 4, n: 0, moves: 0, bolts: [] };
  let undos = [];

  // ---------- input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitBolt(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(boltObjs.map((o) => o.hit), false);
    return hits.length ? hits[0].object.userData.bolt : -1;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.over || S.paused) return;
    sfx.init();
    const i = hitBolt(e);
    if (i < 0) { if (S.sel >= 0) deselect(); return; }
    tapBolt(i);
  });
  let hover = -1;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const i = S.state === 'play' && !S.over ? hitBolt(e) : -1;
    if (i === hover) return;
    hover = i;
    renderer.domElement.style.cursor = i >= 0 ? 'pointer' : '';
  });

  // ---------- tapping and moving nuts ----------
  // the top nuts of a bolt spin up the shaft when picked, and back down when put back
  function lift(i, up) {
    const o = boltObjs[i];
    if (!o) return;
    const y0 = o.top.position.y, y1 = up ? NUT_LIFT : 0, r0 = o.top.rotation.y;
    tween(0.16, (k) => { const e = ease(k); o.top.position.y = y0 + (y1 - y0) * e; o.top.rotation.y = r0 + (up ? 1 : -1) * e * Math.PI * 0.66; });
  }
  function deselect() { const i = S.sel; S.sel = -1; lift(i, false); refreshBolts(); }
  function tapBolt(i) {
    if (S.busy) return;
    const t = st.bolts[i];
    if (t.lock) { sfx.bad(); wiggle(i); toast('🔩 ' + T('nbn_plate_n', { n: Math.max(1, t.lock - G.doneCount(st)) })); return; }
    if (t.key >= 0) { sfx.bad(); wiggle(i); toast('🔒 ' + T('nbn_padlock')); return; }
    if (S.sel < 0) {
      if (!t.u.length || G.full(st, t)) { sfx.bad(); wiggle(i); return; }
      S.sel = i;
      if (!S.started) S.started = true;
      sfx.select();
      lift(i, true);
      if (S.tut === 0) S.tut = 1;
      refreshBolts();
      renderHud();
      return;
    }
    if (S.sel === i) { deselect(); return; }
    const a = S.sel;
    if (!G.canMove(st, a, i)) {
      sfx.bad();
      wiggle(i);
      // tapping another bolt with nuts picks that one instead
      if (st.bolts[i].u.length && !G.full(st, st.bolts[i]) && !G.blocked(st.bolts[i])) { lift(a, false); S.sel = i; lift(i, true); sfx.select(); refreshBolts(); }
      return;
    }
    doMove(a, i);
  }
  function wiggle(i) {
    const o = boltObjs[i];
    if (!o) return;
    const r = o.root;
    tween(0.3, (k) => { r.rotation.z = Math.sin(k * Math.PI * 5) * 0.06 * (1 - k); }, () => { r.rotation.z = 0; });
  }
  // the top nuts spin off their bolt one by one, fly over and spin down the target bolt
  function doMove(a, b) {
    undos.push(G.clone(st));
    if (undos.length > 80) undos.shift();
    const before = G.clone(st);
    const doneBefore = G.doneCount(st);
    const k = G.move(st, a, b);
    S.sel = -1;
    S.hint = null;
    S.busy = true;
    S.tut = 2;
    save.stats.spins++;
    bump('spins', 1);
    const A = boltObjs[a], B = boltObjs[b];
    const startLen = before.bolts[b].u.length;
    const leaving = A.nuts.slice(A.nuts.length - k).reverse(); // the top nut first
    const hiA = A.base.y + A.h + 0.45, hiB = B.base.y + B.h + 0.45;
    let left = k;
    for (const c of A.top.children) if (c.isSprite) c.visible = false;
    sfx.unscrew();
    leaving.forEach((m, j) => {
      board.attach(m);
      const from = m.position.clone(), r0 = m.rotation.y;
      const to = new THREE.Vector3(B.base.x, B.base.y + NUT_Y0 + (startLen + j) * NUT_H, B.base.z);
      const upY = hiA + (k - 1 - j) * 0.02, dx = to.x - from.x, dz = to.z - from.z;
      let landed = false;
      tween(0.62, (q) => {
        if (q < 0.28) { const e = ease(q / 0.28); m.position.set(from.x, from.y + (upY - from.y) * e, from.z); m.rotation.y = r0 + e * Math.PI * 2; }
        else if (q < 0.62) {
          const e = ease((q - 0.28) / 0.34);
          m.position.set(from.x + dx * e, upY + (hiB - upY) * e + Math.sin(e * Math.PI) * 0.7, from.z + dz * e);
          m.rotation.y = r0 + Math.PI * 2;
          m.rotation.z = Math.sin(e * Math.PI) * 0.25 * Math.sign(dx || 1);
        } else {
          const e = ease((q - 0.62) / 0.38);
          m.rotation.z = 0;
          m.position.set(to.x, hiB + (to.y - hiB) * e, to.z);
          m.rotation.y = r0 + Math.PI * 2 - e * Math.PI * 2.6;
          if (!landed && e > 0.92) { landed = true; sfx.screw(startLen + j); }
        }
      }, () => {
        if (--left > 0) return;
        for (const n of leaving) board.remove(n);
        S.busy = false;
        afterMove(a, b, before, doneBefore);
      }, j * 0.09);
    });
    renderHud();
  }
  function afterMove(a, b, before, doneBefore) {
    // rusty nuts that came to the top
    const shown = before.bolts[a].h.filter((x) => x).length - st.bolts[a].h.filter((x) => x).length;
    if (shown > 0) {
      save.stats.reveals += shown;
      bump('reveals', shown);
      sfx.reveal();
      const o = boltObjs[a];
      burst(new THREE.Vector3(o.base.x, o.base.y + NUT_Y0 + st.bolts[a].u.length * NUT_H, o.base.z), '#ffb070', 10, 1.5);
    }
    // plates that drop and padlocks that open
    before.bolts.forEach((t, i) => {
      const o = boltObjs[i];
      if (t.lock && !st.bolts[i].lock) {
        save.stats.locks++;
        sfx.plate();
        dropAway(o.deco.userData.plate, o, true);
        burst(new THREE.Vector3(o.base.x, o.base.y + o.h + 0.2, o.base.z), '#cfd8e6', 22, 2.4);
        toast('🔩 ' + T('nbn_plate_off'));
      }
      if (t.key >= 0 && st.bolts[i].key < 0) {
        save.stats.locks++;
        sfx.unlock();
        dropAway(o.deco.userData.lock, o, false);
        burst(new THREE.Vector3(o.base.x, o.base.y + o.h * 0.5, o.base.z + 0.6), palColor(t.key), 20, 2);
        toast('🔓 ' + T('nbn_unlocked'));
      }
    });
    refreshBolts();
    const done = G.doneCount(st);
    if (done > doneBefore) {
      save.stats.bolts += done - doneBefore;
      bump('bolts', done - doneBefore);
      sfx.done();
      const o = boltObjs[b];
      burst(new THREE.Vector3(o.base.x, o.base.y + o.h + 0.2, o.base.z), palColor(st.bolts[b].u[0]), 26, 2.6);
      if (S.mode === 'rush') { S.score += 10 * (done - doneBefore); S.limit += 2; }
    }
    renderHud();
    if (G.won(st)) { S.over = true; setTimeout(() => boardDone(), 500 * ANIM + 50); return; }
    if (S.moveCap && st.moves >= S.moveCap) { S.over = true; setTimeout(() => finish({ win: false, reason: T('nbn_lose_moves') }), 500 * ANIM); return; }
    checkStuck();
  }
  // a plate or a padlock that came off: a copy tumbles off the bench and falls to the floor
  function dropAway(src, o, plate) {
    if (!src) return;
    const c = src.clone();
    const p = src.getWorldPosition(new THREE.Vector3());
    world.add(c);
    c.position.copy(p);
    const vx = (o.base.x >= 0 ? 1 : -1) * rand(1.5, 3), vz = rand(1.5, 3), vy = plate ? 4.5 : 3.5;
    const spin = new THREE.Vector3(rand(-6, 6), rand(-4, 4), rand(-6, 6)), r0 = c.rotation.clone();
    tween(1.4, (k) => {
      const t = k * 1.4;
      c.position.set(p.x + vx * t, Math.max(FLOOR_Y + 0.1, p.y + vy * t - 7 * t * t), p.z + vz * t);
      c.rotation.set(r0.x + spin.x * t, r0.y + spin.y * t, r0.z + spin.z * t);
    }, () => world.remove(c));
  }
  function checkStuck() {
    if (S.over || !G.stuck(st)) return;
    S.over = true;
    setTimeout(() => offerRescue(), 450 * ANIM);
  }

  // ---------- boosters ----------
  function useHint() {
    if (S.state !== 'play' || S.over || S.busy) return;
    const sol = G.solve(st, 20000);
    if (!sol || !sol.length) { toast(T('nbn_hint_none')); sfx.bad(); return; }
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    S.usedHint = true;
    save.stats.hints++;
    if (S.sel >= 0) { lift(S.sel, false); S.sel = -1; }
    S.hint = sol[0];
    S.hintUntil = clock.elapsedTime + 4;
    sfx.hint();
    refreshBolts();
    renderHud();
  }
  function useUndo() {
    if (S.state !== 'play' || S.over || S.busy) return;
    if (!undos.length) { toast(T('nbn_undo_none')); sfx.bad(); return; }
    if (!payBooster('undo', UNDO_COST)) return;
    const prev = undos.pop();
    // keep what was already seen: a hidden unit never moves, so it stays hidden only if it still is now
    prev.bolts.forEach((t, i) => { t.h = t.h.map((x, k) => x && st.bolts[i].h[k] === true); });
    prev.moves = st.moves + 1; // an undo counts as a move
    st = prev;
    if (S.sel >= 0) { lift(S.sel, false); S.sel = -1; }
    S.hint = null;
    refreshBolts();
    sfx.coin();
    renderHud();
  }
  function useBolt() {
    if (S.state !== 'play' || S.busy) return;
    if (S.extraBolt) { toast(T('nbn_bolt_used')); sfx.bad(); return; }
    if (!payBooster('bolt', BOLT_COST)) return;
    addBolt();
  }
  function addBolt() {
    S.extraBolt = true;
    st.bolts.push({ cap: st.C, u: [], h: [], lock: 0, key: -1 });
    if (S.sel >= 0) S.sel = -1;
    S.hint = null;
    buildBoard();
    layout();
    sfx.unlock();
    renderHud();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('nbn_not_enough')); sfx.bad(); return false; }
    saveGame();
    return true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-undo').onclick = () => useUndo();
  $('b-bolt').onclick = () => useBolt();

  // ---------- starting runs ----------
  // Rush: more colours every set, and plates, padlocks or rusty nuts now and then
  const rushSpec = (wave) => ({ n: Math.min(12, 3 + wave), C: 4, seed: hash('rush' + Math.random()), hidden: wave > 4 && wave % 3 === 0,
    plates: wave > 3 && wave % 3 === 1 ? [1] : [], spares: wave > 3 && wave % 3 === 2 ? [{ cap: 4 }, { cap: 4, key: true }] : [{ cap: 4 }, { cap: 4 }],
    look: CHAPTERS[(wave - 1) % CHAPTERS.length].look });
  function dailySpec() {
    const day = Math.floor(new Date(dayStr() + 'T00:00:00').getTime() / 86400000);
    return { n: 10, C: 4, seed: hash('daily' + dayStr()), hidden: false, spares: [{ cap: 4 }, { cap: 4 }], look: CHAPTERS[day % CHAPTERS.length].look };
  }
  const bundleOf = (look) => LOOKS[look].bundle;
  function newDeal(spec) {
    return G.build(spec);
  }
  async function beginRun(mode, L) {
    const spec = L ? Object.assign(specOf(L), { look: CHAPTERS[L.ch - 1].look }) : mode === 'daily' ? dailySpec() : rushSpec(1);
    $('loading').classList.remove('hidden');
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    const deal = newDeal(spec);
    $('loading').classList.add('hidden');
    if (!deal) { toast('…'); return; }
    Object.assign(S, { state: 'play', mode, level: L || null, time: 0, started: false, score: 0, rescued: false, over: false, paused: false, wave: 1,
      sel: -1, hint: null, busy: false, usedHint: false, extraBolt: false, tut: 0 });
    st = deal;
    S.moveCap = L && L.limit ? moveLimit(st.par) : 0;
    S.limit = mode === 'rush' ? 120 : 0;
    undos = [];
    if (S.look !== spec.look || !room.children.length) setLook(spec.look);
    buildBoard();
    layout();
    camSnap = true;
    introBolts();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
  }
  // the tubes drop into the racks one after another
  function introBolts() {
    boltObjs.forEach((o, i) => {
      const y = o.base.y;
      o.root.position.y = y + 5;
      tween(0.35, (k) => { o.root.position.y = y + 5 * (1 - k) * (1 - k); }, null, i * 0.04);
    });
  }
  async function nextWave() {
    S.wave++;
    save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
    const spec = rushSpec(S.wave);
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    const deal = newDeal(spec);
    if (!deal) return;
    st = deal;
    S.limit += 25;
    undos = [];
    S.sel = -1;
    S.hint = null;
    S.extraBolt = false;
    if (S.look !== spec.look) setLook(spec.look);
    buildBoard();
    layout();
    introBolts();
    S.over = false;
    renderHud();
  }
  function boardDone() {
    if (S.state !== 'play') return;
    if (S.mode === 'rush') {
      const bonus = 50 * S.wave;
      S.score += bonus;
      showCombo(T('nbn_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      sfx.win();
      nextWave();
      return;
    }
    finish({ win: true });
  }
  function introHint() {
    const L = S.level;
    if (!L || st.moves >= 2) return null;
    if (L.tutorial) return S.tut === 0 ? T(isTouch ? 'nbn_tut1_touch' : 'nbn_tut1') : T('nbn_tut2');
    if (L.ch === 1 && L.n === 2) return T('nbn_tut3');
    if (L.n > 2) return null;
    return T(['', '', 'nbn_intro_plates', 'nbn_intro_short', 'nbn_intro_padlock', 'nbn_intro_moves'][L.ch]);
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
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(st.par, moves);
        if (stars === 3) { save.stats.fast++; bump('fast', 1); }
        if (!S.usedHint) save.stats.nohint++;
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nbn_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.moves[L.id] || moves < save.moves[L.id]) save.moves[L.id] = moves;
        lines.push(T('nbn_par', { n: st.par + 1 }));
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nbn_unlocked_ch', { t: T(c.key) })); });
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
      lines.push(T('nbn_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nbn_daily_bonus', { c: 100 })); }
        if (!save.daily.best || moves < save.daily.best) save.daily.best = moves;
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nbn_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nbn_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('nbn_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('nbn_daily_done') : T('nbn_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? T('nbn_moves_n', { n: moves }) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('nbn_new_best') : S.mode === 'daily' && save.daily.best ? T('nbn_daily_best', { n: save.daily.best })
      : S.mode === 'rush' ? T('nbn_best', { n: fmt(save.best) }) : L && save.moves[L.id] ? T('nbn_best_moves', { n: save.moves[L.id] }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nbn_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nbn_retry') : T('nbn_again');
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
  // no pours left: a free extra tube once per run (if not used yet), else the run ends
  function offerRescue() {
    if (S.state !== 'play') return;
    if (S.rescued || S.extraBolt) { finish({ win: false, reason: T('nbn_lose_stuck') }); return; }
    $('rs-title').textContent = T('nbn_lose_stuck');
    $('rs-text').textContent = T('nbn_rescue_text');
    $('rs-yes').textContent = T('nbn_rescue_yes');
    $('rs-no').textContent = T('nbn_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    S.rescued = true;
    S.over = false;
    addBolt();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('nbn_lose_stuck') });
  };
  function reportRun(o, stars, moves) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: moves, board: 'neon-bolts-nuts-daily', boardName: 'Neon Bolts & Nuts · ' + T('nbn_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nbn_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-bolts-nuts-daily', name: 'Neon Bolts & Nuts · ' + T('nbn_daily_t') } : { id: 'neon-bolts-nuts', name: 'Neon Bolts & Nuts' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const done = G.doneCount(st);
    if (S.mode === 'level') {
      $('goal').innerHTML = `🔩 ${T('nbn_sorted', { a: done, b: st.n })}`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('nbn_rush')} · ${T('nbn_wave', { n: S.wave })}`;
      $('lvl-name').textContent = T('nbn_sorted', { a: done, b: st.n });
    } else {
      $('goal').innerHTML = `📅 ${T('nbn_daily_t')}`;
      $('lvl-name').textContent = T('nbn_sorted', { a: done, b: st.n });
    }
    // the middle: moves (and the limit) in levels and the daily, the clock in Rush
    if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('score').style.display = '';
      $('best').textContent = T('nbn_best', { n: fmt(save.best) });
    } else {
      $('clock').textContent = S.moveCap ? `${st.moves}/${S.moveCap}` : String(st.moves);
      $('clock').classList.toggle('low', !!S.moveCap && S.moveCap - st.moves <= 3);
      $('score').textContent = T('nbn_moves');
      $('score').style.display = '';
      $('best').textContent = S.mode === 'level' ? T('nbn_par', { n: st.par + 1 }) : save.daily.date === dayStr() && save.daily.best ? T('nbn_daily_best', { n: save.daily.best }) : '';
    }
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-undo', 'undo', UNDO_COST);
    set('b-bolt', 'bolt', BOLT_COST);
    $('b-bolt').classList.toggle('used', S.extraBolt);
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

  // ---------- menu: a workshop pegboard ----------
  function decorateMenuBoard() {
    // a mixed set of bolts waits on the workbench in the menu
    const tall = window.innerWidth / window.innerHeight < 0.8; // one row on a phone held upright
    st = newDeal({ n: tall ? 3 : 6, C: 4, seed: hash(dayStr()), spares: tall ? [{ cap: 4 }] : [{ cap: 4 }, { cap: 4 }] }) || st;
    S.sel = -1;
    S.hint = null;
    buildBoard();
    layout();
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    if (S.look !== 'garage' || !room.children.length) setLook('garage');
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
    $('m-level').textContent = T('nbn_level_short', { n: li.level });
    $('m-xp').textContent = T('nbn_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nbn_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nbn_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nbn_level_n', { id: L.id })}`;
    $('play-n').textContent = LEVELS.indexOf(L) + 1;
    $('endless-t').textContent = T('nbn_rush');
    $('daily-t').textContent = T('nbn_daily');
    $('endless-s').textContent = save.best ? T('nbn_best', { n: fmt(save.best) }) : T('nbn_rush_s');
    $('daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nbn_daily_best', { n: save.daily.best }) : T('nbn_daily_s');
    $('settings-t').textContent = T('nbn_settings_title');
    $('order-stamp').textContent = T('nbn_stamp');
    $('nav-levels-t').textContent = T('nbn_nav_levels');
    $('nav-quests-t').textContent = T('nbn_nav_quests');
    $('nav-shop-t').textContent = T('nbn_nav_shop');
    $('nav-awards-t').textContent = T('nbn_nav_awards');
    $('nav-board-t').textContent = T('nbn_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('nbn_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nbn_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nbn_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nbn_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nbn_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nbn_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nbn_daily_best', { n: save.daily.best }) : T('nbn_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('clip-t').textContent = T('nbn_notes');
    $('credits').textContent = T('nbn_credits');
    $('p-title').textContent = T('nbn_pause');
    $('p-resume').textContent = T('nbn_resume');
    $('p-restart').textContent = T('nbn_restart');
    $('p-quit').textContent = T('nbn_quit');
    for (const [id, key] of [['home-btn', 'nbn_home'], ['hub-btn', 'nbn_all_games'], ['b-hint', 'nbn_boost_hint'], ['b-undo', 'nbn_boost_undo'], ['b-bolt', 'nbn_boost_bolt']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nbn_menu');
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
      let h = `<h2>🗺️ ${T('nbn_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('nbn_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nbn_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const tag = L.limit ? '🎯' : L.plates.length ? '🔩' : L.keys || L.spares.some((x) => x.key) ? '🔒' : L.hidden ? '❔' : L.spares.some((x) => x.cap < L.C) ? '🪛' : '';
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nbn_claimed') : T('nbn_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nbn_quests_title')}</h2><h3>${T('nbn_daily_q')} <small style="opacity:.6;font-size:12px">${T('nbn_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nbn_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nbn_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'colors';
      let h = `<h2>🛍️ ${T('nbn_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['colors', 'racks', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nbn_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nbn_in_use') : owned ? T('nbn_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'colors') for (const p of PALETTES) h += item('palette', p, T('nbn_pal_' + p.id), `<div class="sw">${p.c.slice(0, 8).map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'racks') for (const r of RACKS) h += item('rack', r, T('nbn_rack_' + r.id), `<div class="sw"><i style="background:${r.col};height:40%;align-self:flex-end"></i></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price] of [['hint', '💡', 100], ['undo', '↩️', 150], ['bolt', '🔩', 250]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}"><span class="em">${em}</span>${T('nbn_boost_' + kind)}<br><small><span class="coin"></span> ${price} · ${T('nbn_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { palette: PALETTES, rack: RACKS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nbn_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nbn_bought'));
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
          if (save.coins < price) { toast(T('nbn_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += kind === 'bolt' ? 1 : 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nbn_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nbn_on'), b = T('nbn_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nbn_settings_title')}</h2>${row('sound', T('nbn_sound'), se.sound)}${row('music', T('nbn_music'), se.music)}
        ${row('symbols', T('nbn_symbols'), se.symbols)}${row('quality', T('nbn_quality'), se.quality === 'high', T('nbn_high'), T('nbn_low'))}${row('shake', T('nbn_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nbn_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nbn_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          if (key === 'symbols') refreshBolts();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('nbn_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  function applyLookItems() {
    nutMats.clear();
    buildBoard();
    layout();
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
    if (S.started && !confirm(T('nbn_home_confirm'))) return;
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
      else if (e.code === 'KeyZ' || e.code === 'Backspace') useUndo();
      else if (e.code === 'KeyT') useBolt();
      else if (/^Digit[1-9]$/.test(e.code)) { const i = +e.code.slice(5) - 1; if (i < st.bolts.length) tapBolt(i); }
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
        finish({ win: false, reason: T('nbn_time_up') });
      }
      if (S.mode === 'rush') {
        const txt = '⏳ ' + fmtTime(S.limit - S.time);
        if ($('clock').textContent !== txt) $('clock').textContent = txt;
        $('clock').classList.toggle('low', S.limit - S.time <= 10);
      }
    }
    // the hinted pair glows for a few seconds
    if (S.hint && t > S.hintUntil) { S.hint = null; refreshBolts(); }
    // the liquid in the menu sways a little
    if (S.state === 'menu') for (const o of boltObjs) o.root.rotation.z = Math.sin(t * 1.2 + o.base.x) * 0.012;
    if (starField) starField.rotation.y = t * 0.004;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook('garage');
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();
  // the other scenes load in the background
  for (const b of ['factory', 'shipyard', 'space', 'toys']) loadBundle(b).catch(() => { /* loaded again when needed */ });

  if (DEBUG) {
    window.NBN_DEBUG = {
      S, save, LEVELS, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, tapBolt, useHint, useUndo, useBolt, offerRescue,
      boltScreen(i) { const o = boltObjs[i]; const v = o.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, o.h * 0.5, 0)).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      solveAll() { const sol = G.solve(st, 60000); if (!sol) return 'none'; for (const [a, b] of sol.slice(0, -1)) G.move(st, a, b); buildBoard(); layout(); renderHud(); const [a, b] = sol[sol.length - 1]; tapBolt(a); tapBolt(b); return sol.length; },
      solve() { const sol = G.solve(st, 20000); if (sol && sol.length) { const [a, b] = sol[0]; tapBolt(a); tapBolt(b); } return sol && sol[0]; },
    };
  }
})();
