// Neon 2048: slide number tiles on a 3D board and merge them up to 2048 and beyond.
// 3D models: KayKit Block Bits and Prototype Bits, Kenney Mini Arcade and Toy Car Kit, a Poly Haven HDRI (all CC0),
// packed into models/ by scripts/pack_models.py. A classic script that loads Three.js with import(), so it also runs from disk.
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
  const EN = window.N2K_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('n2k_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, seeded } = window.N2048_LEVELS;
  const G = window.N2048_CORE; // the rules: slide, merge, spawn (g2048.js)
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const UNDO_COST = 60, HAMMER_COST = 100;

  // tile colour sets: one colour per value, 2 ... 4096 (12 steps), and past that the last one; the shop sells them
  const NEON = ['#5a6cff', '#2fb8ff', '#1fe0c8', '#46f07c', '#b8f03a', '#ffe03a', '#ffb21f', '#ff7a2f', '#ff3f6e', '#ff2fd0', '#b84dff', '#ffd34d'];
  const shade = (cols, f) => cols.map((c) => '#' + new THREE.Color(c).lerp(new THREE.Color(f[0]), f[1]).getHexString());
  const PALETTES = [
    { id: 'neon', price: 0, mat: 'plastic', cols: NEON },
    { id: 'pastel', price: 400, mat: 'plastic', cols: shade(NEON, ['#ffffff', 0.45]) },
    { id: 'candy', price: 700, mat: 'gloss', cols: ['#ff9ec7', '#ff6fa8', '#ff3f86', '#ff1f5a', '#ff6a00', '#ffa000', '#ffd000', '#9be000', '#00e05a', '#00c8ff', '#2f4bff', '#ff2fd0'] },
    { id: 'metal', price: 1200, mat: 'metal', cols: shade(NEON, ['#8a8f99', 0.35]) },
    { id: 'glass', price: 2000, mat: 'glass', cols: NEON },
    { id: 'gold', price: 3500, mat: 'metal', cols: ['#e8d9b0', '#f0d48a', '#f2c860', '#f2b632', '#e6a817', '#ffcf40', '#ffd34d', '#ffe27a', '#d99a00', '#ff9d1f', '#ff7a1f', '#fff0a8'] },
  ];
  // tile styles: cubes of KayKit Block Bits
  const STYLES = [{ id: 'plain', tile: 'colored_block_blue', price: 0 }, { id: 'striped', tile: 'striped_block_blue', price: 300 },
    { id: 'deco', tile: 'decorative_block_blue', price: 600 }, { id: 'crystal', tile: 'glass', price: 900 }];
  const PLATES = [{ id: 'blue', col: '#2c3f96', price: 0 }, { id: 'green', col: '#1f7a4a', price: 250 }, { id: 'white', col: '#d5dae6', price: 400 },
    { id: 'black', col: '#24242e', price: 600 }, { id: 'pink', col: '#a8336f', price: 800 }];
  const valueIndex = (v) => clamp(Math.round(Math.log2(v)) - 1, 0, 11);

  // ---------- save ----------
  const SAVE_KEY = 'neon2048Save';
  const STAT_KEYS = ['merges', 'moves', 'x2', 'smashed', 'bestTile', 'levels', 'endless', 'daily', 'bestEndless', 'starsEarned', 'bought'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, palette: 'neon', style: 'plain', plate: 'blue',
      owned: { palette: ['neon'], style: ['plain'], plate: ['blue'] }, boosters: { undo: 3, hammer: 3 },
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
    { id: 'merges', stat: 'merges', n: [40, 100, 200], key: 'n2k_q_merges' },
    { id: 'moves', stat: 'moves', n: [100, 250, 500], key: 'n2k_q_moves' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'n2k_q_stars' },
    { id: 'tile', stat: 'tile', n: [256, 512, 1024], key: 'n2k_q_tile', max: true },
    { id: 'x2', stat: 'x2', n: [3, 8, 15], key: 'n2k_q_x2' },
    { id: 'endless', stat: 'endlessScore', n: [2000, 6000, 12000], key: 'n2k_q_endless', max: true },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'n2k_q_wins' },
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
    for (const e of done) toast('✅ ' + T('n2k_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.merges >= 1, 20], ['merge500', (s) => s.merges >= 500, 100], ['merge5000', (s) => s.merges >= 5000, 400],
    ['t512', (s) => s.bestTile >= 512, 100], ['t2048', (s) => s.bestTile >= 2048, 300], ['t4096', (s) => s.bestTile >= 4096, 600],
    ['x2_25', (s) => s.x2 >= 25, 150], ['smash10', (s) => s.smashed >= 10, 100],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars90', () => totalStars() >= 90, 200], ['stars180', () => totalStars() >= LEVELS.length * 3, 1000],
    ['e10k', (s) => s.bestEndless >= 10000, 150], ['e50k', (s) => s.bestEndless >= 50000, 500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('n2k_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('n2k_ach_chapter_d') : T('n2k_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('n2k_ach_done', { t: achName(a), c: a[2] }));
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
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a1238');
  scene.fog = new THREE.Fog('#1a1238', 70, 160);
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 200);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.45, 0.97); // only emissive things glow
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2);
  sun.position.set(-9, 22, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  // coloured accent lights that change with each chapter's look
  const accentA = new THREE.PointLight('#ff4fd8', 40, 30, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 40, 30, 1.6);
  scene.add(accentA, accentB);
  const lampLight = new THREE.PointLight('#ffd9a0', 30, 26, 1.6);
  scene.add(lampLight);

  // image-based lighting: the Poly Haven HDRI (or a generated room when the page runs from disk)
  const pmrem = new THREE.PMREMGenerator(renderer);
  function roomEnv() { scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture; }
  roomEnv();
  if (location.protocol !== 'file:') {
    new RGBELoader().load('models/room.hdr', (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    }, undefined, () => { /* keep the generated room */ });
  }

  // ---------- 3D models ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.N2K_KIT) return resolve(window.N2K_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.N2K_KIT ? resolve(window.N2K_KIT) : reject(new Error('kit-data')));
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
  const kit = {};
  const KIT_FILES = ['tiles', 'room'];
  try {
    const loaded = await Promise.all(KIT_FILES.map(loadGlb));
    KIT_FILES.forEach((f, i) => {
      kit[f] = {};
      for (const c of loaded[i].scene.children) kit[f][c.name.replace(/_\d+$/, '')] = c;
    });
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }

  // the HDRI is a bright station: keep reflections subtle
  const ENV_I = 0.45;
  for (const f of KIT_FILES) for (const c of Object.values(kit[f])) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });

  // one model as a single geometry (node transforms baked in)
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
  // a fresh copy of a model, scaled to `size` (its largest horizontal side, or its height with opts.byHeight), on y = 0 and centred
  function modelCopy(src, size, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of bakeGeometry(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || m);
      mesh.castShadow = opts.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(g);
    const s = size / (opts.byHeight ? box.max.y - box.min.y : Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.height = (box.max.y - box.min.y) * s;
    return wrap;
  }
  // a block as one geometry, `width` wide and `height` tall, base at y = 0
  function blockGeometry(src, width, height) {
    const parts = bakeGeometry(src);
    const g = parts[0].g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(width / (b.max.x - b.min.x), height / (b.max.y - b.min.y), width / (b.max.z - b.min.z));
    g.computeVertexNormals();
    return { g, m: parts[0].m };
  }

  // the board: one unit per cell
  const TILE_W = 0.9, TILE_H = 0.42, PLATE_TOP = 0.1;
  const tileGeo = {};
  for (const st of STYLES) tileGeo[st.id] = blockGeometry(kit.tiles[st.tile] || kit.tiles.colored_block_blue, TILE_W, TILE_H).g;
  const stoneBlock = blockGeometry(kit.tiles.stone_dark, TILE_W, TILE_H * 1.35);
  const x2Block = blockGeometry(kit.tiles.metal, TILE_W, TILE_H);

  // the pack's colour texture as grey shades: tinted with a tile colour, each cube keeps its soft edges and stripes
  const greyMap = (() => {
    const src = kit.tiles.colored_block_blue.getObjectByProperty('isMesh', true).material.map;
    const img = src && src.image;
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const l = Math.max(d.data[i], d.data[i + 1], d.data[i + 2]);
      const v = Math.min(255, 40 + l * 1.0);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    g.putImageData(d, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = src.flipY;
    tex.wrapS = src.wrapS; tex.wrapT = src.wrapT;
    return tex;
  })();

  // materials
  const matCache = new Map();
  function tileMat(v) {
    const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
    const idx = valueIndex(v);
    const key = `${pal.id}|${idx}|${save.style}`;
    if (matCache.has(key)) return matCache.get(key);
    const col = new THREE.Color(pal.cols[idx]);
    let m;
    if (pal.mat === 'metal') m = new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.85, roughness: 0.28, clearcoat: 0.5, envMapIntensity: 1.3 });
    else if (pal.mat === 'glass' || save.style === 'crystal') m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.08, transmission: 0.5, thickness: 0.8, ior: 1.45, clearcoat: 1, emissive: col, emissiveIntensity: 0.15 });
    else if (pal.mat === 'gloss') m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
    else m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.2 });
    if (greyMap && save.style !== 'crystal') m.map = greyMap;
    // the big tiles glow
    if (idx >= 8) { m.emissive = col.clone(); m.emissiveIntensity = 0.12 + (idx - 8) * 0.08; }
    m.envMapIntensity = pal.mat === 'metal' ? 1.0 : ENV_I;
    matCache.set(key, m);
    return m;
  }
  // the number on a tile: a canvas texture on a thin plane over its top
  const labelMats = new Map();
  function labelMat(text, color = '#ffffff') {
    const key = text + color;
    if (labelMats.has(key)) return labelMats.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const size = text.length <= 2 ? 150 : text.length === 3 ? 118 : text.length === 4 ? 92 : 74;
    g.font = `900 ${size}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.16; g.strokeStyle = 'rgba(10, 6, 30, .85)';
    g.strokeText(text, 128, 138);
    g.fillStyle = color;
    g.fillText(text, 128, 138);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    labelMats.set(key, m);
    return m;
  }
  const labelGeo = new THREE.PlaneGeometry(TILE_W * 0.92, TILE_W * 0.92);
  labelGeo.rotateX(-Math.PI / 2);
  // a tile as a 3D object: a number tile, a x2 tile or a stone
  function makeTileMesh(t) {
    const g = new THREE.Group();
    let body;
    if (t.k === 's') body = new THREE.Mesh(stoneBlock.g, stoneBlock.m);
    else if (t.k === 'x') body = new THREE.Mesh(x2Block.g, x2Block.m);
    else body = new THREE.Mesh(tileGeo[save.style] || tileGeo.plain, tileMat(t.v));
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    if (t.k !== 's') {
      const label = new THREE.Mesh(labelGeo, t.k === 'x' ? labelMat('×2', '#ffd34d') : labelMat(String(t.v)));
      label.position.y = TILE_H + 0.012;
      label.renderOrder = 2;
      g.add(label);
    }
    g.userData.v = t.v;
    g.userData.k = t.k;
    return g;
  }

  // ---------- the arcade: the board sits on a table in a neon arcade room ----------
  const world = new THREE.Group();
  scene.add(world);
  const roomGroup = new THREE.Group(); // dims with the chapter's light (see setLook)
  world.add(roomGroup);
  const tableProps = new THREE.Group(); // things on the table: only seen in the menu's wider view
  roomGroup.add(tableProps);
  const partyProps = new THREE.Group(); // toy cars and a track for the last chapter and the menu
  roomGroup.add(partyProps);
  let FLOOR_Y = -5;
  function buildRoom() {
    // the table: its top is the board's base (y = 0)
    const table = modelCopy(kit.room.table_medium_long, 16);
    const th = table.userData.height;
    table.position.y = -th;
    roomGroup.add(table);
    FLOOR_Y = -th;
    // the floor: arcade tiles
    const fl = kit.room.floor, fb = new THREE.Box3().setFromObject(fl);
    const tile = 6, n = 8;
    const fg = blockGeometry(fl, tile, (fb.max.y - fb.min.y) / (fb.max.x - fb.min.x) * tile);
    const floor = new THREE.InstancedMesh(fg.g, fg.m, n * n);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) floor.setMatrixAt(k++, m4.makeTranslation((i - n / 2 + 0.5) * tile, FLOOR_Y - 0.02 - (fb.max.y - fb.min.y) / (fb.max.x - fb.min.x) * tile, (j - n / 2 + 0.5) * tile));
    floor.receiveShadow = true;
    roomGroup.add(floor);
    // machines around the table, at the size of the room (a machine is about 2.4 tables tall)
    const H = th * 2.4;
    const put = (name, x, z, rotY, h = H, group = roomGroup) => {
      const src = kit.room[name];
      if (!src) return null;
      const o = modelCopy(src, h, { byHeight: true });
      o.position.set(x, FLOOR_Y, z);
      o.rotation.y = rotY;
      group.add(o);
      return o;
    };
    const back = -19, side = 19;
    ['arcade-machine', 'claw-machine', 'arcade-machine', 'pinball', 'arcade-machine', 'dance-machine', 'arcade-machine'].forEach((m, i) => put(m, -15 + i * 5, back, 0, m === 'pinball' ? H * 0.75 : H));
    ['gambling-machine', 'basketball-game', 'prize-wheel', 'ticket-machine'].forEach((m, i) => put(m, -side, -10 + i * 6.5, Math.PI / 2));
    ['vending-machine', 'air-hockey', 'claw-machine', 'arcade-machine'].forEach((m, i) => put(m, side, -10 + i * 6.5, -Math.PI / 2, m === 'air-hockey' ? H * 0.55 : H));
    put('character-gamer', -9, back + 4.5, 0.3, H * 0.8);
    put('character-employee', 13, 9, -2.2, H * 0.8);
    put('cash-register', 12, 13, -2.6, H * 0.55);
    // a wall behind the machines
    const wall = kit.room['wall-window'] || kit.room.wall, wb = new THREE.Box3().setFromObject(wall);
    const ww = 6;
    for (let i = -4; i <= 4; i++) {
      const o = modelCopy(i % 2 ? kit.room.wall : wall, ww);
      o.scale.y *= (H * 1.5) / o.userData.height;
      o.position.set(i * ww, FLOOR_Y, back - 3);
      roomGroup.add(o);
    }
    // on the table: crates, a barrel and coins (menu view)
    const onTable = (name, x, z, size, rotY = 0) => { const o = modelCopy(kit.room[name], size); o.position.set(x, 0, z); o.rotation.y = rotY; tableProps.add(o); return o; };
    onTable('Box_A', -6.4, -3.5, 1.6, 0.3);
    onTable('Box_B', 6.5, 3.2, 1.4, -0.5);
    onTable('Barrel_A', 6.3, -3.4, 1.1);
    onTable('Coin_A', -6, 3.4, 0.9, 0.6);
    onTable('prizes', -6.3, 0.4, 1.8, 0.4);
    // the party chapter: toy cars racing round a little track on the floor
    const track = [['track-wide-straight', -6, 12, 0], ['track-wide-straight', 0, 12, 0], ['track-wide-straight', 6, 12, 0]];
    for (const [name, x, z, r] of track) { const o = modelCopy(kit.room[name], 6, { shadow: false }); o.position.set(x, FLOOR_Y, z); o.rotation.y = r + Math.PI / 2; partyProps.add(o); }
    const cars = ['vehicle-racer', 'vehicle-speedster', 'vehicle-monster-truck'].map((n2, i) => { const o = modelCopy(kit.room[n2], 2.2); o.position.set(-6 + i * 6, FLOOR_Y + 0.3, 12); o.rotation.y = Math.PI / 2; partyProps.add(o); return o; });
    partyProps.userData.cars = cars;
    const gate = modelCopy(kit.room['gate-finish'], 6.5);
    gate.position.set(9, FLOOR_Y, 12);
    gate.rotation.y = Math.PI / 2;
    partyProps.add(gate);
  }
  buildRoom();

  // the board: a plate per cell in the board colour inside a frame
  const board = new THREE.Group();
  world.add(board);
  let boardN = 4;
  const plateBlock = blockGeometry(kit.tiles.prototype, 0.96, PLATE_TOP);
  const frameBlock = blockGeometry(kit.tiles.bricks_A, 1, PLATE_TOP + 0.22);
  function buildBoard(n = boardN) {
    boardN = n;
    board.clear();
    const pl = PLATES.find((p) => p.id === save.plate) || PLATES[0];
    const plateMat = new THREE.MeshPhysicalMaterial({ color: pl.col, roughness: 0.6, envMapIntensity: ENV_I, map: greyMap });
    const frameMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(pl.col).lerp(new THREE.Color('#ffffff'), 0.3), roughness: 0.6, envMapIntensity: ENV_I });
    const plates = new THREE.InstancedMesh(plateBlock.g, plateMat, n * n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n * n; i++) { const p = cellXZ(i); plates.setMatrixAt(i, m4.makeTranslation(p.x, 0, p.z)); }
    plates.receiveShadow = true;
    board.add(plates);
    const ring = [];
    for (let a = -1; a <= n; a++) for (let b = -1; b <= n; b++) if (a < 0 || b < 0 || a >= n || b >= n) ring.push([a, b]);
    const frame = new THREE.InstancedMesh(frameBlock.g, frameMat, ring.length);
    ring.forEach(([r, c], i) => frame.setMatrixAt(i, m4.makeTranslation(c - (n - 1) / 2, 0, r - (n - 1) / 2)));
    frame.castShadow = frame.receiveShadow = true;
    board.add(frame);
  }
  // cell i of the board, relative to the board
  function cellXZ(i) { const n = boardN; return { x: (i % n) - (n - 1) / 2, z: Math.floor(i / n) - (n - 1) / 2 }; }
  const cellPos = (i, y = PLATE_TOP) => { const p = cellXZ(i); return new THREE.Vector3(board.position.x + p.x, y, board.position.z + p.z); };
  const cellAt = (x, z) => {
    const n = boardN, c = Math.round(x - board.position.x + (n - 1) / 2), r = Math.round(z - board.position.z + (n - 1) / 2);
    return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
  };
  // islands in the hex game; here the look only shows or hides the toy cars
  function showIsland(name) { partyProps.visible = name === 'party' || S.state === 'menu'; }

  // ---------- looks per chapter ----------
  const LOOKS = {
    day: { bg: '#2a2150', hemiSky: '#e6eeff', hemiGround: '#5a4a6a', hemi: 0.55, sun: '#fff1dc', sunI: 1.9, a: '#ff6ad5', b: '#43e8ff', acc: 14, lamp: 10, exp: 0.85, room: 1 },
    evening: { bg: '#3a1d3e', hemiSky: '#ffeadb', hemiGround: '#4a2a3a', hemi: 0.5, sun: '#ffe2c4', sunI: 1.7, a: '#ff9d5c', b: '#ff6ad5', acc: 18, lamp: 18, exp: 0.85, room: 0.8 },
    night: { bg: '#0d1030', hemiSky: '#7a8cff', hemiGround: '#1a1030', hemi: 0.35, sun: '#a8b8ff', sunI: 1.0, a: '#4f6dff', b: '#22e6ff', acc: 30, lamp: 34, exp: 0.9, room: 0.42 },
    neon: { bg: '#170a30', hemiSky: '#c08cff', hemiGround: '#200a30', hemi: 0.35, sun: '#e0c0ff', sunI: 1.1, a: '#ff2fd0', b: '#00f0ff', acc: 50, lamp: 14, exp: 0.9, room: 0.38 },
    party: { bg: '#24103a', hemiSky: '#ffd0f0', hemiGround: '#301040', hemi: 0.45, sun: '#ffe0f0', sunI: 1.4, a: '#ffcf40', b: '#ff3f6e', acc: 40, lamp: 16, exp: 0.88, room: 0.55, party: true },
  };
  let look = LOOKS.day;
  function setLook(name) {
    look = LOOKS[name] || LOOKS.day;
    showIsland(name);
    scene.background.set(look.bg);
    scene.fog.color.set(look.bg);
    hemi.color.set(look.hemiSky);
    hemi.groundColor.set(look.hemiGround);
    hemi.intensity = look.hemi;
    sun.color.set(look.sun);
    sun.intensity = look.sunI;
    accentA.color.set(look.a);
    accentB.color.set(look.b);
    accentA.intensity = accentB.intensity = look.acc;
    lampLight.intensity = look.lamp;
    renderer.toneMappingExposure = look.exp;
    // the room and table dim at night so the board and its glow stand out
    roomGroup.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
        m.color.copy(m.userData.baseColor).multiplyScalar(look.room);
        m.envMapIntensity = ENV_I * look.room;
      }
    });
  }

  // ---------- layout: the board framed by the camera ----------
  let portrait = false;
  const camTarget = new THREE.Vector3();
  let camDist = 30;
  const TILT = THREE.MathUtils.degToRad(70);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    portrait = aspect < 1.12;
    board.position.set(0, 0, 0);
    // the board and its frame, plus room for the HUD above and the boosters below
    const half = boardN / 2 + 1;
    const minX = -half, maxX = half, minZ = -half, maxZ = half;
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = (maxZ - minZ) * Math.sin(TILT) + 1.5 * Math.cos(TILT);
    const hudPad = portrait ? 1.45 : 1.32;
    camDist = Math.max(depth / 2 / halfV * hudPad, (maxX - minX) / 2 / (halfV * aspect) * 1.12);
    camTarget.set(0, 0, portrait ? 0.15 : 0.1);
    camera.updateProjectionMatrix();
    accentA.position.set(-9, 9, -7);
    accentB.position.set(9, 9, 7);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
    syncBoardMeshes();
  }
  const camBase = new THREE.Vector3();
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.12) * 0.28 : 0;
    const tilt = menu ? TILT - 0.12 : TILT;
    const d = camDist * (menu ? 1.5 : 1);
    camBase.set(camTarget.x + Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, camTarget.z + Math.cos(yaw) * Math.cos(tilt) * d);
    camera.position.lerp(camBase, menu || S.camSnap ? 1 : 1 - Math.exp(-dt * 6));
    S.camSnap = false;
    if (S.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * S.shake;
      camera.position.y += (Math.random() - 0.5) * S.shake;
      S.shake = Math.max(0, S.shake - dt * 2.5);
    }
    camera.lookAt(camTarget);
  }

  // ---------- particles (sparks when blocks clear) ----------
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
  const pMat = new THREE.PointsMaterial({ size: 0.42, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y + 0.6, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(3, 8), vz: Math.sin(a) * speed * u, life: rand(0.5, 0.9), t: 0,
        r: Math.min(1, c.r * 1.6), g: Math.min(1, c.g * 1.6), b: Math.min(1, c.b * 1.6) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 18 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < PLATE_TOP) { p.y = PLATE_TOP; p.vy *= -0.35; }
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
  function tween(dur, update, done, delay = 0) { tweens.push({ t: -delay, dur, update, done }); }
  function updateTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);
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
      musicBus.gain.value = save.settings.music ? 0.32 : 0;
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
    const prog = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8;
        const t = nextT - ctx.currentTime;
        if (s === 0) for (const m of ch) tone(mtof(m - 12), 2.2, 'triangle', 0.035, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(ch[(s / 2 + bar) % 4] + 12), 0.45, 'sine', 0.05, t, null, musicBus);
        if (s === 4) tone(mtof(ch[0] - 24), 0.8, 'sine', 0.08, t, null, musicBus);
        step++;
        nextT += 0.28;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.32 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { tone(520, 0.08, 'triangle', 0.15); },
      drop() { tone(180, 0.12, 'square', 0.12, 0, 90); tone(880, 0.05, 'triangle', 0.08); },
      bad() { tone(160, 0.15, 'sawtooth', 0.1, 0, 120); },
      clear(lines, combo) {
        const base = 60 + Math.min(combo, 8) * 2;
        [0, 4, 7, 12, 16].slice(0, 2 + lines).forEach((s, i) => tone(mtof(base + s), 0.25, 'triangle', 0.18, i * 0.06));
        tone(1200, 0.3, 'sine', 0.06, 0, 2400);
      },
      crystal() { tone(1568, 0.3, 'sine', 0.12); tone(2093, 0.35, 'sine', 0.1, 0.05); },
      unlock() { tone(700, 0.08, 'square', 0.08); tone(1050, 0.12, 'triangle', 0.12, 0.07); },
      jewel() { tone(1318, 0.15, 'sine', 0.14); tone(1760, 0.2, 'sine', 0.12, 0.08); },
      slide() { tone(240, 0.06, 'triangle', 0.05, 0, 180); },
      merge(v, n) { const k = Math.min(11, Math.round(Math.log2(v))); tone(mtof(55 + k * 2), 0.16, 'triangle', 0.15); tone(mtof(62 + k * 2), 0.2, 'sine', 0.1, 0.05); if (n >= 3) tone(mtof(74 + k), 0.25, 'sine', 0.08, 0.1); },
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
    mode: 'level', // level | endless | daily
    level: null, score: 0, used: 0, moves: 0, goal: 0, x2: 0, merges: 0, best: 0, shake: 0, rng: Math.random,
    hammer: false, rescued: false, tutStep: 0, over: false, busy: 0, queued: null,
  };
  let st = G.create(4); // the board (g2048.js)
  const meshes = new Map(); // tile id -> its 3D object
  let undo = null; // the board before the last move

  function clearBoard() {
    for (const m of meshes.values()) world.remove(m);
    meshes.clear();
    undo = null;
  }
  function addMesh(t, i, pop = 0) {
    const m = makeTileMesh(t);
    m.position.copy(cellPos(i));
    world.add(m);
    meshes.set(t.id, m);
    if (pop) {
      m.scale.setScalar(0.01);
      tween(0.18, (k) => m.scale.setScalar(Math.max(0.01, easeOutBack(k))), null, pop);
    }
    return m;
  }
  // every tile's 3D object, made again (after a shop change, an undo or a new board)
  function rebuildMeshes() {
    for (const m of meshes.values()) world.remove(m);
    meshes.clear();
    st.cells.forEach((t, i) => { if (t) addMesh(t, i); });
  }
  function syncBoardMeshes() {
    st.cells.forEach((t, i) => { const m = t && meshes.get(t.id); if (m) m.position.copy(cellPos(i)); });
  }

  // ---------- input: swipes, arrow keys and the hammer ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLATE_TOP);
  const hit = new THREE.Vector3();
  function pointerOnPlane(e, plane = boardPlane) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(plane, hit) ? hit.clone() : null;
  }
  let swipe = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play') return;
    sfx.init();
    if (S.hammer) { const p = pointerOnPlane(e); if (p) useHammerAt(p); return; }
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  // a swipe counts as soon as the finger has gone far enough, so quick players don't wait for the lift
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!swipe || swipe.done || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    const need = Math.max(24, Math.min(innerWidth, innerHeight) * 0.05);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < need) return;
    swipe.done = true;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
  renderer.domElement.addEventListener('pointerup', () => { swipe = null; });
  renderer.domElement.addEventListener('pointercancel', () => { swipe = null; });
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
  window.addEventListener('keydown', (e) => {
    const d = KEYS[e.code];
    if (!d || S.state !== 'play') return;
    e.preventDefault();
    sfx.init();
    move(d);
  });

  // ---------- moving, merging, scoring ----------
  const SLIDE_T = 0.11;
  function move(dir) {
    if (S.state !== 'play' || S.over || S.hammer) return;
    if (S.busy > 0) { S.queued = dir; return; } // one move may wait for the animation
    const before = { cells: G.clone(st).cells, score: S.score, used: S.used, moves: S.moves, merges: S.merges, best: S.best };
    const res = G.slide(st, dir);
    if (!res.moved) { nudge(dir); return; }
    undo = before;
    S.used++;
    if (S.level && S.level.limit) S.moves--;
    save.stats.moves++;
    bump('moves', 1);
    S.score += res.score;
    S.busy = SLIDE_T + 0.05;
    // slide every tile, then merge, then the new tile pops in
    for (const s of res.slides) {
      const m = meshes.get(s.id);
      if (!m) continue;
      const from = m.position.clone(), to = cellPos(s.to);
      if (from.distanceTo(to) < 0.01) continue;
      tween(SLIDE_T, (k) => m.position.lerpVectors(from, to, easeOut(k)));
    }
    sfx.slide();
    setTimeout(() => {
      for (const mg of res.merges) {
        const gone = meshes.get(mg.gone);
        if (gone) { world.remove(gone); meshes.delete(mg.gone); }
        const old = meshes.get(mg.keep);
        if (old) world.remove(old);
        const t = st.cells[mg.at];
        if (!t || t.id !== mg.keep) continue;
        const m = addMesh(t, mg.at);
        tween(0.2, (k) => m.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.22));
        burst(cellPos(mg.at, TILE_H), PALETTES[0].cols[valueIndex(mg.v)], mg.v >= 256 ? 22 : 10, 3.2);
      }
      if (res.merges.length) {
        const top = Math.max(...res.merges.map((x) => x.v));
        sfx.merge(top, res.merges.length);
        afterMerges(res, top);
      }
      const i = G.spawn(st, S.rng, S.x2);
      if (i != null) addMesh(st.cells[i], i, 0.02);
      renderHud();
      checkEnd();
      setTimeout(() => {
        S.busy = 0;
        if (S.queued) { const q = S.queued; S.queued = null; move(q); }
      }, 60);
    }, SLIDE_T * 1000);
  }
  // a move that does nothing: the board gives a small shake that way
  function nudge(dir) {
    const [dr, dc] = G.DIRS[dir];
    const p0 = board.position.clone();
    tween(0.16, (k) => { const s = Math.sin(k * Math.PI) * 0.08; board.position.set(p0.x + dc * s, p0.y, p0.z + dr * s); syncBoardMeshes(); },
      () => { board.position.copy(p0); syncBoardMeshes(); });
  }
  function afterMerges(res, top) {
    const n = res.merges.length;
    S.merges += n;
    save.stats.merges += n;
    bump('merges', n);
    if (res.merges.some((m) => m.x2)) { save.stats.x2++; bump('x2', 1); }
    if (top > S.best) {
      S.best = top;
      save.stats.bestTile = Math.max(save.stats.bestTile, top);
      bump('tile', top);
      if (top >= 128) showCombo(T('n2k_new_tile', { n: fmt(top) }), PALETTES[0].cols[valueIndex(top)]);
      if (top >= 512) S.shake = save.settings.shake ? Math.min(0.6, 0.15 + Math.log2(top / 512) * 0.12) : 0;
    } else if (n >= 3) showCombo(T('n2k_combo', { n }), '#6bff9e');
    if (S.level && S.level.tutorial) S.tutStep = Math.min(2, S.tutStep + 1);
  }
  function goalDone() { return S.mode === 'level' && G.maxTile(st) >= S.goal; }
  function checkEnd() {
    if (S.state !== 'play' || S.over) return;
    if (goalDone()) {
      S.over = true;
      setTimeout(() => finish({ win: true }), 700);
      return;
    }
    if (S.mode === 'level' && S.level.limit && S.moves <= 0) { S.over = true; setTimeout(() => finish({ win: false, reason: T('n2k_lose_moves') }), 500); return; }
    if (!G.canMove(st)) {
      S.over = true;
      if (!S.rescued) setTimeout(offerRescue, 550); // one free clean-up per run
      else setTimeout(() => finish({ win: false, reason: T('n2k_lose_space') }), 600);
    }
  }
  // the rescue: the three smallest tiles go
  function rescueClear() {
    const small = st.cells.map((t, i) => ({ t, i })).filter((x) => x.t && x.t.k !== 's').sort((a, b) => (a.t.v || 1) - (b.t.v || 1)).slice(0, 3);
    for (const { t, i } of small) smash(i, t);
  }
  function smash(i, t = st.cells[i]) {
    if (!t) return;
    st.cells[i] = null;
    const m = meshes.get(t.id);
    meshes.delete(t.id);
    if (m) tween(0.3, (k) => { m.scale.setScalar(Math.max(0.001, 1 - k)); m.position.y = PLATE_TOP + k * 1.2; m.rotation.y = k * 4; }, () => world.remove(m));
    burst(cellPos(i, TILE_H), t.k === 's' ? '#9aa0b0' : t.k === 'x' ? '#ffd34d' : PALETTES[0].cols[valueIndex(t.v)], 16, 4);
  }

  // ---------- boosters ----------
  function useUndo() {
    if (S.state !== 'play' || S.over || S.busy > 0) return;
    if (!undo) { toast(T('n2k_undo_none')); sfx.bad(); return; }
    if (save.boosters.undo > 0) save.boosters.undo--;
    else if (save.coins >= UNDO_COST) save.coins -= UNDO_COST;
    else { toast(T('n2k_not_enough')); sfx.bad(); return; }
    st.cells = undo.cells;
    Object.assign(S, { score: undo.score, used: undo.used, moves: undo.moves, merges: undo.merges, best: undo.best });
    undo = null;
    rebuildMeshes();
    sfx.coin();
    saveGame();
    renderHud();
  }
  function toggleHammer() {
    if (S.state !== 'play' || S.over) return;
    if (!S.hammer && save.boosters.hammer <= 0 && save.coins < HAMMER_COST) { toast(T('n2k_not_enough')); sfx.bad(); return; }
    S.hammer = !S.hammer;
    $('b-hammer').classList.toggle('active', S.hammer);
    showHint(S.hammer ? T('n2k_hammer_hint') : null);
  }
  // the hammer smashes one tile, stones too
  function useHammerAt(p) {
    const i = cellAt(p.x, p.z);
    if (i < 0 || !st.cells[i]) return;
    if (save.boosters.hammer > 0) save.boosters.hammer--;
    else save.coins -= HAMMER_COST;
    S.hammer = false;
    $('b-hammer').classList.remove('active');
    showHint(null);
    S.shake = save.settings.shake ? 0.35 : 0;
    sfx.boom();
    save.stats.smashed++;
    smash(i);
    undo = null;
    saveGame();
    renderHud();
  }
  $('b-undo').onclick = () => useUndo();
  $('b-hammer').onclick = () => toggleHammer();

  // ---------- starting runs ----------
  function beginRun(mode, L) {
    clearBoard();
    Object.assign(S, { state: 'play', mode, level: L || null, score: 0, used: 0, moves: L && L.limit ? L.moves : 0, goal: L ? L.goal : 0,
      x2: L ? L.x2 : mode === 'daily' ? 0.03 : 0, merges: 0, best: 0, hammer: false, rescued: false, tutStep: 0, over: false, busy: 0, queued: null });
    S.rng = mode === 'daily' ? seeded(hash('daily' + dayStr())) : Math.random;
    S.camSnap = true;
    if (L) st = G.create(L.size, L.start);
    else if (mode === 'daily') {
      // today's board: 5x5 with three stones; the same new tiles for everyone
      st = G.create(5);
      for (let k = 0; k < 3; k++) { const e = G.empties(st); st.cells[e[Math.floor(S.rng() * e.length)]] = G.tile('s'); }
      G.spawn(st, S.rng); G.spawn(st, S.rng);
    } else {
      st = G.create(4);
      G.spawn(st, S.rng); G.spawn(st, S.rng);
    }
    S.best = G.maxTile(st);
    buildBoard(st.n);
    setLook(L ? CHAPTERS[L.ch - 1].look : mode === 'daily' ? 'evening' : 'party');
    layout();
    rebuildMeshes();
    document.body.classList.add('playing');
    tableProps.visible = false;
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    showHint(L && L.tutorial ? T(isTouch ? 'n2k_tut1_touch' : 'n2k_tut1') : null);
    renderHud();
    sfx.init();
  }
  // the first two levels of chapters 2 to 5 explain what is new in them
  function introHint() {
    const L = S.level;
    if (!L || L.tutorial || L.ch === 1 || L.n > 2 || S.used >= 3) return null;
    return T(['', 'n2k_intro_stone', 'n2k_intro_x2', 'n2k_intro_limit', 'n2k_intro_big'][L.ch - 1]);
  }
  const startLevel = (L) => beginRun('level', L);
  const startEndless = () => beginRun('endless');
  const startDaily = () => beginRun('daily');

  // ---------- the end of a run ----------
  function finish(o) {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0, newStars = 0;
    const lines = [];
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(L, S.used);
        const bonus = Math.max(0, Math.ceil(L.par * 1.15) + 1 - S.used) * 20;
        S.score += bonus;
        if (bonus) lines.push(T('n2k_fast_bonus', { n: fmt(bonus) }));
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('n2k_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('n2k_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        lines.push(T('n2k_best_tile', { n: fmt(G.maxTile(st)) }));
        sfx.lose();
      }
    } else {
      coins += Math.floor(S.score / 40) + 5;
      xp += Math.floor(S.score / 25) + 20;
      if (S.mode === 'endless') {
        save.stats.endless++;
        save.stats.bestEndless = Math.max(save.stats.bestEndless, S.score);
        bump('endlessScore', S.score);
      } else {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('n2k_daily_bonus', { c: 100 })); }
        save.daily.best = Math.max(save.daily.best, S.score);
      }
      sfx.lose();
    }
    const isBest = S.mode === 'endless' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('n2k_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('n2k_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the result screen
    const label = $('r-label');
    if (S.mode === 'level') { label.textContent = o.win ? T('n2k_win') : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    else { label.textContent = S.mode === 'daily' ? T('n2k_daily_done') : T('n2k_over'); label.className = 'label'; }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = fmt(S.score);
    $('r-best').textContent = isBest ? '🏆 ' + T('n2k_new_best') : S.mode === 'daily' ? T('n2k_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'endless' ? T('n2k_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('n2k_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('n2k_retry') : T('n2k_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars);
    }, o.win ? 500 : 900);
  }
  // "no moves": one free clean-up of the three smallest tiles per run, before the run ends
  function offerRescue() {
    if (S.state !== 'play') return;
    $('rs-title').textContent = T('n2k_lose_space');
    $('rs-yes').textContent = T('n2k_rescue_yes');
    $('rs-no').textContent = T('n2k_rescue_no');
    $('rescue').classList.remove('hidden');
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.rescued = true;
    S.over = false;
    rescueClear();
    undo = null;
    renderHud();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    finish({ win: false, reason: T('n2k_lose_space') });
  };
  // hub progress and leaderboards (only when the page runs inside the hub)
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'endless') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: Math.floor(S.score), board: 'neon-2048-daily', boardName: 'Neon 2048 · ' + T('n2k_daily_t'), win: true });
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('n2k_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-2048-daily', name: 'Neon 2048 · ' + T('n2k_daily_t') } : { id: 'neon-2048', name: 'Neon 2048' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('score').textContent = fmt(S.score);
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    if (S.mode === 'level') {
      $('goal').innerHTML = `🎯 ${fmt(Math.min(G.maxTile(st), L.goal))}/${fmt(L.goal)}`;
      $('goal').title = T('n2k_goal_tile', { n: fmt(L.goal) });
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('moves').textContent = L.limit ? T('n2k_moves', { n: S.moves }) : T('n2k_moves_par', { n: S.used, p: L.par });
      $('moves').classList.toggle('low', !!L.limit && S.moves <= 5);
      $('moves').style.display = '';
      $('best').textContent = T('n2k_goal_tile', { n: fmt(L.goal) });
    } else {
      $('goal').textContent = (S.mode === 'daily' ? '📅 ' + T('n2k_daily_t') : '♾️ ' + T('n2k_endless')) + ` · ${fmt(G.maxTile(st))}`;
      $('lvl-name').textContent = T('n2k_moves_n', { n: S.used });
      $('moves').style.display = 'none';
      $('best').textContent = T('n2k_best', { n: fmt(S.mode === 'daily' ? (save.daily.date === dayStr() ? save.daily.best : 0) : save.best) });
    }
    const bu = $('b-undo').querySelector('.n'), bh = $('b-hammer').querySelector('.n');
    bu.textContent = save.boosters.undo > 0 ? save.boosters.undo : UNDO_COST;
    bu.classList.toggle('cost', save.boosters.undo <= 0);
    bh.textContent = save.boosters.hammer > 0 ? save.boosters.hammer : HAMMER_COST;
    bh.classList.toggle('cost', save.boosters.hammer <= 0);
    // the tutorial: one hint at a time
    if (L && L.tutorial && S.state === 'play') showHint(S.tutStep === 0 ? T(isTouch ? 'n2k_tut1_touch' : 'n2k_tut1') : T(S.tutStep === 1 ? 'n2k_tut2' : 'n2k_tut3'));
    else if (L && S.state === 'play' && !S.hammer) showHint(introHint());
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
    clearBoard();
    // a game in progress on the board in the menu, so the scene isn't empty
    const rng = seeded(hash(dayStr()));
    st = G.create(4);
    const vals = [2048, 1024, 512, 256, 128, 64, 32, 8, 4, 2];
    const order = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9];
    vals.forEach((v, k) => { if (rng() < 0.85 || k < 3) st.cells[order[k]] = G.tile('n', v); });
    buildBoard(4);
    layout();
    rebuildMeshes();
    S.rng = Math.random;
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    tableProps.visible = true;
    setLook('day');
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
    $('m-level').textContent = T('n2k_level_short', { n: li.level });
    $('m-xp').textContent = T('n2k_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('n2k_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('n2k_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('n2k_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '♾️ ' + T('n2k_endless');
    $('daily-btn').textContent = '📅 ' + T('n2k_daily');
    $('nav-levels-t').textContent = T('n2k_nav_levels');
    $('nav-quests-t').textContent = T('n2k_nav_quests');
    $('nav-shop-t').textContent = T('n2k_nav_shop');
    $('nav-awards-t').textContent = T('n2k_nav_awards');
    $('nav-board-t').textContent = T('n2k_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('n2k_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('n2k_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('n2k_gift_t');
    $('c-gift-s').textContent = g.ready ? T('n2k_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('n2k_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('n2k_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('n2k_daily_best', { n: fmt(save.daily.best) }) : T('n2k_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('n2k_credits');
    $('p-title').textContent = T('n2k_pause');
    $('p-resume').textContent = T('n2k_resume');
    $('p-restart').textContent = T('n2k_restart');
    $('p-quit').textContent = T('n2k_quit');
    for (const [id, key] of [['home-btn', 'n2k_home'], ['hub-btn', 'n2k_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('n2k_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('endless-btn').onclick = () => { sfx.init(); sfx.click(); startEndless(); };
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('c-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('c-gift').onclick = () => { sfx.init(); claimGift(); };
  $('c-quests').onclick = () => openPanel('quests');
  $('nav-quests').onclick = () => openPanel('quests');
  $('nav-levels').onclick = () => openPanel('levels');
  $('nav-shop').onclick = () => openPanel('shop');
  $('nav-awards').onclick = () => openPanel('awards');
  $('nav-board').onclick = () => openBoard(false);
  $('settings-btn').onclick = () => openPanel('settings');

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', ch: 1 };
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
      let h = `<h2>🗺️ ${T('n2k_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('n2k_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('n2k_goal_tile', { n: fmt(L.goal) })}">${open ? L.n : '🔒'}<small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('n2k_claimed') : T('n2k_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('n2k_quests_title')}</h2><h3>${T('n2k_daily_q')} <small style="opacity:.6;font-size:12px">${T('n2k_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('n2k_weekly_q')} <small style="opacity:.6;font-size:12px">${T('n2k_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('n2k_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['colors', 'tiles', 'plates', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('n2k_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('n2k_in_use') : owned ? T('n2k_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'colors') for (const p of PALETTES) h += item('palette', p, T('n2k_pal_' + p.id), `<div class="sw">${p.cols.filter((_, i) => i % 2).map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'tiles') for (const s of STYLES) h += item('style', s, T('n2k_sty_' + s.id), `<span class="em">🧊</span>`);
      if (tab === 'plates') for (const p of PLATES) h += item('plate', p, T('n2k_pl_' + p.id), `<div class="sw" style="background:${p.col}"></div>`);
      if (tab === 'boosters') {
        h += `<button class="item" data-booster="undo"><span class="em">↩️</span>${T('n2k_boost_undo')}<br><small><span class="coin"></span> 150 · ${T('n2k_you_have', { n: save.boosters.undo })}</small></button>`;
        h += `<button class="item" data-booster="hammer"><span class="em">🔨</span>${T('n2k_boost_hammer')}<br><small><span class="coin"></span> 250 · ${T('n2k_you_have', { n: save.boosters.hammer })}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { palette: PALETTES, style: STYLES, plate: PLATES }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('n2k_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('n2k_bought'));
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
          const kind = b.dataset.booster, price = kind === 'undo' ? 150 : 250;
          if (save.coins < price) { toast(T('n2k_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('n2k_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('n2k_on'), b = T('n2k_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('n2k_settings_title')}</h2>${row('sound', T('n2k_sound'), st.sound)}${row('music', T('n2k_music'), st.music)}
        ${row('quality', T('n2k_quality'), st.quality === 'high', T('n2k_high'), T('n2k_low'))}${row('shake', T('n2k_shake'), st.shake)}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('n2k_reset')}</button></div>`;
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
      $('reset-btn').onclick = () => {
        if (!confirm(T('n2k_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  // the shop changes the bricks' colours/style and the board
  function applyLookItems() {
    matCache.clear();
    buildBoard();
    if (S.state === 'menu') decorateMenuBoard();
    else {
      buildBoard(st.n);
      rebuildMeshes();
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
    if (S.state !== 'play') return;
    if (S.score > 0 && !confirm(T('n2k_home_confirm'))) return;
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
    // idle motion: the toy cars race round their track
    if (partyProps.visible) partyProps.userData.cars.forEach((c, i) => { c.position.x = ((t * (3 + i) + i * 7) % 24) - 12; });
    if (look.party) { accentA.color.setHSL((t * 0.08) % 1, 1, 0.55); accentB.color.setHSL((t * 0.08 + 0.5) % 1, 1, 0.55); }
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  buildBoard(4);
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();

  if (DEBUG) {
    window.N2K_DEBUG = {
      S, save, LEVELS, startLevel, startEndless, startDaily, showMenu, openPanel, setLook, saveGame,
      get st() { return st; }, G, move, useUndo, finish, checkEnd, rescueClear, rebuildMeshes, camera,
      cellScreen(i) { const v = cellPos(i).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    };
  }
})();
