// Neon Spider Solitaire: two decks on a round table in a haunted manor. 1, 2 or 4 suits, undo, hints, a 90-deal Manor Tour,
// Classic and a Daily Web. Every deal comes from deal-list.js: deals picked by scripts/spider_deals.js (1 and 2 suits proven winnable).
// 3D models: Poly Haven Round Wooden Table 01 and room HDRIs, KayKit Dungeon Pack, Kenney Playing Cards Pack (all CC0),
// and "Low Poly Spider" by cptx032 (CC BY 3.0), packed into models/ by scripts/pack_models.py.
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
  const EN = window.NSP_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nsp_loading');

  // ---------- constants ----------
  const { deal: dealCards, seeded, rank, suitOf, face: faceOf } = window.NSP_DEAL;
  const { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC } = window.NSP_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const SUIT_COL = ['#d8e4ff', '#ff8fae', '#ff8fae', '#d8e4ff'];

  // the shop: card backs, table finishes and spiders
  const BACKS = [
    { id: 'violet', col: '#b48cff', price: 0 }, { id: 'venom', col: '#8dff6a', price: 300 }, { id: 'blood', col: '#ff5a6e', price: 500 },
    { id: 'ghost', col: '#cfe8ff', price: 800 }, { id: 'gold', col: '#ffd35a', price: 1200 }, { id: 'neon', col: '#6ff0ff', price: 1800 },
    { id: 'ember', col: '#ff9a4a', price: 2500 },
  ];
  const TABLES = [
    { id: 'oak', col: '#ffffff', price: 0 }, { id: 'walnut', col: '#a87a5c', price: 250 }, { id: 'ebony', col: '#5a5462', price: 400 },
    { id: 'cherry', col: '#d88a7a', price: 600 }, { id: 'ghost', col: '#b8d8ff', price: 900 }, { id: 'moss', col: '#9ab88a', price: 1200 },
  ];
  const SPIDERS = [
    { id: 'house', col: '#3a2418', glow: '#000000', price: 0 }, { id: 'widow', col: '#121016', glow: '#ff1a3a', price: 400 },
    { id: 'venom', col: '#1a3a14', glow: '#5aff3a', price: 700 }, { id: 'phantom', col: '#c8d8ff', glow: '#4a6aff', price: 1000 },
    { id: 'gold', col: '#c89a20', glow: '#ffb020', price: 1500 }, { id: 'neon', col: '#2a0a3a', glow: '#ff3ad8', price: 2200 },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonSpiderSave';
  const STAT_KEYS = ['wins', 'games', 'runs', 'flips', 'levels', 'starsEarned', 'daily', 'bought', 'noUndoWins', 'wins2', 'wins4', 'streak', 'bestStreak', 'fastest', 'classicWins'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: { 1: 0, 2: 0, 4: 0 }, stars: {}, back: 'violet', table: 'oak', spider: 'house',
      owned: { back: ['violet'], table: ['oak'], spider: ['house'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', suits: 1 },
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
      save.best = Object.assign(f.best, raw.best || {});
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
  // quests: most count a stat; 'fast' is met by one win that qualifies
  const QUEST_POOL = [
    { id: 'wins', stat: 'wins', n: [1, 2, 3], key: 'nsp_q_wins' },
    { id: 'runs', stat: 'runs', n: [8, 16, 30], key: 'nsp_q_runs' },
    { id: 'flips', stat: 'flips', n: [20, 50, 90], key: 'nsp_q_flips' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nsp_q_stars' },
    { id: 'fast', stat: 'fast', n: [12, 10, 8], key: 'nsp_q_fast', once: true },
    { id: 'noundo', stat: 'noundo', n: [1, 1, 2], key: 'nsp_q_noundo' },
    { id: 'suits2', stat: 'suits2', n: [1, 1, 2], key: 'nsp_q_suits2' },
    { id: 'games', stat: 'games', n: [2, 3, 5], key: 'nsp_q_games' },
  ];
  const QUEST_COINS = [60, 100, 160], WEEK_COINS = [300, 400, 500];
  function pickQuests(seedStr, mult) {
    const rng = seeded(hash(seedStr)), pool = QUEST_POOL.slice(), list = [];
    for (let i = 0; i < 3; i++) {
      const q = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      list.push({ id: q.id, tier: i, n: q.once ? q.n[i] : q.n[i] * mult, p: 0, claimed: false });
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
  const questGoal = (q) => (qdef(q).once ? 1 : q.n);
  const questCoins = (q, week) => (week ? WEEK_COINS : QUEST_COINS)[q.tier];
  // record progress for every quest that counts this stat ('fast' gets the winning time in seconds)
  function bump(stat, amount) {
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= questGoal(q)) continue;
        if (d.once) { if (amount <= q.n * 60) q.p = 1; } else q.p += amount;
        if (q.p >= questGoal(q)) { q.p = questGoal(q); done.push({ q, week }); }
      }
    }
    for (const e of done) toast('✅ ' + T('nsp_quest_done', { t: questText(e.q) }));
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
    ['fast8', (s) => s.fastest > 0 && s.fastest <= 480, 150], ['fast5', (s) => s.fastest > 0 && s.fastest <= 300, 400],
    ['noundo', (s) => s.noUndoWins >= 1, 100], ['suits2', (s) => s.wins2 >= 1, 150], ['suits4', (s) => s.wins4 >= 1, 400], ['streak3', (s) => s.bestStreak >= 3, 200],
    ['runs100', (s) => s.runs >= 100, 250],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars100', () => totalStars() >= 100, 200], ['stars270', () => totalStars() >= LEVELS.length * 3, 1000],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nsp_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nsp_ach_chapter_d') : T('nsp_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nsp_ach_done', { t: achName(a), c: a[2] }));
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
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#120c1c');
  scene.backgroundBlurriness = 0.22;
  scene.backgroundIntensity = 0.7;
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 400);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 1.15); // only bright, glowing things bloom
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#e8dcff', '#3a2a30', 0.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe8cc', 1.3);
  sun.position.set(-7, 24, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 70 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);
  const glowA = new THREE.PointLight('#b46bff', 30, 34, 1.6);
  const glowB = new THREE.PointLight('#4affb0', 22, 34, 1.6);
  scene.add(glowA, glowB);
  const candleLights = [];

  const pmrem = new THREE.PMREMGenerator(renderer);
  const fallbackEnv = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = fallbackEnv;

  // ---------- 3D models and the card texture ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NSP_KIT) return resolve(window.NSP_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NSP_KIT ? resolve(window.NSP_KIT) : reject(new Error('kit-data')));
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
  function loadCardTexture() {
    return new Promise((resolve, reject) => {
      const done = (url) => new THREE.TextureLoader().load(url, resolve, undefined, reject);
      if (location.protocol === 'file:') loadKitData().then((all) => done('data:image/png;base64,' + all['cards.png'])).catch(reject);
      else new THREE.TextureLoader().load('models/cards.png', resolve, undefined, () => loadKitData().then((all) => done('data:image/png;base64,' + all['cards.png'])).catch(reject));
    });
  }
  const kit = {};
  let cardTex;
  try {
    const [manor, tex] = await Promise.all([loadGlb('manor'), loadCardTexture()]);
    for (const c of manor.scene.children) kit[c.name.replace(/_\d+$/, '')] = c;
    cardTex = tex;
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  cardTex.colorSpace = THREE.SRGBColorSpace;
  cardTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  cardTex.magFilter = THREE.NearestFilter; // the pixel art stays crisp up close

  const ENV_I = 0.6;
  for (const c of Object.values(kit)) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });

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
  // a copy of a kit model, scaled so its widest side is `size`, standing on y = 0 and centred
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

  // ---------- the table layout (world units: a card is 1 wide) ----------
  const CW = 1, CH = 60 / 42;
  const GAP = 1.13;
  const colX = (i) => (i - 4.5) * GAP;
  const TOP_Z = -5.2;
  const TAB_Z = TOP_Z + CH + 0.3;
  const MAX_Z = 6.4; // the lowest card's bottom edge
  const CARD_Y = 0.03, STEP_Y = 0.006;
  const FAN_DOWN = 0.17, FAN_UP = 0.36;
  const STOCK_X = colX(9), DONE_X = colX(0);

  // ---------- the room: the round table, candles on it, and a room round it ----------
  const world = new THREE.Group();
  scene.add(world);
  const roomGroup = new THREE.Group();
  world.add(roomGroup);
  const roomSets = {};
  const tableMats = [];
  let TABLE = { r: 11, h: 15 };
  const KK = 13; // KayKit units to world units
  function buildRoom() {
    // the Poly Haven table: 1.4 m across in the model, made 22 units (a card is about 6.4 cm)
    const src = kit.table;
    const tb = new THREE.Box3().setFromObject(src);
    const S = 22 / (tb.max.x - tb.min.x);
    const table = modelCopy(src, 22, { cloneMat: true });
    const h = (tb.max.y - tb.min.y) * S;
    table.position.y = -h;
    table.traverse((o) => { if (o.isMesh) { tableMats.push(o.material); o.material.userData.baseColor = o.material.color.clone(); } });
    roomGroup.add(table);
    TABLE = { r: 11, h };
    const floorY = -h;
    // candles and small things on the table, beyond the cards
    // [model, x, z, height, turn]
    const onTable = [['candle_triple', -9.3, -3.4, 2.2, 0.4], ['candle_lit', 9.5, -2.6, 1.9], ['candle_melted', 8.7, -4.8, 1.3], ['bottle_A_green', -9.4, 1.2, 1.9],
      ['coin_stack_small', 9.3, 2.4, 0.6], ['keyring', -8.8, 4.2, 0.35, 0.6], ['candle_thin_lit', -7.9, -6.2, 1.6]];
    for (const [name, x, z, height, rot] of onTable) {
      if (!kit[name]) continue;
      const b = new THREE.Box3().setFromObject(kit[name]);
      const o = modelCopy(kit[name], height * Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / (b.max.y - b.min.y));
      o.position.set(x, 0, z);
      o.rotation.y = rot || 0;
      roomGroup.add(o);
      if (/candle/.test(name)) {
        const L = new THREE.PointLight('#ffb35a', 5, 12, 1.7);
        L.position.set(x, o.userData.height + 0.4, z);
        roomGroup.add(L);
        candleLights.push({ L, base: 5, ph: Math.random() * 10 });
      }
    }
    // the cellar and the crypt: KayKit floor, walls and things round the table (the other rooms are Poly Haven HDRIs)
    const place = (g, name, x, z, rot = 0, scale = 1, y = floorY) => {
      const s = kit[name];
      if (!s) return null;
      const b = new THREE.Box3().setFromObject(s);
      const o = modelCopy(s, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * KK * scale);
      o.position.set(x, y, z);
      o.rotation.y = rot;
      g.add(o);
      return o;
    };
    const dungeon = (kind) => {
      const g = new THREE.Group();
      const tile = kind === 'crypt' ? 'floor_tile_large_rocks' : 'floor_tile_large';
      const tb2 = new THREE.Box3().setFromObject(kit[tile]);
      const ts = (tb2.max.x - tb2.min.x) * KK;
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 3; j++) {
        const t = place(g, kind === 'crypt' && (i + j) % 3 === 0 ? 'floor_tile_large' : tile, i * ts, j * ts, 0, 1, floorY - 0.05);
        if (t) t.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      }
      const back = -3.6 * ts;
      for (let i = -4; i <= 4; i++) place(g, i % 2 ? (kind === 'crypt' ? 'wall_cracked' : 'wall') : kind === 'crypt' ? 'wall_arched' : 'wall_window_closed', i * ts, back, 0);
      for (const sx of [-1, 1]) for (let j = -3; j <= 3; j++) place(g, 'wall', sx * 4.5 * ts, j * ts + ts / 2, Math.PI / 2);
      const torch = (x, z, rot) => {
        place(g, 'torch_mounted', x, z, rot, 1, floorY + 1.6 * KK);
        const L = new THREE.PointLight(kind === 'crypt' ? '#6aff9a' : '#ff9a3a', 60, 60, 1.6);
        L.position.set(x, floorY + 2.4 * KK, z + 3);
        g.add(L);
        candleLights.push({ L, base: 60, ph: Math.random() * 10, g });
      };
      torch(-2 * ts, back + 1, 0); torch(2 * ts, back + 1, 0);
      if (kind === 'cellar') {
        place(g, 'barrel_large', -2.6 * ts, -1.6 * ts, 0.4); place(g, 'barrel_small_stack', 2.8 * ts, -1.8 * ts, -0.3); place(g, 'keg_decorated', 3 * ts, 0.6 * ts, 1.2);
        place(g, 'crates_stacked', -3 * ts, 0.8 * ts, 0.2); place(g, 'shelves', -0.9 * ts, back + 0.5 * ts, 0); place(g, 'shelves', 0.9 * ts, back + 0.5 * ts, 0);
        place(g, 'box_stacked', -3.2 * ts, 2.2 * ts, 0.8); place(g, 'stool', 2.2 * ts, 2 * ts, 0.3);
      } else {
        place(g, 'pillar_decorated', -2.6 * ts, -1.8 * ts); place(g, 'pillar_decorated', 2.6 * ts, -1.8 * ts); place(g, 'column', -3 * ts, 1.4 * ts); place(g, 'column', 3 * ts, 1.4 * ts);
        place(g, 'chest_gold', 0, back + 0.7 * ts, 0); place(g, 'banner_patternA_red', -1.2 * ts, back + 0.1, 0, 1, floorY + 0.8 * KK); place(g, 'banner_patternA_red', 1.2 * ts, back + 0.1, 0, 1, floorY + 0.8 * KK);
        place(g, 'rubble_large', -3.2 * ts, 2.4 * ts, 0.7); place(g, 'trunk_large_A', 3.1 * ts, -0.2 * ts, -1.3); place(g, 'sword_shield', 3.4 * ts, 2.3 * ts, -0.6);
      }
      g.visible = false;
      roomGroup.add(g);
      return g;
    };
    roomSets.cellar = dungeon('cellar');
    roomSets.crypt = dungeon('crypt');
  }
  buildRoom();
  function applyTable() {
    const t = TABLES.find((x) => x.id === save.table) || TABLES[0];
    for (const m of tableMats) { m.color.copy(m.userData.baseColor).multiply(new THREE.Color(t.col)); m.needsUpdate = true; }
  }
  applyTable();

  // ---------- the rooms of the manor ----------
  // hdr: a Poly Haven HDRI shown blurred round the table (and used for reflections); the cellar and the crypt are built from the KayKit pack
  const ROOMS = {
    library: { hdr: 'reading_room', exp: 0.85, bgI: 0.65, hemi: 0.3, sunI: 1.15, a: '#b46bff', b: '#4affb0', acc: 16, rot: 0.6 },
    ballroom: { hdr: 'ballroom', exp: 0.8, bgI: 0.6, hemi: 0.3, sunI: 1.15, a: '#ff6ad5', b: '#ffd36a', acc: 14, rot: 2.2 },
    fireplace: { hdr: 'fireplace', exp: 0.85, bgI: 0.7, hemi: 0.25, sunI: 1.0, a: '#ff7a3a', b: '#b46bff', acc: 18, rot: 1.2 },
    lounge: { hdr: 'wooden_lounge', exp: 0.82, bgI: 0.65, hemi: 0.3, sunI: 1.1, a: '#ff3a6a', b: '#6ad8ff', acc: 16, rot: 0.3 },
    cellar: { env: 'fireplace', bg: '#140c08', exp: 0.9, hemi: 0.25, sunI: 0.9, a: '#ff8a3a', b: '#b46bff', acc: 16, fog: [70, 190] },
    crypt: { env: 'reading_room', bg: '#060a0a', exp: 0.9, hemi: 0.2, sunI: 0.8, a: '#4affb0', b: '#8a5cff', acc: 22, fog: [60, 170] },
  };
  const hdrCache = new Map();
  const rgbe = new RGBELoader();
  function loadHdr(id) {
    if (!hdrCache.has(id)) {
      hdrCache.set(id, new Promise((res, rej) => {
        if (location.protocol === 'file:') { rej(new Error('file')); return; }
        rgbe.load(`rooms/${id}.hdr`, (tex) => { tex.mapping = THREE.EquirectangularReflectionMapping; res({ bg: tex, env: pmrem.fromEquirectangular(tex).texture }); }, undefined, rej);
      }));
    }
    return hdrCache.get(id);
  }
  let roomName = '';
  async function setRoom(name) {
    if (!ROOMS[name]) name = 'library';
    roomName = name;
    const R = ROOMS[name];
    renderer.toneMappingExposure = R.exp;
    hemi.intensity = R.hemi;
    sun.intensity = R.sunI;
    glowA.color.set(R.a); glowB.color.set(R.b);
    glowA.intensity = glowB.intensity = R.acc;
    for (const [k, g] of Object.entries(roomSets)) g.visible = k === name;
    scene.fog = R.fog ? new THREE.Fog(R.bg, R.fog[0], R.fog[1]) : null;
    if (R.bg) scene.background = new THREE.Color(R.bg);
    try {
      const h = await loadHdr(R.hdr || R.env);
      if (roomName !== name) return;
      scene.environment = h.env;
      if (R.hdr) {
        scene.background = h.bg;
        scene.backgroundIntensity = R.bgI;
        scene.backgroundRotation.set(0, R.rot || 0, 0);
        scene.environmentRotation.set(0, R.rot || 0, 0);
      }
    } catch (e) {
      if (roomName !== name) return;
      scene.environment = fallbackEnv;
      if (R.hdr) scene.background = new THREE.Color('#1a1024');
    }
  }

  // ---------- the spider ----------
  const spider = new THREE.Group();
  const spiderBody = modelCopy(kit.spider, 1.5, { cloneMat: true });
  const spiderMats = [];
  spiderBody.traverse((o) => { if (o.isMesh) spiderMats.push(o.material); });
  spider.add(spiderBody);
  world.add(spider);
  // the silk thread it hangs from in the menu: a thin glowing line (an effect)
  const threadMat = new THREE.MeshBasicMaterial({ color: '#d8c8ff', transparent: true, opacity: 0.7 });
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5), threadMat);
  world.add(thread);
  function applySpider() {
    const s = SPIDERS.find((x) => x.id === save.spider) || SPIDERS[0];
    for (const m of spiderMats) { m.color.set(s.col); m.emissive = new THREE.Color(s.glow); m.emissiveIntensity = 0.35; m.roughness = 0.35; m.needsUpdate = true; }
    threadMat.color.set(s.glow === '#000000' ? '#d8c8ff' : s.glow).lerp(new THREE.Color('#ffffff'), 0.5);
  }
  applySpider();
  // where the spider rests while you play, and where it runs to
  const SPIDER_HOME = new THREE.Vector3(0.3, 0, TOP_Z - 0.1); // between the finished runs and the stock
  const sp = { pos: SPIDER_HOME.clone(), yaw: 0, path: [], wait: 0, menuX: 0, menuZ: 0 };
  spider.position.copy(sp.pos);
  function spiderGo(points) { sp.path = points.map((p) => p.clone()); }
  function updateSpider(dt, t) {
    const menu = S.state === 'menu';
    if (menu) {
      // hanging from a thread over the table, turning slowly and bobbing
      const y = 5.5 + Math.sin(t * 0.8) * 1.2;
      spider.position.set(sp.menuX, y, sp.menuZ);
      spider.rotation.set(Math.PI * 0.42, 0, t * 0.4);
      spider.scale.setScalar(1.7);
      const top = 40;
      thread.visible = true;
      thread.scale.y = top - y - 0.7;
      thread.position.set(sp.menuX, (top + y + 0.7) / 2, sp.menuZ);
      return;
    }
    thread.visible = false;
    spider.rotation.x = 0;
    spider.scale.setScalar(1.35);
    if (!sp.path.length) {
      // idle: a twitch now and then
      sp.wait -= dt;
      if (sp.wait < 0) { sp.wait = rand(2, 6); sp.twitch = 0.4; }
      if (sp.twitch > 0) { sp.twitch -= dt; spider.rotation.y = sp.yaw + Math.sin(sp.twitch * 30) * 0.12; } else spider.rotation.y = sp.yaw;
      spider.position.set(sp.pos.x, 0, sp.pos.z);
      return;
    }
    const goal = sp.path[0];
    const d = goal.clone().sub(sp.pos).setY(0);
    const dist = d.length(), step = 14 * dt;
    const want = Math.atan2(d.x, d.z);
    let dy = want - sp.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    sp.yaw += dy * Math.min(1, dt * 14);
    if (dist <= step) { sp.pos.copy(goal).setY(0); sp.path.shift(); }
    else sp.pos.addScaledVector(d.normalize(), step);
    // scuttling: a quick bob and sway while it runs
    spider.position.set(sp.pos.x, Math.abs(Math.sin(t * 38)) * 0.07, sp.pos.z);
    spider.rotation.set(0, sp.yaw + Math.sin(t * 40) * 0.08, Math.sin(t * 38) * 0.05);
  }

  // ---------- the glowing webs on the table (an effect drawn on a canvas) ----------
  function webTexture(color) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    g.strokeStyle = color; g.lineCap = 'round';
    g.shadowColor = color; g.shadowBlur = 10;
    const cx = 0, cy = 0, spokes = 9, R = 500;
    g.lineWidth = 3;
    const ang = (i) => (i / (spokes - 1)) * Math.PI / 2;
    for (let i = 0; i < spokes; i++) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ang(i)) * R, cy + Math.sin(ang(i)) * R); g.stroke(); }
    g.lineWidth = 2;
    for (let r = 40; r < R; r += 34 + r * 0.06) {
      g.beginPath();
      for (let i = 0; i < spokes; i++) {
        const sag = i > 0 ? 0.93 : 1;
        const a0 = ang(i), x = cx + Math.cos(a0) * r, y = cy + Math.sin(a0) * r;
        if (!i) g.moveTo(x, y);
        else { const am = (ang(i - 1) + a0) / 2; g.quadraticCurveTo(cx + Math.cos(am) * r * sag, cy + Math.sin(am) * r * sag, x, y); }
      }
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const webMat = new THREE.MeshBasicMaterial({ map: webTexture('#c8a8ff'), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const webs = [];
  for (const [x, z, rot] of [[-11.2, -8.2, 0], [11.2, -8.2, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), webMat);
    m.geometry.translate(3.5, 0, 3.5);
    m.position.set(x, 0.012, z);
    m.rotation.y = rot;
    m.renderOrder = -2;
    world.add(m);
    webs.push(m);
  }

  // ---------- cards ----------
  const ATLAS = { cols: 13, rows: 5, cellW: 176, cellH: 248, pad: 4, w: 2288, h: 1240 };
  function atlasUV(col, row) {
    const u0 = (col * ATLAS.cellW + ATLAS.pad) / ATLAS.w, u1 = (col * ATLAS.cellW + ATLAS.cellW - ATLAS.pad) / ATLAS.w;
    const v1 = 1 - (row * ATLAS.cellH + ATLAS.pad) / ATLAS.h, v0 = 1 - (row * ATLAS.cellH + ATLAS.cellH - ATLAS.pad) / ATLAS.h;
    return [u0, v0, u1, v1];
  }
  // a flat card picture lying on the table, facing up (+y) or down (-y); its top edge points away from the camera (-z)
  function cardPlane(col, row, down) {
    const g = new THREE.PlaneGeometry(CW, CH);
    const [u0, v0, u1, v1] = atlasUV(col, row);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
    g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    if (down) g.rotateY(Math.PI);
    return g;
  }
  const faceMat = new THREE.MeshStandardMaterial({ map: cardTex, alphaTest: 0.5, roughness: 0.55, metalness: 0, envMapIntensity: 0.3 });
  const backMat = new THREE.MeshStandardMaterial({ map: cardTex, alphaTest: 0.5, roughness: 0.4, metalness: 0.1, envMapIntensity: 0.45, emissive: '#000000' });
  const slotMat = new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, opacity: 0.2, depthWrite: false });
  const backGeo = cardPlane(0, 4, true);
  const faceGeos = [];
  for (let f = 0; f < 52; f++) faceGeos.push(cardPlane(f % 13, (f / 13) | 0, false));
  function applyBack() {
    const b = BACKS.find((x) => x.id === save.back) || BACKS[0];
    backMat.color.set(b.col);
    backMat.emissive.set(b.col).multiplyScalar(0.08);
  }
  applyBack();
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 168;
    const g = c.getContext('2d');
    g.filter = 'blur(10px)';
    g.fillStyle = '#fff';
    g.beginPath(); g.roundRect(20, 20, 88, 128, 12); g.fill();
    return new THREE.CanvasTexture(c);
  })();
  const glowGeo = new THREE.PlaneGeometry(CW * 1.45, CH * 1.32).rotateX(-Math.PI / 2);

  const cards = []; // cards[c] = { c, group, face, back, glow, pos, rz, anim }
  const pickables = [];
  for (let c = 0; c < 104; c++) {
    const group = new THREE.Group();
    const face = new THREE.Mesh(faceGeos[c % 52], faceMat);
    face.position.y = 0.0015;
    const back = new THREE.Mesh(backGeo, backMat);
    back.position.y = -0.0015;
    face.castShadow = back.castShadow = true;
    face.receiveShadow = back.receiveShadow = true;
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#b46bff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = -0.004;
    glow.renderOrder = -1;
    group.add(face, back, glow);
    face.userData.card = back.userData.card = c;
    pickables.push(face, back);
    world.add(group);
    cards.push({ c, group, face, back, glow, pos: new THREE.Vector3(), rz: Math.PI, anim: null, glowT: 0 });
  }
  function setFaces() { for (const cd of cards) cd.face.geometry = faceGeos[faceOf(cd.c, S.suits)]; }

  // empty slots: the stock, the 8 finished runs and the 10 columns
  function makeLabel(text, color = '#ffffff', size = 96) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.font = `900 ${size}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.45, depthWrite: false }));
  }
  const slots = { stock: null, done: null, tab: [] };
  const slotGroup = new THREE.Group();
  world.add(slotGroup);
  function makeSlot(x, z, label, kind, i) {
    const m = new THREE.Mesh(cardPlane(1, 4, false), slotMat);
    m.position.set(x, 0.008, z);
    m.userData.slot = { kind, i };
    slotGroup.add(m);
    pickables.push(m);
    if (label) { const l = makeLabel(label.t, label.c); l.position.set(x, 0.01, z); slotGroup.add(l); }
    return m;
  }
  slots.stock = makeSlot(STOCK_X, TOP_Z, { t: '🕸', c: '#c8a8ff' }, 'stock', 0);
  slots.done = makeSlot(DONE_X, TOP_Z, { t: 'K', c: '#c8a8ff' }, 'done', 0);
  for (let i = 0; i < 10; i++) slots.tab.push(makeSlot(colX(i), TAB_Z, null, 'tab', i));

  // ---------- particles ----------
  const sparkTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const MAXP = 1400;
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
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }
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
      musicBus.gain.value = save.settings.music ? 0.26 : 0;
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
    function swish(vol = 0.12, dur = 0.07, freq = 2400) {
      if (!ctx) return;
      const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start();
    }
    // a slow, spooky harpsichord waltz in A minor
    const prog = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 6) % 4, ch = prog[bar], s = step % 6;
        const t = nextT - ctx.currentTime;
        if (s === 0) tone(mtof(ch[0] - 12), 1.6, 'triangle', 0.07, t, null, musicBus);
        if (s === 2 || s === 4) for (const m of ch) tone(mtof(m), 0.5, 'square', 0.012, t, null, musicBus);
        const mel = [ch[2] + 12, ch[1] + 12, ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[2] + 14][s];
        if (step % 12 < 6 || s % 2 === 0) tone(mtof(mel), 0.4, 'triangle', 0.035, t, null, musicBus);
        step++;
        nextT += 0.32;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.26 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { swish(0.1, 0.05, 3200); },
      place() { swish(0.16, 0.08, 1800); tone(220, 0.05, 'triangle', 0.05); },
      flip() { swish(0.14, 0.09, 2600); },
      deal() { swish(0.06, 0.04, 2800); },
      run() { [0, 3, 7, 12, 15].forEach((s, i) => tone(mtof(69 + s), 0.25, 'triangle', 0.13, i * 0.07)); tone(mtof(45), 0.6, 'sine', 0.12); },
      skitter() { for (let i = 0; i < 6; i++) swish(0.05, 0.02, 5000 + Math.random() * 2000); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 3, 7, 12, 15, 19, 24].forEach((s, i) => tone(mtof(64 + s), 0.34, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 3, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.4, 'triangle', 0.12, i * 0.15)); },
      hint() { tone(1318, 0.12, 'sine', 0.1); tone(1760, 0.16, 'sine', 0.08, 0.08); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | classic | daily
    level: null, suits: 1, seed: 0, score: 500, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false, busy: 0,
  };
  let stock = [], done = [], tab = []; // tab[i] = [{ c, up }]; done = finished runs, each [king ... ace]
  let history = [];
  const suit = (c) => suitOf(c, S.suits);

  // ---------- where each card goes ----------
  function tabOffsets(col) {
    let need = 0;
    for (let k = 0; k < col.length - 1; k++) need += col[k].up ? FAN_UP : FAN_DOWN;
    const avail = MAX_Z - CH / 2 - TAB_Z;
    const f = need > avail ? avail / need : 1;
    const out = [];
    let z = 0;
    for (let k = 0; k < col.length; k++) { out.push(z); z += (col[k].up ? FAN_UP : FAN_DOWN) * f; }
    return out;
  }
  function targetOf(c) {
    let i = stock.indexOf(c);
    if (i >= 0) {
      const piles = Math.ceil(stock.length / 10), p = Math.floor(i / 10);
      return { pos: new THREE.Vector3(STOCK_X - (piles - 1 - p) * 0.24, CARD_Y + i * STEP_Y * 0.5, TOP_Z), up: false };
    }
    for (let d = 0; d < done.length; d++) {
      i = done[d].indexOf(c);
      if (i >= 0) return { pos: new THREE.Vector3(DONE_X + d * 0.3, CARD_Y + (d * 13 + 12 - i) * STEP_Y * 0.5, TOP_Z), up: true };
    }
    for (let t = 0; t < 10; t++) {
      i = tab[t].findIndex((x) => x.c === c);
      if (i >= 0) {
        const offs = tabOffsets(tab[t]);
        return { pos: new THREE.Vector3(colX(t), CARD_Y + i * STEP_Y, TAB_Z + offs[i]), up: tab[t][i].up };
      }
    }
    return null;
  }
  function layoutCards(opts = {}) {
    fitColumns();
    const dur = opts.dur ?? 0.2;
    for (const cd of cards) {
      if (cd.dragging) continue;
      const tg = targetOf(cd.c);
      if (!tg) continue;
      const rz = tg.up ? 0 : Math.PI;
      const same = cd.pos.distanceToSquared(tg.pos) < 1e-6 && Math.abs(cd.rz - rz) < 1e-3 && !cd.anim;
      if (same) continue;
      if (opts.instant) { cd.anim = null; cd.pos.copy(tg.pos); cd.rz = rz; cd.group.position.copy(tg.pos); cd.group.rotation.z = rz; continue; }
      const delay = (opts.delay && opts.delay(cd.c)) || 0;
      const from = cd.anim ? cd.group.position.clone() : cd.pos.clone();
      const fromRz = cd.anim ? cd.group.rotation.z : cd.rz;
      const lift = Math.min(1.2, 0.25 + from.distanceTo(tg.pos) * 0.08) + (Math.abs(fromRz - rz) > 0.1 ? 0.35 : 0);
      cd.anim = { from, to: tg.pos.clone(), rz0: fromRz, rz1: rz, t: -delay, dur: dur + Math.min(0.2, from.distanceTo(tg.pos) * 0.02), lift };
      cd.pos.copy(tg.pos);
      cd.rz = rz;
    }
  }
  function updateCards(dt) {
    for (const cd of cards) {
      if (cd.glowT > 0) { cd.glowT -= dt; cd.glow.material.opacity = Math.min(0.9, cd.glowT * 2) * (0.65 + Math.sin(clock.elapsedTime * 8) * 0.25); if (cd.glowT <= 0) cd.glow.material.opacity = 0; }
      const a = cd.anim;
      if (!a || cd.dragging) continue;
      a.t += dt;
      if (a.t < 0) continue;
      const k = Math.min(1, a.t / a.dur), e = easeInOut(k);
      cd.group.position.lerpVectors(a.from, a.to, e);
      cd.group.position.y += Math.sin(k * Math.PI) * a.lift;
      cd.group.rotation.z = a.rz0 + (a.rz1 - a.rz0) * e;
      if (k >= 1) cd.anim = null;
    }
  }
  function glowCard(c, color = '#b46bff', t = 1.6) {
    const cd = cards[c];
    cd.glow.material.color.set(color);
    cd.glowT = t;
  }
  const slotGlow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#b46bff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(slotGlow);
  let slotGlowT = 0;
  function glowSlot(pos, color = '#b46bff') { slotGlow.position.copy(pos).setY(0.012); slotGlow.material.color.set(color); slotGlowT = 1.6; }

  // ---------- rules ----------
  // the first card of the run that can move from the bottom of a column (face up, one suit, going down by one)
  function runStart(t) {
    const col = tab[t];
    let k = col.length - 1;
    if (k < 0) return 0;
    while (k > 0 && col[k - 1].up && rank(col[k - 1].c) === rank(col[k].c) + 1 && suit(col[k - 1].c) === suit(col[k].c)) k--;
    return k;
  }
  const fits = (c, t) => { const col = tab[t]; return !col.length || rank(col[col.length - 1].c) === rank(c) + 1; };
  const won = () => done.length === 8;
  function snapshot() {
    return { stock: stock.slice(), done: done.map((d) => d.slice()), tab: tab.map((col) => col.map((x) => ({ c: x.c, up: x.up }))), score: S.score };
  }
  function pushHistory() { history.push(snapshot()); if (history.length > 500) history.shift(); }
  function locate(c) {
    let i = stock.indexOf(c); if (i >= 0) return { pile: 'stock', i: 0, idx: i };
    for (let d = 0; d < done.length; d++) { i = done[d].indexOf(c); if (i >= 0) return { pile: 'done', i: d, idx: i }; }
    for (let t = 0; t < 10; t++) { i = tab[t].findIndex((x) => x.c === c); if (i >= 0) return { pile: 'tab', i: t, idx: i }; }
    return null;
  }
  const runFrom = (loc) => tab[loc.i].slice(loc.idx).map((x) => x.c);
  const canPick = (loc) => !!loc && loc.pile === 'tab' && loc.idx >= runStart(loc.i);
  const legal = (loc, to) => canPick(loc) && to.pile === 'tab' && to.i !== loc.i && fits(tab[loc.i][loc.idx].c, to.i);

  // a finished run (king to ace of one suit) at the bottom of column t goes to the finished pile
  function takeRun(t) {
    const col = tab[t], L = col.length;
    if (L < 13 || rank(col[L - 13].c) !== 12 || !col[L - 13].up) return false;
    for (let k = L - 13; k < L - 1; k++) if (rank(col[k].c) !== rank(col[k + 1].c) + 1 || suit(col[k].c) !== suit(col[k + 1].c)) return false;
    const run = col.splice(L - 13).map((x) => x.c);
    done.push(run);
    S.score += 100;
    save.stats.runs++;
    bump('runs', 1);
    flipTop(t);
    const at = new THREE.Vector3(colX(t), 0.3, TAB_Z + 2);
    setTimeout(() => { sfx.run(); burst(at, SUIT_COL[suit(run[0])] === '#ff8fae' ? '#ff5f8a' : '#b46bff', 30, 4); }, 60);
    popAt('+100', at);
    // the spider runs over to the finished pile and back
    sfx.skitter();
    const pile = new THREE.Vector3(DONE_X + (done.length - 1) * 0.3 + 0.2, 0, TOP_Z + CH * 0.9);
    spiderGo([new THREE.Vector3(colX(t), 0, TOP_Z + 1.4), pile, SPIDER_HOME]);
    return run;
  }
  function flipTop(t) {
    const col = tab[t];
    if (col.length && !col[col.length - 1].up) {
      col[col.length - 1].up = true;
      save.stats.flips++;
      bump('flips', 1);
      setTimeout(() => sfx.flip(), 120);
      return true;
    }
    return false;
  }
  function doMove(loc, to) {
    if (!legal(loc, to)) return false;
    pushHistory();
    const run = tab[loc.i].splice(loc.idx);
    tab[to.i].push(...run);
    S.score = Math.max(0, S.score - 1);
    sfx.place();
    flipTop(loc.i);
    const fin = takeRun(to.i);
    afterAction(fin ? { delay: (c) => (fin.includes(c) ? 0.15 + (12 - fin.indexOf(c)) * 0.04 : 0) } : null);
    return true;
  }
  // deal ten cards from the stock, one face up on every column (only when no column is empty)
  function dealRow() {
    if (S.state !== 'play' || !stock.length) return;
    if (tab.some((col) => !col.length)) {
      toast(T('nsp_fill_first'));
      sfx.bad();
      for (let t = 0; t < 10; t++) if (!tab[t].length) glowSlot(slots.tab[t].position, '#ff5a6e');
      return;
    }
    pushHistory();
    const dealt = [];
    for (let t = 0; t < 10; t++) { const c = stock.pop(); tab[t].push({ c, up: true }); dealt.push(c); }
    S.score = Math.max(0, S.score - 1);
    for (let i = 0; i < 10; i++) setTimeout(() => sfx.deal(), i * 45);
    const fins = [];
    for (let t = 0; t < 10; t++) { const f = takeRun(t); if (f) fins.push(...f); }
    afterAction({ dur: 0.26, delay: (c) => (dealt.includes(c) ? dealt.indexOf(c) * 0.045 : fins.includes(c) ? 0.6 + (12 - (fins.indexOf(c) % 13)) * 0.04 : 0) });
  }
  function afterAction(lay) {
    S.moves++;
    if (!S.started) S.started = true;
    layoutCards(lay || {});
    renderHud();
    if (won()) { winGame(); return; }
    checkStuck();
  }
  function undo() {
    if (S.state !== 'play' || !history.length) return;
    const h = history.pop();
    stock = h.stock; done = h.done; tab = h.tab; S.score = h.score;
    S.undos++;
    S.moves++;
    sfx.pick();
    layoutCards();
    renderHud();
    $('stuck').classList.add('hidden');
  }

  // ---------- hints and stuck detection ----------
  // useful moves, best first: onto a card of the same suit, moves that turn a card over or empty a column, then the rest
  function findMoves() {
    const list = [];
    const empties = [];
    for (let t = 0; t < 10; t++) if (!tab[t].length) empties.push(t);
    for (let i = 0; i < 10; i++) {
      const col = tab[i];
      if (!col.length) continue;
      const r = runStart(i);
      const below = r > 0 ? col[r - 1] : null;
      const reveals = below && !below.up;
      const onParent = below && below.up && rank(below.c) === rank(col[r].c) + 1;
      for (let j = 0; j < 10; j++) {
        if (j === i || !tab[j].length) continue;
        const top = tab[j][tab[j].length - 1].c;
        // the part of the run that fits on column j
        const k = r + (rank(col[r].c) - (rank(top) - 1));
        if (k < r || k >= col.length) continue;
        const suited = suit(top) === suit(col[k].c);
        let score = 0;
        if (k === r) {
          if (suited && !(onParent && suit(below.c) === suit(col[r].c))) score = 100 + (col.length - r);
          if (reveals) score += 60;
          if (r === 0) score += 40;
          if (!score && !onParent) score = 10;
        } else if (suited && suit(col[k - 1].c) !== suit(col[k].c)) score = 90;
        if (score > 0) list.push({ loc: { pile: 'tab', i, idx: k }, to: { pile: 'tab', i: j }, score });
      }
      if (empties.length && r > 0) list.push({ loc: { pile: 'tab', i, idx: r }, to: { pile: 'tab', i: empties[0] }, score: reveals ? 30 : 5 });
    }
    list.sort((a, b) => b.score - a.score);
    return list;
  }
  const anyLegal = () => {
    for (let i = 0; i < 10; i++) {
      if (!tab[i].length) continue;
      const r = runStart(i);
      for (let k = r; k < tab[i].length; k++) for (let j = 0; j < 10; j++) if (j !== i && fits(tab[i][k].c, j) && !(k === 0 && !tab[j].length)) return true;
    }
    return false;
  };
  function hint() {
    if (S.state !== 'play') return;
    S.hints++;
    const m = findMoves()[0];
    sfx.hint();
    if (m && m.score >= 10) {
      for (const c of runFrom(m.loc)) glowCard(c, '#ffd34d');
      const col = tab[m.to.i];
      if (col.length) glowCard(col[col.length - 1].c); else glowSlot(slots.tab[m.to.i].position);
    } else if (stock.length) {
      glowCard(stock[stock.length - 1], '#ffd34d');
      toast(T('nsp_hint_deal'));
    } else if (m) {
      for (const c of runFrom(m.loc)) glowCard(c, '#ffd34d');
    } else toast(T('nsp_no_moves'));
  }
  function checkStuck() {
    if (S.state !== 'play') return;
    if (anyLegal() || stock.length) return;
    setTimeout(() => {
      if (S.state !== 'play' || anyLegal() || stock.length || won()) return;
      $('st-title').textContent = T('nsp_no_moves');
      $('st-undo').textContent = '↶ ' + T('nsp_undo');
      $('st-quit').textContent = T('nsp_give_up');
      $('st-undo').style.display = history.length ? '' : 'none';
      $('stuck').classList.remove('hidden');
      sfx.bad();
    }, 700);
  }
  $('b-undo').onclick = () => { sfx.init(); undo(); };
  $('b-hint').onclick = () => { sfx.init(); hint(); };
  $('b-deal').onclick = () => { sfx.init(); dealRow(); };
  $('st-undo').onclick = () => { $('stuck').classList.add('hidden'); undo(); };
  $('st-quit').onclick = () => { $('stuck').classList.add('hidden'); finish({ win: false }); };

  // tap a card: move its run to the best column (one of the same suit first, then any card, then an empty column)
  function autoMove(loc) {
    const c = tab[loc.i][loc.idx].c;
    let best = -1, bestScore = -1;
    for (let j = 0; j < 10; j++) {
      if (!legal(loc, { pile: 'tab', i: j })) continue;
      let sc;
      if (!tab[j].length) sc = loc.idx === 0 ? -1 : 1;
      else sc = suit(tab[j][tab[j].length - 1].c) === suit(c) ? 3 : 2;
      if (sc > bestScore) { bestScore = sc; best = j; }
    }
    if (best >= 0 && bestScore > 0) return doMove(loc, { pile: 'tab', i: best });
    return false;
  }

  // ---------- input: tap or drag cards ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
  function setRay(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }
  function pick(e) {
    setRay(e);
    const hits = raycaster.intersectObjects(pickables, false);
    let best = null;
    for (const h of hits) {
      const ud = h.object.userData;
      if (ud.card != null) {
        const cd = cards[ud.card];
        if (!best || best.slot || cd.group.position.y > best.y + 1e-4) best = { card: ud.card, y: cd.group.position.y };
      } else if (ud.slot && !best) best = { slot: ud.slot, y: 0 };
    }
    return best;
  }
  let press = null, drag = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || press) return;
    sfx.init();
    const p = pick(e);
    press = { x: e.clientX, y: e.clientY, t: performance.now(), p, id: e.pointerId };
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (!drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) startDrag(e);
    if (drag) moveDrag(e);
  });
  const endPress = (e) => {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    if (drag) { endDrag(e); return; }
    if (S.state !== 'play') return;
    if (p.p && p.p.card != null) {
      const loc = locate(p.p.card);
      if (loc.pile === 'stock') dealRow();
      else if (canPick(loc)) { if (!autoMove(loc)) { sfx.bad(); shakeCards(runFrom(loc)); } }
      else if (loc.pile === 'tab') { sfx.bad(); shakeCards([p.p.card]); }
    } else if (p.p && p.p.slot && p.p.slot.kind === 'stock') dealRow();
  };
  renderer.domElement.addEventListener('pointerup', endPress);
  renderer.domElement.addEventListener('pointercancel', (e) => { if (drag) endDrag(e, true); press = null; });

  function startDrag(e) {
    const p = press.p;
    if (!p || p.card == null) return;
    const loc = locate(p.card);
    if (!canPick(loc)) return;
    const run = runFrom(loc);
    setRay(e);
    const hit = new THREE.Vector3();
    raycaster.ray.intersectPlane(dragPlane, hit);
    const lead = cards[run[0]];
    drag = { loc, run, offset: new THREE.Vector3(lead.group.position.x - hit.x, 0, lead.group.position.z - hit.z) };
    for (const [k, c] of run.entries()) {
      const cd = cards[c];
      cd.dragging = true;
      cd.anim = null;
      cd.dragK = k;
      cd.glow.material.color.set('#b46bff');
      cd.glowT = 999;
    }
    sfx.pick();
  }
  function moveDrag(e) {
    setRay(e);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(dragPlane, hit)) return;
    for (const c of drag.run) {
      const cd = cards[c];
      cd.group.position.set(hit.x + drag.offset.x, 0.6 + cd.dragK * STEP_Y * 2, hit.z + drag.offset.z + cd.dragK * FAN_UP);
      cd.group.rotation.z = 0;
    }
    const tgt = dropTarget();
    if (tgt) { const col = tab[tgt.i]; if (col.length) glowCard(col[col.length - 1].c, '#6bff9e', 0.15); else glowSlot(slots.tab[tgt.i].position, '#6bff9e'); }
  }
  function dropTarget() {
    const lead = cards[drag.run[0]].group.position;
    let best = null, bestD = 1.35;
    for (let u = 0; u < 10; u++) {
      const to = { pile: 'tab', i: u };
      if (!legal(drag.loc, to)) continue;
      const col = tab[u];
      const pos = col.length ? cards[col[col.length - 1].c].pos.clone().setY(0).add(new THREE.Vector3(0, 0, FAN_UP)) : new THREE.Vector3(colX(u), 0, TAB_Z);
      const d = Math.hypot((lead.x - pos.x) * 1.2, lead.z - pos.z);
      if (d < bestD) { bestD = d; best = to; }
    }
    return best;
  }
  function endDrag(e, cancel) {
    const d = drag;
    drag = null;
    const to = cancel ? null : (() => { drag = d; const t = dropTarget(); drag = null; return t; })();
    for (const c of d.run) { const cd = cards[c]; cd.dragging = false; cd.glowT = 0; cd.glow.material.opacity = 0; cd.pos.copy(cd.group.position); cd.rz = 0; }
    if (to && doMove(d.loc, to)) return;
    sfx.bad();
    layoutCards({ dur: 0.18 });
  }
  function shakeCards(run) {
    for (const c of run) {
      const cd = cards[c], x0 = cd.pos.x;
      tween(0.25, (k) => { if (!cd.anim && !cd.dragging) cd.group.position.x = x0 + Math.sin(k * Math.PI * 4) * 0.08 * (1 - k); });
    }
  }

  // ---------- starting a deal ----------
  function newDeal(seed, suits) {
    S.suits = suits;
    S.seed = seed;
    const d = dealCards(seed);
    stock = d.stock.slice();
    done = [];
    tab = d.tab.map((col) => col.map((c, k) => ({ c, up: k === col.length - 1 })));
    history = [];
    setFaces();
  }
  // the deal animation: cards fly from the stock, row by row
  function dealAnimation() {
    for (const cd of cards) {
      cd.anim = null;
      cd.pos.set(STOCK_X, CARD_Y, TOP_Z);
      cd.rz = Math.PI;
      cd.group.position.copy(cd.pos);
      cd.group.rotation.set(0, 0, Math.PI); // the menu fans the cards round the table: they lie straight again
    }
    const order = new Map();
    let n = 0;
    for (let row = 0; row < 6; row++) for (let t = 0; t < 10; t++) if (tab[t][row]) order.set(tab[t][row].c, n++);
    layoutCards({ dur: 0.26, delay: (c) => (order.has(c) ? order.get(c) * 0.025 : 0) });
    for (let i = 0; i < 30; i++) setTimeout(() => sfx.deal(), i * 50);
  }
  function beginRun(mode, opt = {}) {
    S.state = 'play';
    S.mode = mode;
    S.level = opt.level || null;
    Object.assign(S, { score: 500, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false });
    let seed, suits, room = 'library';
    if (mode === 'level') { seed = S.level.seed; suits = S.level.suits; room = CHAPTERS[S.level.ch - 1].room; }
    else if (mode === 'daily') { seed = DAILY(dayStr()); suits = 2; room = 'fireplace'; }
    else { suits = save.settings.suits; seed = opt.seed || CLASSIC(suits, Math.random); room = suits === 1 ? 'library' : suits === 2 ? 'lounge' : 'crypt'; }
    setRoom(room);
    newDeal(seed, suits);
    dealAnimation();
    sp.path = []; sp.pos.copy(SPIDER_HOME); sp.yaw = 0;
    save.stats.games++;
    bump('games', 1);
    saveGame();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('stuck').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('tools').classList.remove('hidden');
    showHint(mode === 'level' && S.level.tutorial ? T('nsp_tut1') : null);
    if (mode === 'level' && S.level.tutorial) setTimeout(() => { if (S.state === 'play' && S.moves < 4) showHint(T('nsp_tut2')); }, 8000);
    layout();
    renderHud();
    sfx.init();
  }
  const startLevel = (L) => beginRun('level', { level: L });
  const startClassic = (seed) => beginRun('classic', { seed });
  const startDaily = () => beginRun('daily');

  // ---------- winning ----------
  function winGame() {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    // the finished runs leap off the pile in a spiral
    const all = done.flat();
    all.forEach((c, i) => {
      const cd = cards[c];
      const ang = i * 0.37, dist = 3 + (i / all.length) * 7;
      const to = new THREE.Vector3(Math.cos(ang) * dist * 0.95, 0.05 + rand(0, 0.3), Math.sin(ang) * dist * 0.62 + 0.4);
      cd.anim = { from: cd.group.position.clone(), to, rz0: 0, rz1: rand(-0.4, 0.4), t: -0.4 - i * 0.022, dur: 0.9, lift: rand(1.5, 3.5) };
      setTimeout(() => { if (i % 6 === 0) burst(to, ['#b46bff', '#4affb0', '#ffd34d', '#ff5f8a'][i % 4], 10, 3); }, 400 + i * 22);
    });
    sfx.win();
    spiderGo([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-3, 0, 2), new THREE.Vector3(3, 0, 2), new THREE.Vector3(0, 0, 0)]);
    setTimeout(() => finish({ win: true }), 2900);
  }

  // ---------- the end of a game ----------
  function finish(o) {
    if (S.state === 'menu') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    let goalsMet = [];
    if (o.win) {
      save.stats.wins++;
      save.stats.streak++;
      save.stats.bestStreak = Math.max(save.stats.bestStreak, save.stats.streak);
      if (!save.stats.fastest || S.time < save.stats.fastest) save.stats.fastest = Math.floor(S.time);
      if (!S.undos) { save.stats.noUndoWins++; bump('noundo', 1); }
      if (S.suits >= 2) { bump('suits2', 1); if (S.suits === 2) save.stats.wins2++; }
      if (S.suits === 4) save.stats.wins4++;
      bump('wins', 1);
      bump('fast', S.time);
      coins += 30 + 20 * (S.suits - 1);
      xp += 80 + 30 * (S.suits - 1);
    } else {
      save.stats.streak = 0;
      coins += 5 + done.length * 3;
      xp += 15 + done.length * 5;
    }
    if (S.mode === 'level') {
      if (o.win) {
        goalsMet = L.goals.map((g) => goalMet(g));
        stars = starsFor(goalsMet);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          const newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nsp_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += stars * 10;
        xp += stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nsp_unlocked_ch', { t: T(c.key) })); });
      } else sfx.lose();
    } else if (S.mode === 'daily') {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nsp_daily_bonus', { c: 100 })); }
        if (!save.daily.best || S.moves < save.daily.best) save.daily.best = S.moves;
      } else sfx.lose();
    } else {
      if (o.win) save.stats.classicWins++;
      else sfx.lose();
    }
    const isBest = o.win && S.mode === 'classic' && S.score > (save.best[S.suits] || 0);
    if (isBest) save.best[S.suits] = S.score;
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nsp_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nsp_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    label.textContent = o.win ? (S.mode === 'daily' ? T('nsp_daily_done') : T('nsp_win')) : T('nsp_over');
    label.className = 'label ' + (o.win ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' && o.win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' && o.win ? L.goals.map((g, i) => `<span class="chip ${goalsMet[i] ? 'ok' : 'no'}">${goalsMet[i] ? '✔' : '✖'} ${goalText(g)}</span>`).join('') : '';
    $('r-score').textContent = fmt(S.score);
    $('r-stats').textContent = `${T('nsp_moves', { n: S.moves })} · ⏱ ${fmtTime(S.time)} · ${T('nsp_runs', { n: done.length })}`;
    $('r-best').textContent = isBest ? '🏆 ' + T('nsp_new_best') : S.mode === 'daily' && save.daily.best ? T('nsp_daily_best', { n: save.daily.best }) : S.mode === 'classic' ? T('nsp_best', { n: fmt(save.best[S.suits] || 0) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nsp_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'classic' ? T('nsp_new_deal') : T('nsp_retry');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('tools').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars);
    }, o.win ? 200 : 600);
  }
  // hub progress and leaderboards: total wins, and the fewest moves on today's Daily Web
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (o.win) NP.report({ score: S.moves, board: 'neon-spider-solitaire-daily', boardName: 'Neon Spider Solitaire · ' + T('nsp_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else if (S.mode === 'level') NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
      else NP.report(o.win ? { score: save.stats.wins, win: true, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nsp_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-spider-solitaire-daily', name: 'Neon Spider Solitaire · ' + T('nsp_daily_t') } : { id: 'neon-spider-solitaire', name: 'Neon Spider Solitaire' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- level goals ----------
  function goalMet(g) {
    if (g.type === 'moves') return S.moves <= g.n;
    if (g.type === 'time') return S.time <= g.n;
    if (g.type === 'noundo') return S.undos === 0;
    return false;
  }
  function goalText(g) {
    if (g.type === 'moves') return T('nsp_goal_moves', { n: g.n });
    if (g.type === 'time') return T('nsp_goal_time', { t: fmtTime(g.n) });
    if (g.type === 'noundo') return T('nsp_goal_noundo');
    return '';
  }
  const suitsName = (n) => T('nsp_suits' + n);

  // ---------- HUD ----------
  function renderHud() {
    $('score').textContent = fmt(S.score);
    $('hud-coins').textContent = fmt(save.coins);
    $('moves').textContent = T('nsp_moves', { n: S.moves });
    $('timer').textContent = '⏱ ' + fmtTime(S.time);
    const L = S.level;
    if (S.mode === 'level') {
      $('lvl-name').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('goal').innerHTML = `<span class="chip ok">★ ${T('nsp_goal_win')}</span>` + L.goals.map((g) => `<span class="chip ${goalMet(g) ? 'ok' : 'no'}">★ ${goalText(g)}</span>`).join('');
    } else {
      $('lvl-name').textContent = S.mode === 'daily' ? '📅 ' + T('nsp_daily_t') : '🕷️ ' + T('nsp_classic');
      $('goal').innerHTML = S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? `<span class="chip">${T('nsp_daily_best', { n: save.daily.best })}</span>` : '';
    }
    $('best').textContent = `${suitsName(S.suits)} · ${T('nsp_runs', { n: done.length })}`;
    $('b-undo').disabled = !history.length;
    const deals = Math.ceil(stock.length / 10);
    $('b-deal').disabled = !deals;
    $('deal-n').textContent = deals;
  }
  function showHint(text) {
    const h = $('hint');
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text;
    h.classList.remove('hidden');
  }
  const _v = new THREE.Vector3();
  function popAt(text, pos) {
    _v.copy(pos).project(camera);
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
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

  // ---------- layout: frame the cards with the camera ----------
  let portrait = false;
  const camTarget = new THREE.Vector3();
  let camDist = 20;
  const TILT = THREE.MathUtils.degToRad(68);
  let viewZ = MAX_Z;
  function fitColumns() {
    let z = 0;
    for (const col of tab) if (col.length) z = Math.max(z, TAB_Z + tabOffsets(col)[col.length - 1] + CH / 2);
    const want = Math.max(2.6, Math.min(MAX_Z, z + 1));
    const next = want > viewZ || want < viewZ - 1.8 ? want : viewZ;
    if (Math.abs(next - viewZ) < 0.01) return;
    viewZ = next;
    layout();
  }
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    portrait = aspect < 1;
    const minX = colX(0) - 0.6, maxX = colX(9) + 0.6, minZ = TOP_Z - CH / 2 - 0.2, maxZ = viewZ + 0.1;
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = (maxZ - minZ) * Math.sin(TILT);
    const vPad = portrait ? 1.3 : 1.32; // room for the HUD at the top and the buttons at the bottom
    camDist = Math.max(depth / 2 / halfV * vPad, (maxX - minX) / 2 / (halfV * aspect) * (portrait ? 1.02 : 1.1));
    camTarget.set(0, 0, (minZ + maxZ) / 2 + (portrait ? 0.15 : 0.1));
    camera.updateProjectionMatrix();
    glowA.position.set(-9, 6, -7);
    glowB.position.set(9, 6, 7);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
  }
  const camBase = new THREE.Vector3();
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.08) * 0.35 + 0.15 : 0;
    const tilt = menu ? TILT - 0.32 : TILT;
    const d = menu ? Math.max(camDist * 1.25, 26) : camDist;
    const tz = menu ? 1.5 : camTarget.z;
    camBase.set(Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, tz + Math.cos(yaw) * Math.cos(tilt) * d);
    camera.position.lerp(camBase, menu ? 1 : 1 - Math.exp(-dt * 5));
    camera.lookAt(menu ? 0 : camTarget.x, 0, tz);
  }

  // ---------- menu ----------
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    setRoom(CHAPTERS[nextLevel().ch - 1].room); // the room of your next deal
    // on the table behind the menu: eight finished runs fanned out in a ring, and the spider hanging over them
    newDeal(CLASSIC(4, seeded(hash(dayStr()))), 4);
    stock = []; tab = tab.map(() => []); done = [];
    const ring = [];
    for (let s = 0; s < 8; s++) ring.push(Array.from({ length: 13 }, (_, r) => s * 13 + 12 - r));
    for (const cd of cards) cd.anim = null;
    ring.forEach((run, s) => {
      const a = -Math.PI * 0.82 + (s / 7) * Math.PI * 0.64 - Math.PI / 2 + Math.PI;
      run.forEach((c, k) => {
        const cd = cards[c];
        const ang = a + (k - 6) * 0.07, rad = 6.2 + (s % 2) * 0.4;
        cd.pos.set(Math.cos(ang) * rad, CARD_Y + (s * 13 + k) * STEP_Y * 0.4, Math.sin(ang) * rad * 0.75 + 1);
        cd.rz = 0;
        cd.group.position.copy(cd.pos);
        cd.group.rotation.set(0, -ang + Math.PI / 2, 0);
      });
    });
    sp.menuX = 0.6; sp.menuZ = 1.6;
    $('hud').classList.add('hidden');
    $('tools').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('stuck').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
  }

  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nsp_level_short', { n: li.level });
    $('m-xp').textContent = T('nsp_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpring').style.setProperty('--p', (li.xp / li.need * 100).toFixed(1));
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nsp_tagline');
    const L = nextLevel();
    $('tag-tour-t').textContent = T('nsp_play');
    $('tag-tour-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('nsp_deal_n', { id: L.id })}`;
    $('tag-classic-t').textContent = T('nsp_classic');
    $('tag-classic-s').textContent = save.best[save.settings.suits] ? T('nsp_best', { n: fmt(save.best[save.settings.suits]) }) : T('nsp_classic_s');
    for (const n of [1, 2, 4]) { const b = $('suit-' + n); b.textContent = n === 1 ? '♠' : n === 2 ? '♠♥' : '♣♦♥♠'; b.title = suitsName(n); b.classList.toggle('on', save.settings.suits === n); }
    $('tag-daily-t').textContent = T('nsp_daily');
    $('tag-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nsp_daily_best', { n: save.daily.best }) : T('nsp_daily_s');
    setDot($('tag-daily'), save.daily.date !== dayStr() || !save.daily.done);
    const g = giftInfo();
    const nodes = [['node-rooms', 'nsp_nav_tour'], ['node-quests', 'nsp_nav_quests'], ['node-shop', 'nsp_nav_shop'], ['node-awards', 'nsp_nav_awards'],
      ['node-board', 'nsp_nav_board'], ['node-gift', 'nsp_gift_t'], ['node-settings', 'nsp_nav_settings']];
    for (const [id, key] of nodes) $(id).querySelector('b').textContent = T(key);
    const done2 = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('node-quests').querySelector('small').textContent = T('nsp_quests_s', { done: done2, all: 3 });
    $('node-gift').querySelector('small').textContent = g.ready ? '+' + g.coins : '✓';
    setDot($('node-quests'), unclaimed() > 0);
    setDot($('node-gift'), g.ready);
    $('credits').textContent = T('nsp_credits');
    $('p-title').textContent = T('nsp_pause');
    $('p-resume').textContent = T('nsp_resume');
    $('p-restart').textContent = T('nsp_restart');
    $('p-giveup').textContent = T('nsp_give_up');
    $('p-quit').textContent = T('nsp_quit');
    for (const [id, key] of [['home-btn', 'nsp_home'], ['hub-btn', 'nsp_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nsp_menu');
    $('b-undo').title = T('nsp_undo');
    $('b-hint').title = T('nsp_hint');
    $('b-deal').title = T('nsp_deal');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('tag-tour').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('tag-classic').onclick = (e) => { if (e.target.closest('.suits')) return; sfx.init(); sfx.click(); startClassic(); };
  for (const n of [1, 2, 4]) $('suit-' + n).onclick = (e) => { e.stopPropagation(); sfx.init(); sfx.click(); save.settings.suits = n; saveGame(); renderMenu(); };
  $('tag-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('node-gift').onclick = () => { sfx.init(); if (giftInfo().ready) claimGift(); else { sfx.bad(); toast(T('nsp_gift_claimed')); } };
  $('node-quests').onclick = () => openPanel('quests');
  $('node-rooms').onclick = () => openPanel('levels');
  $('node-shop').onclick = () => openPanel('shop');
  $('node-awards').onclick = () => openPanel('awards');
  $('node-board').onclick = () => openBoard(false);
  $('node-settings').onclick = () => openPanel('settings');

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
      const ch = panelState.ch, C = CHAPTERS[ch - 1];
      let h = `<h2>🏰 ${T('nsp_tour_title')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${suitsName(C.suits)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nsp_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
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
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, questGoal(q)))}/${fmt(questGoal(q))} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / questGoal(q) * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nsp_claimed') : T('nsp_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📜 ${T('nsp_quests_title')}</h2><h3>${T('nsp_daily_q')} <small style="opacity:.6;font-size:12px">${T('nsp_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nsp_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nsp_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab2 = panelState.tab || 'backs';
      let h = `<h2>🛍️ ${T('nsp_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['backs', 'tables', 'spiders']) h += `<button data-tab="${t}" class="${t === tab2 ? 'on' : ''}">${T('nsp_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nsp_in_use') : owned ? T('nsp_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab2 === 'backs') for (const b of BACKS) h += item('back', b, T('nsp_back_' + b.id), `<div class="sw back" style="--c:${b.col}"></div>`);
      if (tab2 === 'tables') for (const f of TABLES) h += item('table', f, T('nsp_table_' + f.id), `<div class="sw wood" style="--c:${f.col}"></div>`);
      if (tab2 === 'spiders') for (const s of SPIDERS) h += item('spider', s, T('nsp_spider_' + s.id), `<div class="sw spider" style="--c:${s.col};--g:${s.glow === '#000000' ? 'transparent' : s.glow}">🕷</div>`);
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'back' ? BACKS : type === 'table' ? TABLES : SPIDERS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nsp_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nsp_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          applyBack();
          applyTable();
          applySpider();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nsp_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      const st = save.stats;
      h += `<div class="statgrid"><div><b>${fmt(st.wins)}</b><small>${T('nsp_stat_wins')}</small></div><div><b>${st.games ? Math.round(st.wins / st.games * 100) : 0}%</b><small>${T('nsp_stat_rate')}</small></div>
        <div><b>${st.fastest ? fmtTime(st.fastest) : '–'}</b><small>${T('nsp_stat_fastest')}</small></div><div><b>${fmt(st.runs)}</b><small>${T('nsp_stat_runs')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nsp_on'), b = T('nsp_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nsp_settings_title')}</h2>${row('sound', T('nsp_sound'), st.sound)}${row('music', T('nsp_music'), st.music)}
        ${row('quality', T('nsp_quality'), st.quality === 'high', T('nsp_high'), T('nsp_low'))}
        <p class="credits-full">${T('nsp_credits_full')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nsp_reset')}</button></div>`;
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
        if (!confirm(T('nsp_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyBack();
        applyTable();
        applySpider();
        closePanel();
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
    if (S.moves > 0 && !confirm(T('nsp_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else startClassic(S.seed); };
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; finish({ win: false }); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
    }
    if (S.state !== 'play') return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); }
    else if (e.code === 'KeyU') undo();
    else if (e.code === 'KeyH') hint();
    else if (e.code === 'Space' || e.code === 'KeyD') { e.preventDefault(); dealRow(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  let hudTick = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    updateTweens(dt);
    updateCards(dt);
    updateParticles(dt);
    updateSpider(dt, t);
    if (slotGlowT > 0) { slotGlowT -= dt; slotGlow.material.opacity = Math.max(0, Math.min(0.8, slotGlowT * 2)) * (0.65 + Math.sin(t * 8) * 0.25); }
    for (const c of candleLights) if (!c.g || c.g.visible) c.L.intensity = c.base * (0.82 + Math.sin(t * 9 + c.ph) * 0.08 + Math.sin(t * 23 + c.ph * 2) * 0.06);
    webMat.opacity = 0.3 + Math.sin(t * 1.3) * 0.08;
    if (S.state === 'play' && S.started) {
      S.time += dt;
      hudTick += dt;
      if (hudTick > 0.5) { hudTick = 0; $('timer').textContent = '⏱ ' + fmtTime(S.time); if (S.mode === 'level') renderHud(); }
    }
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();

  if (DEBUG) {
    window.NSP_DEBUG = {
      S, save, LEVELS, CHAPTERS, startLevel, startClassic, startDaily, showMenu, openPanel, setRoom, saveGame, finish, hint, undo, dealRow,
      get stock() { return stock; }, get done() { return done; }, get tab() { return tab; }, cam: camera,
      locate, doMove, findMoves, newDeal, layoutCards, winGame, checkStuck, spiderGo, pickAt: (x, y) => pick({ clientX: x, clientY: y }),
      // only `left` runs still to build: the rest finished, and these laid out king to two in the columns with their aces waiting
      nearlyWon(left = 1) {
        stock = []; done = []; tab = tab.map(() => []);
        for (let s = 0; s < 8 - left; s++) done.push(Array.from({ length: 13 }, (_, r) => s * 13 + 12 - r));
        for (let s = 8 - left; s < 8; s++) {
          for (let r = 12; r >= 1; r--) tab[(s * 2) % 10].push({ c: s * 13 + r, up: true });
          tab[(s * 2 + 1) % 10].push({ c: s * 13, up: true });
        }
        layoutCards();
        renderHud();
      },
      cardScreen(c) { const v = cards[c].group.position.clone().project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      colX, TAB_Z, TOP_Z,
    };
  }
})();
