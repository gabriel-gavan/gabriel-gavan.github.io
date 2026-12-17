// Neon Mahjong Solitaire: match pairs of free tiles from 3D layouts. 5 chapters of 20 layouts, a Rush mode and a Daily Deal.
// 3D models: KayKit Block Bits (the tiles), Kay Lousberg lanterns, Kenney Furniture, Platformer, Survival and Holiday Kits (CC0),
// a pagoda and bamboo by Poly by Google, a torii by Jacques Fourie and a red lantern by Sophie Kim (CC BY 3.0, via Poly Pizza).
// Tile faces: riichi-mahjong-tiles by FluffyStuff (CC0). All packed into models/ by scripts/pack_models.py.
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
  const EN = window.NMJ_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nmj_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, parTime, limitTime } = window.NMJ_LEVELS;
  const G = window.NMJ_CORE; // the rules (mj.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, UNDO_COST = 60, SHUFFLE_COST = 80;
  // the backs of the tiles (the shop sells them)
  const SKINS = [
    { id: 'jade', price: 0, col: '#1f9a72' },
    { id: 'ocean', price: 400, col: '#2a62c0' },
    { id: 'ruby', price: 600, col: '#c0303e' },
    { id: 'amber', price: 800, col: '#e0901e' },
    { id: 'sakura', price: 1000, col: '#f08ac0' },
    { id: 'ebony', price: 1400, col: '#23232e' },
    { id: 'glass', price: 2000, col: '#9fe8ff', glass: true },
    { id: 'gold', price: 3500, col: '#ffcf4a', metal: true },
  ];
  // the table cloth under the layout
  const TABLES = [
    { id: 'felt', price: 0, col: '#1d5a46' },
    { id: 'lacquer', price: 300, col: '#7a1a22' },
    { id: 'wood', price: 500, col: '#7a4a26' },
    { id: 'navy', price: 700, col: '#1e2a5e' },
    { id: 'neon', price: 1000, col: '#120a2a', glow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonMahjongSave';
  const STAT_KEYS = ['pairs', 'lucky', 'storms', 'hints', 'fast', 'levels', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'boards'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, times: {}, skin: 'jade', table: 'felt',
      owned: { skin: ['jade'], table: ['felt'] }, boosters: { hint: 3, undo: 3, shuffle: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, dim: true },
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
    { id: 'pairs', stat: 'pairs', n: [20, 50, 100], key: 'nmj_q_pairs' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nmj_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nmj_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [500, 1500, 3000], key: 'nmj_q_rush', max: true },
    { id: 'fast', stat: 'fast', n: [1, 2, 4], key: 'nmj_q_fast' },
    { id: 'combo', stat: 'combo', n: [3, 5, 8], key: 'nmj_q_combo', max: true },
    { id: 'lucky', stat: 'lucky', n: [1, 3, 6], key: 'nmj_q_lucky' },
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
    for (const e of done) toast('✅ ' + T('nmj_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.pairs >= 1, 20], ['pairs500', (s) => s.pairs >= 500, 100], ['pairs5000', (s) => s.pairs >= 5000, 400],
    ['lucky25', (s) => s.lucky >= 25, 150], ['storms25', (s) => s.storms >= 25, 150], ['fast25', (s) => s.fast >= 25, 200], ['nohint10', (s) => s.nohint >= 10, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars150', () => totalStars() >= 150, 200], ['stars300', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r10000', (s) => s.bestRush >= 10000, 500], ['boards10', (s) => s.boards >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nmj_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nmj_ach_chapter_d') : T('nmj_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nmj_ach_done', { t: achName(a), c: a[2] }));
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
  scene.fog = new THREE.Fog('#1a1238', 70, 160);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 400);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.45, 1.05); // only emissive things glow
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 30, 50, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 30, 50, 1.6);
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
      if (window.NMJ_KIT) return resolve(window.NMJ_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NMJ_KIT ? resolve(window.NMJ_KIT) : reject(new Error('kit-data')));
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
  // the tile faces: one picture, from the site or (opened from disk) from kit-data.js
  function loadFaces() {
    return new Promise((resolve, reject) => {
      const done = (url) => new THREE.TextureLoader().load(url, resolve, undefined, reject);
      if (location.protocol === 'file:') loadKitData().then((all) => done('data:image/png;base64,' + all['faces.png'])).catch(reject);
      else new THREE.TextureLoader().load('models/faces.png', resolve, undefined, () => loadKitData().then((all) => done('data:image/png;base64,' + all['faces.png'])).catch(reject));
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
  let facesTex;
  try {
    [facesTex] = await Promise.all([loadFaces(), loadBundle('common'), loadBundle('room')]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  facesTex.colorSpace = THREE.SRGBColorSpace;
  facesTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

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

  // ---------- the tiles ----------
  // a tile is TW wide (x), TD deep (z) and TH thick; the grid unit is half a tile
  const TW = 1.0, TD = 1.34, TH = 0.66;
  const IVORY_H = TH * 0.62, BACK_H = TH - IVORY_H - 0.02;
  const ivoryGeo = blockGeometry(kit.common.colored_block_blue, TW * 0.95, IVORY_H, TD * 0.95).g;
  const backGeo = blockGeometry(kit.common.colored_block_blue, TW * 0.95, BACK_H, TD * 0.95).g;
  const FACE_COLS = 8, FACE_ROWS = 5;
  // one plane per face, its UVs on the face's cell of the atlas
  const faceGeos = [];
  for (let f = 0; f < G.FACES; f++) {
    const g = new THREE.PlaneGeometry(TW * 0.82, TD * 0.84);
    g.rotateX(-Math.PI / 2);
    const u0 = (f % FACE_COLS) / FACE_COLS, v1 = 1 - Math.floor(f / FACE_COLS) / FACE_ROWS, du = 1 / FACE_COLS, dv = 1 / FACE_ROWS;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * du, v1 - dv + uv.getY(i) * dv);
    faceGeos.push(g);
  }
  // materials by state: 0 free, 1 covered, 2 selected, 3 hinted
  const STATE_LIGHT = [0.9, 0.58, 1.0, 1.0];
  const faceMats = [0, 1, 2, 3].map((s) => {
    const m = new THREE.MeshStandardMaterial({ map: facesTex, roughness: 0.38, metalness: 0, color: new THREE.Color().setScalar(STATE_LIGHT[s]) });
    if (s === 2) { m.emissive = new THREE.Color('#22c8ff'); m.emissiveIntensity = 0.28; m.emissiveMap = facesTex; }
    if (s === 3) { m.emissive = new THREE.Color('#ffc21a'); m.emissiveIntensity = 0.3; m.emissiveMap = facesTex; }
    m.envMapIntensity = ENV_I;
    return m;
  });
  const ivoryMats = [0, 1, 2, 3].map((s) => {
    const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#f4efe6').multiplyScalar(STATE_LIGHT[s]), roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, map: greyMap });
    if (s === 2) { m.emissive = new THREE.Color('#22c8ff'); m.emissiveIntensity = 0.45; }
    if (s === 3) { m.emissive = new THREE.Color('#ffc21a'); m.emissiveIntensity = 0.45; }
    m.envMapIntensity = ENV_I;
    return m;
  });
  const backMats = new Map();
  function backMat(covered) {
    const sk = SKINS.find((s) => s.id === save.skin) || SKINS[0];
    const key = sk.id + (covered ? 'c' : '');
    if (backMats.has(key)) return backMats.get(key);
    const col = new THREE.Color(sk.col);
    if (covered) col.multiplyScalar(0.62);
    let m;
    if (sk.glass) m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.08, transmission: covered ? 0 : 0.4, thickness: 0.3, clearcoat: 1 });
    else if (sk.metal) m = new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.8, roughness: 0.3, clearcoat: 0.6 });
    else m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, map: greyMap });
    m.envMapIntensity = ENV_I;
    backMats.set(key, m);
    return m;
  }

  // ---------- the scene of each chapter ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group(); // the chapter's scene around the table
  world.add(room);
  const LOOKS = {
    teahouse: { bg: '#24182e', hemiSky: '#fff1e0', hemiGround: '#5a3a2a', hemi: 0.6, sun: '#ffe9cc', sunI: 1.9, a: '#ff8a4a', b: '#ff4f7a', acc: 26, exp: 0.88, floor: ['floorFull', 3.6], room: 0.62, bundle: 'room' },
    garden: { bg: '#2a3e52', hemiSky: '#effaff', hemiGround: '#3f6a2a', hemi: 0.6, sun: '#fff2d6', sunI: 1.8, a: '#ffd06a', b: '#9affc8', acc: 10, exp: 0.8, ground: '#3f7a32', fog: '#a8cfe8', bundle: 'outdoor' },
    courtyard: { bg: '#3a2c3e', hemiSky: '#ffeede', hemiGround: '#6a5a4a', hemi: 0.75, sun: '#ffe0b8', sunI: 2.2, a: '#ff9a4a', b: '#6ad5ff', acc: 14, exp: 0.84, ground: '#8a8478', floor: ['floor-stone', 4], room: 0.8, fog: '#d8b8a0', bundle: 'outdoor' },
    night: { bg: '#080b22', hemiSky: '#8a9aff', hemiGround: '#1a1030', hemi: 0.42, sun: '#c8d0ff', sunI: 1.2, a: '#ff4a3a', b: '#ffb040', acc: 46, exp: 1.0, ground: '#1f2a3a', floor: ['floor-stone', 4], room: 0.5, stars: true, bundle: 'outdoor', glow: 1.6 },
    temple: { bg: '#2a1020', hemiSky: '#ffe6d6', hemiGround: '#5a2a2a', hemi: 0.62, sun: '#ffd8b0', sunI: 2.0, a: '#ff3a3a', b: '#ffcf4a', acc: 26, exp: 0.84, ground: '#6a3a2a', floor: ['floor-stone', 4], room: 0.7, fog: '#c87a5a', bundle: 'outdoor', glow: 0.8 },
  };
  // props around the table: [model, x, z, rotY, height, y]; the table is up to about 16 x 12 around the middle
  const PROPS = {
    teahouse: [['wall', -12, -19, 0, 16], ['wallWindow', 0, -19, 0, 16], ['wall', 12, -19, 0, 16], ['wallWindow', -24, -19, 0, 16], ['wall', 24, -19, 0, 16],
      ['rugRectangle', 0, 0, 0, 0.1, 0, null, 30], ['bookcaseOpenLow', -16, -16, 0, 4], ['books', -16, -16, 0, 1, 4], ['pottedPlant', 18, -15, 0, 6], ['plantSmall1', -21, -14, 0, 3],
      ['Bamboo_PolyByGoogle', 22, -12, 0, 9], ['Bamboo_PolyByGoogle', -23, -8, 1, 8], ['lampRoundFloor', 20, 4, 0, 9], ['benchCushionLow', -19, 4, Math.PI / 2, 2.6],
      ['tableCoffee', 17, 12, 0.3, 2.2], ['pillow', -15, 12, 0.4, 1], ['pillowLong', 14, -6, -0.2, 1], ['sideTable', -18, -2, 0, 2.6], ['lampSquareTable', -18, -2, 0, 1.6, 2.6],
      ['RedLantern_SophieKim', -10, -16, 0, 3, 9, 'glow'], ['RedLantern_SophieKim', 10, -16, 0, 3, 9, 'glow'], ['HangingLantern_KayLousberg', 0, -17, 0, 2.6, 10, 'glow']],
    garden: [['JapaneseTorii_JacquesFourie', 0, -24, 0, 16], ['Bamboo_PolyByGoogle', -20, -16, 0, 12], ['Bamboo_PolyByGoogle', -24, -10, 1, 10], ['Bamboo_PolyByGoogle', 21, -15, 2, 12],
      ['Bamboo_PolyByGoogle', 25, -6, 0.5, 10], ['tree-tall', -26, 6, 0, 14], ['tree-autumn', 27, 9, 1, 12], ['hedge', -16, 14, 0.3, 2.6], ['hedge', 16, 14, -0.3, 2.6],
      ['flowers', -12, -14, 0, 1.4], ['flowers-tall', 12, -14, 0, 1.8], ['flowers', 24, -6, 0, 1.4], ['rock-a', -18, 2, 0.4, 2], ['rock-flat-grass', 14, 16, 0, 0.8, 0, null, 4],
      ['Lantern_KayLousberg', -9, -17, 0, 3.6, 0, 'glow'], ['Lantern_KayLousberg', 9, -17, 0, 3.6, 0, 'glow'], ['stones', -8, 17, 0, 0.6, 0, null, 5], ['patch-grass-large', 20, -2, 0, 0.6, 0, null, 6]],
    courtyard: [['Pagoda_PolyByGoogle', -22, -22, 0.3, 26], ['Pagoda_PolyByGoogle', 24, -20, -0.2, 22], ['JapaneseTorii_JacquesFourie', 0, -26, 0, 14],
      ['tree-pine', -26, 4, 0, 10], ['tree-pine', 26, 6, 1, 11], ['rocks-large', -18, 14, 0.4, 3], ['rocks-medium', 17, 15, 1, 2], ['bench', -17, 2, Math.PI / 2, 2.2],
      ['bench', 17, 2, -Math.PI / 2, 2.2], ['Lantern_KayLousberg', -12, -16, 0, 4, 0, 'glow'], ['Lantern_KayLousberg', 12, -16, 0, 4, 0, 'glow'], ['Bamboo_PolyByGoogle', -27, -10, 0, 11],
      ['Bamboo_PolyByGoogle', 28, -8, 1, 11], ['rock-b', 12, 18, 0.5, 1.6], ['flowers', -12, 17, 0, 1.4]],
    night: [['Pagoda_PolyByGoogle', 0, -30, 0, 30], ['JapaneseTorii_JacquesFourie', -18, -18, 0.4, 12], ['JapaneseTorii_JacquesFourie', 18, -18, -0.4, 12],
      ['RedLantern_SophieKim', -14, -12, 0, 3, 6, 'glow'], ['RedLantern_SophieKim', 14, -12, 0, 3, 6, 'glow'], ['RedLantern_SophieKim', -20, 0, 0, 3, 5, 'glow'],
      ['RedLantern_SophieKim', 20, 0, 0, 3, 5, 'glow'], ['RedLantern_SophieKim', -16, 12, 0, 3, 5, 'glow'], ['RedLantern_SophieKim', 16, 12, 0, 3, 5, 'glow'],
      ['Lantern_KayLousberg', -8, -16, 0, 4, 0, 'glow'], ['Lantern_KayLousberg', 8, -16, 0, 4, 0, 'glow'], ['Bamboo_PolyByGoogle', -25, -6, 0, 12], ['Bamboo_PolyByGoogle', 25, -6, 1, 12],
      ['lights-red', 0, -18, 0, 1.6, 9, null, 18], ['rocks-medium', -12, 16, 0.6, 1.6]],
    temple: [['JapaneseTorii_JacquesFourie', 0, -20, 0, 15], ['JapaneseTorii_JacquesFourie', 0, -30, 0, 15], ['Pagoda_PolyByGoogle', -26, -24, 0.4, 28], ['Pagoda_PolyByGoogle', 27, -24, -0.4, 24],
      ['RedLantern_SophieKim', -13, -14, 0, 3, 7, 'glow'], ['RedLantern_SophieKim', 13, -14, 0, 3, 7, 'glow'], ['HangingLantern_KayLousberg', -6, -19, 0, 2.6, 9, 'glow'],
      ['HangingLantern_KayLousberg', 6, -19, 0, 2.6, 9, 'glow'], ['Lantern_KayLousberg', -18, 8, 0, 4, 0, 'glow'], ['Lantern_KayLousberg', 18, 8, 0, 4, 0, 'glow'],
      ['tree-pine', -26, 6, 0, 10], ['tree-pine', 27, 8, 1, 11], ['lights-colored', 0, -21, 0, 1.6, 11, null, 16], ['rocks-large', -16, 16, 0.3, 3], ['rocks-large', 17, 16, 1, 2.6]],
  };
  const FLOOR_Y = -3; // the floor, well under the table
  const tableGroup = new THREE.Group(); // the table under the layout
  world.add(tableGroup);
  let starField = null;
  function buildRoom(lookName) {
    room.clear();
    const L = LOOKS[lookName];
    const K = Object.assign({}, kit.common || {}, kit.room || {}, kit[L.bundle] || {});
    if (L.ground) {
      const g = new THREE.Mesh(new THREE.CircleGeometry(110, 48), new THREE.MeshStandardMaterial({ color: L.ground, roughness: 0.95 }));
      g.rotation.x = -Math.PI / 2;
      g.position.y = FLOOR_Y - (L.floor ? 0.4 : 0); // under the floor tiles, so they don't flicker
      g.receiveShadow = true;
      room.add(g);
    }
    const fsrc = L.floor && K[L.floor[0]];
    if (fsrc) {
      const parts = baked(fsrc);
      const box = new THREE.Box3();
      for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
      const sx = L.floor[1] / (box.max.x - box.min.x), sz = L.floor[1] / (box.max.z - box.min.z);
      const n = 16, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(sx, sx, sz);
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
      for (let i = 0; i < 600; i++) { const a = Math.random() * Math.PI * 2, e = rand(0.05, 1.2), r = 140; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.teahouse;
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
    // the room is dimmed a little so the tiles stand out; lanterns glow
    room.traverse((o) => {
      if (!o.isMesh) return;
      let glow = false;
      for (let p = o; p; p = p.parent) if (p.userData.glow) { glow = true; break; }
      o.material = [].concat(o.material).map((m) => m.clone());
      if (o.material.length === 1) o.material = o.material[0];
      for (const m of [].concat(o.material)) {
        m.color.multiplyScalar(L.room || 0.75);
        if (glow && m.emissive) { m.emissive.copy(m.color).lerp(new THREE.Color('#ff7a2a'), 0.4); m.emissiveIntensity = L.glow || 0.5; }
      }
    });
  }

  // ---------- the layout on the table ----------
  const pile = new THREE.Group(); // the tiles
  world.add(pile);
  let tileObjs = []; // tile id -> { root, face, ivory, back }
  let center = { x: 0, z: 0 }, boardW = 6, boardD = 6;
  const tileWorld = (t) => new THREE.Vector3((t.x + 1 - center.x) * TW / 2, t.l * TH + TH / 2, (t.z + 1 - center.z) * TD / 2);

  function buildTable() {
    tableGroup.clear();
    const tb = TABLES.find((x) => x.id === save.table) || TABLES[0];
    const m = new THREE.MeshPhysicalMaterial({ color: tb.col, roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color(tb.col).multiplyScalar(1.6), map: greyMap, envMapIntensity: ENV_I });
    if (tb.glow) { m.emissive = new THREE.Color('#5a2aff'); m.emissiveIntensity = 0.25; }
    const rim = new THREE.MeshPhysicalMaterial({ color: '#3a1e12', roughness: 0.45, clearcoat: 0.6, map: greyMap, envMapIntensity: ENV_I });
    const w = Math.max(boardW + 2.4, 9), d = Math.max(boardD + 2.4, 7);
    const top = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, 0.3, d).g, m);
    top.position.set(0, -0.15, 0);
    top.receiveShadow = true;
    tableGroup.add(top);
    const frame = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w + 0.7, 0.4, d + 0.7).g, rim);
    frame.position.set(0, -0.32, 0);
    frame.receiveShadow = true;
    tableGroup.add(frame);
    const legH = -0.5 - FLOOR_Y;
    const legG = blockGeometry(kit.common.colored_block_blue, 0.6, legH, 0.6).g;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legG, rim);
      leg.position.set(sx * (w / 2 - 0.4), FLOOR_Y + legH / 2, sz * (d / 2 - 0.4));
      tableGroup.add(leg);
    }
  }

  // a tile's 3D object: the ivory top with its face, the coloured back under it
  function makeTile(t) {
    const root = new THREE.Group();
    root.userData.tid = t.id;
    const ivory = new THREE.Mesh(ivoryGeo, ivoryMats[0]);
    ivory.position.y = BACK_H / 2 + 0.01;
    ivory.castShadow = ivory.receiveShadow = true;
    const back = new THREE.Mesh(backGeo, backMat(false));
    back.position.y = -IVORY_H / 2 - 0.01;
    back.castShadow = back.receiveShadow = true;
    const face = new THREE.Mesh(faceGeos[t.f], faceMats[0]);
    face.position.y = ivory.position.y + IVORY_H / 2 + 0.004;
    root.add(ivory, back, face);
    root.position.copy(tileWorld(t));
    const o = { root, ivory, back, face, state: -1 };
    orientFace(o);
    return o;
  }
  // the layout turned a quarter turn (phones held upright): the picture turns back and shrinks to fit the tile sideways
  let turned = false;
  function orientFace(o) {
    o.face.rotation.y = turned ? Math.PI / 2 : 0;
    o.face.scale.setScalar(turned ? 0.73 : 1);
  }
  function buildPile() {
    pile.clear();
    const ts = st.tiles;
    const xs = ts.map((t) => t.x), zs = ts.map((t) => t.z);
    center = { x: (Math.min(...xs) + Math.max(...xs) + 2) / 2, z: (Math.min(...zs) + Math.max(...zs) + 2) / 2 };
    boardW = (Math.max(...xs) - Math.min(...xs) + 2) * TW / 2;
    boardD = (Math.max(...zs) - Math.min(...zs) + 2) * TD / 2;
    camSnap = true;
    tileObjs = ts.map((t) => { const o = makeTile(t); if (t.gone) o.root.visible = false; pile.add(o.root); return o; });
    buildTable();
    refreshTiles();
  }
  // tile colours: free, covered (dimmer), the selected one, the hinted pair
  function setState(o, s) {
    if (o.state === s) return;
    o.state = s;
    o.face.material = faceMats[s];
    o.ivory.material = ivoryMats[s];
    o.back.material = backMat(s === 1);
  }
  function refreshTiles() {
    for (const t of st.tiles) {
      const o = tileObjs[t.id];
      if (!o || t.gone) continue;
      const free = G.isFree(st, t);
      let s = free || !save.settings.dim ? 0 : 1;
      if (S.hint && S.hint.includes(t.id)) s = 3;
      if (S.sel === t.id) s = 2;
      setState(o, s);
      const want = tileWorld(t).y + (S.sel === t.id ? 0.18 : 0);
      o.root.position.y = want;
    }
  }

  // ---------- layout: the tiles framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 20, camSnap = true;
  const viewTarget = new THREE.Vector3();
  let viewDist = 20, menuShift = 0;
  const PITCH = THREE.MathUtils.degToRad(60);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset(); // the fit is measured without the menu's shift (placeCamera puts it back)
    camera.updateProjectionMatrix();
    // a phone held upright turns a wide layout a quarter turn, so it fills the screen; the pictures stay upright
    const rot = aspect < 0.85 && boardW > boardD * 1.1;
    if (rot !== turned) { turned = rot; for (const o of tileObjs) orientFace(o); }
    pile.rotation.y = tableGroup.rotation.y = turned ? -Math.PI / 2 : 0;
    pile.updateMatrixWorld(true);
    // fit every tile between the HUD (top) and the boosters (bottom)
    const pts = [];
    for (const t of st.tiles) {
      const c = tileWorld(t);
      for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
        pts.push(pile.localToWorld(new THREE.Vector3(c.x + dx * TW, c.y + TH / 2, c.z + dz * TD)), pile.localToWorld(new THREE.Vector3(c.x + dx * TW, c.y - TH / 2, c.z + dz * TD)));
      }
    }
    if (!pts.length) pts.push(new THREE.Vector3(-4, 0, -3), new THREE.Vector3(4, 0, 3));
    camTarget.set(0, 0.3, 0);
    const top = 1 - 2 * (isTouch && aspect < 1 ? 118 : 96) / h, bottom = -1 + 2 * (aspect < 1 ? 96 : 84) / h;
    const fits = (d) => {
      placeCam(d, 0);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY <= top && minY >= bottom && maxX <= 0.97 && minX >= -0.97, minY, maxY };
    };
    // the closest camera that shows everything, then the picture centred in the free band
    const up = new THREE.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH));
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 3; pass++) {
      let lo = 3, hi = 120;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = hi;
      const f = fits(camDist);
      camTarget.addScaledVector(up, -((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH);
    }
    sun.position.set(-10, 28, 16);
    sun.target.position.set(0, 0, 1);
    accentA.position.set(-12, 7, 8);
    accentB.position.set(12, 7, -8);
  }
  function placeCam(d, yaw, tg = camTarget) {
    camera.position.set(tg.x + Math.sin(yaw) * Math.cos(PITCH) * d, tg.y + Math.sin(PITCH) * d, tg.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.12) * 0.4 : 0;
    const d = camDist * (menu ? 1.35 : 1);
    if (camSnap) { viewDist = d; viewTarget.copy(camTarget); camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5); viewDist += (d - viewDist) * k; viewTarget.lerp(camTarget, k); }
    placeCam(viewDist, yaw, viewTarget);
    // the menu's tile column sits on the right of wide screens: show the table to the left of it
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 0.17 : 0;
    menuShift += (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    if (Math.abs(menuShift) > 0.002) camera.setViewOffset(w, h, menuShift * w, 0, w, h);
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
  const pMat = new THREE.PointsMaterial({ size: 0.34, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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

  // ---------- sound: small synth effects and a soft pentatonic loop ----------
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
    // a calm loop on the pentatonic scale
    const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
    const melody = [4, 3, 2, 3, 5, 4, 2, 1, 0, 1, 2, 4, 3, 2, 1, 0];
    const bass = [57, 55, 53, 55];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 4 === 0) tone(mtof(bass[bar] - 12), 1.6, 'triangle', 0.05, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(69 + PENTA[melody[(s + bar * 3) % 16]]), 0.7, 'sine', 0.05, t, null, musicBus);
        if (s === 6 || s === 14) tone(mtof(81 + PENTA[(bar + s) % 5]), 0.3, 'triangle', 0.025, t, null, musicBus);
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
      // tiles click like ivory
      select() { tone(1900, 0.04, 'square', 0.05); tone(950, 0.07, 'triangle', 0.12, 0.01); },
      bad() { tone(160, 0.15, 'sawtooth', 0.1, 0, 120); },
      match(combo) {
        const base = 67 + Math.min(combo, 8) * 2;
        [0, 2, 4, 7].forEach((s, i) => tone(mtof(base + PENTA[s % 8]), 0.2, 'triangle', 0.14, i * 0.05));
        tone(2100, 0.05, 'square', 0.05);
      },
      hint() { tone(1320, 0.12, 'sine', 0.12); tone(1760, 0.18, 'sine', 0.1, 0.1); },
      shuffle() { for (let i = 0; i < 8; i++) tone(1200 + (i % 3) * 300, 0.04, 'square', 0.04, i * 0.04); },
      storm() { tone(220, 0.7, 'sawtooth', 0.08, 0, 880); tone(330, 0.7, 'sine', 0.08, 0.1, 990); },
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
    level: null, look: 'teahouse', time: 0, limit: 0, started: false, score: 0, combo: 0, lastMatch: -9,
    shake: 0, rescued: false, over: false, wave: 0, pairs: 0, bestCombo: 0, tut: 0, sel: -1, hint: null, hintUntil: 0, storm: 0, usedHint: false,
  };
  let st = { tiles: [], picks: 0, cleared: 0 };
  let undos = []; // states before each match, newest last

  // ---------- input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitTile(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pile.children, true);
    for (const h of hits) {
      let o = h.object;
      while (o && o.userData.tid == null) o = o.parent;
      if (!o) continue;
      const t = st.tiles[o.userData.tid];
      if (!t || t.gone) continue;
      // a ray that grazes a covered tile may still pass over a free one: prefer free tiles under the pointer
      if (!G.isFree(st, t)) {
        const alt = hits.map((x) => { let q = x.object; while (q && q.userData.tid == null) q = q.parent; return q && st.tiles[q.userData.tid]; })
          .find((u) => u && !u.gone && G.isFree(st, u));
        if (alt) return alt.id;
      }
      return t.id;
    }
    return -1;
  }
  let hover = -1;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.over || S.paused) return;
    sfx.init();
    const id = hitTile(e);
    if (id < 0) { if (S.sel >= 0) { S.sel = -1; refreshTiles(); } return; }
    tapTile(id);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const id = S.state === 'play' && !S.over ? hitTile(e) : -1;
    const fid = id >= 0 && G.isFree(st, st.tiles[id]) ? id : -1;
    if (fid === hover) return;
    if (hover >= 0 && tileObjs[hover] && hover !== S.sel && !st.tiles[hover].gone) tileObjs[hover].root.position.y = tileWorld(st.tiles[hover]).y;
    hover = fid;
    if (hover >= 0 && hover !== S.sel) tileObjs[hover].root.position.y = tileWorld(st.tiles[hover]).y + 0.08;
    renderer.domElement.style.cursor = hover >= 0 ? 'pointer' : '';
  });

  // ---------- tapping ----------
  function tapTile(id) {
    const t = st.tiles[id];
    if (!G.isFree(st, t)) { sfx.bad(); wiggle(id); if (S.level && S.level.tutorial && S.tut < 2) showHint(T('nmj_tut_blocked')); return; }
    if (!S.started) S.started = true;
    if (S.sel === id) { S.sel = -1; sfx.click(); refreshTiles(); return; }
    if (S.sel >= 0 && G.canMatch(st.tiles[S.sel], t)) { matchPair(S.sel, id); return; }
    if (S.sel >= 0) wiggle(S.sel);
    S.sel = id;
    if (S.tut === 0) S.tut = 1;
    sfx.select();
    refreshTiles();
    renderHud();
  }
  function matchPair(a, b) {
    undos.push(G.clone(st));
    if (undos.length > 60) undos.shift();
    const A = st.tiles[a], B = st.tiles[b];
    const lucky = A.f >= G.LUCKY;
    G.match(st, a, b);
    S.sel = -1;
    S.hint = null;
    hover = -1;
    S.tut = 2;
    const now = clock.elapsedTime;
    S.combo = now - S.lastMatch < 4 ? S.combo + 1 : 1;
    S.lastMatch = now;
    S.bestCombo = Math.max(S.bestCombo, S.combo);
    S.pairs++;
    save.stats.pairs++;
    bump('pairs', 1);
    bump('combo', S.combo);
    if (lucky) { save.stats.lucky++; bump('lucky', 1); toast('🍀 ' + T('nmj_lucky_pair')); }
    const pts = (lucky ? 30 : 10) * S.combo;
    S.score += pts;
    if (S.mode === 'rush') S.limit += lucky ? 6 : 3;
    sfx.match(S.combo);
    if (S.combo >= 2) showCombo(T('nmj_combo', { n: S.combo }), ['#6bff9e', '#ffd34d', '#ff6ad5', '#22e6ff'][S.combo % 4]);
    flyAway([a, b], pts, lucky);
    refreshTiles();
    renderHud();
    afterMatch();
  }
  // the two tiles rise, meet over the middle and burst
  function flyAway(ids, pts, lucky) {
    const objs = ids.map((id) => tileObjs[id].root);
    const from = objs.map((o) => o.position.clone());
    const mid = from[0].clone().add(from[1]).multiplyScalar(0.5);
    mid.y = Math.max(from[0].y, from[1].y) + 1.4;
    tween(0.32, (k) => {
      const e = k * k * (3 - 2 * k);
      objs.forEach((o, i) => {
        o.position.lerpVectors(from[i], mid, e);
        o.position.y += Math.sin(k * Math.PI) * 0.6;
        o.position.x += (i ? 1 : -1) * 0.35 * (1 - e);
        o.rotation.z = (i ? -1 : 1) * e * 0.5;
      });
    }, () => {
      for (const o of objs) o.visible = false;
      const wmid = pile.localToWorld(mid.clone());
      burst(wmid, lucky ? '#6bff9e' : '#ffe36a', lucky ? 34 : 22, 4.5);
      popText('+' + pts, wmid, lucky ? '#6bff9e' : '#ffe36a');
    });
  }
  function afterMatch() {
    if (G.won(st)) { S.over = true; setTimeout(() => boardDone(), 600 * ANIM + 50); return; }
    // shuffle storms: every few pairs the wind mixes the tiles left
    if (S.storm) {
      S.stormLeft--;
      if (S.stormLeft <= 0) { S.stormLeft = S.storm; setTimeout(() => storm(), 380 * ANIM); return; }
    }
    checkStuck();
  }
  function checkStuck() {
    if (S.over || !G.stuck(st)) return;
    S.over = true;
    setTimeout(() => offerRescue(), 500 * ANIM);
  }
  function storm() {
    if (S.state !== 'play') return;
    save.stats.storms++;
    sfx.storm();
    showCombo('🌪️ ' + T('nmj_storm'), '#9ad8ff');
    S.shake = save.settings.shake ? 0.3 : 0;
    remix();
    checkStuck();
  }
  // new places for the faces left: a solvable reshuffle with a little spin
  function remix() {
    G.reshuffle(st, Math.random);
    S.sel = -1;
    S.hint = null;
    for (const t of st.tiles) {
      if (t.gone) continue;
      const o = tileObjs[t.id];
      o.face.geometry = faceGeos[t.f];
      const r = o.root;
      tween(0.4, (k) => { r.rotation.y = (1 - easeOutBack(k)) * Math.PI; }, () => { r.rotation.y = 0; }, Math.random() * 0.15);
    }
    refreshTiles();
    renderHud();
  }
  function wiggle(id) {
    const o = tileObjs[id];
    if (!o) return;
    const r = o.root, x0 = tileWorld(st.tiles[id]).x;
    tween(0.25, (k) => { r.position.x = x0 + Math.sin(k * Math.PI * 4) * 0.06 * (1 - k); }, () => { r.position.x = x0; });
  }

  // ---------- boosters ----------
  function useHint() {
    if (S.state !== 'play' || S.over) return;
    const p = G.bestPair(st);
    if (!p) { sfx.bad(); return; }
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    S.usedHint = true;
    save.stats.hints++;
    S.hint = p;
    S.hintUntil = clock.elapsedTime + 3;
    sfx.hint();
    refreshTiles();
    renderHud();
  }
  function useUndo() {
    if (S.state !== 'play' || S.over) return;
    if (!undos.length) { toast(T('nmj_undo_none')); sfx.bad(); return; }
    if (!payBooster('undo', UNDO_COST)) return;
    st = undos.pop();
    S.sel = -1;
    S.hint = null;
    // the tiles that came back fall into place again
    for (const t of st.tiles) {
      const o = tileObjs[t.id];
      if (t.gone || o.root.visible) continue;
      o.root.visible = true;
      o.root.rotation.set(0, 0, 0);
      o.face.geometry = faceGeos[t.f];
      const p = tileWorld(t);
      o.root.position.set(p.x, p.y + 2, p.z);
      tween(0.25, (k) => { o.root.position.y = p.y + 2 * (1 - k) * (1 - k); });
    }
    for (const t of st.tiles) if (!t.gone) tileObjs[t.id].face.geometry = faceGeos[t.f];
    refreshTiles();
    sfx.coin();
    renderHud();
  }
  function useShuffle() {
    if (S.state !== 'play' || S.over) return;
    if (!payBooster('shuffle', SHUFFLE_COST)) return;
    undos = [];
    sfx.shuffle();
    remix();
    checkStuck();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('nmj_not_enough')); sfx.bad(); return false; }
    saveGame();
    return true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-undo').onclick = () => useUndo();
  $('b-shuffle').onclick = () => useShuffle();

  // ---------- starting runs ----------
  // Rush: small layouts one after another, growing
  const RUSH_POOL = [
    (w) => ({ layout: 'pyramid', p: { w: 4 + Math.min(4, w), h: 3 + Math.min(2, w >> 1), layers: 2 + Math.min(2, w >> 1), step: 1 } }),
    (w) => ({ layout: 'diamond', p: { n: 5 + 2 * Math.min(2, w >> 1), layers: 2 + Math.min(1, w >> 2) } }),
    (w) => ({ layout: 'towers', p: { w: 6 + Math.min(2, w >> 1), h: 4, height: 1 + Math.min(2, w >> 1), at: [[-4, -2], [4, 2]] } }),
    (w) => ({ layout: 'bridges', p: { n: 3 + Math.min(1, w >> 2), layers: 2, gap: 7 + Math.min(3, w >> 1), arch: w > 2, rails: w > 3 } }),
    (w) => ({ layout: 'butterfly', p: { wing: [2, 3, 3 + Math.min(1, w >> 2), 3, 2], body: 4, layers: 1 + Math.min(1, w >> 2) } }),
    (w) => ({ layout: 'dragon', p: { len: 8 + Math.min(6, w), waves: 1.5, amp: 1 + Math.min(1, w >> 2), height: 2 + Math.min(1, w >> 2), head: 2 } }),
  ];
  function rushSpec(wave) {
    const base = RUSH_POOL[(wave - 1) % RUSH_POOL.length](wave);
    return Object.assign(base, { seed: hash('rush' + Math.random()), types: Math.min(30, 6 + wave * 3), lucky: wave > 2 ? 1 : 0, look: CHAPTERS[(wave - 1) % CHAPTERS.length].look });
  }
  const DAILY_POOL = [
    { layout: 'turtle', p: { rows: [8, 8, 10, 10, 8, 8], shell: [4, 2], cap: true, wings: 2 } },
    { layout: 'pyramid', p: { w: 9, h: 5, layers: 4, step: 1 } },
    { layout: 'towers', p: { w: 10, h: 6, height: 3, at: [[-8, -4], [8, -4], [-8, 4], [8, 4], [0, 0]] } },
    { layout: 'bridges', p: { n: 5, layers: 3, gap: 10, arch: true, rails: true } },
    { layout: 'dragon', p: { len: 16, waves: 2, amp: 2, height: 4, head: 3 } },
    { layout: 'butterfly', p: { wing: [2, 4, 5, 5, 5, 4, 2], body: 6, layers: 2 } },
    { layout: 'fortress', p: { w: 10, h: 7, keep: 3, hall: 3 } },
  ];
  function dailySpec() {
    const day = Math.floor(new Date(dayStr() + 'T00:00:00').getTime() / 86400000);
    const base = DAILY_POOL[day % DAILY_POOL.length];
    return Object.assign({}, base, { seed: hash('daily' + dayStr()), types: 28, lucky: 1, look: CHAPTERS[day % CHAPTERS.length].look });
  }
  const bundleOf = (look) => LOOKS[look].bundle;
  async function beginRun(mode, L) {
    const spec = L ? Object.assign({ look: CHAPTERS[L.ch - 1].look }, L) : mode === 'daily' ? dailySpec() : rushSpec(1);
    $('loading').classList.remove('hidden');
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    $('loading').classList.add('hidden');
    Object.assign(S, { state: 'play', mode, level: L || null, time: 0, started: false, score: 0, combo: 0, lastMatch: -9,
      rescued: false, over: false, paused: false, wave: 1, pairs: 0, bestCombo: 0, tut: 0, sel: -1, hint: null, storm: spec.storm || 0, stormLeft: spec.storm || 0, usedHint: false });
    st = G.build(spec);
    S.limit = L && L.timer ? limitTime(st.tiles.length) : mode === 'rush' ? 90 : 0;
    undos = [];
    if (S.look !== spec.look || !room.children.length) setLook(spec.look);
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
      tween(0.35, (k) => { o.root.position.y = y + 6 * (1 - k) * (1 - k); }, null, t.l * 0.12 + Math.random() * 0.2);
    }
  }
  // Rush: the next layout drops when one is cleared
  async function nextWave() {
    S.wave++;
    save.stats.boards = Math.max(save.stats.boards, S.wave - 1);
    const spec = rushSpec(S.wave);
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    st = G.build(spec);
    S.limit += 15;
    undos = [];
    S.sel = -1;
    S.hint = null;
    if (S.look !== spec.look) setLook(spec.look);
    buildPile();
    layout();
    introPile();
    S.over = false;
    renderHud();
  }
  function boardDone() {
    if (S.state !== 'play') return;
    if (S.mode === 'rush') {
      const bonus = 50 * S.wave;
      S.score += bonus;
      showCombo(T('nmj_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      sfx.win();
      nextWave();
      return;
    }
    finish({ win: true });
  }
  function introHint() {
    const L = S.level;
    if (!L || S.pairs >= 2) return null;
    if (L.tutorial) return S.tut === 0 ? T(isTouch ? 'nmj_tut1_touch' : 'nmj_tut1') : T('nmj_tut2');
    if (L.ch === 1 && L.n === 2) return T('nmj_tut3');
    if (L.n > 2) return null;
    return T(['', '', 'nmj_intro_lucky', 'nmj_intro_storm', 'nmj_intro_timer', 'nmj_intro_mix'][L.ch]);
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
        if (!S.usedHint) save.stats.nohint = (save.stats.nohint || 0) + 1;
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nmj_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.times[L.id] || secs < save.times[L.id]) save.times[L.id] = secs;
        lines.push(T('nmj_par', { t: fmtTime(parTime(st.tiles.length)) }));
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nmj_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        lines.push(T('nmj_left', { n: G.left(st) }));
        sfx.lose();
      }
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 20) + 5;
      xp += Math.floor(S.score / 10) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('nmj_boards', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nmj_daily_bonus', { c: 100 })); }
        if (!save.daily.best || secs < save.daily.best) save.daily.best = secs;
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; lines.push(T('nmj_left', { n: G.left(st) })); sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nmj_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nmj_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('nmj_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('nmj_daily_done') : T('nmj_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? '⏱ ' + fmtTime(secs) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('nmj_new_best') : S.mode === 'daily' && save.daily.best ? T('nmj_daily_best', { t: fmtTime(save.daily.best) })
      : S.mode === 'rush' ? T('nmj_best', { n: fmt(save.best) }) : L && save.times[L.id] ? T('nmj_best_time', { t: fmtTime(save.times[L.id]) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nmj_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nmj_retry') : T('nmj_again');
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
  // no pairs left: one free shuffle per run, after that a paid one, else the run ends
  let rescueKind = '';
  function offerRescue() {
    if (S.state !== 'play') return;
    const canPay = save.boosters.shuffle > 0 || save.coins >= SHUFFLE_COST;
    if (S.rescued && !canPay) { finish({ win: false, reason: T('nmj_lose_stuck') }); return; }
    rescueKind = S.rescued ? 'paid' : 'free';
    $('rs-title').textContent = T('nmj_lose_stuck');
    $('rs-text').textContent = S.rescued ? T('nmj_rescue_paid', { n: save.boosters.shuffle > 0 ? save.boosters.shuffle : SHUFFLE_COST }) : T('nmj_rescue_text');
    $('rs-yes').textContent = T('nmj_rescue_yes');
    $('rs-no').textContent = T('nmj_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    if (rescueKind === 'paid' && !payBooster('shuffle', SHUFFLE_COST)) { finish({ win: false, reason: T('nmj_lose_stuck') }); return; }
    S.rescued = true;
    S.over = false;
    undos = [];
    sfx.shuffle();
    remix();
    checkStuck();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('nmj_lose_stuck') });
  };
  function reportRun(o, stars, secs) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: secs, board: 'neon-mahjong-daily', boardName: 'Neon Mahjong · ' + T('nmj_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nmj_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-mahjong-daily', name: 'Neon Mahjong · ' + T('nmj_daily_t') } : { id: 'neon-mahjong', name: 'Neon Mahjong' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const left = G.left(st), moves = G.freePairs(st).length;
    if (S.mode === 'level') {
      $('goal').innerHTML = `🀄 ${T('nmj_left_n', { n: left })}`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('nmj_rush')} · ${T('nmj_board_n', { n: S.wave })}`;
      $('lvl-name').textContent = T('nmj_left_n', { n: left });
    } else {
      $('goal').innerHTML = `📅 ${T('nmj_daily_t')}`;
      $('lvl-name').textContent = T('nmj_left_n', { n: left });
    }
    $('moves').textContent = T('nmj_moves', { n: moves }) + (S.storm ? ' · 🌪️ ' + S.stormLeft : '');
    $('score').textContent = S.mode === 'rush' ? fmt(S.score) : '';
    $('score').style.display = S.mode === 'rush' ? '' : 'none';
    renderClock();
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-undo', 'undo', UNDO_COST);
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
    $('best').textContent = S.mode === 'level' ? T('nmj_par', { t: fmtTime(parTime(st.tiles.length)) }) : S.mode === 'rush' ? T('nmj_best', { n: fmt(save.best) })
      : save.daily.date === dayStr() && save.daily.best ? T('nmj_daily_best', { t: fmtTime(save.daily.best) }) : '';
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
    // a layout waiting on the table in the menu, so the scene isn't empty
    st = G.build({ layout: 'turtle', p: { rows: [6, 8, 8, 8, 6], shell: [4, 2], cap: true, wings: 1 }, seed: hash(dayStr()), types: 30, lucky: 1 });
    S.sel = -1;
    S.hint = null;
    buildPile();
    layout();
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    if (S.look !== 'teahouse' || !room.children.length) setLook('teahouse');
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
    $('m-level').textContent = T('nmj_level_short', { n: li.level });
    $('m-xp').textContent = T('nmj_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nmj_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nmj_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nmj_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '⚡ ' + T('nmj_rush');
    $('daily-btn').textContent = '📅 ' + T('nmj_daily');
    $('nav-levels-t').textContent = T('nmj_nav_levels');
    $('nav-quests-t').textContent = T('nmj_nav_quests');
    $('nav-shop-t').textContent = T('nmj_nav_shop');
    $('nav-awards-t').textContent = T('nmj_nav_awards');
    $('nav-board-t').textContent = T('nmj_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('nmj_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nmj_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nmj_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nmj_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nmj_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nmj_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nmj_daily_best', { t: fmtTime(save.daily.best) }) : T('nmj_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nmj_credits');
    $('p-title').textContent = T('nmj_pause');
    $('p-resume').textContent = T('nmj_resume');
    $('p-restart').textContent = T('nmj_restart');
    $('p-quit').textContent = T('nmj_quit');
    for (const [id, key] of [['home-btn', 'nmj_home'], ['hub-btn', 'nmj_all_games'], ['b-hint', 'nmj_boost_hint'], ['b-undo', 'nmj_boost_undo'], ['b-shuffle', 'nmj_boost_shuffle']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nmj_menu');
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
      let h = `<h2>🗺️ ${T('nmj_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('nmj_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nmj_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const tag = L.timer ? '⏳' : L.storm ? '🌪️' : L.lucky ? '🍀' : '';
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nmj_claimed') : T('nmj_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nmj_quests_title')}</h2><h3>${T('nmj_daily_q')} <small style="opacity:.6;font-size:12px">${T('nmj_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nmj_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nmj_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('nmj_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['tiles', 'tables', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nmj_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nmj_in_use') : owned ? T('nmj_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'tiles') for (const s of SKINS) h += item('skin', s, T('nmj_skin_' + s.id), `<div class="sw"><div class="tile" style="--back:${s.col}"></div><div class="tile" style="--back:${s.col}"></div></div>`);
      if (tab === 'tables') for (const s of TABLES) h += item('table', s, T('nmj_table_' + s.id), `<div class="sw" style="background:${s.col};box-shadow:inset 0 0 0 4px #3a1e12"></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price] of [['hint', '💡', 100], ['undo', '↩️', 150], ['shuffle', '🔀', 200]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}"><span class="em">${em}</span>${T('nmj_boost_' + kind)}<br><small><span class="coin"></span> ${price} · ${T('nmj_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { skin: SKINS, table: TABLES }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nmj_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nmj_bought'));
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
          if (save.coins < price) { toast(T('nmj_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nmj_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nmj_on'), b = T('nmj_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nmj_settings_title')}</h2>${row('sound', T('nmj_sound'), se.sound)}${row('music', T('nmj_music'), se.music)}
        ${row('dim', T('nmj_dim'), se.dim)}${row('quality', T('nmj_quality'), se.quality === 'high', T('nmj_high'), T('nmj_low'))}${row('shake', T('nmj_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nmj_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nmj_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          if (key === 'dim') refreshTiles();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('nmj_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  // the shop changes the tile backs and the table
  function applyLookItems() {
    backMats.clear();
    for (const o of tileObjs) o.state = -1;
    buildTable();
    refreshTiles();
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
    if (S.started && !confirm(T('nmj_home_confirm'))) return;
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
      else if (e.code === 'KeyS') useShuffle();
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
    // the clock runs from the first tap; time limits and Rush end the run at zero
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) {
        S.over = true;
        sfx.lose();
        finish({ win: false, reason: S.mode === 'rush' ? T('nmj_time_up') : T('nmj_lose_time') });
      }
      renderClock();
    }
    // the hinted pair pulses for a few seconds
    if (S.hint) {
      if (t > S.hintUntil) { S.hint = null; refreshTiles(); }
      else for (const id of S.hint) { const o = tileObjs[id]; if (o && !st.tiles[id].gone) o.root.position.y = tileWorld(st.tiles[id]).y + 0.06 + Math.sin(t * 9) * 0.06; }
    }
    if (starField) starField.rotation.y = t * 0.005;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook('teahouse');
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();
  // the outdoor scenes load in the background
  loadBundle('outdoor').catch(() => { /* loaded again when needed */ });

  if (DEBUG) {
    window.NMJ_DEBUG = {
      S, save, LEVELS, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, tapTile, useHint, useUndo, useShuffle, offerRescue, storm,
      tileScreen(id) { const v = tileObjs[id].root.getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      solve() { const p = G.bestPair(st); if (p) { tapTile(p[0]); tapTile(p[1]); } return p; },
    };
  }
})();
