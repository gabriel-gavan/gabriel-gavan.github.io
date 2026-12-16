// Neon Merge Drop: drop number blocks into a factory machine; equal neighbours merge, chains merge again.
// 3D models: Kenney Factory Kit, KayKit Block Bits, a Poly Haven HDRI (all CC0),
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
  const EN = window.NMD_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nmd_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, seeded } = window.NMD_LEVELS;
  const G = window.NMD_CORE; // the rules: drop, merge, fall, flip (md.js)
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
  // block styles: cubes of KayKit Block Bits
  const STYLES = [{ id: 'plain', tile: 'colored_block_blue', price: 0 }, { id: 'striped', tile: 'striped_block_blue', price: 300 },
    { id: 'deco', tile: 'decorative_block_blue', price: 600 }, { id: 'crystal', tile: 'glass', price: 900 }];
  const PLATES = [{ id: 'blue', col: '#2c3f96', price: 0 }, { id: 'green', col: '#1f7a4a', price: 250 }, { id: 'white', col: '#d5dae6', price: 400 },
    { id: 'black', col: '#24242e', price: 600 }, { id: 'pink', col: '#a8336f', price: 800 }];
  const valueIndex = (v) => clamp(Math.round(Math.log2(v)) - 1, 0, 11);

  // ---------- save ----------
  const SAVE_KEY = 'neonMergeDropSave';
  const STAT_KEYS = ['merges', 'drops', 'crates', 'bigMerge', 'smashed', 'bestTile', 'levels', 'endless', 'daily', 'bestEndless', 'starsEarned', 'bought'];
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
    { id: 'merges', stat: 'merges', n: [40, 100, 200], key: 'nmd_q_merges' },
    { id: 'drops', stat: 'drops', n: [60, 150, 300], key: 'nmd_q_drops' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nmd_q_stars' },
    { id: 'tile', stat: 'tile', n: [256, 512, 1024], key: 'nmd_q_tile', max: true },
    { id: 'crates', stat: 'crates', n: [5, 12, 25], key: 'nmd_q_crates' },
    { id: 'endless', stat: 'endlessScore', n: [2000, 6000, 12000], key: 'nmd_q_endless', max: true },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'nmd_q_wins' },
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
    for (const e of done) toast('✅ ' + T('nmd_quest_done', { t: questText(e.q) }));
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
    ['t512', (s) => s.bestTile >= 512, 100], ['t2048', (s) => s.bestTile >= 2048, 300], ['t8192', (s) => s.bestTile >= 8192, 600],
    ['big10', (s) => s.bigMerge >= 10, 150], ['crates50', (s) => s.crates >= 50, 120], ['smash10', (s) => s.smashed >= 10, 100],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars90', () => totalStars() >= 90, 200], ['stars180', () => totalStars() >= LEVELS.length * 3, 1000],
    ['e10k', (s) => s.bestEndless >= 10000, 150], ['e50k', (s) => s.bestEndless >= 50000, 500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nmd_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nmd_ach_chapter_d') : T('nmd_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nmd_ach_done', { t: achName(a), c: a[2] }));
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
      if (window.NMD_KIT) return resolve(window.NMD_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NMD_KIT ? resolve(window.NMD_KIT) : reject(new Error('kit-data')));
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
  const KIT_FILES = ['tiles', 'factory'];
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
    const s = opts.scale || size / (opts.byHeight ? box.max.y - box.min.y : Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    if (opts.keepOrigin) g.position.set(0, 0, 0);
    else g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.height = (box.max.y - box.min.y) * s;
    return wrap;
  }
  // a block as one geometry, `width` wide (x and z) and `height` tall, centred on its middle
  function blockGeometry(src, width, height, depth = width) {
    const parts = bakeGeometry(src);
    const g = parts[0].g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    // flat models (floor tiles) keep their thickness of zero instead of dividing by it
    const fit = (want, have) => (have > 1e-4 ? want / have : 1);
    g.scale(fit(width, b.max.x - b.min.x), fit(height, b.max.y - b.min.y), fit(depth, b.max.z - b.min.z));
    g.computeVertexNormals();
    return { g, m: parts[0].m };
  }

  // a number block: a KayKit cube with its number on the front; the machine's cells are 1 unit
  const BLOCK = 0.9;
  const tileGeo = {};
  for (const sty of STYLES) tileGeo[sty.id] = blockGeometry(kit.tiles[sty.tile] || kit.tiles.colored_block_blue, BLOCK, BLOCK).g;
  const wallBlock = blockGeometry(kit.tiles.metal, 1, 1, 1.1);
  // crates: the Factory Kit's small box, scaled to a cell
  const crateSrc = modelCopy(kit.factory['box-small'], 1);
  function makeCrate() {
    const o = crateSrc.clone();
    const box = new THREE.Box3().setFromObject(o);
    o.scale.set(BLOCK / (box.max.x - box.min.x), BLOCK / (box.max.y - box.min.y), BLOCK / (box.max.z - box.min.z));
    o.position.y = -BLOCK / 2;
    const g = new THREE.Group();
    g.add(o);
    return g;
  }

  // the pack's colour texture as grey shades: tinted with a block colour, each cube keeps its soft edges and stripes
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
    // the big blocks glow
    if (idx >= 8) { m.emissive = col.clone(); m.emissiveIntensity = 0.12 + (idx - 8) * 0.08; }
    m.envMapIntensity = pal.mat === 'metal' ? 1.0 : ENV_I;
    matCache.set(key, m);
    return m;
  }
  // the number on a block: a canvas texture on a thin plane in front of it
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
  const labelGeo = new THREE.PlaneGeometry(BLOCK * 0.92, BLOCK * 0.92);
  // a block as a 3D object (its origin is its middle): a number block, a crate or a piece of wall
  function makeTileMesh(t) {
    if (t.k === 'c') { const c = makeCrate(); c.userData.k = 'c'; return c; }
    const g = new THREE.Group();
    const body = t.k === 'w' ? new THREE.Mesh(wallBlock.g, wallMat) : new THREE.Mesh(tileGeo[save.style] || tileGeo.plain, tileMat(t.v));
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    if (t.k === 'n') {
      const label = new THREE.Mesh(labelGeo, labelMat(fmtShort(t.v)));
      label.position.z = BLOCK / 2 + 0.012;
      label.renderOrder = 2;
      g.add(label);
    }
    g.userData.v = t.v;
    g.userData.k = t.k;
    return g;
  }
  const fmtShort = (v) => (v >= 100000 ? Math.round(v / 1000) + 'K' : String(v));
  const wallMat = new THREE.MeshStandardMaterial({ color: '#4a4f66', roughness: 0.5, metalness: 0.4, envMapIntensity: ENV_I });

  // ---------- the factory: the merge machine stands in a factory hall ----------
  const world = new THREE.Group();
  scene.add(world);
  const roomGroup = new THREE.Group(); // dims with the chapter's light (see setLook)
  world.add(roomGroup);
  const tableProps = new THREE.Group(); // things around the machine's foot: only seen in the menu's wider view
  roomGroup.add(tableProps);
  const partyProps = new THREE.Group(); // moving parts: boxes on the conveyors, the crane's magnet
  roomGroup.add(partyProps);
  const FS = 2.2; // the factory's scale (Kenney's grid is 1 unit)
  const BASE_Y = 1.2; // the machine's bottom row sits this high over the floor
  function buildRoom() {
    const F = kit.factory;
    const put = (name, x, z, rotY = 0, scale = FS, group = roomGroup, y = 0) => {
      const src = F[name];
      if (!src) return null;
      const o = modelCopy(src, 0, { scale, keepOrigin: true });
      o.position.set(x, y, z);
      o.rotation.y = rotY;
      group.add(o);
      return o;
    };
    // the floor: factory tiles
    const fl = blockGeometry(F['floor-large'], 2 * FS, 0.02);
    const n = 14;
    const floor = new THREE.InstancedMesh(fl.g, fl.m, n * n);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) floor.setMatrixAt(k++, m4.makeTranslation((i - n / 2 + 0.5) * 2 * FS, -0.01, (j - n / 2 + 0.5) * 2 * FS - 8));
    floor.receiveShadow = true;
    roomGroup.add(floor);
    // the back wall: walls and windows
    const back = -9;
    for (let i = -6; i <= 6; i++) put(i % 3 === 0 ? 'structure-window' : 'structure-wall', i * FS, back - 1.5 * FS, 0);
    // side walls
    for (let i = 0; i < 5; i++) { put('structure-wall', -7 * FS, back - i * FS + 2 * FS, Math.PI / 2); put(i === 2 ? 'structure-doorway-wide' : 'structure-wall', 7 * FS, back - i * FS + 2 * FS, -Math.PI / 2); }
    // machines and pipes along the back wall
    [-11, -8.4, 8.4, 11].forEach((x, i) => put(i % 2 ? 'machine-window' : 'machine', x, back + 1.6, 0));
    put('machine-fortified', -5.4, back + 1.8, 0);
    put('machine-window-bar', 5.4, back + 1.8, 0);
    put('pipe-large-long', -9.7, back + 0.4, 0, FS, roomGroup, 2.9);
    put('pipe-glass-large-long', 9.7, back + 0.4, 0, FS, roomGroup, 2.9);
    put('screen-wide', -3, back - 0.2, 0, FS * 1.3, roomGroup, 4.2);
    put('screen-wide', 3, back - 0.2, 0, FS * 1.3, roomGroup, 4.2);
    // robot arms either side of the machine, a crane overhead, conveyors carrying crates past the front
    const armL = put('robot-arm-a', -7.2, -2.5, 0.6);
    const armR = put('robot-arm-b', 7.2, -2.5, -0.6);
    const crane = put('crane', 11.5, -5.5, -Math.PI / 2, FS * 1.1);
    const magnet = put('crane-magnet', 9.5, -5.5, 0, FS * 0.9, partyProps, 5.6);
    for (let i = -6; i <= 6; i++) put(i % 2 ? 'conveyor-long-stripe-sides' : 'conveyor-long-sides', i * 2 * FS, 7.5, 0);
    const boxes = [];
    for (let i = 0; i < 6; i++) boxes.push(put(['box-small', 'box-large', 'box-long', 'box-wide'][i % 4], 0, 7.5, (i % 2) * 0.3, FS * 0.9, partyProps, 0.4 * FS));
    partyProps.userData = { boxes, magnet, armL, armR, crane };
    // around the machine's foot (seen in the menu)
    put('warning-traffic', -5.2, 1.8, 0, FS * 0.8, tableProps);
    put('warning-orange', 5.2, 1.8, 0, FS * 0.8, tableProps);
    put('cone', -6.2, 3.4, 0, FS, tableProps);
    put('cone', 6.4, 3, 0, FS, tableProps);
    put('box-large', -9.5, 2.5, 0.3, FS, tableProps);
    put('box-small', -8.6, 4.2, -0.4, FS, tableProps);
    put('box-wide', 9.4, 3.2, 0.5, FS, tableProps);
    put('lever-double', 4.4, 3.4, 0.4, FS * 0.9, tableProps);
    put('catwalk-stairs', -12.5, -3, Math.PI / 2, FS, roomGroup);
  }
  buildRoom();

  // ---------- the merge machine: a back panel per cell, a frame of machine parts, hoppers on top ----------
  const board = new THREE.Group();
  world.add(board);
  let COLS = 5, ROWS = 7;
  let flipLevel = false;
  const panelBlock = blockGeometry(kit.tiles.prototype, 0.98, 0.98, 0.12);
  const frameBlock = blockGeometry(kit.tiles.metal, 1, 1, 1.3);
  const hoppers = [], chutesDown = [];
  let highlight = null;
  function buildBoard(cols = COLS, rows = ROWS, flips = flipLevel) {
    COLS = cols; ROWS = rows; flipLevel = flips;
    board.clear();
    hoppers.length = 0;
    chutesDown.length = 0;
    const pl = PLATES.find((p) => p.id === save.plate) || PLATES[0];
    const panelMat = new THREE.MeshStandardMaterial({ color: pl.col, roughness: 0.6, envMapIntensity: ENV_I, map: greyMap });
    const frameMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(pl.col).lerp(new THREE.Color('#ffffff'), 0.35), roughness: 0.45, metalness: 0.35, envMapIntensity: ENV_I });
    const m4 = new THREE.Matrix4();
    // the back panel behind every cell
    const panels = new THREE.InstancedMesh(panelBlock.g, panelMat, cols * rows);
    for (let i = 0; i < cols * rows; i++) { const p = cellLocal(i); panels.setMatrixAt(i, m4.makeTranslation(p.x, p.y, -0.56)); }
    panels.receiveShadow = true;
    board.add(panels);
    // the frame: both sides, the foot and a beam on top
    const ring = [];
    for (let r = -1; r <= rows; r++) { ring.push([r, -1]); ring.push([r, cols]); }
    for (let c = 0; c < cols; c++) { ring.push([-1, c]); ring.push([rows, c]); }
    const frame = new THREE.InstancedMesh(frameBlock.g, frameMat, ring.length);
    ring.forEach(([r, c], i) => frame.setMatrixAt(i, m4.makeTranslation(c - (cols - 1) / 2, r + 0.5, -0.1)));
    frame.castShadow = frame.receiveShadow = true;
    board.add(frame);
    // legs down to the floor
    for (const x of [-(cols + 1) / 2, (cols + 1) / 2]) {
      const leg = modelCopy(kit.factory['structure-yellow-high'], 0, { scale: 1 });
      leg.scale.y = (BASE_Y + 0.6) / 1.5;
      leg.position.set(x, -BASE_Y - 0.5, 0.1);
      board.add(leg);
    }
    // a hopper over every column (and under it on gravity-flip levels)
    for (let c = 0; c < cols; c++) {
      const h = modelCopy(kit.factory['hopper-square'], 0.98);
      h.position.set(c - (cols - 1) / 2, rows + 1, 0);
      board.add(h);
      hoppers.push(h);
      if (flips) {
        const d = modelCopy(kit.factory['hopper-square'], 0.98);
        d.rotation.z = Math.PI;
        d.position.set(c - (cols - 1) / 2, -1, 0);
        board.add(d);
        chutesDown.push(d);
      }
    }
    // cogs on the side, a screen on top
    for (const [x, y, s] of [[-(cols + 1) / 2 - 0.1, rows * 0.35, 1.3], [(cols + 1) / 2 + 0.1, rows * 0.7, 1.1]]) {
      const cog = modelCopy(kit.factory['cog-b'], s);
      cog.rotation.x = Math.PI / 2;
      cog.position.set(x, y, 0.55);
      cog.userData.spin = x < 0 ? 1 : -1.2;
      board.add(cog);
    }
    // the column the player points at: a glowing strip
    highlight = new THREE.Mesh(new THREE.PlaneGeometry(0.96, rows), new THREE.MeshBasicMaterial({ color: '#7af0ff', transparent: true, opacity: 0.08, depthWrite: false, toneMapped: false }));
    highlight.position.set(0, rows / 2, -0.48);
    highlight.visible = false;
    board.add(highlight);
  }
  // cell i, relative to the machine (its middle)
  function cellLocal(i) { return { x: (i % COLS) - (COLS - 1) / 2, y: Math.floor(i / COLS) + 0.5 }; }
  const cellPos = (i) => { const p = cellLocal(i); return new THREE.Vector3(board.position.x + p.x, board.position.y + p.y, board.position.z); };
  // where a block waits before it drops into column c (over the hopper, or under it when gravity points up)
  const entryPos = (c, up = false) => new THREE.Vector3(board.position.x + c - (COLS - 1) / 2, board.position.y + (up ? -2.25 : ROWS + 2.25), board.position.z);
  const colAt = (x) => { const c = Math.round(x - board.position.x + (COLS - 1) / 2); return c < 0 || c >= COLS ? -1 : c; };
  const cellAt = (x, y) => {
    const c = colAt(x), r = Math.floor(y - board.position.y);
    return c < 0 || r < 0 || r >= ROWS ? -1 : r * COLS + c;
  };
  function showIsland() { partyProps.visible = true; }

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

  // ---------- layout: the machine framed by the camera ----------
  let portrait = false;
  const camTarget = new THREE.Vector3();
  let camDist = 30;
  const TILT = THREE.MathUtils.degToRad(9); // the camera looks a little down at the machine
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    portrait = aspect < 1.12;
    board.position.set(0, flipLevel ? BASE_Y + 1.2 : BASE_Y, 0);
    // the machine with its frame, the hoppers (and the waiting block) on top, the lower hoppers on flip levels,
    // plus room for the HUD above and the boosters below
    const top = ROWS + 2.85, bottom = flipLevel ? -2.85 : -1.1;
    const halfH = (top - bottom) / 2, halfW = (COLS + 2.2) / 2;
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const padV = portrait ? 1.42 : 1.3;
    camDist = Math.max(halfH / halfV * padV, halfW / (halfV * aspect) * (portrait ? 1.06 : 1.1));
    camTarget.set(0, board.position.y + (top + bottom) / 2 + (portrait ? 0.15 : 0.25), 0);
    camera.updateProjectionMatrix();
    accentA.position.set(-8, board.position.y + ROWS + 2, 5);
    accentB.position.set(8, board.position.y + 1, 5);
    lampLight.position.set(0, board.position.y + ROWS + 4, 4);
    sun.position.set(-9, 22, 16);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
    syncBoardMeshes();
  }
  const camBase = new THREE.Vector3();
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.12) * 0.32 : 0;
    const tilt = menu ? TILT + 0.12 : TILT;
    const d = camDist * (menu ? 1.55 : 1);
    camBase.set(camTarget.x + Math.sin(yaw) * Math.cos(tilt) * d, camTarget.y + Math.sin(tilt) * d, camTarget.z + Math.cos(yaw) * Math.cos(tilt) * d);
    camera.position.lerp(camBase, menu || S.camSnap ? 1 : 1 - Math.exp(-dt * 6));
    S.camSnap = false;
    if (S.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * S.shake;
      camera.position.y += (Math.random() - 0.5) * S.shake;
      S.shake = Math.max(0, S.shake - dt * 2.5);
    }
    camera.lookAt(camTarget);
  }

  // ---------- particles (sparks when blocks merge) ----------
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
      parts.push({ x: pos.x, y: pos.y, z: pos.z + 0.5, vx: Math.cos(a) * speed * u, vy: rand(3, 8), vz: Math.sin(a) * speed * u, life: rand(0.5, 0.9), t: 0,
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
      if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.35; }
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
  let ANIM = 1; // the tests can turn animations off (debug only)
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
      tick() { tone(1200, 0.025, 'triangle', 0.03); },
      crate() { tone(220, 0.12, 'square', 0.1, 0, 110); tone(90, 0.2, 'sawtooth', 0.08, 0.02, 60); },
      flip() { tone(200, 0.5, 'sine', 0.14, 0, 800); tone(800, 0.5, 'sine', 0.08, 0.1, 200); },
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
    level: null, score: 0, used: 0, drops: 0, goal: 0, merges: 0, best: 0, shake: 0, rng: Math.random,
    hammer: false, rescued: false, tutStep: 0, over: false, busy: false, queued: null, col: 2, cur: 2, nx: 2, queue: [],
  };
  let st = G.create(5, 7); // the machine (md.js)
  const meshes = new Map(); // block id -> its 3D object
  const wallGroup = new THREE.Group(); // the machine's inner walls (levels with short shafts)
  world.add(wallGroup);
  let curMesh = null; // the block about to drop (the one after it is shown in the HUD)
  let undo = null; // the machine before the last drop

  function clearBoard() {
    for (const m of meshes.values()) world.remove(m);
    meshes.clear();
    wallGroup.clear();
    if (curMesh) world.remove(curMesh);
    curMesh = null;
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
  // every block's 3D object, made again (after a shop change, an undo or a new board)
  function rebuildMeshes() {
    for (const m of meshes.values()) world.remove(m);
    meshes.clear();
    wallGroup.clear();
    st.cells.forEach((t, i) => {
      if (!t) return;
      if (t.k === 'w') { const w = makeTileMesh(t); w.position.copy(cellPos(i)); wallGroup.add(w); return; }
      addMesh(t, i);
    });
    showWaiting();
  }
  function syncBoardMeshes() {
    st.cells.forEach((t, i) => { const m = t && t.id && meshes.get(t.id); if (m) m.position.copy(cellPos(i)); });
    wallGroup.children.forEach((w) => { /* walls are rebuilt with the board */ });
    placeWaiting(true);
  }
  // the block that drops next waits over the chosen column (or under it when gravity points up)
  const up = () => st.g > 0;
  function showWaiting() {
    if (curMesh) world.remove(curMesh);
    curMesh = null;
    if (S.state !== 'play') return;
    curMesh = makeTileMesh({ k: 'n', v: S.cur });
    world.add(curMesh);
    placeWaiting(true);
  }
  function placeWaiting(snap) {
    if (!curMesh) return;
    const p = entryPos(clamp(S.col, 0, COLS - 1), up());
    if (snap) curMesh.position.copy(p);
    else curMesh.position.lerp(p, 0.35);
    if (highlight) { highlight.visible = S.state === 'play' && !S.hammer; highlight.position.x = clamp(S.col, 0, COLS - 1) - (COLS - 1) / 2; }
  }

  // ---------- input: point at a column and drop; keys; the hammer ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const frontPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -BLOCK / 2);
  const hit = new THREE.Vector3();
  function pointerOnPlane(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(frontPlane, hit) ? hit.clone() : null;
  }
  function aimAt(e) {
    const p = pointerOnPlane(e);
    if (!p) return -1;
    const c = clamp(Math.round(p.x - board.position.x + (COLS - 1) / 2), 0, COLS - 1);
    if (c !== S.col) { S.col = c; sfx.tick(); }
    return c;
  }
  let pressed = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play') return;
    sfx.init();
    if (S.hammer) { const p = pointerOnPlane(e); if (p) useHammerAt(p); return; }
    pressed = { id: e.pointerId };
    aimAt(e);
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  // the finger can slide to another column before it lets go; the mouse just points
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (S.state !== 'play' || S.hammer) return;
    if (e.pointerType === 'mouse' || (pressed && pressed.id === e.pointerId)) aimAt(e);
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pressed || pressed.id !== e.pointerId) return;
    pressed = null;
    if (S.state !== 'play' || S.hammer) return;
    dropAt(aimAt(e) < 0 ? S.col : S.col);
  });
  renderer.domElement.addEventListener('pointercancel', () => { pressed = null; });
  window.addEventListener('keydown', (e) => {
    if (S.state !== 'play') return;
    const k = e.code;
    if (k === 'ArrowLeft' || k === 'KeyA') { S.col = Math.max(0, S.col - 1); sfx.tick(); }
    else if (k === 'ArrowRight' || k === 'KeyD') { S.col = Math.min(COLS - 1, S.col + 1); sfx.tick(); }
    else if (k === 'ArrowDown' || k === 'KeyS' || k === 'Space' || k === 'Enter' || k === 'ArrowUp' || k === 'KeyW') dropAt(S.col);
    else if (/^Digit[1-9]$/.test(k) && +k.slice(5) <= COLS) { S.col = +k.slice(5) - 1; dropAt(S.col); }
    else return;
    e.preventDefault();
    sfx.init();
  });

  // ---------- dropping, merging, scoring ----------
  const FALL_T = 0.045; // seconds per row
  function dropAt(c) {
    if (S.state !== 'play' || S.over || S.hammer) return;
    if (S.busy) { S.queued = c; return; } // one drop may wait for the animation
    if (!G.canDrop(st, c)) { sfx.bad(); nudge(c); return; }
    undo = { st: G.clone(st), score: S.score, used: S.used, drops: S.drops, merges: S.merges, best: S.best, cur: S.cur, nx: S.nx, queue: S.queue.slice() };
    const from = entryPos(c, up());
    const res = G.drop(st, c, S.cur);
    S.used++;
    if (S.mode === 'level') S.drops--;
    save.stats.drops++;
    bump('drops', 1);
    // the waiting block becomes the dropped one
    const m = curMesh;
    curMesh = null;
    meshes.set(res.id, m);
    const to = cellPos(res.land);
    m.position.copy(from);
    const dur = 0.08 + FALL_T * Math.abs(from.y - to.y);
    S.busy = true;
    if (highlight) highlight.visible = false;
    tween(dur, (k) => m.position.lerpVectors(from, to, k * k), () => {
      m.position.copy(to);
      sfx.drop();
      squash(m);
      playSteps(res.steps, () => afterDrop(res));
    });
  }
  // a short squash when a block lands
  function squash(m) { tween(0.14, (k) => { const s = Math.sin(k * Math.PI) * 0.12; m.scale.set(1 + s, 1 - s, 1 + s); }, () => m.scale.setScalar(1)); }
  // play merge and fall steps one after another
  function playSteps(steps, done) {
    let k = 0;
    const next = () => {
      if (k >= steps.length) { done(); return; }
      const s = steps[k++];
      if (s.type === 'merge') {
        const keep = meshes.get(s.id), at = cellPos(s.at);
        for (const g of s.gone) {
          const gm = meshes.get(g.id);
          meshes.delete(g.id);
          if (!gm) continue;
          const p0 = gm.position.clone();
          tween(0.12, (x) => { gm.position.lerpVectors(p0, at, x); gm.scale.setScalar(1 - x * 0.6); }, () => world.remove(gm));
        }
        for (const b of s.broke) breakCrate(b.id, b.at);
        // everything waits for the animations (not the clock), so slow devices stay in step
        tween(0.12, () => {}, () => {
          if (keep) world.remove(keep);
          const t = st.cells.find((x) => x && x.id === s.id) || { id: s.id, k: 'n', v: s.v };
          const nm = makeTileMesh({ k: 'n', v: s.v });
          nm.position.copy(at);
          world.add(nm);
          meshes.set(s.id, nm);
          tween(0.22, (x) => nm.scale.setScalar(1 + Math.sin(x * Math.PI) * 0.25));
          const col = (PALETTES.find((p) => p.id === save.palette) || PALETTES[0]).cols[valueIndex(s.v)];
          burst(at, col, s.v >= 256 ? 24 : 12, 3.4);
          sfx.merge(s.v, s.gone.length);
          popText('+' + fmt(s.v), at, col);
          if (s.gone.length >= 3) { save.stats.bigMerge++; showCombo('×8!', '#ffd34d'); }
          else if (s.gone.length === 2) showCombo('×4', '#6bff9e');
          if (s.v > S.best) newBest(s.v);
          void t;
          tween(0.07, () => {}, next);
        });
      } else {
        const moves = s.moves.map((mv) => ({ m: meshes.get(mv.id), from: cellPos(mv.from), to: cellPos(mv.to) })).filter((x) => x.m);
        const rows = Math.max(1, ...s.moves.map((mv) => Math.abs(Math.floor(mv.to / COLS) - Math.floor(mv.from / COLS))));
        const dur = 0.06 + FALL_T * rows;
        tween(dur, (q) => { for (const x of moves) x.m.position.lerpVectors(x.from, x.to, q * q); }, next);
      }
    };
    next();
  }
  function breakCrate(id, at) {
    const m = meshes.get(id);
    meshes.delete(id);
    if (m) tween(0.25, (k) => { m.scale.setScalar(Math.max(0.01, 1 - k)); m.rotation.z = k * 2; }, () => world.remove(m));
    burst(cellPos(at), '#e8a04a', 18, 4);
    sfx.crate();
  }
  function newBest(v) {
    S.best = v;
    save.stats.bestTile = Math.max(save.stats.bestTile, v);
    bump('tile', v);
    if (v >= 128) showCombo(T('nmd_new_tile', { n: fmt(v) }), (PALETTES.find((p) => p.id === save.palette) || PALETTES[0]).cols[valueIndex(v)]);
    if (v >= 512) S.shake = save.settings.shake ? Math.min(0.6, 0.15 + Math.log2(v / 512) * 0.12) : 0;
  }
  function afterDrop(res) {
    S.score += res.score;
    countMerges(res);
    if (S.level && S.level.tutorial) S.tutStep = Math.min(2, S.tutStep + 1);
    // gravity-flip levels: every few drops everything falls the other way
    const L = S.level;
    if (S.mode === 'level' && L.flip && S.used % L.flip === 0 && !goalDone()) {
      tween(0.16, () => {}, () => {
        const fr = G.flip(st);
        showCombo(T('nmd_flip'), '#7af0ff');
        sfx.flip();
        S.shake = save.settings.shake ? 0.3 : 0;
        placeWaiting(true);
        playSteps(fr.steps, () => { S.score += fr.score; countMerges(fr); endDrop(); });
      });
      return;
    }
    endDrop();
  }
  function countMerges(res) {
    if (!res.merges) return;
    S.merges += res.merges;
    save.stats.merges += res.merges;
    bump('merges', res.merges);
    if (res.crates) { save.stats.crates += res.crates; bump('crates', res.crates); }
    if (res.chain >= 3) showCombo(T('nmd_combo', { n: res.chain }), '#ff6ad5');
  }
  function endDrop() {
    S.cur = S.nx;
    S.nx = nextVal();
    showWaiting();
    renderHud();
    saveGame();
    checkEnd();
    S.busy = false;
    if (S.state === 'play' && !S.over && S.queued != null) { const q = S.queued; S.queued = null; dropAt(q); }
    S.queued = null;
  }
  const nextVal = () => (S.queue.length ? S.queue.shift() : G.nextValue(st, S.rng));
  // a full column: the machine gives a small shake
  function nudge() {
    const p0 = board.position.clone();
    tween(0.18, (k) => { board.position.x = p0.x + Math.sin(k * Math.PI * 3) * 0.08; syncBoardMeshes(); }, () => { board.position.copy(p0); syncBoardMeshes(); });
  }
  function goalDone() { return S.mode === 'level' && G.maxTile(st) >= S.goal; }
  function checkEnd() {
    if (S.state !== 'play' || S.over) return;
    if (goalDone()) {
      S.over = true;
      setTimeout(() => finish({ win: true }), 700);
      return;
    }
    if (S.mode === 'level' && S.drops <= 0) { S.over = true; setTimeout(() => finish({ win: false, reason: T('nmd_lose_moves') }), 500); return; }
    if (!G.openCols(st).length) {
      S.over = true;
      if (!S.rescued) setTimeout(offerRescue, 550); // one free clean-up per run
      else setTimeout(() => finish({ win: false, reason: T('nmd_lose_space') }), 600);
    }
  }
  // the rescue: the five smallest blocks go, then everything settles
  function rescueClear() {
    const small = st.cells.map((t, i) => ({ t, i })).filter((x) => x.t && x.t.k === 'n').sort((a, b) => a.t.v - b.t.v).slice(0, 5);
    for (const { t, i } of small) smash(i, t);
    settleAfterSmash();
  }
  function smash(i, t = st.cells[i]) {
    if (!t || t.k === 'w') return;
    st.cells[i] = null;
    const m = meshes.get(t.id);
    meshes.delete(t.id);
    if (m) tween(0.3, (k) => { m.scale.setScalar(Math.max(0.001, 1 - k)); m.position.z = BLOCK / 2 + k * 1.5; m.rotation.z = k * 4; }, () => world.remove(m));
    burst(cellPos(i), t.k === 'c' ? '#e8a04a' : (PALETTES.find((p) => p.id === save.palette) || PALETTES[0]).cols[valueIndex(t.v)], 16, 4);
  }
  // after blocks are smashed the rest falls and may merge
  function settleAfterSmash() {
    S.busy = true;
    tween(0.3, () => {}, () => {
      const moves = G.settle(st);
      const res = G.resolve(st, moves.map((m) => m.to));
      res.steps.unshift({ type: 'fall', moves });
      playSteps(res.steps, () => { S.score += res.score; countMerges(res); S.busy = false; renderHud(); checkEnd(); });
    });
  }

  // ---------- boosters ----------
  function useUndo() {
    if (S.state !== 'play' || S.over || S.busy) return;
    if (!undo) { toast(T('nmd_undo_none')); sfx.bad(); return; }
    if (save.boosters.undo > 0) save.boosters.undo--;
    else if (save.coins >= UNDO_COST) save.coins -= UNDO_COST;
    else { toast(T('nmd_not_enough')); sfx.bad(); return; }
    st = undo.st;
    Object.assign(S, { score: undo.score, used: undo.used, drops: undo.drops, merges: undo.merges, best: undo.best, cur: undo.cur, nx: undo.nx, queue: undo.queue });
    undo = null;
    rebuildMeshes();
    sfx.coin();
    saveGame();
    renderHud();
  }
  function toggleHammer() {
    if (S.state !== 'play' || S.over || S.busy) return;
    if (!S.hammer && save.boosters.hammer <= 0 && save.coins < HAMMER_COST) { toast(T('nmd_not_enough')); sfx.bad(); return; }
    S.hammer = !S.hammer;
    $('b-hammer').classList.toggle('active', S.hammer);
    placeWaiting(true);
    showHint(S.hammer ? T('nmd_hammer_hint') : null);
  }
  // the hammer smashes one block or crate
  function useHammerAt(p) {
    const i = cellAt(p.x, p.y);
    const t = i >= 0 && st.cells[i];
    if (!t || t.k === 'w') return;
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
    settleAfterSmash();
    saveGame();
    renderHud();
  }
  $('b-undo').onclick = () => useUndo();
  $('b-hammer').onclick = () => toggleHammer();

  // ---------- starting runs ----------
  function beginRun(mode, L) {
    clearBoard();
    Object.assign(S, { state: 'play', mode, level: L || null, score: 0, used: 0, drops: L ? L.drops : 0, goal: L ? L.goal : 0,
      merges: 0, best: 0, hammer: false, rescued: false, tutStep: 0, over: false, busy: false, queued: null, queue: L && L.queue ? L.queue.slice() : [] });
    $('b-hammer').classList.remove('active');
    S.rng = L ? seeded(L.seed) : mode === 'daily' ? seeded(hash('daily' + dayStr())) : Math.random;
    S.camSnap = true;
    if (L) st = G.create(L.cols, L.rows, { walls: L.walls, start: L.start });
    else {
      st = G.create(5, 7);
      // today's machine: three crates on the floor, the same blocks in the same order for everyone
      if (mode === 'daily') for (let k = 0; k < 3; k++) { const c = Math.floor(S.rng() * 5), i = G.landing(st, c); if (i >= 0) st.cells[i] = G.tile('c'); }
    }
    S.best = G.maxTile(st);
    S.col = Math.floor(st.cols / 2);
    if (L && L.tutorial) S.col = 0;
    S.cur = nextVal();
    S.nx = nextVal();
    buildBoard(st.cols, st.rows, !!(L && L.flip));
    setLook(L ? CHAPTERS[L.ch - 1].look : mode === 'daily' ? 'evening' : 'night');
    layout();
    rebuildMeshes();
    document.body.classList.add('playing');
    tableProps.visible = false;
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
  }
  // the first two levels of each chapter explain what is new in it
  function introHint() {
    const L = S.level;
    if (!L || L.tutorial || L.n > 3 || S.used >= 4) return null;
    if (L.ch === 1) return L.n === 2 ? T('nmd_tut2') : L.n === 3 ? T('nmd_tut3') : null;
    return T(['', '', 'nmd_intro_crate', 'nmd_intro_wall', 'nmd_intro_flip'][L.ch]);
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
        if (bonus) lines.push(T('nmd_fast_bonus', { n: fmt(bonus) }));
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nmd_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nmd_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        lines.push(T('nmd_best_tile', { n: fmt(G.maxTile(st)) }));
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
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nmd_daily_bonus', { c: 100 })); }
        save.daily.best = Math.max(save.daily.best, S.score);
      }
      sfx.lose();
    }
    const isBest = S.mode === 'endless' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nmd_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nmd_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the result screen
    const label = $('r-label');
    if (S.mode === 'level') { label.textContent = o.win ? T('nmd_win') : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    else { label.textContent = S.mode === 'daily' ? T('nmd_daily_done') : T('nmd_over'); label.className = 'label'; }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = fmt(S.score);
    $('r-best').textContent = isBest ? '🏆 ' + T('nmd_new_best') : S.mode === 'daily' ? T('nmd_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'endless' ? T('nmd_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nmd_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nmd_retry') : T('nmd_again');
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
  // "machine full": one free clean-up of the five smallest blocks per run, before the run ends
  function offerRescue() {
    if (S.state !== 'play') return;
    $('rs-title').textContent = T('nmd_lose_space');
    $('rs-yes').textContent = T('nmd_rescue_yes');
    $('rs-no').textContent = T('nmd_rescue_no');
    $('rescue').classList.remove('hidden');
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.rescued = true;
    S.over = false;
    undo = null;
    rescueClear();
    renderHud();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    finish({ win: false, reason: T('nmd_lose_space') });
  };
  // hub progress and leaderboards (only when the page runs inside the hub)
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'endless') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: Math.floor(S.score), board: 'neon-merge-drop-daily', boardName: 'Neon Merge Drop · ' + T('nmd_daily_t'), win: true });
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nmd_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-merge-drop-daily', name: 'Neon Merge Drop · ' + T('nmd_daily_t') } : { id: 'neon-merge-drop', name: 'Neon Merge Drop' }, 'day');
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
      $('goal').title = T('nmd_goal_tile', { n: fmt(L.goal) });
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      let m = T('nmd_drops', { n: S.drops });
      if (L.flip) m += ' · 🔃 ' + (L.flip - (S.used % L.flip));
      $('moves').textContent = m;
      $('moves').classList.toggle('low', S.drops <= 5);
      $('moves').style.display = '';
      $('best').textContent = T('nmd_goal_tile', { n: fmt(L.goal) });
    } else {
      $('goal').textContent = (S.mode === 'daily' ? '📅 ' + T('nmd_daily_t') : '♾️ ' + T('nmd_endless')) + ` · ${fmt(G.maxTile(st))}`;
      $('lvl-name').textContent = T('nmd_drops_n', { n: S.used });
      $('moves').style.display = 'none';
      $('best').textContent = T('nmd_best', { n: fmt(S.mode === 'daily' ? (save.daily.date === dayStr() ? save.daily.best : 0) : save.best) });
    }
    const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
    $('next').innerHTML = `${T('nmd_next_tag')} <b style="background:${pal.cols[valueIndex(S.nx)]}">${fmtShort(S.nx)}</b>`;
    const bu = $('b-undo').querySelector('.n'), bh = $('b-hammer').querySelector('.n');
    bu.textContent = save.boosters.undo > 0 ? save.boosters.undo : UNDO_COST;
    bu.classList.toggle('cost', save.boosters.undo <= 0);
    bh.textContent = save.boosters.hammer > 0 ? save.boosters.hammer : HAMMER_COST;
    bh.classList.toggle('cost', save.boosters.hammer <= 0);
    // the tutorial: one hint at a time
    if (L && L.tutorial && S.state === 'play') showHint(S.tutStep === 0 ? T(isTouch ? 'nmd_tut1_touch' : 'nmd_tut1') : T('nmd_tut2'));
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
    // a game in progress in the machine in the menu, so the scene isn't empty
    const rng = seeded(hash(dayStr()));
    st = G.create(5, 7);
    const vals = [[2048, 512, 128, 32, 8], [1024, 256, 64, 16, 4], [64, 16, 8, 2, 0], [4, 2, 0, 0, 0]];
    vals.forEach((row, r) => row.forEach((v, c) => { if (v && (rng() < 0.85 || r < 2)) st.cells[r * 5 + c] = G.tile('n', v); }));
    st.cells[2 * 5 + 4] = G.tile('c');
    buildBoard(5, 7, false);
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
    $('m-level').textContent = T('nmd_level_short', { n: li.level });
    $('m-xp').textContent = T('nmd_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nmd_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nmd_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nmd_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '♾️ ' + T('nmd_endless');
    $('daily-btn').textContent = '📅 ' + T('nmd_daily');
    $('nav-levels-t').textContent = T('nmd_nav_levels');
    $('nav-quests-t').textContent = T('nmd_nav_quests');
    $('nav-shop-t').textContent = T('nmd_nav_shop');
    $('nav-awards-t').textContent = T('nmd_nav_awards');
    $('nav-board-t').textContent = T('nmd_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('nmd_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nmd_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nmd_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nmd_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nmd_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nmd_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nmd_daily_best', { n: fmt(save.daily.best) }) : T('nmd_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nmd_credits');
    $('p-title').textContent = T('nmd_pause');
    $('p-resume').textContent = T('nmd_resume');
    $('p-restart').textContent = T('nmd_restart');
    $('p-quit').textContent = T('nmd_quit');
    for (const [id, key] of [['home-btn', 'nmd_home'], ['hub-btn', 'nmd_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nmd_menu');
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
      let h = `<h2>🗺️ ${T('nmd_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nmd_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('nmd_goal_tile', { n: fmt(L.goal) })}">${open ? L.n : '🔒'}<small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nmd_claimed') : T('nmd_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nmd_quests_title')}</h2><h3>${T('nmd_daily_q')} <small style="opacity:.6;font-size:12px">${T('nmd_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nmd_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nmd_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('nmd_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['colors', 'tiles', 'plates', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nmd_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nmd_in_use') : owned ? T('nmd_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'colors') for (const p of PALETTES) h += item('palette', p, T('nmd_pal_' + p.id), `<div class="sw">${p.cols.filter((_, i) => i % 2).map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'tiles') for (const s of STYLES) h += item('style', s, T('nmd_sty_' + s.id), `<span class="em">🟪</span>`);
      if (tab === 'plates') for (const p of PLATES) h += item('plate', p, T('nmd_pl_' + p.id), `<div class="sw" style="background:${p.col}"></div>`);
      if (tab === 'boosters') {
        h += `<button class="item" data-booster="undo"><span class="em">↩️</span>${T('nmd_boost_undo')}<br><small><span class="coin"></span> 150 · ${T('nmd_you_have', { n: save.boosters.undo })}</small></button>`;
        h += `<button class="item" data-booster="hammer"><span class="em">🔨</span>${T('nmd_boost_hammer')}<br><small><span class="coin"></span> 250 · ${T('nmd_you_have', { n: save.boosters.hammer })}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { palette: PALETTES, style: STYLES, plate: PLATES }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nmd_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nmd_bought'));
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
          if (save.coins < price) { toast(T('nmd_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nmd_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nmd_on'), b = T('nmd_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nmd_settings_title')}</h2>${row('sound', T('nmd_sound'), st.sound)}${row('music', T('nmd_music'), st.music)}
        ${row('quality', T('nmd_quality'), st.quality === 'high', T('nmd_high'), T('nmd_low'))}${row('shake', T('nmd_shake'), st.shake)}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nmd_reset')}</button></div>`;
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
        if (!confirm(T('nmd_reset_confirm'))) return;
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
    if (S.state === 'menu') decorateMenuBoard();
    else {
      buildBoard(st.cols, st.rows, flipLevel);
      layout();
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
    if (S.score > 0 && !confirm(T('nmd_home_confirm'))) return;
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
    // idle motion: crates ride the conveyor, the crane's magnet swings, the cogs turn; the waiting block follows the aim
    const pu = partyProps.userData;
    pu.boxes.forEach((b, i) => { b.position.x = ((t * 1.6 + i * 5.2) % 31) - 15.5; });
    if (pu.magnet) pu.magnet.position.x = 9.5 + Math.sin(t * 0.5) * 2.2;
    if (pu.armL) pu.armL.rotation.y = 0.6 + Math.sin(t * 0.7) * 0.5;
    if (pu.armR) pu.armR.rotation.y = -0.6 + Math.sin(t * 0.6 + 1) * 0.5;
    board.children.forEach((o) => { if (o.userData.spin) o.rotation.y += dt * o.userData.spin; });
    if (S.state === 'play' && !S.busy) placeWaiting(false);
    if (curMesh) curMesh.rotation.y = Math.sin(t * 3) * 0.08;
    if (look.party) { accentA.color.setHSL((t * 0.08) % 1, 1, 0.55); accentB.color.setHSL((t * 0.08 + 0.5) % 1, 1, 0.55); }
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  buildBoard(5, 7, false);
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();

  if (DEBUG) {
    window.NMD_DEBUG = {
      S, save, LEVELS, startLevel, startEndless, startDaily, showMenu, openPanel, setLook, saveGame,
      renderer, scene, set anim(v) { ANIM = v; }, get st() { return st; }, G, dropAt, useUndo, finish, checkEnd, rescueClear, rebuildMeshes, camera, layout,
      colScreen(c) { const v = entryPos(c).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      cellScreen(i) { const v = cellPos(i).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    };
  }
})();
