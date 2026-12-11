// Neon Solitaire: Klondike on a felt table in a lounge. Draw 1 or Draw 3, undo, hints, a 90-deal World Tour, Classic and a Daily Deal.
// 3D models: Kenney Furniture Kit and Platformer Kit, card faces from Kenney's Playing Cards Pack, a Poly Haven HDRI (all CC0),
// packed into models/ by scripts/pack_models.py. Every deal comes from deal-list.js: deals proven winnable by scripts/solitaire_deals.js.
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
  const EN = window.NSOL_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nsol_loading');

  // ---------- constants ----------
  const { deal: dealCards, seeded, suit, rank, red } = window.NSOL_DEAL;
  const { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC } = window.NSOL_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const SUITS = ['♣', '♦', '♥', '♠'];

  // the shop: card backs and felt colours
  const BACKS = [
    { id: 'ice', col: '#8fd8ff', price: 0 }, { id: 'neon', col: '#6ff0ff', price: 300 }, { id: 'rose', col: '#ff8fd8', price: 500 },
    { id: 'lime', col: '#9dff8a', price: 800 }, { id: 'gold', col: '#ffd35a', price: 1200 }, { id: 'violet', col: '#b48cff', price: 1800 },
    { id: 'ember', col: '#ff7a5a', price: 2500 },
  ];
  const FELTS = [
    { id: 'green', col: '#1d7a4a', price: 0 }, { id: 'blue', col: '#1f4fa0', price: 250 }, { id: 'red', col: '#9a2436', price: 400 },
    { id: 'purple', col: '#5a2a96', price: 600 }, { id: 'black', col: '#1c1c26', price: 800 }, { id: 'teal', col: '#127a7a', price: 1000 },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonSolitaireSave';
  const STAT_KEYS = ['wins', 'games', 'found', 'flips', 'levels', 'starsEarned', 'daily', 'bought', 'noUndoWins', 'draw3Wins', 'streak', 'bestStreak', 'fastest', 'classicWins'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, back: 'ice', felt: 'green',
      owned: { back: ['ice'], felt: ['green'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', draw: 1, auto: true },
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
  // quests: most count a stat; 'fast' and 'noundo' are met by one win that qualifies
  const QUEST_POOL = [
    { id: 'wins', stat: 'wins', n: [1, 2, 4], key: 'nsol_q_wins' },
    { id: 'found', stat: 'found', n: [30, 80, 160], key: 'nsol_q_found' },
    { id: 'flips', stat: 'flips', n: [15, 40, 80], key: 'nsol_q_flips' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nsol_q_stars' },
    { id: 'fast', stat: 'fast', n: [8, 6, 5], key: 'nsol_q_fast', once: true },
    { id: 'noundo', stat: 'noundo', n: [1, 1, 2], key: 'nsol_q_noundo' },
    { id: 'draw3', stat: 'draw3', n: [1, 1, 2], key: 'nsol_q_draw3' },
    { id: 'games', stat: 'games', n: [2, 4, 7], key: 'nsol_q_games' },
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
    for (const e of done) toast('✅ ' + T('nsol_quest_done', { t: questText(e.q) }));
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
    ['fast5', (s) => s.fastest > 0 && s.fastest <= 300, 150], ['fast3', (s) => s.fastest > 0 && s.fastest <= 180, 400],
    ['noundo', (s) => s.noUndoWins >= 1, 100], ['draw3', (s) => s.draw3Wins >= 1, 150], ['streak3', (s) => s.bestStreak >= 3, 200],
    ['found1000', (s) => s.found >= 1000, 250],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars100', () => totalStars() >= 100, 200], ['stars270', () => totalStars() >= LEVELS.length * 3, 1000],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nsol_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nsol_ach_chapter_d') : T('nsol_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nsol_ach_done', { t: achName(a), c: a[2] }));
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
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  scene.add(sun);
  const accentA = new THREE.PointLight('#ff4fd8', 30, 30, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 30, 30, 1.6);
  scene.add(accentA, accentB);
  const lampLight = new THREE.PointLight('#ffd9a0', 24, 26, 1.6);
  scene.add(lampLight);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  if (location.protocol !== 'file:') {
    new RGBELoader().load('models/room.hdr', (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    }, undefined, () => { /* keep the generated room */ });
  }

  // ---------- 3D models and the card texture ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NSOL_KIT) return resolve(window.NSOL_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NSOL_KIT ? resolve(window.NSOL_KIT) : reject(new Error('kit-data')));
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
    const files = ['room', 'pickups'];
    const [loaded, tex] = await Promise.all([Promise.all(files.map(loadGlb)), loadCardTexture()]);
    files.forEach((f, i) => {
      kit[f] = {};
      for (const c of loaded[i].scene.children) kit[f][c.name.replace(/_\d+$/, '')] = c;
    });
    cardTex = tex;
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  cardTex.colorSpace = THREE.SRGBColorSpace;
  cardTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  cardTex.magFilter = THREE.NearestFilter; // the pixel art stays crisp up close

  const ENV_I = 0.45;
  for (const f of ['room', 'pickups']) for (const c of Object.values(kit[f])) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });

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

  // ---------- the table layout (world units: a card is 1 wide) ----------
  const CW = 1, CH = 60 / 42;
  const GAP = 1.2;
  const colX = (i) => (i - 3) * GAP;
  const TOP_Z = -4.0;
  const TAB_Z = TOP_Z + CH + 0.34;
  const MAX_Z = 5.35; // the lowest card's bottom edge
  const CARD_Y = 0.03, STEP_Y = 0.007;
  const FAN_DOWN = 0.2, FAN_UP = 0.38;

  // ---------- the room: a card table with a felt, and furniture per city ----------
  const world = new THREE.Group();
  scene.add(world);
  const roomGroup = new THREE.Group();
  world.add(roomGroup);
  const cityProps = {};
  let feltMats = [];
  let TABLE = { w: 24, d: 16, h: 8 };
  function buildRoom() {
    const tableSrc = kit.room.table;
    const tb = new THREE.Box3().setFromObject(tableSrc);
    const tw = tb.max.x - tb.min.x, td = tb.max.z - tb.min.z, th = tb.max.y - tb.min.y;
    const S = 15 / td; // the table is 15 units deep: the cards fit with room to spare
    const table = modelCopy(tableSrc, Math.max(tw, td) * S);
    table.position.y = -th * S;
    table.position.z = 0.3;
    table.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.userData = { table: true }; } });
    roomGroup.add(table);
    TABLE = { w: tw * S, d: td * S, h: th * S, S };
    const floorY = -th * S;
    // the felt: the Furniture Kit's rectangle rug, stretched to the play area and coloured from the shop
    const rugSrc = kit.room.rugRectangle, rb = new THREE.Box3().setFromObject(rugSrc);
    const felt = modelCopy(rugSrc, 1, { shadow: false, cloneMat: true });
    const rw = rb.max.x - rb.min.x, rd = rb.max.z - rb.min.z, big = Math.max(rw, rd);
    felt.scale.set(9.2 / (rw / big), 1, 11.4 / (rd / big));
    felt.position.set(0, 0.004 - felt.userData.height, 0.35); // its top just under the cards
    felt.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; feltMats.push(o.material); } });
    world.add(felt);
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
    const rug = modelCopy(kit.room.rugRound, TABLE.w * 1.6, { shadow: false });
    rug.position.y = floorY;
    roomGroup.add(rug);
    const place = (name, x, z, rotY = 0, scale = 1, group = roomGroup, y = floorY) => {
      const src = kit.room[name];
      if (!src) return null;
      const b = new THREE.Box3().setFromObject(src);
      const o = modelCopy(src, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * S * scale);
      o.position.set(x, y, z);
      o.rotation.y = rotY;
      group.add(o);
      return o;
    };
    const hw = TABLE.w / 2, hd = TABLE.d / 2;
    // on the table, beside the cards
    const lamp = place('lampRoundTable', -hw + 2.4, -hd + 2.6, 0.4, 1, roomGroup, 0);
    lampLight.position.set(-hw + 2.4, (lamp ? lamp.userData.height : 5) - 0.6, -hd + 2.6);
    place('books', hw - 2.6, -hd + 2.2, -0.3, 1.0, roomGroup, 0);
    // each city has its own furniture around the table
    const sets = {
      lounge: [['loungeSofa', 0, hd + 16, Math.PI], ['lampRoundFloor', hw + 7, hd + 4, 0], ['pottedPlant', -hw - 7, -hd - 5, 0], ['bookcaseOpen', hw + 8, -hd - 7, -0.5]],
      paris: [['loungeDesignSofa', 0, hd + 15, Math.PI], ['coatRackStanding', -hw - 6, -hd - 3, 0.3], ['plantSmall2', hw + 6, -hd - 4, 0, 1.6], ['radio', hw + 5, hd + 3, -0.6, 1.4], ['lampSquareFloor', -hw - 7, hd + 5, 0]],
      tokyo: [['loungeChairRelax', -hw - 6, hd + 6, 2.4], ['loungeChairRelax', hw + 6, hd + 6, -2.4], ['plantSmall3', -hw - 5, -hd - 4, 0, 1.8], ['televisionVintage', hw + 7, -hd - 6, -0.6, 1.2], ['sideTable', 0, hd + 14, 0]],
      newyork: [['loungeSofa', 0, hd + 16, Math.PI], ['bookcaseOpen', -hw - 8, -hd - 7, 0.5], ['bookcaseOpen', hw + 8, -hd - 7, -0.5], ['lampRoundFloor', hw + 7, hd + 4, 0], ['speaker', -hw - 6, hd + 4, 0.8, 1.3]],
      rio: [['kitchenBar', 0, -hd - 12, 0], ['stoolBar', -4, -hd - 8, 0], ['stoolBar', 4, -hd - 8, 0], ['pottedPlant', -hw - 7, hd + 4, 0], ['pottedPlant', hw + 7, hd + 4, 0]],
      cairo: [['loungeDesignSofa', 0, hd + 15, Math.PI], ['lampSquareFloor', -hw - 6, -hd - 4, 0], ['lampSquareFloor', hw + 6, -hd - 4, 0], ['tableCoffee', 0, hd + 9, 0], ['plantSmall1', hw + 6, hd + 5, 0, 1.6]],
      sydney: [['loungeChair', -hw - 6, hd + 6, 2.4], ['loungeChair', hw + 6, hd + 6, -2.4], ['kitchenCoffeeMachine', hw + 6, -hd - 4, -0.4, 1.6], ['pottedPlant', -hw - 7, -hd - 6, 0], ['bear', 0, hd + 12, Math.PI, 1.5]],
    };
    for (const [city, list] of Object.entries(sets)) {
      const g = new THREE.Group();
      for (const [name, x, z, r, sc] of list) place(name, x, z, r, sc || 1, g);
      g.visible = false;
      roomGroup.add(g);
      cityProps[city] = g;
    }
  }
  buildRoom();
  function applyFelt() {
    const f = FELTS.find((x) => x.id === save.felt) || FELTS[0];
    for (const m of feltMats) { m.color.set(f.col); m.roughness = 0.95; m.map = null; m.needsUpdate = true; }
  }
  applyFelt();

  // ---------- looks per city ----------
  const LOOKS = {
    lounge: { bg: '#24183f', table: '#c9a4ff', hemiSky: '#e6e0ff', hemiGround: '#4a3a5a', hemi: 0.5, sun: '#fff1dc', sunI: 1.7, a: '#ff6ad5', b: '#43e8ff', acc: 16, lamp: 14, exp: 0.9, room: 0.8 },
    paris: { bg: '#3a2030', table: '#ffffff', hemiSky: '#ffe0c0', hemiGround: '#4a2a30', hemi: 0.45, sun: '#ffd2a0', sunI: 1.6, a: '#ff9a5a', b: '#ff5f9e', acc: 18, lamp: 22, exp: 0.9, room: 0.8 },
    tokyo: { bg: '#140a2c', table: '#b05a9a', hemiSky: '#c08cff', hemiGround: '#200a30', hemi: 0.35, sun: '#f0d0ff', sunI: 1.2, a: '#ff2fd0', b: '#00f0ff', acc: 42, lamp: 12, exp: 0.92, room: 0.42 },
    newyork: { bg: '#0d1430', table: '#7a86b8', hemiSky: '#9ab0ff', hemiGround: '#1a1838', hemi: 0.4, sun: '#c8d4ff', sunI: 1.3, a: '#4f6dff', b: '#ffcf40', acc: 26, lamp: 26, exp: 0.92, room: 0.5 },
    rio: { bg: '#3a1a28', table: '#62d2f0', hemiSky: '#ffd0a0', hemiGround: '#3a2a20', hemi: 0.5, sun: '#ffb070', sunI: 1.7, a: '#ff7a3d', b: '#22e6c0', acc: 22, lamp: 14, exp: 0.9, room: 0.75 },
    cairo: { bg: '#1c1430', table: '#ffcf7a', hemiSky: '#ffe6a8', hemiGround: '#30200a', hemi: 0.4, sun: '#ffd890', sunI: 1.4, a: '#ffc23a', b: '#1fd6c6', acc: 30, lamp: 22, exp: 0.9, room: 0.5 },
    sydney: { bg: '#100c34', table: '#6f9cff', hemiSky: '#b0a8ff', hemiGround: '#1a1040', hemi: 0.4, sun: '#d8d0ff', sunI: 1.3, a: '#8a5cff', b: '#22a6ff', acc: 34, lamp: 18, exp: 0.92, room: 0.45 },
  };
  const tableTint = new THREE.Color();
  let look = LOOKS.lounge, lookName = 'lounge';
  function setLook(name) {
    lookName = LOOKS[name] ? name : 'lounge';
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
    lampLight.intensity = look.lamp;
    renderer.toneMappingExposure = look.exp;
    for (const [k, g] of Object.entries(cityProps)) g.visible = k === lookName;
    roomGroup.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
        m.color.copy(m.userData.baseColor).multiplyScalar(look.room);
        if (m.userData.table) m.color.multiply(tableTint.set(look.table));
        m.envMapIntensity = ENV_I * look.room;
      }
    });
  }

  // ---------- a small scene on the table per city: [model, x, z, size, turn] ----------
  // the sides show on wide screens, the strip behind the cards (z about -6.4) on phones too
  const TABLE_SCENES = {
    lounge: [['tree-small', -8.6, -1, 1.5], ['flowers', -7, 1.6, 0.9], ['chest', 8.4, 0.6, 1.7, -0.6], ['jewel', 7, 2.4, 0.7], ['flag', 0, -6.5, 0.8]],
    paris: [['building-type-a', -8.4, -1.6, 2.4, 0.5], ['building-type-c', -9, 1.6, 2.3, 0.9], ['detail-parasol-a', -6.9, 3.2, 1.5], ['flowers', -7.3, 0.4, 0.9], ['flowers-tall', -8.6, 4.4, 0.9],
      ['building-type-n', 8.6, 0.4, 2.5, -0.6], ['detail-parasol-b', 7, 2.6, 1.5], ['tree-small', 8.7, 3.4, 1.4], ['flowers', 6.9, -1.4, 0.8],
      ['detail-parasol-a', -2.4, -6.5, 1.2], ['flowers', -0.8, -6.5, 0.8], ['flowers-tall', 0.8, -6.5, 0.8], ['detail-parasol-b', 2.4, -6.5, 1.2]],
    tokyo: [['building-skyscraper-a', -8.6, -1.2, 1.8, 0.3], ['building-skyscraper-c', -7.4, 1.4, 1.6, 0.2], ['building-c', -9.2, 3.2, 2, 0.6], ['tree-pine', -7, 3.8, 1.1],
      ['building-skyscraper-b', 8.6, 0.6, 1.8, -0.3], ['building-skyscraper-e', 7.3, -1.6, 1.5, -0.2], ['tree-pine', 7, 2.4, 1.1], ['tree-pine', 8.4, 3.6, 1.3], ['stones', 7, 4.2, 0.9],
      ['tree-pine', -2.6, -6.5, 1], ['stones', 0, -6.5, 0.9], ['tree-pine', 2.6, -6.5, 1]],
    newyork: [['building-skyscraper-b', -8.8, -1.4, 2, 0.2], ['building-skyscraper-e', -7.2, 0.6, 1.5, 0.1], ['building-skyscraper-c', -9, 2, 1.8, 0.3], ['taxi', -7, 3.4, 1.5, 0.2], ['taxi', -8.4, 5, 1.5, 2.9],
      ['building-skyscraper-a', 8.8, 0.2, 2, -0.2], ['building-skyscraper-c', 7.2, -1.8, 1.5], ['building-c', 8.6, 2.8, 2, -0.4], ['taxi', 6.9, 1.4, 1.5, -0.2], ['taxi', 7.2, 4.4, 1.5, 3.4],
      ['taxi', -2.2, -6.5, 1.2, 1.57], ['taxi', 0, -6.5, 1.2, 1.57], ['taxi', 2.2, -6.5, 1.2, 1.57]],
    rio: [['detail-parasol-a', -7.4, -0.6, 2], ['detail-parasol-b', -8.8, 1.6, 2], ['barrel', -7, 2, 0.9], ['tree-large', -8.8, 4, 1.9], ['rocks', -7.1, 3.8, 1.2],
      ['detail-parasol-b', 7.4, 0.2, 2], ['detail-parasol-a', 8.8, 2.2, 2], ['crate', 7, 2.6, 0.9, 0.4], ['tree-large', 8.7, -1.4, 1.9], ['barrel', 7.2, 4.2, 0.9],
      ['detail-parasol-a', -2.6, -6.5, 1.3], ['barrel', -0.9, -6.5, 0.7], ['rocks', 0.8, -6.5, 0.9], ['detail-parasol-b', 2.6, -6.5, 1.3]],
    cairo: [['chest', -7.6, -0.4, 2, 0.6], ['jewel', -8.8, 1.4, 0.9], ['coin-gold', -7.2, 1.8, 0.8], ['key', -8, 3, 0.9, 0.8], ['stones', -8.6, 4.4, 1.4],
      ['rocks', 8.2, -1.6, 1.8], ['chest', 8.2, 0.8, 2, -0.6], ['coin-gold', 7, 2.4, 0.8], ['jewel', 8.4, 2.8, 0.9], ['star', 7.4, 4.2, 0.9],
      ['coin-gold', -2.4, -6.5, 0.8], ['jewel', -0.8, -6.5, 0.7], ['coin-gold', 0.8, -6.5, 0.8], ['jewel', 2.4, -6.5, 0.7]],
    sydney: [['building-type-g', -8.6, -1.2, 2.5, 0.6], ['building-skyscraper-a', -8.8, 1.8, 1.6, 0.2], ['tree-large', -7.1, 3, 1.6], ['mushrooms', -8.2, 4.6, 0.9],
      ['building-skyscraper-e', 8.8, -1, 1.6, -0.2], ['building-type-c', 8.4, 1.6, 2.4, -0.7], ['flag', 7, -0.4, 1], ['tree-large', 7.2, 3.6, 1.6], ['rocks', 8.8, 4.2, 1.3],
      ['rocks', -2.4, -6.5, 1], ['flag', 0, -6.5, 0.8], ['rocks', 2.4, -6.5, 1]],
  };
  // loaded after the game starts: the first deal doesn't wait for them
  function loadTableScenes() {
    loadGlb('props').then((g) => {
      const src = { ...kit.pickups };
      for (const c of g.scene.children) {
        c.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = ENV_I; });
        src[c.name.replace(/_\d+$/, '')] = c;
      }
      for (const [city, list] of Object.entries(TABLE_SCENES)) {
        for (const [name, x, z, size, turn] of list) {
          if (!src[name]) { console.warn('no model', name); continue; }
          const side = z > -6;
          const o = modelCopy(src[name], side ? size * 0.85 : size);
          o.position.set(side ? x - Math.sign(x) * 1.5 : x, 0, side ? z - 0.8 : -6.2);
          o.rotation.y = turn || 0;
          cityProps[city].add(o);
        }
      }
      setLook(lookName);
    }).catch((e) => console.warn('table scenes', e));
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
    if (down) g.rotateY(Math.PI); // a face-down card is turned over sideways: its back reads the right way round
    return g;
  }
  const faceMat = new THREE.MeshStandardMaterial({ map: cardTex, alphaTest: 0.5, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 });
  const backMat = new THREE.MeshStandardMaterial({ map: cardTex, alphaTest: 0.5, roughness: 0.4, metalness: 0.1, envMapIntensity: 0.5, emissive: '#000000' });
  const slotMat = new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, opacity: 0.22, depthWrite: false });
  const backGeo = cardPlane(0, 4, true);
  function applyBack() {
    const b = BACKS.find((x) => x.id === save.back) || BACKS[0];
    backMat.color.set(b.col);
    backMat.emissive.set(b.col).multiplyScalar(0.08);
  }
  applyBack();
  // a soft glow under a card: shows hints and the card you hold
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 168;
    const g = c.getContext('2d');
    g.filter = 'blur(10px)';
    g.fillStyle = '#fff';
    g.beginPath(); g.roundRect(20, 20, 88, 128, 12); g.fill();
    return new THREE.CanvasTexture(c);
  })();
  const glowGeo = new THREE.PlaneGeometry(CW * 1.45, CH * 1.32).rotateX(-Math.PI / 2);

  const cards = []; // cards[c] = { c, group, face, back, glow, up, pos, rz, anim }
  const pickables = [];
  for (let c = 0; c < 52; c++) {
    const group = new THREE.Group();
    const face = new THREE.Mesh(cardPlane(rank(c), suit(c), false), faceMat);
    face.position.y = 0.0015;
    const back = new THREE.Mesh(backGeo, backMat);
    back.position.y = -0.0015;
    face.castShadow = back.castShadow = true;
    face.receiveShadow = back.receiveShadow = true;
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#22e6ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = -0.004;
    glow.renderOrder = -1;
    group.add(face, back, glow);
    face.userData.card = back.userData.card = c;
    pickables.push(face, back);
    world.add(group);
    cards.push({ c, group, face, back, glow, up: false, pos: new THREE.Vector3(), rz: Math.PI, anim: null, glowT: 0 });
  }

  // empty slots: stock, 4 foundations (with their suit), 7 tableau columns
  function makeLabel(text, color = '#ffffff', size = 96) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.font = `900 ${size}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.45, depthWrite: false }));
    return m;
  }
  const slots = { stock: null, found: [], tab: [] };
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
  slots.stock = makeSlot(colX(0), TOP_Z, { t: '↻', c: '#9ff3ff' }, 'stock', 0);
  for (let s = 0; s < 4; s++) slots.found.push(makeSlot(colX(3 + s), TOP_Z, { t: SUITS[s], c: s === 1 || s === 2 ? '#ff8fae' : '#d8e4ff' }, 'found', s));
  for (let i = 0; i < 7; i++) slots.tab.push(makeSlot(colX(i), TAB_Z, i === 0 ? null : null, 'tab', i));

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
    // a soft card-noise: a short filtered noise burst
    function swish(vol = 0.12, dur = 0.07, freq = 2400) {
      if (!ctx) return;
      const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start();
    }
    // a slow lounge loop: jazzy seventh chords
    const prog = [[62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71], [57, 60, 64, 67]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8;
        const t = nextT - ctx.currentTime;
        if (s === 0 || s === 5) for (const m of ch) tone(mtof(m - 12), 1.4, 'triangle', 0.028, t, null, musicBus);
        if (s % 2 === 1) tone(mtof(ch[(s + bar) % 4] + 12), 0.35, 'sine', 0.04, t, null, musicBus);
        if (s === 0 || s === 4) tone(mtof(ch[0] - 24), 0.6, 'sine', 0.08, t, null, musicBus);
        if (s === 2 || s === 6) swish(0.02, 0.05, 6000);
        step++;
        nextT += 0.3;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.28 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { swish(0.1, 0.05, 3200); },
      place() { swish(0.16, 0.08, 1800); tone(220, 0.05, 'triangle', 0.05); },
      flip() { swish(0.14, 0.09, 2600); },
      draw() { swish(0.12, 0.06, 2200); },
      found(r) { tone(mtof(72 + [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21][r]), 0.22, 'triangle', 0.14); tone(mtof(84 + r), 0.18, 'sine', 0.05, 0.03); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      deal() { swish(0.06, 0.04, 2800); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.32, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      hint() { tone(1318, 0.12, 'sine', 0.1); tone(1760, 0.16, 'sine', 0.08, 0.08); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | classic | daily
    level: null, draw: 1, seed: 0, score: 0, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false, autoRunning: false, camSnap: false,
  };
  let stock = [], waste = [], found = [[], [], [], []], tab = [[], [], [], [], [], [], []]; // tab[i] = [{ c, up }]
  let history = [];

  // ---------- where each card goes ----------
  function tabOffsets(col) {
    // fan the column, squeezed when it would run off the table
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
    // returns { pos, up, order }
    let i = stock.indexOf(c);
    if (i >= 0) return { pos: new THREE.Vector3(colX(0), CARD_Y + i * STEP_Y * 0.6, TOP_Z), up: false };
    i = waste.indexOf(c);
    if (i >= 0) {
      const fanStart = S.draw === 3 ? Math.max(0, waste.length - 3) : waste.length;
      const dx = i >= fanStart ? (i - fanStart) * 0.3 : 0;
      return { pos: new THREE.Vector3(colX(1) + dx, CARD_Y + i * STEP_Y * 0.6, TOP_Z), up: true };
    }
    for (let s = 0; s < 4; s++) {
      i = found[s].indexOf(c);
      if (i >= 0) return { pos: new THREE.Vector3(colX(3 + s), CARD_Y + i * STEP_Y * 0.6, TOP_Z), up: true };
    }
    for (let t = 0; t < 7; t++) {
      i = tab[t].findIndex((x) => x.c === c);
      if (i >= 0) {
        const offs = tabOffsets(tab[t]);
        return { pos: new THREE.Vector3(colX(t), CARD_Y + i * STEP_Y, TAB_Z + offs[i]), up: tab[t][i].up };
      }
    }
    return null;
  }
  // move every card to where it belongs (animated; delays let a deal or a stock draw ripple)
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
  function glowCard(c, color = '#22e6ff', t = 1.6) {
    const cd = cards[c];
    cd.glow.material.color.set(color);
    cd.glowT = t;
  }
  const slotGlow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#22e6ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(slotGlow);
  let slotGlowT = 0;
  function glowSlot(pos, color = '#22e6ff') { slotGlow.position.copy(pos).setY(0.012); slotGlow.material.color.set(color); slotGlowT = 1.6; }

  // ---------- rules ----------
  const fitsTab = (c, t) => {
    const col = tab[t];
    if (!col.length) return rank(c) === 12;
    const top = col[col.length - 1];
    return top.up && rank(top.c) === rank(c) + 1 && red(top.c) !== red(c);
  };
  const fitsFound = (c) => found[suit(c)].length === rank(c);
  const won = () => found.every((f) => f.length === 13);

  function snapshot() {
    return { stock: stock.slice(), waste: waste.slice(), found: found.map((f) => f.slice()), tab: tab.map((col) => col.map((x) => ({ c: x.c, up: x.up }))), score: S.score };
  }
  function pushHistory() { history.push(snapshot()); if (history.length > 400) history.shift(); }

  // where a card sits: { pile: 'stock'|'waste'|'found'|'tab', i, idx }
  function locate(c) {
    let i = stock.indexOf(c); if (i >= 0) return { pile: 'stock', i: 0, idx: i };
    i = waste.indexOf(c); if (i >= 0) return { pile: 'waste', i: 0, idx: i };
    for (let s = 0; s < 4; s++) { i = found[s].indexOf(c); if (i >= 0) return { pile: 'found', i: s, idx: i }; }
    for (let t = 0; t < 7; t++) { i = tab[t].findIndex((x) => x.c === c); if (i >= 0) return { pile: 'tab', i: t, idx: i }; }
    return null;
  }
  // the cards that move with c (the run below it in a column, or just c)
  function runFrom(loc) {
    if (loc.pile === 'tab') return tab[loc.i].slice(loc.idx).map((x) => x.c);
    if (loc.pile === 'waste') return [waste[waste.length - 1]];
    if (loc.pile === 'found') return [found[loc.i][found[loc.i].length - 1]];
    return [];
  }
  function canPick(loc) {
    if (!loc) return false;
    if (loc.pile === 'tab') return tab[loc.i][loc.idx].up;
    if (loc.pile === 'waste') return loc.idx === waste.length - 1;
    if (loc.pile === 'found') return loc.idx === found[loc.i].length - 1;
    return false;
  }
  function legal(loc, to) {
    const run = runFrom(loc), c = run[0];
    if (to.pile === 'found') return run.length === 1 && suit(c) === to.i && fitsFound(c) && !(loc.pile === 'found');
    if (to.pile === 'tab') return !(loc.pile === 'tab' && loc.i === to.i) && fitsTab(c, to.i);
    return false;
  }

  // a move: take the run at loc and put it on `to`
  function doMove(loc, to, opts = {}) {
    if (!legal(loc, to)) return false;
    pushHistory();
    const run = runFrom(loc);
    if (loc.pile === 'tab') tab[loc.i].splice(loc.idx);
    else if (loc.pile === 'waste') waste.pop();
    else if (loc.pile === 'found') found[loc.i].pop();
    let gain = 0;
    if (to.pile === 'found') {
      found[to.i].push(run[0]);
      gain += 10;
      save.stats.found++;
      bump('found', 1);
      sfx.found(rank(run[0]));
      burst(new THREE.Vector3(colX(3 + to.i), 0.3, TOP_Z), suit(run[0]) === 1 || suit(run[0]) === 2 ? '#ff5f8a' : '#7fe8ff', 12, 2.6);
    } else {
      for (const c of run) tab[to.i].push({ c, up: true });
      if (loc.pile === 'waste') gain += 5;
      if (loc.pile === 'found') gain -= 15;
      sfx.place();
    }
    // turn over the card a move uncovers
    if (loc.pile === 'tab') {
      const col = tab[loc.i];
      if (col.length && !col[col.length - 1].up) {
        col[col.length - 1].up = true;
        gain += 5;
        save.stats.flips++;
        bump('flips', 1);
        setTimeout(() => sfx.flip(), 120);
      }
    }
    S.score = Math.max(0, S.score + gain);
    if (gain > 0 && !opts.quiet) popScore('+' + gain, run[0]);
    afterAction();
    return true;
  }
  function drawStock() {
    if (S.state !== 'play' || S.autoRunning) return;
    if (!stock.length && !waste.length) return;
    pushHistory();
    if (!stock.length) {
      stock = waste.reverse();
      waste = [];
      if (S.draw === 1) S.score = Math.max(0, S.score - 20);
      sfx.draw();
      layoutCards({ dur: 0.25 });
    } else {
      const n = Math.min(S.draw, stock.length);
      const drawn = [];
      for (let i = 0; i < n; i++) { const c = stock.pop(); waste.push(c); drawn.push(c); }
      sfx.draw();
      layoutCards({ dur: 0.24, delay: (c) => drawn.indexOf(c) >= 0 ? drawn.indexOf(c) * 0.06 : 0 });
    }
    afterAction(true);
  }
  function afterAction(skipLayout) {
    S.moves++;
    if (!S.started) S.started = true;
    if (!skipLayout) layoutCards();
    renderHud();
    if (won()) { winGame(); return; }
    if (S.autoRunning) return;
    updateAutoButton();
    if (save.settings.auto && canAutoFinish()) setTimeout(() => { if (S.state === 'play' && !S.autoRunning && canAutoFinish()) autoFinish(); }, 350);
    else checkStuck();
  }
  function undo() {
    if (S.state !== 'play' || S.autoRunning || !history.length) return;
    const h = history.pop();
    stock = h.stock; waste = h.waste; found = h.found; tab = h.tab; S.score = h.score;
    S.undos++;
    S.moves++;
    sfx.pick();
    layoutCards();
    renderHud();
    updateAutoButton();
    $('stuck').classList.add('hidden');
  }

  // ---------- hints, stuck detection, auto-finish ----------
  // the stock cards you could reach by drawing (with the current draw size)
  function reachableStock() {
    const out = [];
    let s = stock.slice(), w = waste.slice();
    const total = s.length + w.length;
    if (!total) return out;
    if (w.length) out.push(w[w.length - 1]);
    const seen = new Set([s.join(',') + '|' + w.join(',')]);
    for (let d = 0; d < 4 * total + 8; d++) {
      if (s.length) { const n = Math.min(S.draw, s.length); for (let i = 0; i < n; i++) w.push(s.pop()); }
      else { s = w.reverse(); w = []; }
      const key = s.join(',') + '|' + w.join(',');
      if (seen.has(key)) break;
      seen.add(key);
      if (w.length && !out.includes(w[w.length - 1])) out.push(w[w.length - 1]);
    }
    return out;
  }
  // useful moves, best first: to a foundation, moves that turn a card over or free a column for a king, the waste onto the table
  function findMoves() {
    const list = [];
    const add = (loc, to, why) => { if (legal(loc, to) && !list.some((m) => m.loc.pile === loc.pile && m.loc.i === loc.i && m.loc.idx === loc.idx && m.to.pile === to.pile && m.to.i === to.i)) list.push({ loc, to, why }); };
    for (let t = 0; t < 7; t++) {
      const col = tab[t];
      if (col.length) add({ pile: 'tab', i: t, idx: col.length - 1 }, { pile: 'found', i: suit(col[col.length - 1].c) }, 'found');
    }
    if (waste.length) add({ pile: 'waste', i: 0, idx: waste.length - 1 }, { pile: 'found', i: suit(waste[waste.length - 1]) }, 'found');
    for (let t = 0; t < 7; t++) {
      const col = tab[t];
      const first = col.findIndex((x) => x.up);
      if (first < 0) continue;
      for (let u = 0; u < 7; u++) {
        if (u === t) continue;
        const loc = { pile: 'tab', i: t, idx: first };
        if (first > 0) add(loc, { pile: 'tab', i: u }, 'flip');
        else if (rank(col[0].c) !== 12 || tab[u].length) {
          // moving a whole column: only worth it if it empties a column a king can use
          if (tab[u].length) add(loc, { pile: 'tab', i: u }, 'empty');
        }
      }
    }
    if (waste.length) for (let u = 0; u < 7; u++) add({ pile: 'waste', i: 0, idx: waste.length - 1 }, { pile: 'tab', i: u }, 'waste');
    // part of a run, to free a card for its foundation
    for (let t = 0; t < 7; t++) {
      const col = tab[t];
      for (let k = 1; k < col.length; k++) {
        if (!col[k].up || !col[k - 1].up || !fitsFound(col[k - 1].c)) continue;
        for (let u = 0; u < 7; u++) if (u !== t && tab[u].length) add({ pile: 'tab', i: t, idx: k }, { pile: 'tab', i: u }, 'free');
      }
    }
    return list;
  }
  function stockHelps() {
    // is there a card in the stock that could go somewhere?
    for (const c of reachableStock()) {
      if (fitsFound(c)) return true;
      for (let u = 0; u < 7; u++) if (fitsTab(c, u)) return true;
    }
    return false;
  }
  function hint() {
    if (S.state !== 'play' || S.autoRunning) return;
    S.hints++;
    const m = findMoves()[0];
    sfx.hint();
    if (m) {
      for (const c of runFrom(m.loc)) glowCard(c, '#ffd34d');
      if (m.to.pile === 'found') { const f = found[m.to.i]; if (f.length) glowCard(f[f.length - 1]); else glowSlot(slots.found[m.to.i].position); }
      else { const col = tab[m.to.i]; if (col.length) glowCard(col[col.length - 1].c); else glowSlot(slots.tab[m.to.i].position); }
    } else if (stock.length || waste.length) {
      if (stock.length) glowCard(stock[stock.length - 1], '#ffd34d'); else glowSlot(slots.stock.position, '#ffd34d');
      toast(T('nsol_hint_draw'));
    } else toast(T('nsol_no_moves'));
  }
  function checkStuck() {
    if (S.state !== 'play') return;
    if (findMoves().length || stockHelps()) return;
    setTimeout(() => {
      if (S.state !== 'play' || findMoves().length || stockHelps() || won()) return;
      $('st-title').textContent = T('nsol_no_moves');
      $('st-undo').textContent = '↶ ' + T('nsol_undo');
      $('st-quit').textContent = T('nsol_give_up');
      $('st-undo').style.display = history.length ? '' : 'none';
      $('stuck').classList.remove('hidden');
      sfx.bad();
    }, 700);
  }
  const canAutoFinish = () => !stock.length && !waste.length && tab.every((col) => col.every((x) => x.up)) && !won();
  function updateAutoButton() { $('b-auto').classList.toggle('hidden', !canAutoFinish() || S.autoRunning); }
  function autoFinish() {
    if (S.state !== 'play' || S.autoRunning) return;
    S.autoRunning = true;
    updateAutoButton();
    const stepOnce = () => {
      if (S.state !== 'play') { S.autoRunning = false; return; }
      // the lowest card that can go up
      let best = null;
      for (let t = 0; t < 7; t++) {
        const col = tab[t];
        if (!col.length) continue;
        const c = col[col.length - 1].c;
        if (fitsFound(c) && (!best || rank(c) < rank(best.c))) best = { c, t };
      }
      if (!best) { S.autoRunning = false; updateAutoButton(); checkStuck(); return; }
      doMove({ pile: 'tab', i: best.t, idx: tab[best.t].length - 1 }, { pile: 'found', i: suit(best.c) }, { quiet: true });
      if (S.state === 'play') setTimeout(stepOnce, 90);
      else S.autoRunning = false;
    };
    stepOnce();
  }
  $('b-auto').onclick = () => { sfx.init(); autoFinish(); };
  $('b-undo').onclick = () => { sfx.init(); undo(); };
  $('b-hint').onclick = () => { sfx.init(); hint(); };
  $('st-undo').onclick = () => { $('stuck').classList.add('hidden'); undo(); };
  $('st-quit').onclick = () => { $('stuck').classList.add('hidden'); finish({ win: false }); };

  // tap a card: send it to its foundation, or else to the best column
  function autoMove(loc) {
    const run = runFrom(loc), c = run[0];
    if (run.length === 1 && loc.pile !== 'found' && fitsFound(c)) return doMove(loc, { pile: 'found', i: suit(c) });
    // prefer columns with cards (keep empty columns free), then the leftmost
    let target = -1;
    for (let u = 0; u < 7; u++) if (legal(loc, { pile: 'tab', i: u }) && tab[u].length) { target = u; break; }
    if (target < 0) for (let u = 0; u < 7; u++) if (legal(loc, { pile: 'tab', i: u })) {
      // a king already alone at the top of a column doesn't move to another empty one
      if (loc.pile === 'tab' && loc.idx === 0) continue;
      target = u; break;
    }
    if (target >= 0) return doMove(loc, { pile: 'tab', i: target });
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
    // the card on top: highest in the stack among the hits near the front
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
    if (S.state !== 'play' || S.autoRunning || press) return;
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
    // a tap
    if (p.p && p.p.card != null) {
      const loc = locate(p.p.card);
      if (loc.pile === 'stock') drawStock();
      else if (canPick(loc)) { if (!autoMove(loc)) { sfx.bad(); shakeCards(runFrom(loc)); } }
    } else if (p.p && p.p.slot && p.p.slot.kind === 'stock') drawStock();
  };
  renderer.domElement.addEventListener('pointerup', endPress);
  renderer.domElement.addEventListener('pointercancel', (e) => { if (drag) { endDrag(e, true); } press = null; });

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
      cd.glow.material.color.set('#22e6ff');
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
    // show where it would land
    const tgt = dropTarget();
    if (tgt) { if (tgt.pile === 'tab') { const col = tab[tgt.i]; if (col.length) glowCard(col[col.length - 1].c, '#6bff9e', 0.15); else glowSlot(slots.tab[tgt.i].position, '#6bff9e'); } else { const f = found[tgt.i]; if (f.length) glowCard(f[f.length - 1], '#6bff9e', 0.15); else glowSlot(slots.found[tgt.i].position, '#6bff9e'); } }
  }
  function dropTarget() {
    const lead = cards[drag.run[0]].group.position;
    let best = null, bestD = 1.35;
    const consider = (to, pos) => {
      if (!legal(drag.loc, to)) return;
      const d = Math.hypot((lead.x - pos.x) * 1.2, lead.z - pos.z);
      if (d < bestD) { bestD = d; best = to; }
    };
    for (let u = 0; u < 7; u++) {
      const col = tab[u];
      if (!col.length) consider({ pile: 'tab', i: u }, new THREE.Vector3(colX(u), 0, TAB_Z));
      else { const top = cards[col[col.length - 1].c].pos; consider({ pile: 'tab', i: u }, new THREE.Vector3(top.x, 0, top.z + FAN_UP)); }
    }
    if (drag.run.length === 1) for (let s = 0; s < 4; s++) consider({ pile: 'found', i: s }, new THREE.Vector3(colX(3 + s), 0, TOP_Z));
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
  function newDeal(seed, draw) {
    const d = dealCards(seed);
    stock = d.stock.slice();
    waste = [];
    found = [[], [], [], []];
    tab = d.tab.map((col) => col.map((c, k) => ({ c, up: k === col.length - 1 })));
    history = [];
    S.draw = draw;
    S.seed = seed;
  }
  // the deal animation: cards fly from the stock, column by column
  function dealAnimation() {
    for (const cd of cards) {
      cd.anim = null;
      cd.pos.set(colX(0), CARD_Y, TOP_Z);
      cd.rz = Math.PI;
      cd.group.position.copy(cd.pos);
      cd.group.rotation.z = Math.PI;
    }
    const order = new Map();
    let n = 0;
    for (let row = 0; row < 7; row++) for (let t = row; t < 7; t++) order.set(tab[t][row].c, n++);
    layoutCards({ dur: 0.28, delay: (c) => (order.has(c) ? order.get(c) * 0.035 : 0) });
    for (let i = 0; i < 28; i++) setTimeout(() => sfx.deal(), i * 35);
  }
  function beginRun(mode, opt = {}) {
    S.state = 'play';
    S.mode = mode;
    S.level = opt.level || null;
    Object.assign(S, { score: 0, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false, autoRunning: false });
    let seed, draw, lookName = 'lounge';
    if (mode === 'level') { seed = S.level.seed; draw = S.level.draw; lookName = CHAPTERS[S.level.ch - 1].look; }
    else if (mode === 'daily') { seed = DAILY(dayStr()); draw = 1; lookName = 'newyork'; }
    else { const pick2 = CLASSIC(save.settings.draw, Math.random); seed = pick2; draw = save.settings.draw; lookName = 'lounge'; }
    setLook(lookName);
    newDeal(seed, draw);
    dealAnimation();
    save.stats.games++;
    bump('games', 1);
    saveGame();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('stuck').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('tools').classList.remove('hidden');
    S.camSnap = false;
    showHint(mode === 'level' && S.level.tutorial ? T('nsol_tut1') : null);
    if (mode === 'level' && S.level.tutorial) setTimeout(() => { if (S.state === 'play' && S.moves < 3) showHint(T('nsol_tut2')); }, 7000);
    renderHud();
    updateAutoButton();
    sfx.init();
  }
  const startLevel = (L) => beginRun('level', { level: L });
  const startClassic = () => beginRun('classic');
  const startDaily = () => beginRun('daily');

  // ---------- winning ----------
  function winGame() {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    updateAutoButton();
    // the cards jump off the foundations in a cascade
    const order = [];
    for (let r = 12; r >= 0; r--) for (let s = 0; s < 4; s++) order.push(s * 13 + r);
    order.forEach((c, i) => {
      const cd = cards[c];
      const ang = rand(0, Math.PI * 2), dist = rand(5, 11);
      const to = new THREE.Vector3(Math.cos(ang) * dist * 0.8, 0.05 + rand(0, 0.3), Math.sin(ang) * dist * 0.6 + 0.5);
      cd.anim = { from: cd.group.position.clone(), to, rz0: 0, rz1: rand(-0.4, 0.4) + (Math.random() < 0.3 ? Math.PI * 2 : 0), t: -i * 0.035, dur: 0.9, lift: rand(1.5, 3.5) };
      setTimeout(() => { if (i % 4 === 0) burst(cd.group.position, ['#ff4fd8', '#22e6ff', '#ffd34d', '#6bff9e'][i % 4], 10, 3); }, i * 35);
    });
    sfx.win();
    setTimeout(() => finish({ win: true }), 2300);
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
      // time bonus, like the classic game: faster wins score more
      const bonus = Math.max(0, Math.round((900 - S.time) * 2));
      S.score += bonus;
      if (bonus) lines.push(T('nsol_time_bonus', { n: fmt(bonus) }));
      save.stats.wins++;
      save.stats.streak++;
      save.stats.bestStreak = Math.max(save.stats.bestStreak, save.stats.streak);
      if (!save.stats.fastest || S.time < save.stats.fastest) save.stats.fastest = Math.floor(S.time);
      if (!S.undos) { save.stats.noUndoWins++; bump('noundo', 1); }
      if (S.draw === 3) { save.stats.draw3Wins++; bump('draw3', 1); }
      bump('wins', 1);
      bump('fast', S.time);
      coins += 30;
      xp += 80;
    } else {
      save.stats.streak = 0;
      coins += 5;
      xp += 15;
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
          lines.push(T('nsol_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += stars * 10;
        xp += stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nsol_unlocked_ch', { t: T(c.key) })); });
      } else sfx.lose();
    } else if (S.mode === 'daily') {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nsol_daily_bonus', { c: 100 })); }
        if (!save.daily.best || S.moves < save.daily.best) save.daily.best = S.moves;
      } else sfx.lose();
    } else {
      if (o.win) save.stats.classicWins++;
      else sfx.lose();
    }
    const isBest = o.win && S.mode === 'classic' && S.score > save.best;
    if (isBest) save.best = S.score;
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nsol_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nsol_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the result screen
    const label = $('r-label');
    label.textContent = o.win ? (S.mode === 'daily' ? T('nsol_daily_done') : T('nsol_win')) : T('nsol_over');
    label.className = 'label ' + (o.win ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' && o.win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' && o.win ? L.goals.map((g, i) => `<span class="chip ${goalsMet[i] ? 'ok' : 'no'}">${goalsMet[i] ? '✔' : '✖'} ${goalText(g)}</span>`).join('') : '';
    $('r-score').textContent = fmt(S.score);
    $('r-stats').textContent = `${T('nsol_moves', { n: S.moves })} · ⏱ ${fmtTime(S.time)}`;
    $('r-best').textContent = isBest ? '🏆 ' + T('nsol_new_best') : S.mode === 'daily' && save.daily.best ? T('nsol_daily_best', { n: save.daily.best }) : S.mode === 'classic' ? T('nsol_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nsol_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('nsol_retry') : S.mode === 'daily' ? T('nsol_retry') : T('nsol_new_deal');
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
  // hub progress and leaderboards: total wins, and the fewest moves on today's deal
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (o.win) NP.report({ score: S.moves, board: 'neon-solitaire-daily', boardName: 'Neon Solitaire · ' + T('nsol_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else if (S.mode === 'level') NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
      else NP.report(o.win ? { score: save.stats.wins, win: true, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nsol_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-solitaire-daily', name: 'Neon Solitaire · ' + T('nsol_daily_t') } : { id: 'neon-solitaire', name: 'Neon Solitaire' }, 'day');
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
    if (g.type === 'moves') return T('nsol_goal_moves', { n: g.n });
    if (g.type === 'time') return T('nsol_goal_time', { t: fmtTime(g.n) });
    if (g.type === 'noundo') return T('nsol_goal_noundo');
    return '';
  }

  // ---------- HUD ----------
  function renderHud() {
    $('score').textContent = fmt(S.score);
    $('hud-coins').textContent = fmt(save.coins);
    $('moves').textContent = T('nsol_moves', { n: S.moves });
    $('timer').textContent = '⏱ ' + fmtTime(S.time);
    const L = S.level;
    if (S.mode === 'level') {
      $('lvl-name').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('goal').innerHTML = `<span class="chip ok">★ ${T('nsol_goal_win')}</span>` + L.goals.map((g) => `<span class="chip ${goalMet(g) ? 'ok' : 'no'}">★ ${goalText(g)}</span>`).join('');
    } else {
      $('lvl-name').textContent = S.mode === 'daily' ? '📅 ' + T('nsol_daily_t') : '🃏 ' + T('nsol_classic') + ' · ' + T(S.draw === 3 ? 'nsol_draw3' : 'nsol_draw1');
      $('goal').innerHTML = S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? `<span class="chip">${T('nsol_daily_best', { n: save.daily.best })}</span>` : '';
    }
    $('best').textContent = S.mode === 'level' ? T(S.draw === 3 ? 'nsol_draw3' : 'nsol_draw1') : S.mode === 'classic' ? T('nsol_best', { n: fmt(save.best) }) : T('nsol_draw1');
    $('b-undo').disabled = !history.length;
  }
  function showHint(text) {
    const h = $('hint');
    if (!text) { h.classList.add('hidden'); return; }
    h.textContent = text;
    h.classList.remove('hidden');
  }
  const _v = new THREE.Vector3();
  function popScore(text, c) {
    _v.copy(cards[c].pos).project(camera);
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
  const TILT = THREE.MathUtils.degToRad(70);
  // the camera comes closer while the columns are short, and backs off as they grow (in steps, so it doesn't wobble)
  let viewZ = MAX_Z;
  function fitColumns() {
    let z = 0;
    for (const col of tab) if (col.length) z = Math.max(z, TAB_Z + tabOffsets(col)[col.length - 1] + CH / 2);
    const want = Math.max(2.4, Math.min(MAX_Z, z + 1));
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
    const minX = -4.3, maxX = 4.3, minZ = TOP_Z - CH / 2 - 0.2, maxZ = viewZ + 0.1;
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = (maxZ - minZ) * Math.sin(TILT);
    const vPad = portrait ? 1.28 : 1.3; // room for the HUD at the top and the buttons at the bottom
    camDist = Math.max(depth / 2 / halfV * vPad, (maxX - minX) / 2 / (halfV * aspect) * (portrait ? 1.04 : 1.12));
    camTarget.set(0, 0, (minZ + maxZ) / 2 + (portrait ? 0.15 : 0.1));
    camera.updateProjectionMatrix();
    accentA.position.set(-8, 5, -6);
    accentB.position.set(8, 5, 7);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
  }
  const camBase = new THREE.Vector3();
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.1) * 0.3 : 0;
    const tilt = menu ? TILT - 0.2 : TILT;
    const d = camDist * (menu ? 1.45 : 1);
    camBase.set(camTarget.x + Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, camTarget.z + Math.cos(yaw) * Math.cos(tilt) * d);
    camera.position.lerp(camBase, menu || S.camSnap ? 1 : 1 - Math.exp(-dt * 5));
    S.camSnap = false;
    camera.lookAt(camTarget);
  }

  // ---------- menu ----------
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.autoRunning = false;
    document.body.classList.remove('playing');
    setLook('lounge');
    // a deal on the table behind the menu, so the scene isn't empty
    newDeal(CLASSIC(1, seeded(hash(dayStr()))), 1);
    for (const col of tab) for (const x of col) x.up = true;
    layoutCards({ instant: true });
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
    $('m-level').textContent = T('nsol_level_short', { n: li.level });
    $('m-xp').textContent = T('nsol_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nsol_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nsol_play');
    $('play-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('nsol_deal_n', { id: L.id })}`;
    $('classic-btn').innerHTML = `🃏 ${T('nsol_classic')}`;
    $('draw-btn').textContent = T(save.settings.draw === 3 ? 'nsol_draw3' : 'nsol_draw1');
    $('daily-btn').textContent = '📅 ' + T('nsol_daily');
    $('nav-levels-t').textContent = T('nsol_nav_tour');
    $('nav-quests-t').textContent = T('nsol_nav_quests');
    $('nav-shop-t').textContent = T('nsol_nav_shop');
    $('nav-awards-t').textContent = T('nsol_nav_awards');
    $('nav-board-t').textContent = T('nsol_nav_board');
    const done = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('c-quests-t').textContent = '📋 ' + T('nsol_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < questGoal(q)) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nsol_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nsol_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nsol_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nsol_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nsol_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nsol_daily_best', { n: save.daily.best }) : T('nsol_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nsol_credits');
    $('p-title').textContent = T('nsol_pause');
    $('p-resume').textContent = T('nsol_resume');
    $('p-restart').textContent = T('nsol_restart');
    $('p-giveup').textContent = T('nsol_give_up');
    $('p-quit').textContent = T('nsol_quit');
    for (const [id, key] of [['home-btn', 'nsol_home'], ['hub-btn', 'nsol_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nsol_menu');
    $('b-auto').textContent = '⚡ ' + T('nsol_auto');
    $('b-undo').title = T('nsol_undo');
    $('b-hint').title = T('nsol_hint');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('classic-btn').onclick = () => { sfx.init(); sfx.click(); startClassic(); };
  $('draw-btn').onclick = () => { sfx.init(); sfx.click(); save.settings.draw = save.settings.draw === 3 ? 1 : 3; saveGame(); renderMenu(); };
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
      let h = `<h2>🌍 ${T('nsol_nav_tour')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${T(C.draw === 3 ? 'nsol_draw3' : 'nsol_draw1')}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nsol_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nsol_claimed') : T('nsol_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nsol_quests_title')}</h2><h3>${T('nsol_daily_q')} <small style="opacity:.6;font-size:12px">${T('nsol_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nsol_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nsol_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('nsol_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['backs', 'felts']) h += `<button data-tab="${t}" class="${t === tab2 ? 'on' : ''}">${T('nsol_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nsol_in_use') : owned ? T('nsol_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab2 === 'backs') for (const b of BACKS) h += item('back', b, T('nsol_back_' + b.id), `<div class="sw back" style="--c:${b.col}"></div>`);
      if (tab2 === 'felts') for (const f of FELTS) h += item('felt', f, T('nsol_felt_' + f.id), `<div class="sw" style="background:${f.col}"></div>`);
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'back' ? BACKS : FELTS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nsol_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nsol_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          applyBack();
          applyFelt();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nsol_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      const st = save.stats;
      h += `<div class="statgrid"><div><b>${fmt(st.wins)}</b><small>${T('nsol_stat_wins')}</small></div><div><b>${st.games ? Math.round(st.wins / st.games * 100) : 0}%</b><small>${T('nsol_stat_rate')}</small></div>
        <div><b>${st.fastest ? fmtTime(st.fastest) : '–'}</b><small>${T('nsol_stat_fastest')}</small></div><div><b>${st.bestStreak}</b><small>${T('nsol_stat_streak')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nsol_on'), b = T('nsol_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nsol_settings_title')}</h2>${row('sound', T('nsol_sound'), st.sound)}${row('music', T('nsol_music'), st.music)}
        ${row('auto', T('nsol_auto_finish'), st.auto)}${row('quality', T('nsol_quality'), st.quality === 'high', T('nsol_high'), T('nsol_low'))}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nsol_reset')}</button></div>`;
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
        if (!confirm(T('nsol_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyBack();
        applyFelt();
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
  // straight to the main menu; asks first when there is progress to lose
  $('home-btn').onclick = () => {
    if (S.state !== 'play') return;
    if (S.moves > 0 && !confirm(T('nsol_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else { const seed = S.seed, draw = S.draw; beginRun('classic'); newDeal(seed, draw); dealAnimation(); renderHud(); } };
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
    else if (e.code === 'Space' || e.code === 'KeyD') { e.preventDefault(); drawStock(); }
    else if (e.code === 'KeyA' && canAutoFinish()) autoFinish();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  let hudTick = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    // some phones rotate without a resize event: lay out again whenever the window size differs from the canvas
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    updateTweens(dt);
    updateCards(dt);
    updateParticles(dt);
    if (slotGlowT > 0) { slotGlowT -= dt; slotGlow.material.opacity = Math.max(0, Math.min(0.8, slotGlowT * 2)) * (0.65 + Math.sin(clock.elapsedTime * 8) * 0.25); }
    if (S.state === 'play' && S.started) {
      S.time += dt;
      hudTick += dt;
      if (hudTick > 0.5) { hudTick = 0; $('timer').textContent = '⏱ ' + fmtTime(S.time); if (S.mode === 'level') renderHud(); }
    }
    if (look === LOOKS.tokyo) { accentA.intensity = look.acc * (0.85 + Math.sin(clock.elapsedTime * 2) * 0.15); }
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
  loadTableScenes();

  if (DEBUG) {
    window.NSOL_DEBUG = {
      S, save, LEVELS, CHAPTERS, startLevel, startClassic, startDaily, showMenu, openPanel, setLook, saveGame, finish, hint, undo, drawStock, autoFinish,
      get stock() { return stock; }, get waste() { return waste; }, get found() { return found; }, get tab() { return tab; },
      locate, doMove, findMoves, newDeal, layoutCards, winGame, checkStuck, pickAt: (x, y) => pick({ clientX: x, clientY: y }),
      // put every card but the given number on the foundations, with the rest face up in the columns (to test the end of a game)
      nearlyWon(left = 4) {
        stock = []; waste = []; found = [[], [], [], []]; tab = [[], [], [], [], [], [], []];
        for (let s = 0; s < 4; s++) for (let r = 0; r < 13 - left; r++) found[s].push(s * 13 + r);
        let t = 0;
        for (let r = 12; r >= 13 - left; r--) for (let s = 0; s < 4; s++) tab[t++ % 7].push({ c: s * 13 + r, up: true });
        layoutCards();
        updateAutoButton();
      },
      cardScreen(c) { const v = cards[c].group.position.clone().project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      posScreen(x, z) { const v = new THREE.Vector3(x, 0.03, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      colX, TAB_Z, TOP_Z,
    };
  }
})();
