// Neon Ludo: a 3D Ludo board for one to four players. A 30-match World Tour, your own games with friends and bots, and a Daily Match.
// 3D models: the Ludo board from OpenGameArt, pawns, dice and tokens from Kay Lousberg's Board Game Bits, tables and scenery by Kenney,
// lighting from Poly Haven (all CC0), packed into models/ by scripts/pack_models.py. The rules and the bots are in ludo.js.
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
  const EN = window.NLUDO_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('ludo_loading');

  // ---------- constants ----------
  const LU = window.LUDO;
  const { TRACK, START, STARS, COLUMN, YARD, LAST, HOME, seeded } = LU;
  const { CHAPTERS, LEVELS, PER, DAILY } = window.NLUDO_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const ME = 3; // in the tour and the Daily Match you are blue, at the bottom left
  const COLOURS = ['red', 'green', 'yellow', 'blue'];
  const PCOL = ['#ff4a5a', '#3fe07a', '#ffd23a', '#4aa8ff'];
  const BOARD_COL = ['#c9202e', '#1f9a4a', '#d99a08', '#1f5fd0']; // the painted squares: darker than the pawns standing on them
  const REROLLS = 2; // per tour match

  // the shop. Pawn scale s: model units to board squares
  const PAWNS = [
    { id: 'classic', model: 'pawn_A', s: 1.55, price: 0 }, { id: 'round', model: 'pawn_B', s: 1.08, price: 400 }, { id: 'meeple', model: 'meeple', s: 0.98, price: 900 },
    { id: 'house', model: 'building', s: 0.78, price: 1500 }, { id: 'flag', model: 'flag_A', s: 0.86, price: 2500 },
  ];
  const DICE = [
    { id: 'white', model: 'D6_A', price: 0 }, { id: 'red', model: 'D6_A_red', price: 250 }, { id: 'blue', model: 'D6_A_blue', price: 250 },
    { id: 'green', model: 'D6_A_green', price: 400 }, { id: 'yellow', model: 'D6_A_yellow', price: 400 }, { id: 'num', model: 'D6_C_red', price: 900, num: true },
  ];
  // board styles: colours for the squares, the wooden frame, the lines and the centre; glow lights up the coloured squares
  const BOARDS = [
    { id: 'wood', price: 0, sw: 'linear-gradient(135deg,#c98a4a,#f4f0e6)' },
    { id: 'night', price: 500, cell: '#3a3d55', frame: '#15161f', line: '#8a92b8', mid: '#0b0c14', sw: 'linear-gradient(135deg,#15161f,#3a3d55)' },
    { id: 'candy', price: 900, cell: '#ffeef8', frame: '#ff86c8', line: '#c04a9a', mid: '#7a2a6a', sw: 'linear-gradient(135deg,#ff86c8,#ffeef8)' },
    { id: 'ice', price: 1400, cell: '#eaf8ff', frame: '#86cdf2', line: '#3a86b8', mid: '#24506e', rough: 0.18, sw: 'linear-gradient(135deg,#86cdf2,#eaf8ff)' },
    { id: 'gold', price: 2200, cell: '#fff4d8', frame: '#ffbe3a', line: '#9a6400', mid: '#3a2400', metal: 0.85, sw: 'linear-gradient(135deg,#ffbe3a,#fff4d8)' },
    { id: 'neon', price: 3000, cell: '#1c1648', frame: '#0c0a24', line: '#22e6ff', mid: '#0a0820', glow: 0.75, sw: 'linear-gradient(135deg,#0c0a24,#22e6ff)' },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonLudoSave';
  const STAT_KEYS = ['wins', 'games', 'caps', 'home', 'sixes', 'levels', 'starsEarned', 'daily', 'bought', 'clean', 'trio', 'streak', 'bestStreak'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, stars: {}, pawn: 'classic', dice: 'white', board: 'wood',
      owned: { pawn: ['classic'], dice: ['white'], board: ['wood'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      custom: { seats: ['bot', 'bot', 'bot', 'human'], pieces: 2, stars: true, forced: false, dice2: false, chests: false, team: false, bot: 1 },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', auto: true, fast: false },
    };
  }
  let save = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && raw.v === 1) {
      const f = freshSave();
      save = Object.assign({}, f, raw);
      for (const k of ['stats', 'settings', 'owned', 'custom']) save[k] = Object.assign(f[k], raw[k] || {});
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
  // quests: each one counts a stat
  const QUEST_POOL = [
    { id: 'wins', stat: 'wins', n: [2, 3, 4], key: 'ludo_q_wins' },
    { id: 'caps', stat: 'caps', n: [2, 5, 9], key: 'ludo_q_caps' },
    { id: 'home', stat: 'home', n: [3, 6, 10], key: 'ludo_q_home' },
    { id: 'sixes', stat: 'sixes', n: [8, 15, 25], key: 'ludo_q_sixes' },
    { id: 'stars', stat: 'starsEarned', n: [2, 3, 5], key: 'ludo_q_stars' },
    { id: 'games', stat: 'games', n: [2, 3, 5], key: 'ludo_q_games' },
  ];
  const QUEST_COINS = [60, 100, 160], WEEK_COINS = [300, 400, 500];
  function pickQuests(seedStr, mult) {
    const rng = seeded(hash(seedStr)), pool = QUEST_POOL.slice(), list = [];
    for (let i = 0; i < 3; i++) {
      const q = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      list.push({ id: q.id, tier: i, n: q.n[i] * mult, p: 0, claimed: false });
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
  const questGoal = (q) => q.n;
  const questCoins = (q, week) => (week ? WEEK_COINS : QUEST_COINS)[q.tier];
  // record progress for every quest that counts this stat
  function bump(stat, amount) {
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= questGoal(q)) continue;
        q.p += amount;
        if (q.p >= questGoal(q)) { q.p = questGoal(q); done.push({ q, week }); }
      }
    }
    for (const e of done) toast('✅ ' + T('ludo_quest_done', { t: questText(e.q) }));
    return done;
  }
  function claimQuest(q, week) {
    if (q.claimed || q.p < questGoal(q)) return;
    q.claimed = true;
    save.coins += questCoins(q, week);
    saveGame();
  }
  const unclaimed = () => [...save.quests.list, ...save.weekly.list].filter((q) => q.p >= questGoal(q) && !q.claimed).length;

  function giftInfo() {
    const today = dayStr(), y = new Date(); y.setDate(y.getDate() - 1);
    const streak = save.gift.last === dayStr(y) ? save.gift.streak + 1 : 1;
    return { ready: save.gift.last !== today, streak: save.gift.last === today ? save.gift.streak : streak, coins: 50 + 25 * (Math.min(7, streak) - 1) };
  }
  function claimGift() {
    const g = giftInfo();
    if (!g.ready) return;
    save.gift = { last: dayStr(), streak: g.streak };
    save.coins += g.coins;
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
    ['first', (s) => s.wins >= 1, 30], ['wins10', (s) => s.wins >= 10, 100], ['wins50', (s) => s.wins >= 50, 300], ['wins100', (s) => s.wins >= 100, 600],
    ['caps50', (s) => s.caps >= 50, 150], ['caps250', (s) => s.caps >= 250, 400],
    ['clean', (s) => s.clean >= 1, 150], ['trio', (s) => s.trio >= 1, 100], ['streak3', (s) => s.bestStreak >= 3, 200], ['sixes100', (s) => s.sixes >= 100, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars45', () => totalStars() >= 45, 200], ['stars90', () => totalStars() >= LEVELS.length * 3, 1000],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('ludo_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('ludo_ach_chapter_d') : T('ludo_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('ludo_ach_done', { t: achName(a), c: a[2] }));
    }
    return got;
  }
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
  scene.fog = new THREE.Fog('#1a1238', 60, 150);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 200);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.45, 0.96); // only emissive things glow
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.8);
  sun.position.set(-6, 22, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 1, far: 60 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  scene.add(sun);
  const accentA = new THREE.PointLight('#ff4fd8', 30, 30, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 30, 30, 1.6);
  scene.add(accentA, accentB);
  accentA.position.set(-19, 8, -10);
  accentB.position.set(19, 8, 8);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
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
      if (window.NLUDO_KIT) return resolve(window.NLUDO_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NLUDO_KIT ? resolve(window.NLUDO_KIT) : reject(new Error('kit-data')));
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
  const ENV_I = 0.45;
  try {
    const loaded = await loadGlb('ludo');
    kit.ludo = {};
    for (const c of loaded.scene.children) kit.ludo[c.name.replace(/\(Clone\)$/, '')] = c;
    loaded.scene.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }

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
  function modelCopy(src, size, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of bakeGeometry(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || (opts.cloneMat ? m.clone() : m));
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

  // ---------- the board: one square is 1 x 1, the playing surface is at y = 0 ----------
  const SQ = 1 / 0.2538; // model units to squares
  const world = new THREE.Group(), roomGroup = new THREE.Group();
  scene.add(world);
  world.add(roomGroup);
  const cx = (c) => c - 7;
  const boardMats = {}; // cell, frame, line, mid, p0..p3
  const MAT_NAMES = { 'Material': 'cell', '.001': 'p0', '.002': 'mid', '.003': 'p2', '.004': 'p1', '.005': 'p3', '.006': 'frame', '.007': 'line' };
  let floorY = -20;
  function buildBoard() {
    const board = new THREE.Group();
    for (const { g, m } of bakeGeometry(kit.ludo.ludo_board)) {
      const mat = m.clone();
      const num = (/(\d{3})$/.exec(m.name) || [])[1];
      const name = MAT_NAMES[num && num !== '000' ? '.' + num : 'Material'];
      mat.userData.base = { color: m.color.clone(), roughness: m.roughness, metalness: m.metalness };
      if (name) boardMats[name] = mat;
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = name === 'frame';
      board.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(board);
    board.scale.setScalar(SQ);
    board.position.y = -0.048 * SQ;
    world.add(board);
    const under = (box.min.y - 0.048) * SQ;
    // the table under it: the Furniture Kit's table, 30 squares deep
    const tb = new THREE.Box3().setFromObject(kit.ludo.table), S = 30 / (tb.max.z - tb.min.z);
    const table = modelCopy(kit.ludo.table, (tb.max.x - tb.min.x) * S);
    table.position.y = under - table.userData.height;
    table.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.userData = { table: true }; } });
    roomGroup.add(table);
    floorY = table.position.y;
    const fb = new THREE.Box3().setFromObject(kit.ludo.floorFull), tile = (fb.max.x - fb.min.x) * S * 0.6;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 1; j++) {
        const t = modelCopy(kit.ludo.floorFull, tile, { shadow: false });
        t.position.set(i * tile, floorY - 0.1, j * tile);
        roomGroup.add(t);
      }
    }
    return under;
  }
  const TABLE_Y = buildBoard();
  // the centre: a painted triangle for each player, where their pawns end up
  const triMats = [0, 1, 2, 3].map((p) => {
    const a = [[-1, 1], [-1, -1], [1, -1], [1, 1]], c = 1.46, g = new THREE.BufferGeometry();
    const [p0, p1] = [a[p], a[(p + 1) % 4]];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, p1[0] * c, 0, p1[1] * c, p0[0] * c, 0, p0[1] * c], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.4 }));
    m.position.y = 0.012;
    m.receiveShadow = true;
    world.add(m);
    return m.material;
  });
  function applyBoard() {
    const b = BOARDS.find((x) => x.id === save.board) || BOARDS[0];
    for (const [k, m] of Object.entries(boardMats)) {
      const base = m.userData.base;
      m.color.copy(base.color);
      m.roughness = b.rough || Math.max(0.45, base.roughness);
      m.metalness = k === 'frame' && b.metal ? b.metal : 0;
      m.emissive.set('#000000');
      m.envMapIntensity = k === 'frame' && b.metal ? 1.1 : 0.4;
      if (b[k]) m.color.set(b[k]); else if (k[0] === 'p') m.color.set(BOARD_COL[+k[1]]); else if (k === 'cell') m.color.multiplyScalar(0.8);
      if (b.glow && k[0] === 'p') { m.color.set(PCOL[+k[1]]).multiplyScalar(0.4); m.emissive.set(PCOL[+k[1]]).multiplyScalar(b.glow * 0.2); }
      if (b.glow && k === 'line') m.emissive.set(b.line).multiplyScalar(b.glow);
      m.needsUpdate = true;
    }
    triMats.forEach((m, p) => { m.color.copy(boardMats['p' + p].color).multiplyScalar(0.8); m.emissive.copy(boardMats['p' + p].emissive).multiplyScalar(0.5); });
  }
  applyBoard();

  // where a pawn stands: [x, z] on the board
  function spot(p, s, i) {
    if (s < 0) { const [c, r] = YARD[p][i]; return [cx(c), cx(r)]; }
    if (s <= LAST) { const [c, r] = TRACK[(START[p] + s) % 52]; return [cx(c), cx(r)]; }
    if (s < HOME) { const [c, r] = COLUMN[p][s - LAST - 1]; return [cx(c), cx(r)]; }
    const k = (i - 1.5) * 0.46; // home: small, in a row at the player's side of the centre
    return [[-1.3, k], [k, -1.3], [1.3, k], [k, 1.3]][p];
  }

  // the yard spots and the safe stars
  const starMarks = new THREE.Group(), chestMarks = new THREE.Group(), yardMarks = [0, 1, 2, 3].map(() => new THREE.Group());
  world.add(starMarks, chestMarks, ...yardMarks);
  for (let p = 0; p < 4; p++) {
    for (let i = 0; i < 4; i++) {
      const t = modelCopy(kit.ludo['token_' + COLOURS[p]], 1.35);
      const [x, z] = spot(p, -1, i);
      t.position.set(x, -0.03, z);
      yardMarks[p].add(t);
    }
  }
  const YARD_Y = yardMarks[0].children[0].userData.height - 0.03;
  for (const sq of STARS) {
    const g = new THREE.Group(), s = modelCopy(kit.ludo.star, 0.8);
    s.rotation.x = -Math.PI / 2;
    s.scale.y = 1; // lying on the square
    s.position.set(0, 0.0, 0.4);
    g.add(s);
    g.scale.y = 0.35;
    g.position.set(cx(TRACK[sq][0]), 0.02, cx(TRACK[sq][1]));
    starMarks.add(g);
  }
  function syncMarks() {
    starMarks.visible = !!G.rules.stars;
    for (let p = 0; p < 4; p++) yardMarks[p].children.forEach((t, i) => { t.visible = !!G.seats[p] && i < G.rules.pieces; });
    syncChests(true);
  }
  function syncChests(instant) {
    for (const c of chestMarks.children.slice()) if (!G.chests.includes(c.userData.sq)) chestMarks.remove(c);
    for (const sq of G.chests) {
      if (chestMarks.children.some((c) => c.userData.sq === sq)) continue;
      const c = modelCopy(kit.ludo.chest, 0.74);
      c.userData.sq = sq;
      c.position.set(cx(TRACK[sq][0]), 0, cx(TRACK[sq][1]));
      chestMarks.add(c);
      if (!instant) { c.scale.setScalar(0.01); tween(0.5, (k) => c.scale.setScalar(Math.max(0.01, easeOut(k) * (1 + Math.sin(k * Math.PI) * 0.3)))); }
    }
  }

  // ---------- looks and a small scene around the board for every world: [model, x, z, size, turn] ----------
  const LOOKS = {
    garden: { bg: '#2c5a4a', table: '#a8e08a', hemiSky: '#e8ffe8', hemiGround: '#4a6a3a', hemi: 0.65, sun: '#fff1d0', sunI: 1.9, a: '#ff9ad5', b: '#9aff9a', acc: 14, exp: 0.92, room: 0.85 },
    city: { bg: '#10142e', table: '#6a74a8', hemiSky: '#9ab0ff', hemiGround: '#1a1838', hemi: 0.5, sun: '#d4dcff', sunI: 1.6, a: '#ff4fd8', b: '#22e6ff', acc: 60, exp: 0.95, room: 0.6 },
    beach: { bg: '#2a7a9a', table: '#ffe0a0', hemiSky: '#fff0d0', hemiGround: '#8a7a50', hemi: 0.6, sun: '#ffe6b0', sunI: 2, a: '#ff9a4a', b: '#22e6ff', acc: 18, exp: 0.9, room: 0.95 },
    snow: { bg: '#4a6a9a', table: '#e6f2ff', hemiSky: '#f0f8ff', hemiGround: '#6a80a8', hemi: 0.65, sun: '#f4f8ff', sunI: 1.6, a: '#9ad0ff', b: '#ffd0a0', acc: 16, exp: 0.88, room: 0.95 },
    treasure: { bg: '#1e1408', table: '#c8905a', hemiSky: '#ffe0a0', hemiGround: '#30200a', hemi: 0.45, sun: '#ffd890', sunI: 1.6, a: '#ffb43a', b: '#b46aff', acc: 60, exp: 0.95, room: 0.6 },
    space: { bg: '#0a0624', table: '#5a4a9a', hemiSky: '#b0a8ff', hemiGround: '#1a1040', hemi: 0.55, sun: '#e0d8ff', sunI: 1.7, a: '#8a5cff', b: '#22d6ff', acc: 70, exp: 1, room: 0.6 },
  };
  const SCENES = {
    garden: [['tree', -12.4, -6, 3.4], ['hedge', -11.6, -2.4, 2.4, 1.57], ['flowers', -11, 0.6, 1.7], ['mushrooms', -12.6, 2.4, 1.6], ['tree', -12.6, 6.2, 3], ['flowers-tall', -10.8, 4.2, 1.7],
      ['tree-pine', 12.4, -6.4, 2.8], ['flowers-tall', 11, -3.6, 1.7], ['rocks', 12.2, -0.8, 2], ['hedge', 11.6, 2.6, 2.4, 1.57], ['flowers', 11.4, 5.4, 1.8], ['tree', 13.4, 7, 3],
      ['flowers', -6, -10.6, 1.5], ['hedge', -3, -10.8, 2], ['mushrooms', 0, -10.6, 1.4], ['hedge', 3, -10.8, 2], ['flowers-tall', 6, -10.6, 1.5], ['flowers', -6, 10.6, 1.5], ['mushrooms', 6, 10.6, 1.4]],
    city: [['building-skyscraper-a', -12.4, -6, 3], ['building-c', -12, -2, 2.8, 0.3], ['building-skyscraper-e', -12.8, 2, 2.8, 0.2], ['taxi', -10.6, 4.4, 2.3, 0.3], ['building-type-a', -12.4, 6.8, 3, 0.6],
      ['building-skyscraper-c', 12.4, -6, 3, -0.2], ['building-type-c', 12, -2, 2.9, -0.4], ['taxi', 10.6, 0.6, 2.3, -0.2], ['building-skyscraper-a', 12.8, 3, 2.8], ['building-c', 12.2, 7, 2.8, -0.5],
      ['building-c', -6, -11, 2], ['taxi', -3, -10.6, 1.8, 1.57], ['building-type-a', 0, -11, 2.1], ['taxi', 3, -10.6, 1.8, 1.57], ['building-type-c', 6, -11, 2], ['taxi', -5, 10.7, 1.8, 1.57], ['taxi', 5, 10.7, 1.8, -1.57]],
    beach: [['detail-parasol-a', -12, -6, 3], ['barrel', -10.8, -3, 1.5], ['detail-parasol-b', -12.4, 0, 3], ['rocks', -11.4, 3.4, 2.2], ['crate', -10.9, 6.2, 1.5, 0.4], ['detail-parasol-a', -13.2, 7, 2.8],
      ['detail-parasol-b', 12, -5.6, 3], ['crate', 10.8, -2.6, 1.5, 0.3], ['stones', 12, -0.2, 2], ['detail-parasol-a', 12.4, 3, 3], ['barrel', 10.9, 5.4, 1.5], ['rocks', 12.8, 7.2, 2.2],
      ['detail-parasol-a', -5.6, -10.8, 2.1], ['barrel', -3, -10.6, 1.2], ['stones', 0, -10.6, 1.6], ['crate', 3, -10.6, 1.2], ['detail-parasol-b', 5.6, -10.8, 2.1], ['barrel', -5.5, 10.6, 1.2], ['rocks', 5.5, 10.7, 1.6]],
    snow: [['tree-snow', -12.4, -6, 3.3], ['tree-pine-snow', -11.6, -2.2, 2.6], ['rocks', -12, 1, 2], ['tree-pine-snow', -12.8, 4, 2.9], ['tree-snow', -11.8, 7.4, 3],
      ['tree-pine-snow', 12.2, -6.2, 2.9], ['tree-snow', 12.8, -2.2, 3.2], ['stones', 11.2, 1, 1.8], ['tree-pine-snow', 11.8, 3.6, 2.6], ['tree-snow', 12.6, 7.2, 3.1],
      ['tree-pine-snow', -6, -11, 2], ['tree-snow', -3, -11, 2], ['tree-pine-snow', 0, -11, 2], ['tree-snow', 3, -11, 2], ['tree-pine-snow', 6, -11, 2], ['stones', -5.6, 10.7, 1.4], ['rocks', 5.6, 10.7, 1.5]],
    treasure: [['chest', -12, -5.6, 3, 0.6], ['rock_crystals', -12.4, -1.6, 2.6], ['coin-gold', -10.8, 0.8, 1.5], ['jewel', -12, 3, 1.6], ['barrel', -11, 5.4, 1.6], ['rocks', -13, 7.2, 2.4],
      ['rock_crystalsLargeA', 12.2, -6, 3], ['key', 10.9, -3, 1.6, 0.6], ['chest', 12, 0, 3, -0.6], ['coin-gold', 10.8, 2.8, 1.5], ['jewel', 12.4, 4.2, 1.6], ['rock_crystals', 12, 7.2, 2.6],
      ['coin-gold', -6, -10.6, 1.3], ['jewel', -3, -10.6, 1.2], ['chest', 0, -10.8, 1.9], ['jewel', 3, -10.6, 1.2], ['coin-gold', 6, -10.6, 1.3], ['coin-gold', -5.6, 10.6, 1.3], ['jewel', 5.6, 10.6, 1.2]],
    space: [['craft_racer', -12.4, -6, 3.6, 0.6], ['astronautA', -11, -2, 1.6, 0.6], ['rock_crystals', -12.6, 0.8, 2.4], ['satelliteDish', -12, 4.2, 3, 0.8], ['meteor', -12.6, 7.6, 2.4],
      ['craft_speederA', 12.4, -5.6, 3.6, -0.6], ['alien', 11, -1.8, 1.6, -0.6], ['rover', 12.2, 1.4, 2.8, -0.5], ['rock_crystalsLargeA', 12.2, 5, 2.8], ['meteor', 11.4, 7.8, 1.8],
      ['meteor', -6, -10.8, 1.5], ['alien', -3, -10.8, 1.1], ['rover', 0, -11, 1.9, 1.57], ['astronautA', 3, -10.8, 1.1], ['meteor', 6, -10.8, 1.5], ['rock_crystals', -5.6, 10.8, 1.5], ['rock_crystals', 5.6, 10.8, 1.5]],
  };
  const sceneGroups = {};
  const tableTint = new THREE.Color();
  let look = LOOKS.garden, lookName = 'garden';
  function setLook(name) {
    lookName = LOOKS[name] ? name : 'garden';
    look = LOOKS[lookName];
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
    renderer.toneMappingExposure = look.exp;
    for (const [k, g] of Object.entries(sceneGroups)) g.visible = k === lookName;
    roomGroup.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
      m.color.copy(m.userData.baseColor).multiplyScalar(look.room);
      if (m.userData.table) m.color.copy(tableTint.set(look.table)).multiplyScalar(look.room * 0.8);
      m.envMapIntensity = ENV_I * look.room;
    });
  }
  // loaded after the game starts: the first match doesn't wait for them
  function loadScenes() {
    loadGlb('props').then((gl) => {
      const src = { ...kit.ludo };
      for (const c of gl.scene.children) {
        c.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = 0.8; });
        src[c.name.replace(/\(Clone\)$/, '')] = c;
      }
      for (const [name, list] of Object.entries(SCENES)) {
        const g = new THREE.Group();
        for (const [model, x, z, size, turn] of list) {
          const s = src[model] || src[model.replace(/-/g, '_')];
          if (!s) { console.warn('no model', model); continue; }
          const o = modelCopy(s, size);
          o.position.set(x, TABLE_Y, z);
          o.rotation.y = turn || 0;
          g.add(o);
        }
        world.add(g);
        sceneGroups[name] = g;
      }
      setLook(lookName);
    }).catch((e) => console.warn('scenes', e));
  }

  // ---------- pawns ----------
  // a ring of light: under pawns you can move, and on the squares they would go to
  const ringTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.lineWidth = 12; g.shadowColor = '#fff'; g.shadowBlur = 14;
    g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.stroke();
    return new THREE.CanvasTexture(c);
  })();
  const ringGeo = new THREE.PlaneGeometry(1.35, 1.35).rotateX(-Math.PI / 2);
  const makeRing = (col) => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, color: col, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    m.renderOrder = 2;
    return m;
  };
  let pawns = [[], [], [], []]; // pawns[player][i] = { g, body, ring, p, i, x, y, z, s, busy }
  const pawnSrc = (p, style) => kit.ludo[(PAWNS.find((x) => x.id === style) || PAWNS[0]).model + '_' + COLOURS[p]];
  function makePawnBody(p, style) {
    const def = PAWNS.find((x) => x.id === style) || PAWNS[0];
    const b = new THREE.Box3().setFromObject(pawnSrc(p, def.id));
    return modelCopy(pawnSrc(p, def.id), Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * def.s);
  }
  function buildPawns() {
    for (const list of pawns) for (const w of list) { world.remove(w.g); w.ring.material.dispose(); }
    pawns = G.pos.map((ps, p) => ps.map((s, i) => {
      const g = new THREE.Group(), body = makePawnBody(p, S.types[p] === 'human' ? save.pawn : 'classic'), ring = makeRing(PCOL[p]);
      ring.position.y = 0.05;
      g.add(body, ring);
      world.add(g);
      return { g, body, ring, p, i, x: 0, y: 0, z: 0, s: 1, busy: false };
    }));
    layoutPawns(true);
  }
  const PACK = [[[0, 0]], [[-0.25, 0], [0.25, 0]], [[-0.25, -0.2], [0.25, -0.2], [0, 0.26]], [[-0.25, -0.24], [0.25, -0.24], [-0.25, 0.24], [0.25, 0.24]]];
  function targets() {
    const at = {}, out = [];
    G.pos.forEach((ps, p) => ps.forEach((s, i) => {
      const [x, z] = spot(p, s, i);
      const t = { p, i, x, z, y: s < 0 ? YARD_Y : 0, s: s === HOME ? 0.5 : 1 };
      out.push(t);
      if (s >= 0 && s < HOME) (at[x + ',' + z] = at[x + ',' + z] || []).push(t);
    }));
    for (const list of Object.values(at)) {
      if (list.length < 2) continue;
      const pack = PACK[Math.min(4, list.length) - 1];
      list.forEach((t, k) => { const [dx, dz] = pack[k % pack.length]; t.x += dx + (k >= 4 ? 0.1 : 0); t.z += dz; t.s = list.length === 2 ? 0.8 : 0.66; });
    }
    return out;
  }
  function layoutPawns(instant) {
    for (const t of targets()) {
      const w = pawns[t.p][t.i];
      if (w.busy) continue;
      if (instant) { Object.assign(w, { x: t.x, y: t.y, z: t.z, s: t.s }); continue; }
      if (Math.abs(w.x - t.x) + Math.abs(w.z - t.z) + Math.abs(w.s - t.s) + Math.abs(w.y - t.y) < 0.01) continue;
      const f = { x: w.x, y: w.y, z: w.z, s: w.s };
      tween(0.18, (k) => { const e = easeOut(k); w.x = f.x + (t.x - f.x) * e; w.y = f.y + (t.y - f.y) * e; w.z = f.z + (t.z - f.z) * e; w.s = f.s + (t.s - f.s) * e; });
    }
  }
  function updatePawns(time) {
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;
    for (const list of pawns) {
      for (const w of list) {
        const pick = S.choices && S.choices.some((m) => m.p === w.p && m.i === w.i);
        w.g.position.set(w.x, w.y, w.z);
        w.g.scale.setScalar(w.s);
        w.body.position.y = pick ? Math.abs(Math.sin(time * 4.2)) * 0.28 : 0;
        w.ring.material.opacity = pick ? pulse : 0;
        w.ring.visible = pick;
      }
    }
    for (const r of destRings) if (r.visible) { r.material.opacity = 0.35 + pulse * 0.45; r.rotation.y = time; r.scale.setScalar(0.62 + pulse * 0.1); }
  }
  const destRings = Array.from({ length: 8 }, () => { const r = makeRing('#ffffff'); r.visible = false; r.position.y = 0.06; world.add(r); return r; });

  // ---------- dice ----------
  const FACES = { // which way each number points on the model, before turning
    dots: { 1: [0, -1, 0], 2: [1, 0, 0], 3: [0, 0, 1], 4: [0, 0, -1], 5: [-1, 0, 0], 6: [0, 1, 0] },
    num: { 1: [0, 0, 1], 2: [0, -1, 0], 3: [-1, 0, 0], 4: [1, 0, 0], 5: [0, 1, 0], 6: [0, 0, -1] },
  };
  const DIE = 1; // size on the board with two dice; a single die is bigger
  const dieScale = (n) => (n === 1 ? 1.25 : 1);
  const dice = [0, 1].map(() => { const g = new THREE.Group(); g.visible = false; world.add(g); return g; });
  let diceDef = DICE[0];
  function applyDice() {
    diceDef = DICE.find((x) => x.id === save.dice) || DICE[0];
    for (const d of dice) {
      d.clear();
      for (const { g, m } of bakeGeometry(kit.ludo[diceDef.model])) {
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.scale.setScalar(DIE / 0.75);
        d.add(mesh);
      }
    }
  }
  applyDice();
  const UP = new THREE.Vector3(0, 1, 0);
  function dieTurn(v, yaw) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...FACES[diceDef.num ? 'num' : 'dots'][v]), UP);
    return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(q);
  }
  // the dice fly in from the player's side, tumble and land in the centre with the right face up
  function throwDice(values, p) {
    const from = [[-1, -1], [1, -1], [1, 1], [-1, 1]][p];
    sfx.shake();
    return Promise.all(dice.map((d, i) => {
      d.visible = i < values.length;
      if (!d.visible) return null;
      const size = dieScale(values.length);
      d.scale.setScalar(size);
      const end = dieTurn(values[i], rand(-0.35, 0.35));
      const axis = new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize(), spin = rand(9, 12);
      const ex = values.length === 2 ? (i ? 0.56 : -0.56) : 0, q = new THREE.Quaternion();
      return new Promise((res) => {
        let hit = 0;
        tween(0.62, (k) => {
          const e = easeOut(k), b = k < 0.6 ? Math.sin((k / 0.6) * Math.PI * 0.5 + Math.PI * 0.5) * 3.4 : Math.sin((k - 0.6) / 0.4 * Math.PI) * 0.7;
          d.position.set(from[0] * 5.5 * (1 - e) + ex, DIE / 2 * size + Math.max(0, b), from[1] * 5.5 * (1 - e));
          q.setFromAxisAngle(axis, spin * (1 - e));
          d.quaternion.copy(q.multiply(end));
          if (!hit && k >= 0.6) { hit = 1; sfx.dice(); }
        }, res, i * 0.07);
      });
    }));
  }
  function showDice(values) { // without the throw
    dice.forEach((d, i) => { d.visible = i < values.length; if (d.visible) { d.scale.setScalar(dieScale(values.length)); d.position.set(values.length === 2 ? (i ? 0.56 : -0.56) : 0, DIE / 2 * d.scale.x, 0); d.quaternion.copy(dieTurn(values[i], i ? 0.2 : -0.15)); } });
  }
  // two dice: the one already used is shown smaller
  function markUsed(left) {
    if (!G.rules.dice2 || !G.last) return;
    const rest = left.slice();
    G.last.forEach((v, i) => { const k = rest.indexOf(v); if (k >= 0) rest.splice(k, 1); dice[i].scale.setScalar(k >= 0 ? 1 : 0.62); dice[i].position.y = DIE / 2 * dice[i].scale.x; });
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
  const pMat = new THREE.PointsMaterial({ size: 0.3, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 4) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y + 0.2, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(2, 6), vz: Math.sin(a) * speed * u, life: rand(0.5, 0.9), t: 0,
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
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.35; }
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
      if (!tw) continue; // a new match cleared the list
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);
  const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

  // ---------- sound ----------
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
      musicBus.gain.value = save.settings.music ? 0.28 : 0;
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
    // a soft knock: a short filtered noise burst
    function swish(vol = 0.12, dur = 0.07, freq = 2400) {
      if (!ctx) return;
      const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start();
    }
    // a light, bouncing marimba loop
    const prog = [[60, 64, 67, 72], [57, 60, 64, 69], [65, 69, 72, 77], [67, 71, 74, 79]], tune = [0, 2, 1, 3, 2, 1, 3, 2];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8, t = nextT - ctx.currentTime;
        if (s !== 3 && s !== 6) tone(mtof(ch[tune[(s + bar) % 8]]), 0.22, 'sine', 0.06, t, null, musicBus);
        if (s % 4 === 2) for (const m of ch.slice(1)) tone(mtof(m), 0.12, 'triangle', 0.018, t, null, musicBus);
        if (s === 0 || s === 4) tone(mtof(ch[0] - (s ? 17 : 24)), 0.3, 'triangle', 0.08, t, null, musicBus);
        step++;
        nextT += 0.2;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.28 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { tone(620, 0.06, 'triangle', 0.1, 0, 820); },
      turn() { tone(880, 0.08, 'sine', 0.06); tone(1174, 0.1, 'sine', 0.06, 0.07); },
      shake() { for (let i = 0; i < 4; i++) setTimeout(() => swish(0.07, 0.03, 2600 + i * 300), i * 55); },
      dice() { swish(0.3, 0.05, 1500); tone(210, 0.05, 'triangle', 0.1); setTimeout(() => swish(0.18, 0.04, 1900), 90); },
      six() { tone(mtof(79), 0.1, 'triangle', 0.12); tone(mtof(84), 0.18, 'triangle', 0.12, 0.08); },
      step(k) { tone(mtof(67 + [0, 2, 4, 5, 7, 9][Math.min(5, k)]), 0.07, 'triangle', 0.12); swish(0.08, 0.03, 1300); },
      capture() { swish(0.3, 0.12, 700); tone(420, 0.28, 'sawtooth', 0.09, 0, 90); tone(mtof(76), 0.14, 'triangle', 0.1, 0.15); },
      home() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(72 + s), 0.2, 'triangle', 0.13, i * 0.07)); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.32, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | custom | daily
    level: null, types: ['off', 'bot', 'off', 'human'], me: ME, bot: 1, seed: 0, run: 0, rerolls: 0, choices: null, wait: '', camSnap: false, tut: 0, botRng: Math.random,
  };
  let G = LU.create([false, true, false, true], { pieces: 2 }, 1);
  S.onRoll = S.onPick = S.onReroll = null;
  const wait = (sec) => new Promise((res) => tween(sec, () => {}, res));
  const humans = () => [0, 1, 2, 3].filter((p) => S.types[p] === 'human');
  const pname = (p) => (p === S.me ? T('ludo_you') : T('ludo_char_' + p));
  const goalCount = { rolls: () => G.rolls[S.me], caps: () => G.captures[S.me], lost: () => G.lost[S.me] };

  function beginRun(mode, setup) {
    tweens.length = 0; // stops whatever the last match was still animating: nothing waiting on a tween ever continues
    S.run++;
    S.mode = mode;
    S.types = setup.types;
    const h = humans();
    S.me = h.length === 1 ? h[0] : -1;
    S.bot = setup.bot;
    S.seed = setup.seed;
    S.botRng = seeded(setup.seed + 5);
    S.rerolls = mode === 'level' ? REROLLS : 0;
    S.choices = null;
    S.wait = '';
    S.onRoll = S.onPick = S.onReroll = null;
    S.tut = mode === 'level' && setup.level.tutorial && !save.stars[setup.level.id] ? 1 : 0;
    G = LU.create(S.types.map((t) => t !== 'off'), setup.rules, setup.seed);
    G.turn = S.me >= 0 ? S.me : h.length ? h[0] : S.types.findIndex((t) => t !== 'off');
    S.last = [[], [], [], []];
    save.stats.games++;
    bump('games', 1);
    saveGame();
    buildPawns();
    syncMarks();
    dice.forEach((d) => { d.visible = false; });
    S.state = 'play';
    S.camSnap = true;
    document.body.classList.add('playing');
    for (const id of ['menu', 'result', 'pause', 'panel', 'diepick']) $(id).classList.add('hidden');
    for (const id of ['hud', 'tools', 'players']) $(id).classList.remove('hidden');
    buildPanels();
    clearChoices();
    renderHud();
    layout();
    showHint(null);
    const L = mode === 'level' ? setup.level : null;
    if (L && !S.tut && L.n === 1) showHint(T('ludo_rule_' + L.ch), 7);
    else if (mode === 'daily') showHint(T('ludo_daily_s'), 5);
    loop(S.run);
  }
  function startLevel(L) {
    S.level = L;
    setLook(CHAPTERS[L.ch - 1].look);
    beginRun('level', { level: L, types: L.seats.map((on, p) => (!on ? 'off' : p === ME ? 'human' : 'bot')), bot: L.bot, rules: L.rules, seed: Math.floor(Math.random() * 1e9) });
  }
  function startDaily() {
    const d = dayStr();
    S.level = null;
    setLook(CHAPTERS[hash('look' + d) % CHAPTERS.length].look);
    beginRun('daily', { types: DAILY.seats.map((on, p) => (!on ? 'off' : p === ME ? 'human' : 'bot')), bot: DAILY.bot, rules: DAILY.rules, seed: hash('ludo' + d) % 1e9 });
  }
  function startCustom() {
    const c = save.custom, on = c.seats.filter((t) => t !== 'off').length;
    if (on < 2 || !c.seats.includes('human')) { toast(T('ludo_need_two')); sfx.bad(); return; }
    if (c.team && on < 4) { toast(T('ludo_need_four')); sfx.bad(); return; }
    S.level = null;
    setLook(CHAPTERS[Math.floor(Math.random() * CHAPTERS.length)].look);
    beginRun('custom', { types: c.seats.slice(), bot: c.bot, seed: Math.floor(Math.random() * 1e9),
      rules: { pieces: c.pieces, stars: c.stars, forced: c.forced, dice2: c.dice2, chests: c.chests, team: c.team } });
  }
  const restart = () => { if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else startCustom(); };

  // ---------- one match: a turn after another until it ends ----------
  async function loop(run) {
    await wait(0.5);
    while (run === S.run) {
      const p = G.turn, human = S.types[p] === 'human';
      renderPanels();
      if (human) {
        if (S.tut === 1) showHint(T('ludo_tut1'));
        await askRoll(p);
        if (S.tut === 1) showHint(null);
      } else await wait(0.22);
      const ended = await playRoll(p, human);
      if (ended) return;
      LU.endTurn(G);
      markUsed([]);
      S.last[p] = G.turn === p ? S.last[p] : [];
      if (G.turn !== p) await wait(human ? 0.25 : 0.12);
    }
  }
  function askRoll(p) {
    S.wait = 'roll';
    sfx.turn();
    renderTools();
    return new Promise((res) => { S.onRoll = () => { S.onRoll = null; S.wait = ''; renderTools(); res(); }; });
  }
  // roll, then use the dice. Returns true when the match is over
  async function playRoll(p, human) {
    for (;;) {
      const before = { streak: G.streak, rolls: G.rolls[p] };
      LU.roll(G, S.tut === 1 ? [6] : null);
      if (S.tut === 1) S.tut = 2;
      S.last[p] = G.last.slice();
      await throwDice(G.last, p);
      renderPanels();
      renderHud();
      const six = G.last.filter((v) => v === 6).length;
      if (human && p === S.me && six) { save.stats.sixes += six; bump('sixes', six); }
      if (G.burnt) { popText(T('ludo_burnt'), 0, 0); sfx.bad(); emote(p, '😵'); await wait(1); return false; }
      if (six) sfx.six();
      let moved = false, again = false;
      while (G.dice.length) {
        const list = unique(LU.allMoves(G));
        const canReroll = human && !moved && S.rerolls > 0;
        if (!list.length) {
          if (human) popText(T('ludo_no_move'), 0, 0);
          if (canReroll) again = await offerReroll(1.5); else await wait(human ? 0.6 : 0.25);
          break;
        }
        let m;
        if (!human) { await wait(0.16); m = LU.choose(G, list, S.bot, S.botRng); } else {
          m = await askMove(list, canReroll);
          if (m === 'reroll') { again = true; break; }
        }
        moved = true;
        if (await doMove(p, m)) return true;
      }
      if (!again) return false;
      // the roll doesn't count: the same player rolls again
      S.rerolls--;
      G.streak = before.streak;
      G.rolls[p] = before.rolls;
      sfx.click();
    }
  }
  // pawns on the same square are the same choice
  function unique(list) {
    const seen = new Set();
    return list.filter((m) => { const k = m.p + '|' + m.from + '|' + m.die; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function offerReroll(sec) {
    return new Promise((res) => {
      let done = false;
      const end = (v) => { if (done) return; done = true; S.onReroll = null; renderTools(); res(v); };
      S.onReroll = () => end(true);
      renderTools();
      tween(sec, () => {}, () => end(false));
    });
  }
  function askMove(list, canReroll) {
    S.choices = list;
    S.wait = 'move';
    // where each choice would go
    const spots = new Map();
    for (const m of list) { const [x, z] = spot(m.p, m.to, m.i); spots.set(x + ',' + z, { x, z, hit: m.hits.length }); }
    let k = 0;
    for (const t of spots.values()) { const r = destRings[k++]; if (!r) break; r.visible = true; r.position.x = t.x; r.position.z = t.z; r.material.color.set(t.hit ? '#ff3d5e' : '#ffffff'); }
    if (S.tut === 2) { showHint(T('ludo_tut2')); S.tut = 3; } else if (S.tut === 3) { showHint(T('ludo_tut3'), 7); S.tut = 4; } else if (S.tut === 4) { showHint(T('ludo_tut4', { n: REROLLS }), 6); S.tut = 5; }
    return new Promise((res) => {
      let done = false;
      const end = (m) => { if (done) return; done = true; S.onPick = S.onReroll = null; S.wait = ''; clearChoices(); renderTools(); res(m); };
      S.onPick = end;
      if (canReroll) S.onReroll = () => end('reroll');
      renderTools();
      const teaching = S.tut === 3;
      if (list.length === 1 && save.settings.auto && !teaching) tween(canReroll ? 1 : 0.4, () => {}, () => end(list[0]));
      else if (!teaching) tween(5, () => {}, () => { if (!done) showHint(T('ludo_pick'), 4); });
    });
  }
  function clearChoices() {
    S.choices = null;
    for (const r of destRings) r.visible = false;
    $('diepick').classList.add('hidden');
  }

  // ---------- a move: hop square by square, then captures, chests and home ----------
  async function doMove(p, m) {
    const w = pawns[m.p][m.i];
    w.busy = true;
    await hop(w, m);
    const ev = LU.play(G, m);
    w.busy = false;
    const [x, z] = [w.x, w.z];
    if (ev.hits.length) {
      sfx.capture();
      popText(T('ludo_captured'), x, z);
      emote(p, '😎');
      const home = [];
      for (const h of ev.hits) { emote(h.p, '😭'); home.push(flyHome(pawns[h.p][h.i])); }
      if (p === S.me) { const n = ev.hits.length; save.stats.caps += n; bump('caps', n); if (G.captures[p] >= 3 && G.captures[p] - n < 3) save.stats.trio++; }
      layoutPawns();
      await Promise.all(home);
    }
    if (ev.home) {
      sfx.home();
      popText(T('ludo_home_in'), x, z);
      emote(p, '🥳');
      burst(new THREE.Vector3(x, 0.4, z), PCOL[m.p], 46, 5);
      if (p === S.me) { save.stats.home++; bump('home', 1); }
    }
    if (ev.chest >= 0) {
      sfx.coin();
      popText(T('ludo_chest'), x, z);
      burst(new THREE.Vector3(x, 0.3, z), '#ffd34d', 34, 4);
      syncChests(false);
    }
    layoutPawns();
    markUsed(G.dice);
    renderPanels();
    renderHud();
    if (endReached()) { await wait(0.5); finish({}); return true; }
    if (!ev.hits.length && G.extra && !G.dice.length && S.types[p] === 'human' && !ev.home && ev.chest < 0) popText(T('ludo_extra'), 0, 0);
    await wait(0.14);
    return false;
  }
  async function hop(w, m) {
    const steps = [];
    if (m.from < 0) steps.push(spot(m.p, 0, m.i)); else for (let s = m.from + 1; s <= m.to; s++) steps.push(spot(m.p, s, m.i));
    for (let k = 0; k < steps.length; k++) {
      const [x, z] = steps[k], f = { x: w.x, y: w.y, z: w.z, s: w.s }, last = k === steps.length - 1, home = last && m.to === HOME, big = m.from < 0 || home;
      await new Promise((res) => tween(big ? 0.34 : 0.135, (e) => {
        w.x = f.x + (x - f.x) * e;
        w.z = f.z + (z - f.z) * e;
        w.y = f.y * (1 - e) + Math.sin(e * Math.PI) * (big ? 1.6 : 0.55);
        w.s = f.s + ((home ? 0.5 : 1) - f.s) * e;
      }, res));
      w.y = 0;
      sfx.step(m.from < 0 ? 0 : k);
    }
  }
  function flyHome(w) {
    w.busy = true;
    const [x, z] = spot(w.p, -1, w.i), f = { x: w.x, z: w.z, s: w.s };
    burst(new THREE.Vector3(w.x, 0.5, w.z), PCOL[w.p], 30, 5);
    return new Promise((res) => tween(0.6, (k) => {
      const e = easeInOut(k);
      w.x = f.x + (x - f.x) * e;
      w.z = f.z + (z - f.z) * e;
      w.y = YARD_Y * e + Math.sin(k * Math.PI) * 4;
      w.s = f.s + (1 - f.s) * e;
      w.g.rotation.z = Math.sin(k * Math.PI) * 2.4;
    }, () => { w.busy = false; w.g.rotation.z = 0; w.y = YARD_Y; sfx.step(0); res(); }));
  }
  // with one person playing, the match ends as soon as their place is certain
  function endReached() {
    if (G.over) return true;
    if (G.rules.team || S.me < 0) return false;
    if (G.order.includes(S.me)) return true;
    return S.mode === 'level' && G.order.length >= 2; // third place doesn't pass a match
  }

  // ---------- the end of a match ----------
  function finish(o) {
    if (S.state === 'menu' || S.state === 'over') return;
    S.state = 'over';
    S.run++;
    S.onRoll = S.onPick = S.onReroll = null;
    S.wait = '';
    clearChoices();
    showHint(null);
    renderTools();
    const L = S.level, me = S.me, solo = me >= 0, seats = G.seats.filter(Boolean).length;
    let place = 0, winner = G.order[0];
    if (!o.quit) {
      if (G.rules.team) { const a = LU.done(G, 0) && LU.done(G, 2) ? 0 : 1; winner = a; place = solo ? (me % 2 === a ? 1 : 2) : 0; } else if (solo) place = G.order.indexOf(me) + 1;
    }
    const win = solo ? place === 1 : !o.quit;
    const second = place === 2 && seats === 4 && !G.rules.team;
    let stars = 0, coins = 0, xp = 0, goalsMet = [];
    const lines = [], rolls = solo ? G.rolls[me] : 0;
    if (solo) {
      if (win) {
        save.stats.wins++;
        save.stats.streak++;
        save.stats.bestStreak = Math.max(save.stats.bestStreak, save.stats.streak);
        if (seats === 4 && !G.lost[me]) save.stats.clean++;
        bump('wins', 1);
        coins += 30;
        xp += 80;
      } else {
        save.stats.streak = 0;
        coins += second ? 15 : 5;
        xp += second ? 40 : 15;
      }
    } else { coins += 10; xp += 30; }
    if (S.mode === 'level' && (win || second)) {
      goalsMet = L.goals.map(goalMet);
      stars = win ? 1 + goalsMet.filter(Boolean).length : 1;
      const old = save.stars[L.id] || 0, wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
      if (stars > old) {
        const n = stars - old;
        save.stars[L.id] = stars;
        save.stats.starsEarned += n;
        bump('starsEarned', n);
        coins += n * 40;
        lines.push(T('ludo_stars_new', { n, c: n * 40 }));
      }
      save.stats.levels++;
      coins += stars * 10;
      xp += stars * 20;
      CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('ludo_unlocked_ch', { t: T(c.key) })); });
    } else if (S.mode === 'daily' && win) {
      const today = dayStr();
      if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
      if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('ludo_daily_bonus', { c: 100 })); }
      if (!save.daily.best || rolls < save.daily.best) save.daily.best = rolls;
    }
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('ludo_level_up', { n: up.level, c: up.bonus }));
    for (const a of checkAchievements()) lines.push(T('ludo_ach_done', { t: achName(a), c: a[2] }));
    saveGame();
    if (win || second) {
      sfx.win();
      const c = win && !solo ? winner : me;
      for (let i = 0; i < 6; i++) tween(0.01, () => {}, () => burst(new THREE.Vector3(rand(-6, 6), 0.5, rand(-6, 6)), PCOL[i % 2 ? c : i % 4], 30, 6), i * 0.22);
    } else sfx.lose();

    // the result screen
    const label = $('r-label');
    label.textContent = !solo && win ? T('ludo_win_of', { t: pname(winner) + (G.rules.team ? ' + ' + pname(LU.partner(winner)) : '') }) : win ? T(S.mode === 'daily' ? 'ludo_daily_done' : 'ludo_win') : second ? T('ludo_second') : T('ludo_over');
    label.className = 'label ' + (win || second ? 'win' : 'lose');
    const passed = S.mode === 'level' && stars > 0;
    $('stars').style.display = passed ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' && win ? L.goals.map((g, i) => `<span class="chip ${goalsMet[i] ? 'ok' : 'no'}">${goalsMet[i] ? '✔' : '✖'} ${goalText(g)}</span>`).join('') : '';
    $('r-score').textContent = win ? '🥇' : second ? '🥈' : '🎲';
    $('r-stats').textContent = solo ? statLine() : '';
    $('r-best').textContent = S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? T('ludo_daily_best', { n: save.daily.best }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = passed ? LEVELS[LEVELS.indexOf(L) + 1] : null, canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('ludo_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = T('ludo_retry');
    $('r-board').style.display = window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      for (const id of ['hud', 'tools', 'players']) $(id).classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(solo, win, stars, rolls);
    }, win ? 1500 : 700);
  }
  // hub progress and leaderboards: total wins, and the fewest rolls in today's match
  function reportRun(solo, win, stars, rolls) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (!solo) { NP.report({ final: true }); return; } // friends on one device: nobody's win counts
      if (S.mode === 'daily' && win) NP.report({ score: rolls, board: 'neon-ludo-daily', boardName: 'Neon Ludo · ' + T('ludo_daily_t'), lower: true, win: true });
      else {
        const r = { win, final: true };
        if (win) r.score = save.stats.wins;
        if (S.mode === 'level') r.stars = stars;
        NP.report(r);
      }
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('ludo_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-ludo-daily', name: 'Neon Ludo · ' + T('ludo_daily_t') } : { id: 'neon-ludo', name: 'Neon Ludo' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); restart(); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- match goals ----------
  const goalMet = (g) => (g.type === 'caps' ? goalCount.caps() >= g.n : goalCount[g.type]() <= g.n);
  const goalText = (g) => T('ludo_goal_' + g.type, { n: g.n });
  const statLine = () => `🎲 ${T('ludo_rolls', { n: G.rolls[S.me] })} · ⚔️ ${G.captures[S.me]} · 💔 ${G.lost[S.me]}`;

  // ---------- HUD ----------
  const av = (p) => `background-position:${p * 100 / 3}% ${p * 100 / 3}%`; // knight, mage, rogue, barbarian in their own colours
  function ruleIcons(r) {
    return [r.stars && '⭐', r.forced && '⚔️', r.dice2 && '🎲🎲', r.chests && '🎁', r.team && '🤝'].filter(Boolean).join(' ');
  }
  function renderHud() {
    const L = S.level;
    if (S.mode === 'level') {
      const C = CHAPTERS[L.ch - 1];
      $('lvl-name').textContent = `${C.icon} ${T(C.key)} · ${L.id}`;
      $('goal').innerHTML = `<span class="chip">★ ${T('ludo_goal_win')}</span>` + L.goals.map((g) => `<span class="chip ${goalMet(g) ? 'ok' : g.type === 'caps' ? '' : 'no'}">★ ${goalText(g)}</span>`).join('');
    } else {
      $('lvl-name').textContent = S.mode === 'daily' ? '📅 ' + T('ludo_daily_t') : `👥 ${T('ludo_custom_t')} ${ruleIcons(G.rules)}`;
      $('goal').innerHTML = S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? `<span class="chip">${T('ludo_daily_best', { n: save.daily.best })}</span>` : '';
    }
    $('stats').style.display = S.me >= 0 ? '' : 'none';
    if (S.me >= 0) $('stats').textContent = `🎲 ${G.rolls[S.me]} · ⚔️ ${G.captures[S.me]} · 💔 ${G.lost[S.me]}`;
    $('fast-btn').classList.toggle('on', save.settings.fast);
  }
  function renderTools() {
    const b = $('b-roll'), r = $('b-reroll'), rolling = S.state === 'play' && S.wait === 'roll';
    b.disabled = !rolling;
    b.textContent = '🎲 ' + T('ludo_roll');
    r.style.display = S.rerolls > 0 || S.onReroll ? '' : 'none';
    r.disabled = !S.onReroll;
    r.classList.toggle('on', !!S.onReroll);
    r.textContent = '🔄 ' + S.rerolls;
  }
  const panelEls = [];
  function buildPanels() {
    $('players').innerHTML = '';
    for (let p = 0; p < 4; p++) {
      const el = panelEls[p] = document.createElement('div');
      el.className = 'pl';
      el.style.setProperty('--pc', PCOL[p]);
      el.style.display = G.seats[p] ? '' : 'none';
      el.innerHTML = `<div class="av" style="${av(p)}"></div><div class="info"><div class="nm">${pname(p)}</div><div class="pw">${'<i></i>'.repeat(G.rules.pieces)}${G.rules.team && S.me >= 0 && p === LU.partner(S.me) ? '<em>🤝</em>' : ''}</div></div><div class="dc"></div>`;
      $('players').appendChild(el);
    }
  }
  function renderPanels() {
    for (let p = 0; p < 4; p++) {
      const el = panelEls[p];
      if (!G.seats[p]) continue;
      const home = G.pos[p].filter((s) => s === HOME).length, rank = G.rules.team ? -1 : G.order.indexOf(p);
      el.classList.toggle('on', S.state === 'play' && G.turn === p);
      el.classList.toggle('out', rank >= 0);
      el.querySelectorAll('.pw i').forEach((d, i) => d.classList.toggle('in', i < home));
      el.querySelector('.dc').textContent = rank >= 0 ? ['🥇', '🥈', '🥉', '4'][rank] : S.last[p].join(' ');
    }
  }
  function emote(p, e) {
    const el = panelEls[p];
    if (!el) return;
    const s = document.createElement('span');
    s.className = 'emo';
    s.textContent = e;
    el.appendChild(s);
    setTimeout(() => s.remove(), 1600);
  }
  let hintTimer = 0;
  function showHint(text, sec) {
    const h = $('hint');
    clearTimeout(hintTimer);
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text;
    h.classList.remove('hidden');
    if (sec) hintTimer = setTimeout(() => h.classList.add('hidden'), sec * 1000);
  }
  const _v = new THREE.Vector3();
  function screenOf(x, y, z) {
    _v.set(x, y, z).project(camera);
    return [(_v.x + 1) / 2 * window.innerWidth, (1 - _v.y) / 2 * window.innerHeight];
  }
  function popText(text, x, z) {
    const [sx, sy] = screenOf(x, 1.6, z), el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.left = Math.min(innerWidth - 70, Math.max(70, sx)) + 'px';
    el.style.top = sy + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- input ----------
  const doRoll = () => { if (S.state === 'play' && S.onRoll) { sfx.init(); S.onRoll(); } };
  const doReroll = () => { if (S.state === 'play' && S.onReroll) S.onReroll(); };
  const choose = (m) => { if (S.state === 'play' && S.onPick) { sfx.pick(); showHint(null); S.onPick(m); } };
  $('b-roll').onclick = doRoll;
  $('b-reroll').onclick = doReroll;
  $('fast-btn').onclick = () => { save.settings.fast = !save.settings.fast; saveGame(); sfx.click(); renderHud(); };
  // the choice nearest to the tap: the pawn itself or the square it would go to
  function nearest(x, y) {
    let best = null, bd = Math.max(44, boardPx / 15 * 1.5);
    const test = (m, px, py, w) => { const d = Math.hypot(px - x, py - y) * w; if (d < bd) { bd = d; best = { m, pawn: w === 1 }; } };
    for (const m of S.choices) {
      const w = pawns[m.p][m.i];
      test(m, ...screenOf(w.x, 0.5, w.z), 1);
      const [tx, tz] = spot(m.p, m.to, m.i);
      test(m, ...screenOf(tx, 0.1, tz), 1.15);
    }
    return best;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (S.state !== 'play') return;
    $('diepick').classList.add('hidden');
    if (S.wait === 'roll') {
      const [x, y] = screenOf(0, 0.5, 0);
      if (Math.hypot(e.clientX - x, e.clientY - y) < boardPx / 15 * 2.4) doRoll();
      return;
    }
    if (!S.choices) return;
    const hit = nearest(e.clientX, e.clientY);
    if (!hit) return;
    const same = S.choices.filter((m) => m.p === hit.m.p && m.from === hit.m.from);
    if (!hit.pawn || same.length === 1) { choose(hit.m); return; }
    // two dice: this pawn can use either one
    const w = pawns[hit.m.p][hit.m.i], [x, y] = screenOf(w.x, 1.5, w.z), box = $('diepick');
    box.innerHTML = same.map((m, i) => `<button data-i="${i}">${m.die}</button>`).join('');
    box.style.left = Math.min(innerWidth - 80, Math.max(80, x)) + 'px';
    box.style.top = y + 'px';
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => choose(same[+b.dataset.i]); });
    box.classList.remove('hidden');
    sfx.click();
  });

  // ---------- layout: fit the board between the HUD, the player panels and the buttons ----------
  let portrait = false, boardPx = 500;
  const TILT = THREE.MathUtils.degToRad(62), EDGE = 8.45;
  const camTarget = new THREE.Vector3(0, 0, 0);
  let camDist = 30;
  function poseCamera(d, tilt, yaw) {
    camera.position.set(Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, Math.cos(yaw) * Math.cos(tilt) * d);
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();
  }
  function boardBox() { // the board on the screen, in pixels
    const pts = [[-EDGE, -EDGE], [EDGE, -EDGE], [-EDGE, EDGE], [EDGE, EDGE]].map(([x, z]) => screenOf(x, 0, z));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), pts };
  }
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.clearViewOffset();
    portrait = w / h < 1.05;
    document.body.classList.toggle('wide', !portrait);
    camera.updateProjectionMatrix();
    const rowH = w <= 760 ? 50 : 62;
    const safe = portrait ? { x0: 2, x1: w - 2, y0: 92 + rowH, y1: h - 82 - rowH } : { x0: w * 0.15, x1: w * 0.85, y0: 10, y1: h - 8 };
    let lo = 15, hi = 120, b;
    for (let i = 0; i < 18; i++) {
      camDist = (lo + hi) / 2;
      poseCamera(camDist, TILT, 0);
      b = boardBox();
      if (b.x1 - b.x0 > safe.x1 - safe.x0 || b.y1 - b.y0 > safe.y1 - safe.y0) lo = camDist; else hi = camDist;
    }
    // slide the picture so the board sits in the middle of the free area
    camera.setViewOffset(w, h, (b.x0 + b.x1) / 2 - (safe.x0 + safe.x1) / 2, (b.y0 + b.y1) / 2 - (safe.y0 + safe.y1) / 2, w, h);
    poseCamera(camDist, TILT, 0);
    b = boardBox();
    boardPx = b.x1 - b.x0;
    S.camSnap = true;
    // the panels: rows above and below the board on phones, beside its corners on wide screens
    const pw = w <= 760 ? 136 : 158, left = (p) => p === 0 || p === 3, top = (p) => p < 2;
    panelEls.forEach((el, p) => {
      if (portrait) {
        el.style.left = (left(p) ? Math.max(6, b.x0) : Math.min(w - 6, b.x1) - pw) + 'px';
        el.style.top = (top(p) ? b.y0 - rowH : b.y1 + 8) + 'px';
      } else {
        const z = top(p) ? -5 : 2.4, [lx, ly] = screenOf(left(p) ? -EDGE : EDGE, 0, z);
        el.style.left = (left(p) ? Math.max(6, lx - pw - 14) : Math.min(w - pw - 6, lx + 14)) + 'px';
        el.style.top = Math.max(top(p) ? 132 : 0, ly - 28) + 'px';
      }
    });
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    if (menu) { poseCamera(camDist * 1.12, TILT - 0.16, Math.sin(clock.elapsedTime * 0.12) * 0.45); S.camSnap = true; } else if (S.camSnap) { poseCamera(camDist, TILT, 0); S.camSnap = false; }
  }

  // ---------- menu ----------
  function showMenu() {
    tweens.length = 0;
    S.run++;
    S.state = 'menu';
    S.onRoll = S.onPick = S.onReroll = null;
    S.wait = '';
    S.rerolls = 0;
    clearChoices();
    showHint(null);
    document.body.classList.remove('playing');
    setLook(CHAPTERS[nextLevel().ch - 1].look);
    // a match in progress on the board behind the menu
    S.types = ['bot', 'bot', 'bot', 'human'];
    S.me = ME;
    G = LU.create([true, true, true, true], { pieces: 4, stars: true }, hash(dayStr()) % 1e6);
    G.pos = [[12, 33, -1, HOME], [5, 41, 53, -1], [20, 20, -1, -1], [3, 27, 52, HOME]];
    buildPawns();
    syncMarks();
    showDice([6]);
    for (const id of ['hud', 'tools', 'players', 'result', 'pause', 'diepick']) $(id).classList.add('hidden');
    $('menu').classList.remove('hidden');
    renderMenu();
    layout();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('ludo_level_short', { n: li.level });
    $('m-xp').textContent = T('ludo_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('ludo_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('ludo_play');
    $('play-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('ludo_match_n', { id: L.id })}`;
    $('custom-btn').textContent = '👥 ' + T('ludo_custom');
    $('custom-btn').title = T('ludo_custom_s');
    $('daily-btn').textContent = '📅 ' + T('ludo_daily');
    for (const k of ['tour', 'quests', 'shop', 'awards', 'board']) $(`nav-${k === 'tour' ? 'levels' : k}-t`).textContent = T('ludo_nav_' + k);
    const done = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('c-quests-t').textContent = '📋 ' + T('ludo_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < questGoal(q)) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('ludo_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('ludo_gift_t');
    $('c-gift-s').textContent = g.ready ? T('ludo_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('ludo_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('ludo_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('ludo_daily_best', { n: save.daily.best }) : T('ludo_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('ludo_credits');
    $('p-title').textContent = T('ludo_pause');
    $('p-resume').textContent = T('ludo_resume');
    $('p-restart').textContent = T('ludo_restart');
    $('p-giveup').textContent = T('ludo_give_up');
    $('p-quit').textContent = T('ludo_quit');
    for (const [id, key] of [['home-btn', 'ludo_home'], ['hub-btn', 'ludo_all_games'], ['fast-btn', 'ludo_fast'], ['b-reroll', 'ludo_reroll']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('ludo_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('custom-btn').onclick = () => openPanel('custom');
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

  // ---------- shop pictures: each pawn and die, rendered once ----------
  const thumbs = {};
  function thumb(key, make) {
    if (thumbs[key]) return thumbs[key];
    const N = 160, sc = new THREE.Scene(), o = make(), box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    sc.environment = scene.environment;
    sc.add(o, new THREE.HemisphereLight('#ffffff', '#8088b0', 1.4));
    const l = new THREE.DirectionalLight('#ffffff', 2); l.position.set(-2, 4, 3); sc.add(l);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    cam.position.set(c.x + size * 0.5, c.y + size * 0.9, c.z + size * 1.9);
    cam.lookAt(c);
    const rt = new THREE.WebGLRenderTarget(N, N, { samples: 4 }), buf = new Uint8Array(N * N * 4), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, N, N, buf);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(alpha);
    rt.dispose();
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = ((N - 1 - y) * N + x) * 4, b = (y * N + x) * 4; // the picture comes back upside down, in linear colours
      for (let k = 0; k < 3; k++) img.data[b + k] = 255 * Math.pow(buf[a + k] / 255, 1 / 2.2);
      img.data[b + 3] = buf[a + 3];
    }
    g.putImageData(img, 0, 0);
    return (thumbs[key] = cv.toDataURL());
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
  const SHOP = { pawn: PAWNS, dice: DICE, board: BOARDS };
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      if (!panelState.ch) panelState.ch = nextLevel().ch;
      const ch = panelState.ch;
      let h = `<h2>🌍 ${T('ludo_nav_tour')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${T('ludo_rule_' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ludo_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${L.goals.map(goalText).join(' · ')}">${open ? L.n : '🔒'}<small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
    } else if (k === 'custom') {
      const c = save.custom;
      const seg = (key, opts, cur) => `<div class="seg">${opts.map(([v, t]) => `<button data-${key}="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
      let h = `<h2>👥 ${T('ludo_custom_t')}</h2><p class="sub">${T('ludo_custom_s')}</p>`;
      c.seats.forEach((t, p) => {
        h += `<div class="seat" style="--pc:${PCOL[p]}"><div class="av" style="${av(p)}"></div><b>${T('ludo_char_' + p)}</b>${seg('seat' + p, ['human', 'bot', 'off'].map((v) => [v, T('ludo_seat_' + v)]), t)}</div>`;
      });
      h += `<div class="set">${T('ludo_r_pieces')}${seg('pieces', [1, 2, 3, 4].map((n) => [n, n]), c.pieces)}</div>`;
      h += `<div class="set">${T('ludo_r_bot')}${seg('bot', [0, 1, 2].map((n) => [n, T('ludo_bot_' + n)]), c.bot)}</div>`;
      for (const [r, icon] of [['stars', '⭐'], ['forced', '⚔️'], ['dice2', '🎲'], ['chests', '🎁'], ['team', '🤝']]) h += `<div class="set">${icon} ${T('ludo_r_' + r)}<button class="toggle ${c[r] ? 'on' : ''}" data-rule="${r}">${T(c[r] ? 'ludo_on' : 'ludo_off')}</button></div>`;
      body.innerHTML = h + `<div style="text-align:center;margin-top:12px"><button class="btn" id="cu-start">${T('ludo_start')}</button></div>`;
      const on = (sel, f) => body.querySelectorAll(sel).forEach((b) => { b.onclick = () => { f(b.dataset); saveGame(); sfx.click(); const y = $('panel').firstElementChild.scrollTop; renderPanel(); $('panel').firstElementChild.scrollTop = y; }; });
      for (let p = 0; p < 4; p++) on(`[data-seat${p}]`, (d) => { c.seats[p] = d['seat' + p]; });
      on('[data-pieces]', (d) => { c.pieces = +d.pieces; });
      on('[data-bot]', (d) => { c.bot = +d.bot; });
      on('[data-rule]', (d) => { c[d.rule] = !c[d.rule]; });
      $('cu-start').onclick = () => { sfx.click(); startCustom(); };
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, questGoal(q)))}/${fmt(questGoal(q))} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / questGoal(q) * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('ludo_claimed') : T('ludo_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('ludo_quests_title')}</h2><h3>${T('ludo_daily_q')} <small style="opacity:.6;font-size:12px">${T('ludo_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('ludo_weekly_q')} <small style="opacity:.6;font-size:12px">${T('ludo_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const type = SHOP[panelState.tab] ? panelState.tab : 'pawn';
      let h = `<h2>🛍️ ${T('ludo_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of Object.keys(SHOP)) h += `<button data-tab="${t}" class="${t === type ? 'on' : ''}">${T('ludo_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      for (const it of SHOP[type]) {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        const pic = type === 'board' ? `<div class="sw" style="background:${it.sw}"></div>`
          : `<div class="sw" style="height:72px"><img alt="" src="${thumb(type + it.id, () => (type === 'pawn' ? makePawnBody(ME, it.id) : modelCopy(kit.ludo[it.model], 1)))}"></div>`;
        h += `<button class="item ${on ? 'on' : ''}" data-buy="${it.id}">${pic}${T(`ludo_${type}_${it.id}`)}<br><small>${on ? T('ludo_in_use') : owned ? T('ludo_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const it = SHOP[type].find((x) => x.id === b.dataset.buy);
          if (!save.owned[type].includes(it.id)) {
            if (save.coins < it.price) { toast(T('ludo_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(it.id);
            save.stats.bought++;
            toast(T('ludo_bought'));
            checkAchievements();
          }
          save[type] = it.id;
          sfx.coin();
          saveGame();
          applyStyles();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      const st = save.stats;
      let h = `<h2>🏆 ${T('ludo_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      h += `<div class="statgrid"><div><b>${fmt(st.wins)}</b><small>${T('ludo_stat_wins')}</small></div><div><b>${st.games ? Math.round(st.wins / st.games * 100) : 0}%</b><small>${T('ludo_stat_rate')}</small></div>
        <div><b>${fmt(st.caps)}</b><small>${T('ludo_stat_caps')}</small></div><div><b>${st.bestStreak}</b><small>${T('ludo_stat_streak')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('ludo_on'), b = T('ludo_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('ludo_settings_title')}</h2>${row('sound', T('ludo_sound'), st.sound)}${row('music', T('ludo_music'), st.music)}
        ${row('fast', T('ludo_fast'), st.fast)}${row('auto', T('ludo_auto'), st.auto)}${row('quality', T('ludo_quality'), st.quality === 'high', T('ludo_high'), T('ludo_low'))}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('ludo_reset')}</button></div>`;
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
        if (!confirm(T('ludo_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyStyles();
        closePanel();
        showMenu();
      };
    }
  }
  function applyStyles() {
    applyBoard();
    applyDice();
    buildPawns();
    if (S.state === 'menu') showDice([6]);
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
    if (G.rolls.some((n) => n > 0) && !confirm(T('ludo_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = restart;
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; tweens.length = 0; finish({ quit: true }); };
  $('p-quit').onclick = showMenu;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
    }
    if (S.state !== 'play') return;
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (S.wait === 'roll') doRoll(); else if (S.choices && S.choices.length === 1) choose(S.choices[0]); }
    else if (e.code === 'KeyR') doReroll();
    else if (/^(Digit|Numpad)[1-8]$/.test(e.code) && S.choices) { const m = S.choices[+e.code.slice(-1) - 1]; if (m) choose(m); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    // some phones rotate without a resize event: lay out again whenever the window size differs from the canvas
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    if (S.state !== 'paused') {
      const bot = S.state === 'play' && S.types[G.turn] === 'bot';
      updateTweens(dt * (DEBUG && S.warp ? S.warp : 1) * (save.settings.fast ? 1.9 : 1) * (bot ? 1.25 : 1));
    }
    updatePawns(clock.elapsedTime);
    updateParticles(dt);
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  refreshQuests();
  showMenu();
  applyQuality();
  window.addEventListener('resize', layout);
  $('loading').remove();
  frame();
  loadScenes();

  if (DEBUG) {
    window.NLUDO_DEBUG = {
      S, LEVELS, CHAPTERS, startLevel, startCustom, startDaily, showMenu, openPanel, setLook, saveGame, finish, choose, doRoll, buildPawns, layoutPawns, syncMarks, renderHud, renderPanels, applyStyles, screenOf, spot, showDice, tick: updateTweens,
      get save() { return save; }, get G() { return G; }, get pawns() { return pawns; }, get tweens() { return tweens; },
    };
  }
})();
