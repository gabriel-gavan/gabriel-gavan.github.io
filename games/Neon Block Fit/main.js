// Neon Block Fit: drag toy bricks onto an 8x8 board and clear rows and columns.
// 3D models: Kenney Brick Kit, Furniture Kit and Platformer Kit, iPoly3D crystals, a Poly Haven HDRI (all CC0),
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
  const EN = window.NBF_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nbf_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, N, starsFor, seeded } = window.NBF_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const SHUFFLE_COST = 60, HAMMER_COST = 100;

  // colour sets (7 brick colours each), brick styles (stud shapes of the Kenney Brick Kit) and board colours: the shop
  const PALETTES = [
    { id: 'neon', price: 0, mat: 'plastic', cols: ['#ff3f6e', '#ff9d1f', '#ffe03a', '#46f07c', '#1fd6ff', '#4f6dff', '#b84dff'] },
    { id: 'pastel', price: 400, mat: 'plastic', cols: ['#ffadc6', '#ffcf9e', '#fff3a3', '#b8f5b0', '#a3ecff', '#a9b9ff', '#dcb6ff'] },
    { id: 'candy', price: 700, mat: 'gloss', cols: ['#ff1f5a', '#ff6a00', '#ffd000', '#00e05a', '#00c8ff', '#2f4bff', '#ff2fd0'] },
    { id: 'metal', price: 1200, mat: 'metal', cols: ['#d9534f', '#e0893a', '#d9c25a', '#5fbf7a', '#5ab8d9', '#6a7fd9', '#a56ad9'] },
    { id: 'glass', price: 2000, mat: 'glass', cols: ['#ff5c8a', '#ffa64d', '#ffe866', '#66ff99', '#4de1ff', '#6680ff', '#c266ff'] },
    { id: 'gold', price: 3500, mat: 'metal', cols: ['#ffd34d', '#f2b632', '#ffe27a', '#e6a817', '#fff0a8', '#d99a00', '#ffcf40'] },
  ];
  const STYLES = [{ id: 'bevel', price: 0 }, { id: 'round', price: 300 }, { id: 'square', price: 500 }, { id: 'none', price: 800 }];
  const PLATES = [{ id: 'blue', col: '#2c3f96', price: 0 }, { id: 'green', col: '#1f7a4a', price: 250 }, { id: 'white', col: '#d5dae6', price: 400 },
    { id: 'black', col: '#24242e', price: 600 }, { id: 'pink', col: '#a8336f', price: 800 }];

  // pieces: base shapes, expanded to all their rotations; w = how often they come up
  const BASE_SHAPES = [
    { cells: [[0, 0]], w: 3, rot: false },
    { cells: [[0, 0], [0, 1]], w: 4 },
    { cells: [[0, 0], [0, 1], [0, 2]], w: 4 },
    { cells: [[0, 0], [0, 1], [0, 2], [0, 3]], w: 3 },
    { cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], w: 2 },
    { cells: [[0, 0], [0, 1], [1, 0], [1, 1]], w: 5, rot: false },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], w: 1.3, rot: false },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], w: 1.5 },
    { cells: [[0, 0], [1, 0], [1, 1]], w: 3 },
    { cells: [[0, 0], [1, 0], [2, 0], [2, 1]], w: 1.2, mirror: true },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 1]], w: 1.5 },
    { cells: [[0, 0], [0, 1], [1, 1], [1, 2]], w: 1, mirror: true },
    { cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], w: 1.4 },
  ];
  function norm(cells) {
    const r0 = Math.min(...cells.map((c) => c[0])), c0 = Math.min(...cells.map((c) => c[1]));
    return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  const SHAPES = [];
  for (const b of BASE_SHAPES) {
    const seen = new Set(), list = [];
    let forms = [b.cells];
    if (b.mirror) forms.push(b.cells.map(([r, c]) => [r, -c]));
    for (let f of forms) {
      for (let k = 0; k < (b.rot === false ? 1 : 4); k++) {
        const n2 = norm(f), key = JSON.stringify(n2);
        if (!seen.has(key)) { seen.add(key); list.push(n2); }
        f = f.map(([r, c]) => [c, -r]);
      }
    }
    for (const cells of list) SHAPES.push({ cells, w: b.w / list.length, h: Math.max(...cells.map((c) => c[0])) + 1, wd: Math.max(...cells.map((c) => c[1])) + 1 });
  }
  const SHAPE_W = SHAPES.reduce((a, s) => a + s.w, 0);
  const shapeIndex = (cells) => SHAPES.findIndex((s) => JSON.stringify(s.cells) === JSON.stringify(norm(cells)));
  const TUT_TRAY = [shapeIndex([[0, 0]]), shapeIndex([[0, 0], [0, 1]]), shapeIndex([[0, 0], [1, 0], [1, 1]])];

  // ---------- save ----------
  const SAVE_KEY = 'neonBlockFitSave';
  const STAT_KEYS = ['lines', 'pieces', 'crystals', 'locks', 'bombs', 'jewels', 'perfect', 'levels', 'endless', 'daily', 'maxCombo', 'bestEndless', 'starsEarned', 'bought'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, palette: 'neon', style: 'bevel', plate: 'blue',
      owned: { palette: ['neon'], style: ['bevel'], plate: ['blue'] }, boosters: { shuffle: 3, hammer: 3 },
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
    { id: 'lines', stat: 'lines', n: [8, 20, 40], key: 'nbf_q_lines' },
    { id: 'pieces', stat: 'pieces', n: [25, 60, 120], key: 'nbf_q_pieces' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nbf_q_stars' },
    { id: 'combo', stat: 'combo', n: [3, 5, 7], key: 'nbf_q_combo', max: true },
    { id: 'crystals', stat: 'crystals', n: [4, 10, 20], key: 'nbf_q_crystals' },
    { id: 'jewels', stat: 'jewels', n: [4, 10, 18], key: 'nbf_q_jewels' },
    { id: 'endless', stat: 'endlessScore', n: [1000, 3000, 6000], key: 'nbf_q_endless', max: true },
    { id: 'locks', stat: 'locks', n: [4, 10, 20], key: 'nbf_q_locks' },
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
    for (const e of done) toast('✅ ' + T('nbf_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.lines >= 1, 20], ['lines100', (s) => s.lines >= 100, 100], ['lines1000', (s) => s.lines >= 1000, 400],
    ['combo5', (s) => s.maxCombo >= 5, 100], ['combo10', (s) => s.maxCombo >= 10, 300], ['perfect', (s) => s.perfect >= 1, 150],
    ['crystal50', (s) => s.crystals >= 50, 150], ['lock50', (s) => s.locks >= 50, 150], ['bomb20', (s) => s.bombs >= 20, 150],
    ['jewel100', (s) => s.jewels >= 100, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars100', () => totalStars() >= 100, 200], ['stars300', () => totalStars() >= LEVELS.length * 3, 1000],
    ['e5k', (s) => s.bestEndless >= 5000, 150], ['e20k', (s) => s.bestEndless >= 20000, 500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nbf_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nbf_ach_chapter_d') : T('nbf_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nbf_ach_done', { t: achName(a), c: a[2] }));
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
      if (window.NBF_KIT) return resolve(window.NBF_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NBF_KIT ? resolve(window.NBF_KIT) : reject(new Error('kit-data')));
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
  try {
    const files = ['bricks', 'cells', 'room'];
    const loaded = await Promise.all(files.map(loadGlb));
    files.forEach((f, i) => {
      kit[f] = {};
      for (const c of loaded[i].scene.children) kit[f][c.name.replace(/_\d+$/, '')] = c;
    });
    // the crystals pack is one model with 28 crystals inside
    kit.crystals = {};
    kit.cells.cristals.traverse((o) => { if (/^crystal_\d+$/.test(o.name)) kit.crystals[o.name] = o; });
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }

  // the HDRI is a bright station: keep reflections subtle
  const ENV_I = 0.45;
  for (const f of ['bricks', 'cells', 'room']) for (const c of Object.values(kit[f])) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });

  // one model as a single geometry (node transforms baked in), scaled and moved so it fits a box with its base at y = 0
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
  // a fresh copy of a model, scaled to `size` (its largest horizontal side), sitting on y = 0 and centred
  function modelCopy(src, size, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of bakeGeometry(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || m);
      mesh.castShadow = opts.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(g);
    const s = size / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.height = (box.max.y - box.min.y) * s;
    return wrap;
  }

  // the brick geometry per style: a 1x1 brick is exactly one cell wide
  const STUD = 0.0795; // Kenney Brick Kit stud pitch in model units
  const SC = 1 / STUD;
  const brickGeo = {};
  for (const st of STYLES) {
    const parts = bakeGeometry(kit.bricks[`${st.id}-hq-brick-1x1`]);
    const g = parts[0].g.clone();
    g.scale(SC * 0.985, SC * 0.62, SC * 0.985); // a little lower than a real brick, so the rows behind stay visible
    g.computeVertexNormals();
    brickGeo[st.id] = g;
  }
  const BRICK_H = 0.114 * SC * 0.62;

  // materials
  const matCache = new Map();
  function brickMat(colorIdx, kind = 'brick') {
    const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
    const key = `${pal.id}|${colorIdx}|${kind}`;
    if (matCache.has(key)) return matCache.get(key);
    const col = new THREE.Color(kind === 'junk' ? '#7d8396' : pal.cols[colorIdx % 7]);
    let m;
    if (kind === 'junk') m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.6, clearcoat: 0.2 });
    else if (pal.mat === 'metal') m = new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.85, roughness: 0.28, clearcoat: 0.5, envMapIntensity: 1.3 });
    else if (pal.mat === 'glass') m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.08, transmission: 0.55, thickness: 0.8, ior: 1.45, clearcoat: 1, emissive: col, emissiveIntensity: 0.12 });
    else if (pal.mat === 'gloss') m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.3 });
    else m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 });
    m.envMapIntensity = pal.mat === 'metal' ? 1.0 : ENV_I;
    m.userData.baseEmissive = m.emissiveIntensity || 0;
    matCache.set(key, m);
    return m;
  }
  const ghostMats = new Map();
  function ghostMat(colorIdx) {
    if (!ghostMats.has(colorIdx)) {
      const c = new THREE.Color(PALETTES[0].cols[colorIdx % 7]);
      ghostMats.set(colorIdx, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.38, depthWrite: false }));
    }
    return ghostMats.get(colorIdx);
  }
  function makeBrick(colorIdx, kind = 'brick') {
    const m = new THREE.Mesh(brickGeo[save.style] || brickGeo.bevel, brickMat(colorIdx, kind));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // ---------- the room: a table with a lamp, books and plants, the board on top ----------
  const world = new THREE.Group();
  scene.add(world);
  const roomGroup = new THREE.Group();
  world.add(roomGroup);
  let TABLE = { w: 30, d: 20 };
  const tableProps = new THREE.Group();
  roomGroup.add(tableProps);
  function buildRoom() {
    const tableSrc = kit.room.table;
    const tb = new THREE.Box3().setFromObject(tableSrc);
    const tw = tb.max.x - tb.min.x, td = tb.max.z - tb.min.z, th = tb.max.y - tb.min.y;
    const S = 30 / tw; // the table is 30 cells wide
    const table = modelCopy(tableSrc, Math.max(tw, td) * S);
    table.position.y = -th * S;
    roomGroup.add(table);
    TABLE = { w: tw * S, d: td * S, h: th * S, S };
    const floorY = -th * S;
    // the floor and a rug under the table
    const floorTile = kit.room.floorFull, fb = new THREE.Box3().setFromObject(floorTile);
    const tileSize = (fb.max.x - fb.min.x) * S;
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const t = modelCopy(floorTile, tileSize, { shadow: false });
        t.position.set(i * tileSize, floorY - 0.01, j * tileSize);
        roomGroup.add(t);
      }
    }
    const rug = modelCopy(kit.room.rugRound, TABLE.w * 1.5, { shadow: false });
    rug.position.y = floorY;
    roomGroup.add(rug);
    // things on the table, around the edges where they frame the board
    const S2 = S; // furniture keeps its real proportions to the table
    const place = (name, x, z, rotY = 0, scale = 1, group = roomGroup) => {
      const src = kit.room[name];
      if (!src) return null;
      const b = new THREE.Box3().setFromObject(src);
      const o = modelCopy(src, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * S2 * scale);
      o.position.set(x, 0, z);
      o.rotation.y = rotY;
      group.add(o);
      return o;
    };
    const hw = TABLE.w / 2, hd = TABLE.d / 2;
    // (only seen from the menu's wider view; during play they would sit half off-screen at the corners)
    const lamp = place('lampSquareTable', -hw + 3, -hd + 3, 0.4, 1.0, tableProps);
    lampLight.position.set(-hw + 3, (lamp ? lamp.userData.height : 6) - 1, -hd + 3);
    place('books', hw - 3.5, -hd + 2.5, -0.3, 1.1, tableProps);
    place('plantSmall1', hw - 2.5, hd - 2.5, 0.2, 1.3, tableProps);
    place('speakerSmall', -hw + 2.2, hd - 2.8, 0.6, 1.1, tableProps);
    place('computerMouse', hw - 5.5, hd - 2.2, -0.4, 1.4, tableProps);
    // furniture around the table, on the floor
    const onFloor = (name, x, z, rotY = 0, scale = 1) => { const o = place(name, x, z, rotY, scale); if (o) o.position.y = floorY; return o; };
    onFloor('bookcaseOpen', -hw - 10, -hd - 8, 0.5, 1);
    onFloor('pottedPlant', hw + 8, -hd - 6, 0, 1);
    onFloor('loungeSofa', 0, hd + 22, Math.PI, 1);
    onFloor('lampRoundFloor', hw + 9, hd + 6, 0, 1);
  }
  buildRoom();

  // the board: two 4x8 baseplates (one stud per cell) inside a frame of 1x8 plates
  const board = new THREE.Group();
  world.add(board);
  const PLATE_TOP = 0.032 * SC; // bricks sit on the plate's top surface (between the studs)
  let plateMat = null;
  function buildBoard() {
    board.clear();
    const pl = PLATES.find((p) => p.id === save.plate) || PLATES[0];
    plateMat = new THREE.MeshPhysicalMaterial({ color: pl.col, roughness: 0.45, clearcoat: 0.4, envMapIntensity: ENV_I });
    const frameMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(pl.col).multiplyScalar(0.55), roughness: 0.4, clearcoat: 0.5, envMapIntensity: ENV_I });
    const plate = (name, mat, x, z, rotY) => {
      for (const { g } of bakeGeometry(kit.bricks[name])) {
        const m = new THREE.Mesh(g, mat);
        m.scale.setScalar(SC);
        m.position.set(x, 0, z);
        m.rotation.y = rotY;
        m.receiveShadow = true;
        m.castShadow = true;
        board.add(m);
      }
    };
    plate('bevel-hq-plate-4x8', plateMat, 0, -2, 0);
    plate('bevel-hq-plate-4x8', plateMat, 0, 2, 0);
    plate('bevel-hq-plate-1x8', frameMat, 0, -4.5, 0);
    plate('bevel-hq-plate-1x8', frameMat, 0, 4.5, 0);
    plate('bevel-hq-plate-1x8', frameMat, -4.5, 0, Math.PI / 2);
    plate('bevel-hq-plate-1x8', frameMat, 4.5, 0, Math.PI / 2);
    for (const [x, z] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) plate('bevel-hq-plate-1x1', frameMat, x, z, 0);
  }

  const cellPos = (r, c, y = PLATE_TOP) => new THREE.Vector3(board.position.x + c - 3.5, y, board.position.z + r - 3.5);

  // ---------- looks per chapter ----------
  const LOOKS = {
    day: { bg: '#2a2150', hemiSky: '#e6eeff', hemiGround: '#5a4a6a', hemi: 0.55, sun: '#fff1dc', sunI: 1.9, a: '#ff6ad5', b: '#43e8ff', acc: 14, lamp: 10, exp: 0.85, room: 1 },
    evening: { bg: '#3a1d3e', hemiSky: '#ffd4b0', hemiGround: '#4a2a3a', hemi: 0.45, sun: '#ffb070', sunI: 1.6, a: '#ff7a3d', b: '#ff4fd8', acc: 22, lamp: 18, exp: 0.85, room: 0.75 },
    night: { bg: '#0d1030', hemiSky: '#7a8cff', hemiGround: '#1a1030', hemi: 0.35, sun: '#a8b8ff', sunI: 1.0, a: '#4f6dff', b: '#22e6ff', acc: 30, lamp: 34, exp: 0.9, room: 0.42 },
    neon: { bg: '#170a30', hemiSky: '#c08cff', hemiGround: '#200a30', hemi: 0.35, sun: '#e0c0ff', sunI: 1.1, a: '#ff2fd0', b: '#00f0ff', acc: 50, lamp: 14, exp: 0.9, room: 0.38 },
    party: { bg: '#24103a', hemiSky: '#ffd0f0', hemiGround: '#301040', hemi: 0.45, sun: '#ffe0f0', sunI: 1.4, a: '#ffcf40', b: '#ff3f6e', acc: 40, lamp: 16, exp: 0.88, room: 0.55, party: true },
  };
  let look = LOOKS.day;
  function setLook(name) {
    look = LOOKS[name] || LOOKS.day;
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

  // ---------- layout: board and the 3 piece slots, framed by the camera ----------
  const SLOTS = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let portrait = false;
  const camTarget = new THREE.Vector3();
  let camDist = 30;
  const TILT = THREE.MathUtils.degToRad(64);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    portrait = aspect < 1.12;
    let minX, maxX, minZ, maxZ;
    if (portrait) {
      board.position.set(0, 0, -2.4);
      SLOTS.forEach((s, i) => s.set((i - 1) * 3.35, 0, 4.9));
      minX = -5; maxX = 5; minZ = -7.2; maxZ = 6.9;
    } else {
      board.position.set(-3.1, 0, 0);
      SLOTS.forEach((s, i) => s.set(5.9, 0, (i - 1) * 3.45));
      minX = -7.9; maxX = 7.9; minZ = -5; maxZ = 5.3;
    }
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = (maxZ - minZ) * Math.sin(TILT) + 1.5 * Math.cos(TILT);
    const hudPad = portrait ? 1.3 : 1.22; // room for the HUD at the top and the boosters at the bottom
    camDist = Math.max(depth / 2 / halfV * hudPad, (maxX - minX) / 2 / (halfV * aspect) * 1.06);
    camTarget.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2 + (portrait ? 0.2 : 0));
    camera.updateProjectionMatrix();
    accentA.position.set(board.position.x - 7, 5, board.position.z - 6);
    accentB.position.set(board.position.x + 7, 5, board.position.z + 6);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
    for (const t of tray) {
      if (!t || t.dragging) continue;
      t.restScale = trayScale() * Math.min(1, 3.1 / (Math.max(t.sh.wd, t.sh.h) * trayScale()));
      t.group.position.copy(slotPos(t.slot));
      t.group.scale.setScalar(t.restScale);
    }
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
      tick() { tone(1000, 0.04, 'square', 0.05); },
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
    level: null, score: 0, moves: 0, combo: 0, sinceClear: 0, lines: 0,
    goalLeft: 0, goalTotal: 0, shake: 0, rng: Math.random, hammer: false, rescued: false, tutStep: 0, over: false,
    crystals: 0, locks: 0, bombs: 0, jewels: 0, maxCombo: 0, perfect: 0, pieces: 0,
  };
  // the board: one entry per cell: null or { kind: 'brick'|'junk'|'crystal'|'lock'|'bomb', color, mesh, hp, t, extra }
  let grid = new Array(N * N).fill(null);
  const jewels = new Map(); // cell index -> mesh (jewels lie on empty cells)
  let tray = [null, null, null];

  function slotPos(i) { return SLOTS[i].clone().setY(0.15); }
  const trayScale = () => (portrait ? 0.6 : 0.74);

  function clearBoard() {
    for (const c of grid) if (c) board.parent.remove(c.mesh);
    grid = new Array(N * N).fill(null);
    for (const m of jewels.values()) world.remove(m);
    jewels.clear();
    for (const t of tray) if (t) world.remove(t.group);
    tray = [null, null, null];
  }

  // cell contents as 3D objects
  function makeCellMesh(cell) {
    const g = new THREE.Group();
    if (cell.kind === 'brick' || cell.kind === 'junk') {
      g.add(makeBrick(cell.color, cell.kind));
    } else if (cell.kind === 'crystal') {
      const base = makeBrick(0, 'junk');
      base.scale.y = 0.45;
      g.add(base);
      g.add(crystalMesh(cell.hp));
    } else if (cell.kind === 'lock') {
      const base = makeBrick(0, 'junk');
      g.add(base);
      const lock = modelCopy(kit.cells.lock, 0.72);
      lock.position.y = BRICK_H - 0.05;
      g.add(lock);
    } else if (cell.kind === 'bomb') {
      const bomb = modelCopy(kit.cells.bomb, 0.92);
      bomb.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.roughness = 0.55; o.material.envMapIntensity = 0.15; } });
      g.add(bomb);
      const label = makeLabel(String(cell.t));
      label.position.y = bomb.userData.height + 0.55;
      g.add(label);
      cell.label = label;
    }
    return g;
  }
  // three crystal clusters from the pack: big for 3 hits left, then smaller; they keep their own texture and glow softly
  const CRYSTAL_BY_HP = { 3: 'crystal_3', 2: 'crystal_13', 1: 'crystal_19' };
  const crystalMats = [];
  for (const name of Object.values(CRYSTAL_BY_HP)) {
    kit.crystals[name].traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color('#4a7dff');
      o.material.emissiveMap = o.material.map;
      o.material.emissiveIntensity = 0.5;
      o.material.roughness = 0.15;
      o.material.envMapIntensity = 0.9;
      crystalMats.push(o.material);
    });
  }
  function crystalMesh(hp) {
    const src = kit.crystals[CRYSTAL_BY_HP[clamp(hp, 1, 3)]] || Object.values(kit.crystals)[0];
    const m = modelCopy(src, 0.86 - (3 - hp) * 0.1);
    m.position.y = BRICK_H * 0.45;
    m.userData.crystal = true;
    return m;
  }
  function makeLabel(text) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(0.95, 0.95, 1);
    sp.renderOrder = 10;
    sp.userData.draw = (t, danger) => {
      const g = c.getContext('2d');
      g.clearRect(0, 0, 128, 128);
      g.fillStyle = danger ? '#ff2f4f' : '#1b1240';
      g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
      g.lineWidth = 8; g.strokeStyle = danger ? '#ffd0d6' : '#ffd34d'; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 64px Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, 64, 68);
      tex.needsUpdate = true;
    };
    sp.userData.draw(text, false);
    return sp;
  }
  function jewelMesh() {
    const m = modelCopy(kit.cells.jewel, 0.6);
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color('#ff3fb0');
      o.material.emissiveIntensity = 0.6;
    });
    return m;
  }
  function setCell(r, c, cell) {
    const i = r * N + c;
    if (grid[i]) world.remove(grid[i].mesh);
    grid[i] = cell;
    if (!cell) return;
    cell.mesh = makeCellMesh(cell);
    cell.mesh.position.copy(cellPos(r, c));
    world.add(cell.mesh);
  }
  function syncBoardMeshes() {
    for (let i = 0; i < N * N; i++) if (grid[i]) grid[i].mesh.position.copy(cellPos(Math.floor(i / N), i % N));
    for (const [i, m] of jewels) m.position.copy(cellPos(Math.floor(i / N), i % N, PLATE_TOP + 0.35));
  }

  // ---------- pieces ----------
  function randomShape() {
    let x = S.rng() * SHAPE_W;
    for (let i = 0; i < SHAPES.length; i++) { x -= SHAPES[i].w; if (x <= 0) return i; }
    return 0;
  }
  function makePiece(shapeIdx, slot, colorIdx) {
    const sh = SHAPES[shapeIdx];
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const color = colorIdx != null ? colorIdx : Math.floor(S.rng() * 7);
    for (const [r, c] of sh.cells) {
      const b = makeBrick(color);
      b.position.set(c - (sh.wd - 1) / 2, 0, r - (sh.h - 1) / 2);
      inner.add(b);
    }
    // keep big pieces inside their slot
    const fit = Math.min(1, 3.1 / (Math.max(sh.wd, sh.h) * trayScale()));
    group.scale.setScalar(trayScale() * fit);
    group.position.copy(slotPos(slot));
    world.add(group);
    const p = { shape: shapeIdx, sh, color, group, inner, slot, dragging: false, restScale: trayScale() * fit };
    // pop in
    group.scale.setScalar(0.01);
    tween(0.28, (k) => group.scale.setScalar(p.restScale * easeOutBack(k)), null, slot * 0.06);
    return p;
  }
  function fits(sh, r0, c0) {
    for (const [r, c] of sh.cells) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N || grid[rr * N + cc]) return false;
    }
    return true;
  }
  function fitsAnywhere(sh) {
    for (let r = 0; r <= N - sh.h; r++) for (let c = 0; c <= N - sh.wd; c++) if (fits(sh, r, c)) return true;
    return false;
  }
  function dealTray(forced) {
    let shapes;
    if (forced) shapes = forced;
    else {
      for (let tries = 0; tries < 40; tries++) {
        shapes = [randomShape(), randomShape(), randomShape()];
        if (S.mode === 'daily' || shapes.some((s) => fitsAnywhere(SHAPES[s]))) break;
      }
      // early in a level, make sure at least two of the three fit, so the start never feels unfair
      if (S.mode === 'level' && S.pieces < 6) {
        for (let i = 0; i < 3; i++) if (!fitsAnywhere(SHAPES[shapes[i]])) shapes[i] = SHAPES.findIndex((s) => s.cells.length === 1);
      }
    }
    tray = shapes.map((s, i) => makePiece(s, i));
  }

  // ---------- input: drag pieces from the tray onto the board ----------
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
  let drag = null;
  const ghost = new THREE.Group();
  world.add(ghost);
  let ghostKey = '';
  const DRAG_LIFT = isTouch ? 2.6 : 0.9; // a finger would hide the piece: draw it above the touch point
  const highlighted = [];

  function startDrag(e) {
    if (S.state !== 'play' || S.over) return;
    sfx.init();
    const p = pointerOnPlane(e);
    if (!p) return;
    if (S.hammer) { useHammerAt(p); return; }
    let best = null, bestD = 2.2;
    for (const t of tray) {
      if (!t) continue;
      const d = Math.hypot(p.x - t.group.position.x, p.z - t.group.position.z);
      if (d < bestD) { bestD = d; best = t; }
    }
    if (!best) return;
    drag = { piece: best, id: e.pointerId };
    best.dragging = true;
    sfx.pick();
    tween(0.12, (k) => best.group.scale.setScalar(best.restScale + (1 - best.restScale) * k));
    moveDrag(e);
  }
  function snapFor(piece, p) {
    const sh = piece.sh;
    const cx = p.x - board.position.x + 3.5 - (sh.wd - 1) / 2, cz = p.z - board.position.z + 3.5 - (sh.h - 1) / 2;
    return { r: Math.round(cz), c: Math.round(cx) };
  }
  function moveDrag(e) {
    if (!drag) return;
    const p = pointerOnPlane(e);
    if (!p) return;
    const piece = drag.piece;
    p.z -= DRAG_LIFT;
    piece.group.position.set(p.x, PLATE_TOP + 1.3, p.z);
    const s = snapFor(piece, p);
    const ok = fits(piece.sh, s.r, s.c);
    const key = ok ? `${s.r},${s.c}` : '';
    if (key !== ghostKey) {
      ghostKey = key;
      ghost.clear();
      unhighlight();
      if (ok) {
        for (const [r, c] of piece.sh.cells) {
          const m = new THREE.Mesh(brickGeo[save.style] || brickGeo.bevel, ghostMat(piece.color));
          m.position.copy(cellPos(s.r + r, s.c + c));
          ghost.add(m);
        }
        highlightLines(piece.sh, s.r, s.c, piece.color);
      }
    }
    drag.snap = ok ? s : null;
  }
  function endDrag() {
    if (!drag) return;
    const piece = drag.piece, s = drag.snap;
    drag = null;
    ghost.clear();
    ghostKey = '';
    unhighlight();
    piece.dragging = false;
    if (s) { placePiece(piece, s.r, s.c); return; }
    // back to its slot
    const from = piece.group.position.clone(), to = slotPos(piece.slot), sc0 = piece.group.scale.x;
    sfx.bad();
    tween(0.2, (k) => {
      const e2 = easeOut(k);
      piece.group.position.lerpVectors(from, to, e2);
      piece.group.scale.setScalar(sc0 + (piece.restScale - sc0) * e2);
    });
  }
  // the rows and columns this drop would complete glow in the piece's colour
  function linesIfPlaced(sh, r0, c0) {
    const filled = new Set(sh.cells.map(([r, c]) => (r0 + r) * N + (c0 + c)));
    const full = (i) => grid[i] || filled.has(i);
    const rows = [], cols = [];
    for (let r = 0; r < N; r++) { let ok = true; for (let c = 0; c < N; c++) if (!full(r * N + c)) { ok = false; break; } if (ok) rows.push(r); }
    for (let c = 0; c < N; c++) { let ok = true; for (let r = 0; r < N; r++) if (!full(r * N + c)) { ok = false; break; } if (ok) cols.push(c); }
    return { rows, cols };
  }
  function highlightLines(sh, r0, c0, color) {
    const { rows, cols } = linesIfPlaced(sh, r0, c0);
    const cells = new Set();
    for (const r of rows) for (let c = 0; c < N; c++) cells.add(r * N + c);
    for (const c of cols) for (let r = 0; r < N; r++) cells.add(r * N + c);
    const glow = new THREE.Color(PALETTES[0].cols[color % 7]);
    for (const i of cells) {
      const cell = grid[i];
      if (!cell) continue;
      cell.mesh.traverse((o) => {
        if (!o.isMesh || !o.material.emissive) return;
        o.userData.saved = o.material;
        o.material = o.material.clone();
        o.material.emissive = glow;
        o.material.emissiveIntensity = 0.7;
        highlighted.push(o);
      });
    }
    for (const m of ghost.children) if (cells.size) m.material = ghostMat(color);
  }
  function unhighlight() {
    for (const o of highlighted) { o.material.dispose(); o.material = o.userData.saved; }
    highlighted.length = 0;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => { renderer.domElement.setPointerCapture(e.pointerId); startDrag(e); });
  renderer.domElement.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) moveDrag(e); });
  renderer.domElement.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) endDrag(); });
  renderer.domElement.addEventListener('pointercancel', () => endDrag());

  // ---------- placing, clearing, scoring ----------
  function placePiece(piece, r0, c0) {
    const sh = piece.sh;
    world.remove(piece.group);
    tray[piece.slot] = null;
    S.pieces++;
    save.stats.pieces++;
    bump('pieces', 1);
    // the bricks drop into place with a small bounce
    sh.cells.forEach(([r, c], k) => {
      const cell = { kind: 'brick', color: piece.color };
      setCell(r0 + r, c0 + c, cell);
      const m = cell.mesh, y0 = m.position.y;
      m.position.y = y0 + 1.4;
      tween(0.2, (t) => { m.position.y = y0 + 1.4 * (1 - easeOut(t)); }, null, k * 0.025);
      const ji = (r0 + r) * N + (c0 + c);
      if (jewels.has(ji)) collectJewel(ji);
    });
    sfx.drop();
    addScore(sh.cells.length, null);
    if (S.mode === 'level') S.moves--;
    const cleared = resolveLines(piece.color);
    // bombs count down after every piece
    let exploded = false;
    for (let i = 0; i < N * N; i++) {
      const cell = grid[i];
      if (!cell || cell.kind !== 'bomb') continue;
      cell.t--;
      cell.label.userData.draw(String(Math.max(0, cell.t)), cell.t <= 3);
      if (cell.t <= 3) sfx.tick();
      if (cell.t <= 0) exploded = i;
    }
    if (!tray.some(Boolean)) dealTray();
    renderHud();
    if (exploded !== false) { explode(exploded); return; }
    checkEnd(cleared);
  }
  function addScore(n, at) {
    S.score += n;
    if (at) popText('+' + fmt(n), at, '#ffe14d');
  }
  function resolveLines(color) {
    const rows = [], cols = [];
    for (let r = 0; r < N; r++) { let ok = true; for (let c = 0; c < N; c++) if (!grid[r * N + c]) { ok = false; break; } if (ok) rows.push(r); }
    for (let c = 0; c < N; c++) { let ok = true; for (let r = 0; r < N; r++) if (!grid[r * N + c]) { ok = false; break; } if (ok) cols.push(c); }
    const lines = rows.length + cols.length;
    if (!lines) {
      S.sinceClear++;
      if (S.sinceClear >= 3) S.combo = 0;
      return 0;
    }
    S.sinceClear = 0;
    S.combo++;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    S.lines += lines;
    save.stats.lines += lines;
    save.stats.maxCombo = Math.max(save.stats.maxCombo, S.combo);
    bump('lines', lines);
    bump('combo', S.combo);
    // same-colour lines score double
    let colorLine = false;
    const lineCells = [];
    for (const r of rows) { const set = []; for (let c = 0; c < N; c++) set.push(r * N + c); lineCells.push(set); }
    for (const c of cols) { const set = []; for (let r = 0; r < N; r++) set.push(r * N + c); lineCells.push(set); }
    for (const set of lineCells) {
      const k0 = grid[set[0]];
      if (k0.kind === 'brick' && set.every((i) => grid[i].kind === 'brick' && grid[i].color === k0.color)) colorLine = true;
    }
    const cells = new Set(lineCells.flat());
    let n = 0;
    const center = new THREE.Vector3();
    for (const i of cells) { center.add(cellPos(Math.floor(i / N), i % N)); n++; }
    center.divideScalar(n);
    let delay = 0;
    const order = [...cells].sort((a, b) => cellPos(Math.floor(a / N), a % N).distanceTo(center) - cellPos(Math.floor(b / N), b % N).distanceTo(center));
    for (const i of order) {
      hitCell(i, delay);
      delay += 0.018;
    }
    const pts = Math.round(cells.size * 10 * lines * (1 + 0.5 * (S.combo - 1)) * (colorLine ? 2 : 1));
    addScore(pts, center);
    sfx.clear(lines, S.combo);
    S.shake = save.settings.shake ? Math.min(0.5, 0.12 * lines + 0.04 * S.combo) : 0;
    let msg = null, col = '#22e6ff';
    if (lines >= 3) { msg = T('nbf_amazing'); col = '#ff4fd8'; } else if (lines === 2) msg = T('nbf_great');
    if (S.combo >= 2) { msg = T('nbf_combo', { n: S.combo }); col = S.combo >= 5 ? '#ffd34d' : '#6bff9e'; }
    if (colorLine) { msg = T('nbf_color_line'); col = '#ffd34d'; }
    // board empty?
    setTimeout(() => {
      if (S.state === 'play' && grid.every((c) => !c) && jewels.size === 0) {
        addScore(300, cellPos(3.5, 3.5));
        S.perfect++;
        save.stats.perfect++;
        showCombo(T('nbf_perfect'), '#ffd34d');
        sfx.win();
        renderHud();
      }
    }, 450);
    if (msg) showCombo(msg, col);
    if (S.level && S.level.tutorial) S.tutStep = Math.min(2, S.tutStep + 1);
    return lines;
  }
  // a cleared line hits each cell: bricks pop, crystals lose a layer, locks open, bombs are defused
  function hitCell(i, delay = 0) {
    const cell = grid[i];
    if (!cell) return;
    const r = Math.floor(i / N), c = i % N, pos = cellPos(r, c);
    if (cell.kind === 'crystal' && cell.hp > 1) {
      cell.hp--;
      const old = cell.mesh.children.find((o) => o.userData.crystal);
      setTimeout(() => {
        if (old) cell.mesh.remove(old);
        cell.mesh.add(crystalMesh(cell.hp));
        burst(pos, '#7fb0ff', 10, 3);
        sfx.crystal();
      }, delay * 1000);
      return;
    }
    grid[i] = null;
    const m = cell.mesh;
    const colour = cell.kind === 'brick' ? PALETTES[0].cols[cell.color % 7] : cell.kind === 'crystal' ? '#8ff4ff' : cell.kind === 'lock' ? '#ffd34d' : cell.kind === 'bomb' ? '#ff7a3d' : '#c0c6d8';
    if (cell.kind === 'crystal') { S.crystals++; save.stats.crystals++; bump('crystals', 1); goalTick('crystals'); setTimeout(() => sfx.crystal(), delay * 1000); }
    if (cell.kind === 'lock') { S.locks++; save.stats.locks++; bump('locks', 1); goalTick('locks'); setTimeout(() => sfx.unlock(), delay * 1000); }
    if (cell.kind === 'bomb') { S.bombs++; save.stats.bombs++; goalTick('bombs'); }
    const y0 = m.position.y, spin = rand(-4, 4);
    tween(0.34, (k) => {
      const s = k < 0.25 ? 1 + k * 0.6 : 1.15 * (1 - (k - 0.25) / 0.75);
      m.scale.setScalar(Math.max(0.001, s));
      m.position.y = y0 + k * 1.2;
      m.rotation.y = spin * k;
    }, () => world.remove(m), delay);
    setTimeout(() => burst(pos, colour, cell.kind === 'brick' ? 9 : 18, 4.5), delay * 1000 + 80);
  }
  function collectJewel(i) {
    const m = jewels.get(i);
    jewels.delete(i);
    S.jewels++;
    save.stats.jewels++;
    bump('jewels', 1);
    goalTick('jewels');
    sfx.jewel();
    const p0 = m.position.clone();
    tween(0.5, (k) => { m.position.y = p0.y + k * 3; m.scale.setScalar(1 + k * 0.6); m.rotation.y += 0.3; }, () => world.remove(m));
    burst(p0, '#ff3fb0', 16, 3.5);
  }
  function goalTick(kind) {
    if (S.mode === 'level' && S.level.goal === kind) S.goalLeft = Math.max(0, S.goalLeft - 1);
  }
  function explode(i) {
    const pos = cellPos(Math.floor(i / N), i % N);
    sfx.boom();
    S.shake = save.settings.shake ? 1.1 : 0;
    burst(pos, '#ff7a3d', 80, 9);
    burst(pos, '#ffe14d', 50, 7);
    const cell = grid[i];
    if (cell) { grid[i] = null; world.remove(cell.mesh); }
    finish({ win: false, reason: T('nbf_lose_bomb') });
  }
  function goalDone() {
    if (S.mode !== 'level') return false;
    const L = S.level;
    if (L.goal === 'lines') return S.lines >= L.target;
    if (L.goal === 'score') return S.score >= L.target;
    return S.goalLeft <= 0;
  }
  function checkEnd() {
    if (S.state !== 'play' || S.over) return;
    if (goalDone()) {
      S.over = true;
      // moves left turn into points, one brick-pop at a time
      const left = S.moves;
      setTimeout(() => finish({ win: true, movesLeft: left }), 650);
      return;
    }
    if (S.mode === 'level' && S.moves <= 0) { S.over = true; setTimeout(() => finish({ win: false, reason: T('nbf_lose_moves') }), 500); return; }
    const live = tray.filter(Boolean);
    if (live.length && !live.some((t) => fitsAnywhere(t.sh))) {
      S.over = true;
      if (!S.rescued) setTimeout(offerRescue, 550); // one free set of new pieces per run
      else setTimeout(() => finish({ win: false, reason: T('nbf_lose_space') }), 600);
    }
  }

  // ---------- boosters ----------
  function useShuffle(free) {
    if (S.state !== 'play') return;
    if (!free) {
      if (save.boosters.shuffle > 0) save.boosters.shuffle--;
      else if (save.coins >= SHUFFLE_COST) save.coins -= SHUFFLE_COST;
      else { toast(T('nbf_not_enough')); sfx.bad(); return; }
    }
    for (const t of tray) if (t) world.remove(t.group);
    // new pieces that fit
    let shapes = [];
    for (let i = 0; i < 3; i++) {
      let s = randomShape(), tries = 0;
      while (!fitsAnywhere(SHAPES[s]) && tries++ < 60) s = randomShape();
      shapes.push(s);
    }
    tray = shapes.map((s, i) => makePiece(s, i));
    sfx.coin();
    saveGame();
    renderHud();
  }
  function toggleHammer() {
    if (S.state !== 'play') return;
    if (!S.hammer && save.boosters.hammer <= 0 && save.coins < HAMMER_COST) { toast(T('nbf_not_enough')); sfx.bad(); return; }
    S.hammer = !S.hammer;
    $('b-hammer').classList.toggle('active', S.hammer);
    showHint(S.hammer ? T('nbf_hammer_hint') : null);
  }
  function useHammerAt(p) {
    const c = Math.round(p.x - board.position.x + 3.5), r = Math.round(p.z - board.position.z + 3.5);
    if (r < 0 || c < 0 || r >= N || c >= N || !grid[r * N + c]) return;
    if (save.boosters.hammer > 0) save.boosters.hammer--;
    else save.coins -= HAMMER_COST;
    S.hammer = false;
    $('b-hammer').classList.remove('active');
    showHint(null);
    S.shake = save.settings.shake ? 0.35 : 0;
    sfx.boom();
    hitCell(r * N + c);
    saveGame();
    renderHud();
    checkEnd();
  }
  $('b-shuffle').onclick = () => useShuffle(false);
  $('b-hammer').onclick = () => toggleHammer();

  // ---------- starting runs ----------
  function beginRun(mode, L) {
    clearBoard();
    Object.assign(S, { state: 'play', mode, level: L || null, score: 0, moves: L ? L.moves : 0, combo: 0, sinceClear: 0, lines: 0, hammer: false,
      rescued: false, tutStep: 0, over: false, crystals: 0, locks: 0, bombs: 0, jewels: 0, maxCombo: 0, perfect: 0, pieces: 0, goalLeft: 0, goalTotal: 0 });
    S.rng = mode === 'daily' ? seeded(hash('daily' + dayStr())) : Math.random;
    S.camSnap = true;
    setLook(L ? CHAPTERS[L.ch - 1].look : mode === 'daily' ? 'evening' : 'neon');
    if (L) {
      for (const cell of L.cells) {
        if (cell.kind === 'jewel') {
          const m = jewelMesh();
          jewels.set(cell.r * N + cell.c, m);
          world.add(m);
        } else setCell(cell.r, cell.c, { kind: cell.kind, color: cell.color != null ? cell.color : 0, hp: cell.hp, t: cell.t });
      }
      if (['crystals', 'locks', 'bombs', 'jewels'].includes(L.goal)) {
        const kind = { crystals: 'crystal', locks: 'lock', bombs: 'bomb', jewels: 'jewel' }[L.goal];
        S.goalTotal = S.goalLeft = L.cells.filter((x) => x.kind === kind).length;
      }
    }
    syncBoardMeshes();
    dealTray(L && L.tutorial ? TUT_TRAY : null);
    document.body.classList.add('playing');
    tableProps.visible = false;
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    showHint(L && L.tutorial ? T('nbf_tut1') : null);
    renderHud();
    sfx.init();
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
        stars = starsFor(L, o.movesLeft);
        const bonus = o.movesLeft * 25;
        S.score += bonus;
        if (bonus) lines.push(T('nbf_moves_bonus', { n: fmt(bonus) }));
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nbf_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nbf_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        if (L.goal === 'lines' && S.lines < L.target) lines.push(T('nbf_almost', { n: L.target - S.lines }));
        else if (L.goal === 'score' && S.score < L.target) lines.push(T('nbf_almost', { n: fmt(L.target - S.score) }));
        else if (S.goalLeft > 0) lines.push(T('nbf_almost', { n: S.goalLeft }));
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
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nbf_daily_bonus', { c: 100 })); }
        save.daily.best = Math.max(save.daily.best, S.score);
      }
      sfx.lose();
    }
    const isBest = S.mode === 'endless' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('nbf_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nbf_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the result screen
    const label = $('r-label');
    if (S.mode === 'level') { label.textContent = o.win ? T('nbf_win') : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    else { label.textContent = S.mode === 'daily' ? T('nbf_daily_done') : T('nbf_over'); label.className = 'label'; }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = fmt(S.score);
    $('r-best').textContent = isBest ? '🏆 ' + T('nbf_new_best') : S.mode === 'daily' ? T('nbf_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'endless' ? T('nbf_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nbf_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nbf_retry') : T('nbf_again');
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
  // "no space": one free set of new pieces per run, before the run ends
  function offerRescue() {
    if (S.state !== 'play') return;
    $('rs-title').textContent = T('nbf_lose_space');
    $('rs-yes').textContent = T('nbf_rescue_yes');
    $('rs-no').textContent = T('nbf_rescue_no');
    $('rescue').classList.remove('hidden');
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.rescued = true;
    S.over = false;
    useShuffle(true);
    checkEnd(); // if even the new pieces do not fit, the run ends
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    finish({ win: false, reason: T('nbf_lose_space') });
  };
  // hub progress and leaderboards (only when the page runs inside the hub)
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'endless') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') NP.report({ score: Math.floor(S.score), board: 'neon-block-fit-daily', boardName: 'Neon Block Fit · ' + T('nbf_daily_t'), win: true });
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nbf_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-block-fit-daily', name: 'Neon Block Fit · ' + T('nbf_daily_t') } : { id: 'neon-block-fit', name: 'Neon Block Fit' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  const GOAL_ICON = { lines: '➖', score: '⭐', crystals: '💎', locks: '🔒', bombs: '💣', jewels: '✨' };
  function goalText() {
    const L = S.level;
    if (!L) return '';
    if (L.goal === 'lines') return `${GOAL_ICON.lines} ${Math.min(S.lines, L.target)}/${L.target}`;
    if (L.goal === 'score') return `${GOAL_ICON.score} ${fmt(Math.min(S.score, L.target))}/${fmt(L.target)}`;
    return `${GOAL_ICON[L.goal]} ${S.goalTotal - S.goalLeft}/${S.goalTotal}`;
  }
  function renderHud() {
    $('score').textContent = fmt(S.score);
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    if (S.mode === 'level') {
      $('goal').innerHTML = goalText();
      $('goal').title = T('nbf_goal_' + L.goal, { n: fmt(L.target) });
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('moves').textContent = T('nbf_moves', { n: S.moves });
      $('moves').classList.toggle('low', S.moves <= 3);
      $('moves').style.display = '';
      $('best').textContent = T('nbf_goal_' + L.goal, { n: fmt(L.target) });
    } else {
      $('goal').textContent = S.mode === 'daily' ? '📅 ' + T('nbf_daily_t') : '♾️ ' + T('nbf_endless');
      $('lvl-name').textContent = S.combo > 1 ? T('nbf_combo', { n: S.combo }) : ' ';
      $('moves').style.display = 'none';
      $('best').textContent = T('nbf_best', { n: fmt(S.mode === 'daily' ? Math.max(save.daily.date === dayStr() ? save.daily.best : 0, 0) : save.best) });
    }
    const bs = $('b-shuffle').querySelector('.n'), bh = $('b-hammer').querySelector('.n');
    bs.textContent = save.boosters.shuffle > 0 ? save.boosters.shuffle : SHUFFLE_COST;
    bs.classList.toggle('cost', save.boosters.shuffle <= 0);
    bh.textContent = save.boosters.hammer > 0 ? save.boosters.hammer : HAMMER_COST;
    bh.classList.toggle('cost', save.boosters.hammer <= 0);
    // the tutorial: one hint at a time
    if (L && L.tutorial && S.state === 'play') showHint(T(S.tutStep === 0 ? 'nbf_tut1' : S.tutStep === 1 ? 'nbf_tut2' : 'nbf_tut3'));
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
    // a few bricks on the board in the menu, so the scene isn't empty
    const rng = seeded(hash(dayStr()));
    for (let i = 0; i < 18; i++) {
      const r = Math.floor(rng() * N), c = Math.floor(rng() * N);
      if (!grid[r * N + c]) setCell(r, c, { kind: 'brick', color: Math.floor(rng() * 7) });
    }
    S.rng = Math.random;
    tray = [0, 1, 2].map((i) => makePiece(randomShape(), i));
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
    $('m-level').textContent = T('nbf_level_short', { n: li.level });
    $('m-xp').textContent = T('nbf_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nbf_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nbf_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('nbf_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '♾️ ' + T('nbf_endless');
    $('daily-btn').textContent = '📅 ' + T('nbf_daily');
    $('nav-levels-t').textContent = T('nbf_nav_levels');
    $('nav-quests-t').textContent = T('nbf_nav_quests');
    $('nav-shop-t').textContent = T('nbf_nav_shop');
    $('nav-awards-t').textContent = T('nbf_nav_awards');
    $('nav-board-t').textContent = T('nbf_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('nbf_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nbf_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nbf_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nbf_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nbf_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nbf_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nbf_daily_best', { n: fmt(save.daily.best) }) : T('nbf_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nbf_credits');
    $('p-title').textContent = T('nbf_pause');
    $('p-resume').textContent = T('nbf_resume');
    $('p-restart').textContent = T('nbf_restart');
    $('p-quit').textContent = T('nbf_quit');
    for (const [id, key] of [['home-btn', 'nbf_home'], ['hub-btn', 'nbf_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nbf_menu');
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
      let h = `<h2>🗺️ ${T('nbf_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nbf_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('nbf_goal_' + L.goal, { n: fmt(L.target) })}">${open ? L.n : '🔒'}<small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nbf_claimed') : T('nbf_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nbf_quests_title')}</h2><h3>${T('nbf_daily_q')} <small style="opacity:.6;font-size:12px">${T('nbf_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nbf_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nbf_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('nbf_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['colors', 'bricks', 'plates', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nbf_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nbf_in_use') : owned ? T('nbf_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'colors') for (const p of PALETTES) h += item('palette', p, T('nbf_pal_' + p.id), `<div class="sw">${p.cols.map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'bricks') for (const s of STYLES) h += item('style', s, T('nbf_sty_' + s.id), `<span class="em">🧱</span>`);
      if (tab === 'plates') for (const p of PLATES) h += item('plate', p, T('nbf_pl_' + p.id), `<div class="sw" style="background:${p.col}"></div>`);
      if (tab === 'boosters') {
        h += `<button class="item" data-booster="shuffle"><span class="em">🔄</span>${T('nbf_boost_shuffle')}<br><small><span class="coin"></span> 150 · ${T('nbf_you_have', { n: save.boosters.shuffle })}</small></button>`;
        h += `<button class="item" data-booster="hammer"><span class="em">🔨</span>${T('nbf_boost_hammer')}<br><small><span class="coin"></span> 250 · ${T('nbf_you_have', { n: save.boosters.hammer })}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { palette: PALETTES, style: STYLES, plate: PLATES }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nbf_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nbf_bought'));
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
          const kind = b.dataset.booster, price = kind === 'shuffle' ? 150 : 250;
          if (save.coins < price) { toast(T('nbf_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nbf_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nbf_on'), b = T('nbf_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nbf_settings_title')}</h2>${row('sound', T('nbf_sound'), st.sound)}${row('music', T('nbf_music'), st.music)}
        ${row('quality', T('nbf_quality'), st.quality === 'high', T('nbf_high'), T('nbf_low'))}${row('shake', T('nbf_shake'), st.shake)}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nbf_reset')}</button></div>`;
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
        if (!confirm(T('nbf_reset_confirm'))) return;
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
      for (let i = 0; i < N * N; i++) if (grid[i]) { const cell = grid[i]; setCell(Math.floor(i / N), i % N, cell); }
      for (const t of tray) if (t) { world.remove(t.group); tray[t.slot] = makePiece(t.shape, t.slot, t.color); }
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
    if (S.score > 0 && !confirm(T('nbf_home_confirm'))) return;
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
    // idle motion: pieces bob in their slots, jewels spin, crystals shimmer
    for (const p of tray) if (p && !p.dragging) p.inner.position.y = Math.sin(t * 2 + p.slot) * 0.06;
    for (const m of jewels.values()) { m.rotation.y += dt * 1.6; m.position.y = PLATE_TOP + 0.35 + Math.sin(t * 3 + m.id) * 0.08; }
    for (const cm of crystalMats) cm.emissiveIntensity = 0.45 + Math.sin(t * 2.5) * 0.2;
    if (look.party) { accentA.color.setHSL((t * 0.08) % 1, 1, 0.55); accentB.color.setHSL((t * 0.08 + 0.5) % 1, 1, 0.55); }
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  buildBoard();
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();

  if (DEBUG) {
    window.NBF_DEBUG = {
      S, save, LEVELS, startLevel, startEndless, startDaily, showMenu, openPanel, setLook, saveGame,
      get grid() { return grid; }, get tray() { return tray; },
      place(slot, r, c) { const p = tray[slot]; if (p && fits(p.sh, r, c)) { placePiece(p, r, c); return true; } return false; },
      finish, setCell, checkEnd, useShuffle,
      // screen positions, for driving real pointer drags in tests
      cellScreen(r, c) { const v = cellPos(r, c).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      slotScreen(i) { const v = tray[i].group.position.clone().project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      // lay every crystal (with its own texture) and the bomb over the board, to pick models
      showcase() {
        clearBoard();
        Object.keys(kit.crystals).sort((a, b) => +a.split('_')[1] - +b.split('_')[1]).forEach((name, i) => {
          const m = modelCopy(kit.crystals[name], 0.9);
          m.position.copy(cellPos(Math.floor(i / 7) * 2, (i % 7), PLATE_TOP));
          world.add(m);
          const l = makeLabel(name.split('_')[1]);
          l.position.copy(m.position).add(new THREE.Vector3(0, 1.6, 0));
          l.scale.setScalar(0.6);
          world.add(l);
        });
        const b = modelCopy(kit.cells.bomb, 1.6);
        b.position.copy(cellPos(7, 7, PLATE_TOP));
        world.add(b);
      },
    };
  }
})();
