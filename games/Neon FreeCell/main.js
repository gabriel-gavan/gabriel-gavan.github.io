// Neon FreeCell: FreeCell on the deck of a pirate ship. A 90-deal Voyage through 6 ports (4, then 3, then 2 free cells),
// Classic numbered deals and a Daily Voyage. The Voyage and Daily deals come from deal-list.js: all won by scripts/freecell_deals.js.
// 3D models: Kenney Pirate Kit and Playing Cards Pack, Poly Haven sky HDRIs and deck texture (all CC0), and parrots from
// Poly Pizza (CC BY 3.0), packed into models/ by scripts/pack_models.py.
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
  const EN = window.NFC_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nfc_loading');

  // ---------- constants ----------
  const { deal: dealCards, seeded, rank, suit, red } = window.NFC_DEAL;
  const { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC, MAX_DEAL } = window.NFC_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const SUIT_SYM = ['♣', '♦', '♥', '♠'];
  const SUIT_GLOW = ['#6ff0ff', '#ff6a8a', '#ff6a8a', '#6ff0ff'];

  // the shop: card backs, deck woods and parrots (each parrot is its own model)
  const BACKS = [
    { id: 'crimson', col: '#ff5a6e', price: 0 }, { id: 'ocean', col: '#5ad8ff', price: 300 }, { id: 'jade', col: '#5aff9a', price: 500 },
    { id: 'gold', col: '#ffd35a', price: 800 }, { id: 'violet', col: '#b48cff', price: 1200 }, { id: 'coral', col: '#ff9a7a', price: 1800 },
    { id: 'pearl', col: '#e8f0ff', price: 2500 },
  ];
  const DECKS = [
    { id: 'teak', col: '#ffffff', price: 0 }, { id: 'oak', col: '#e8d2b0', price: 250 }, { id: 'drift', col: '#c8c8c0', price: 400 },
    { id: 'redwood', col: '#e09a88', price: 600 }, { id: 'ebony', col: '#7a7080', price: 900 }, { id: 'kelp', col: '#a8c8a8', price: 1200 },
  ];
  const PARROTS = [
    { id: 'scarlet', model: 'scarlet', price: 0 }, { id: 'macaw', model: 'macaw', price: 500 },
    { id: 'green', model: 'green', price: 900 }, { id: 'blue', model: 'blue', price: 1400 },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonFreecellSave';
  const STAT_KEYS = ['wins', 'games', 'home', 'empties', 'levels', 'starsEarned', 'daily', 'bought', 'noUndoWins', 'wins3', 'wins2', 'streak', 'bestStreak', 'fastest', 'classicWins'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, back: 'crimson', deck: 'teak', parrot: 'scarlet',
      owned: { back: ['crimson'], deck: ['teak'], parrot: ['scarlet'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high' },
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
  // quests: most count a stat; 'fast' is met by one win that qualifies
  const QUEST_POOL = [
    { id: 'wins', stat: 'wins', n: [1, 2, 3], key: 'nfc_q_wins' },
    { id: 'home', stat: 'home', n: [40, 80, 150], key: 'nfc_q_home' },
    { id: 'empties', stat: 'empties', n: [3, 6, 10], key: 'nfc_q_empties' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nfc_q_stars' },
    { id: 'fast', stat: 'fast', n: [8, 6, 5], key: 'nfc_q_fast', once: true },
    { id: 'noundo', stat: 'noundo', n: [1, 1, 2], key: 'nfc_q_noundo' },
    { id: 'cells3', stat: 'cells3', n: [1, 1, 2], key: 'nfc_q_cells3' },
    { id: 'games', stat: 'games', n: [2, 3, 5], key: 'nfc_q_games' },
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
    for (const e of done) toast('✅ ' + T('nfc_quest_done', { t: questText(e.q) }));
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
    ['noundo', (s) => s.noUndoWins >= 1, 100], ['cells3', (s) => s.wins3 >= 1, 150], ['cells2', (s) => s.wins2 >= 1, 400], ['streak3', (s) => s.bestStreak >= 3, 200],
    ['home1000', (s) => s.home >= 1000, 250],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars100', () => totalStars() >= 100, 200], ['stars270', () => totalStars() >= LEVELS.length * 3, 1000],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nfc_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nfc_ach_chapter_d') : T('nfc_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nfc_ach_done', { t: achName(a), c: a[2] }));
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
  scene.background = new THREE.Color('#203048');
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 900);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 1.15); // only bright, glowing things bloom
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#e8f0ff', '#4a3a2a', 0.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0dc', 1.6);
  sun.position.set(-9, 26, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);
  const glowA = new THREE.PointLight('#ff5a8a', 14, 30, 1.6);
  const glowB = new THREE.PointLight('#5ad8ff', 14, 30, 1.6);
  scene.add(glowA, glowB);
  const lanterns = [];

  const pmrem = new THREE.PMREMGenerator(renderer);
  const fallbackEnv = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = fallbackEnv;

  // ---------- 3D models and the card texture ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NFC_KIT) return resolve(window.NFC_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NFC_KIT ? resolve(window.NFC_KIT) : reject(new Error('kit-data')));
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
    const [voyage, tex] = await Promise.all([loadGlb('voyage'), loadCardTexture()]);
    for (const c of voyage.scene.children) kit[c.name.replace(/_\d+$/, '')] = c;
    cardTex = tex;
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  cardTex.colorSpace = THREE.SRGBColorSpace;
  cardTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  cardTex.magFilter = THREE.NearestFilter; // the pixel art stays crisp up close

  const ENV_I = 0.7;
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
  // a copy of a kit model, `height` tall (or `size` across when opts.across), standing on y = 0 and centred
  function modelCopy(src, height, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of bakeGeometry(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || (opts.cloneMat ? m.clone() : m));
      mesh.castShadow = opts.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(g);
    const s = opts.across ? height / Math.max(box.max.x - box.min.x, box.max.z - box.min.z) : height / (box.max.y - box.min.y);
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.height = (box.max.y - box.min.y) * s;
    return wrap;
  }

  // ---------- the table layout (world units: a card is 1 wide) ----------
  const CW = 1, CH = 60 / 42;
  const GAP = 1.22;
  const colX = (i) => (i - 3.5) * GAP;
  const TOP_Z = -4.5;
  const TAB_Z = TOP_Z + CH + 0.4;
  let MAX_Z = 6.6; // the lowest card's bottom edge (lower on tall screens)
  const CARD_Y = 0.03, STEP_Y = 0.006;
  let FAN = 0.4; // the gap between cards in a column (wider on tall screens)
  const cellX = (i) => colX(i), foundX = (s) => colX(4 + s);

  // ---------- the ship: a plank deck over the sea, with the pirate kit round the cards ----------
  const world = new THREE.Group();
  scene.add(world);
  const ship = new THREE.Group(); // rocks gently in the menu
  world.add(ship);
  const DECK = { w: 17, d: 26, z: 0.5 };
  const texLoader = new THREE.TextureLoader();
  const deckDiff = texLoader.load('deck/deck_diff.jpg');
  deckDiff.colorSpace = THREE.SRGBColorSpace;
  const deckNor = texLoader.load('deck/deck_nor_gl.jpg');
  for (const t of [deckDiff, deckNor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(DECK.w / 6, DECK.d / 6); t.anisotropy = 8; }
  const deckMat = new THREE.MeshStandardMaterial({ map: deckDiff, normalMap: deckNor, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.62, metalness: 0, envMapIntensity: 0.5 });
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(DECK.w, DECK.d).rotateX(-Math.PI / 2), deckMat);
  deck.position.z = DECK.z;
  deck.receiveShadow = true;
  ship.add(deck);
  // the hull under the deck: the same planks, darker, down to the water
  const hullMat = deckMat.clone();
  hullMat.color = new THREE.Color('#5a3a26');
  const hull = new THREE.Mesh(new THREE.BoxGeometry(DECK.w, 2.4, DECK.d), hullMat);
  hull.position.set(0, -1.205, DECK.z);
  ship.add(hull);
  const place = (name, x, z, height, rot = 0, y = 0, parent = ship) => {
    if (!kit[name]) return null;
    const o = modelCopy(kit[name], height);
    o.position.set(x, y, z);
    o.rotation.y = rot;
    parent.add(o);
    return o;
  };
  function buildShip() {
    const L = -DECK.w / 2, R = DECK.w / 2;
    // cannons at the rails, pointing out to sea
    for (const z of [-6, 1.5, 8]) { place('cannon', L + 1.1, z, 1.3, Math.PI / 2); place('cannon', R - 1.1, z, 1.3, -Math.PI / 2); }
    place('barrel', L + 1.0, -2.4, 1.5, 0.3); place('barrel', L + 1.0, -3.6, 1.5, 1.1); place('crate', L + 1.2, 4.6, 1.3, 0.2);
    place('crate-bottles', L + 1.1, 11, 1.2, -0.3); place('cannon-ball', L + 2.0, 6.2, 0.35); place('cannon-ball', L + 2.3, 6.5, 0.35);
    place('chest', R - 1.2, -2.8, 1.1, -Math.PI / 2 + 0.2); place('barrel', R - 1.0, 4.6, 1.5, 0.6); place('crate', R - 1.2, 11, 1.3, 0.5);
    place('bottle-large', R - 2.0, 5.3, 0.6); place('tool-shovel', R - 1.6, 10, 0.25, 0.8);
    // the mainmast behind the cards with its flag, and coiled spars
    const mast = place('mast', 0, -9.6, 15);
    if (mast) { const b = new THREE.Box3().setFromObject(mast); mast.userData.size = b.getSize(new THREE.Vector3()); }
    place('barrel', -2.6, -8.2, 1.5, 0.2); place('barrel', 2.6, -8.4, 1.5, 0.8); place('crate', -3.8, -10.5, 1.3); place('boat-row-small', 4.6, -11.2, 1.1, 0.3);
    return mast;
  }
  buildShip();
  // the parrot's barrel: left of the free cells on wide screens, behind the top row on tall ones (see layout)
  const PERCH = new THREE.Vector3(colX(0) - 1.85, 0, TOP_Z + 0.3);
  const perch = place('barrel', PERCH.x, PERCH.z, 1.05);
  const PERCH_Y = perch ? perch.userData.height : 1;
  // and one by the cards in the menu
  const menuBarrel = place('barrel', 1.4, 7.2, 1.2, 0.4);
  const menuPerch = new THREE.Vector3(1.4, menuBarrel ? menuBarrel.userData.height : 1.2, 7.2);
  function applyDeck() {
    const t = DECKS.find((x) => x.id === save.deck) || DECKS[0];
    deckMat.color.set(t.col);
  }
  applyDeck();

  // ---------- the sea: a wide plane with a moving ripple (an effect), coloured by the port ----------
  const rippleTex = (() => {
    // a tileable normal map from a few sine waves, drawn on a canvas
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.45], [-2, 7, 0.3], [8, 3, 0.2]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0;
      for (const [a, b, amp] of waves) { const ph = (a * x + b * y) / N * Math.PI * 2; const d = Math.cos(ph) * amp; dx += d * a; dy += d * b; }
      const len = Math.hypot(dx * 0.05, dy * 0.05, 1);
      const i = (y * N + x) * 4;
      img.data[i] = (dx * 0.05 / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * 0.05 / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(60, 60);
    return t;
  })();
  const ripple2 = rippleTex.clone();
  ripple2.needsUpdate = true;
  ripple2.repeat.set(23, 23);
  const seaMat = new THREE.MeshStandardMaterial({ color: '#1a6a8a', roughness: 0.12, metalness: 0.2, normalMap: rippleTex, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.1 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), seaMat);
  sea.position.y = -2.2;
  sea.receiveShadow = true;
  world.add(sea);
  // foam round the hull: a soft white ring that breathes (an effect)
  const foamTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 60, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(DECK.w * 1.6, DECK.d * 1.35).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.35, depthWrite: false }));
  foam.position.set(0, -2.15, DECK.z);
  world.add(foam);

  // ---------- the ports: an island on the horizon for each, built from the pirate kit ----------
  const portSets = {};
  function buildPorts() {
    // a sandy island: the flat sand patch, sized by its width (s = width in world units), raised a little out of the sea
    const isl = (g, x, z, s) => {
      if (!kit['patch-sand']) return null;
      const o = modelCopy(kit['patch-sand'], s * 4, { across: true });
      o.position.set(x, -2.3, z);
      o.scale.y = 6;
      g.add(o);
      return o;
    };
    const P = (name, build) => { const g = new THREE.Group(); build(g); g.visible = false; world.add(g); portSets[name] = g; };
    P('dawn', (g) => {
      isl(g, -40, -120, 8); place('tower-complete-large', -46, -126, 26, 0.3, -1, g); place('structure-platform-dock', -28, -104, 4, 0, -2, g);
      place('palm-detailed-straight', -34, -118, 16, 0.4, -0.5, g); place('ship-medium', 30, -95, 10, 1.1, -2.4, g); place('rocks-sand-a', 12, -80, 3, 0, -2.4, g);
    });
    P('coral', (g) => {
      isl(g, 36, -110, 9); place('palm-detailed-bend', 30, -108, 18, 0.2, -0.5, g); place('palm-straight', 42, -114, 16, 1.4, -0.5, g); place('palm-bend', 48, -104, 14, 2, -0.5, g);
      place('rocks-sand-b', 22, -96, 4, 0, -2.4, g); place('ship-small', -34, -88, 8, -0.6, -2.4, g); place('boat-row-large', -14, -60, 3, 0.4, -2.3, g);
    });
    P('palm', (g) => {
      isl(g, -10, -140, 12); for (let i = 0; i < 5; i++) place(i % 2 ? 'palm-detailed-bend' : 'palm-detailed-straight', -26 + i * 8, -138 + (i % 3) * 5, 16 + (i % 3) * 3, i, -0.5, g);
      place('structure', 14, -128, 10, -0.4, -0.5, g); place('structure-platform-dock-small', 22, -112, 4, 0, -2, g); place('ship-pirate-small', 44, -100, 9, 2.2, -2.4, g);
    });
    P('storm', (g) => {
      place('rocks-a', -30, -90, 14, 0, -2.4, g); place('rocks-b', 26, -100, 18, 1, -2.4, g); place('rocks-c', 50, -130, 22, 2, -2.4, g);
      place('ship-wreck', -6, -110, 12, 0.7, -2.6, g); place('ship-ghost', -60, -140, 18, -0.4, -2.4, g);
    });
    P('sunset', (g) => {
      isl(g, 40, -130, 11); place('castle-gate', 30, -132, 14, -0.3, -0.5, g); place('castle-wall', 46, -134, 12, -0.3, -0.5, g); place('tower-complete-small', 56, -128, 20, 0, -0.5, g);
      place('ship-pirate-large', -36, -110, 16, 0.9, -2.4, g); place('palm-detailed-bend', 24, -122, 14, 0.5, -0.5, g);
    });
    P('moon', (g) => {
      isl(g, -30, -130, 12); place('tower-watch', -36, -134, 22, 0, -0.5, g); place('castle-wall', -20, -136, 12, 0.2, -0.5, g); place('castle-gate', -8, -134, 13, 0.2, -0.5, g);
      place('ship-ghost', 40, -100, 16, -1.2, -2.4, g); place('rocks-sand-c', 10, -80, 4, 0, -2.4, g);
    });
  }
  buildPorts();

  // sky (a Poly Haven HDRI), sea colour, light and the neon accent of each port
  const PORTS = {
    dawn: { hdr: 'qwantani_sunrise_puresky', exp: 0.82, bgI: 0.9, sea: '#3a5878', hemi: 0.35, sunI: 1.5, sunC: '#ffd2b0', a: '#ff5a8a', b: '#ffb35a', rot: 2.6, fog: '#b89aa0' },
    coral: { hdr: 'qwantani_mid_morning_puresky', exp: 0.75, bgI: 0.9, sea: '#1a7a90', hemi: 0.45, sunI: 1.8, sunC: '#fff4e0', a: '#5affd8', b: '#ff8a6a', rot: 0.4, fog: '#9ac4dc' },
    palm: { hdr: 'kloofendal_48d_partly_cloudy_puresky', exp: 0.72, bgI: 0.9, sea: '#126e98', hemi: 0.45, sunI: 1.9, sunC: '#fffaf0', a: '#5ad8ff', b: '#7aff6a', rot: 1.2, fog: '#a8c8e4' },
    storm: { hdr: 'kloofendal_overcast_puresky', exp: 0.85, bgI: 0.75, sea: '#34464e', hemi: 0.55, sunI: 0.8, sunC: '#dde6f0', a: '#8a7aff', b: '#5ad8ff', rot: 0, fog: '#7a8a94', lanterns: true },
    sunset: { hdr: 'qwantani_sunset_puresky', exp: 0.8, bgI: 0.85, sea: '#2a3a5a', hemi: 0.35, sunI: 1.3, sunC: '#ffb07a', a: '#ff6a3a', b: '#ff5ad8', rot: 3.2, fog: '#c08a7a', lanterns: true },
    moon: { hdr: 'qwantani_moonrise_puresky', exp: 1.25, bgI: 1, sea: '#0c1a30', hemi: 0.35, sunI: 0.55, sunC: '#a8c0ff', a: '#5a8aff', b: '#ff5ad8', rot: 1.8, fog: '#1a2440', lanterns: true },
  };
  // lanterns on deck for the dark ports (warm lights; the glow is an effect)
  for (const [x, z] of [[-DECK.w / 2 + 1.3, -0.2], [DECK.w / 2 - 1.3, 2.2], [-1.6, -9]]) {
    const L = new THREE.PointLight('#ffb35a', 0, 14, 1.6);
    L.position.set(x, 2.2, z);
    ship.add(L);
    lanterns.push({ L, base: 9, ph: Math.random() * 10 });
  }
  const hdrCache = new Map();
  const rgbe = new RGBELoader();
  function loadHdr(id) {
    if (!hdrCache.has(id)) {
      hdrCache.set(id, new Promise((res, rej) => {
        if (location.protocol === 'file:') { rej(new Error('file')); return; }
        rgbe.load(`skies/${id}.hdr`, (tex) => { tex.mapping = THREE.EquirectangularReflectionMapping; res({ bg: tex, env: pmrem.fromEquirectangular(tex).texture }); }, undefined, rej);
      }));
    }
    return hdrCache.get(id);
  }
  let portName = '', lanternOn = false;
  async function setPort(name) {
    if (!PORTS[name]) name = 'dawn';
    portName = name;
    const R = PORTS[name];
    renderer.toneMappingExposure = R.exp;
    hemi.intensity = R.hemi;
    sun.intensity = R.sunI;
    sun.color.set(R.sunC);
    seaMat.color.set(R.sea);
    glowA.color.set(R.a); glowB.color.set(R.b);
    lanternOn = !!R.lanterns;
    for (const [k, g] of Object.entries(portSets)) g.visible = k === name;
    scene.fog = new THREE.Fog(R.fog, 160, 520);
    try {
      const h = await loadHdr(R.hdr);
      if (portName !== name) return;
      scene.environment = h.env;
      scene.background = h.bg;
      scene.backgroundIntensity = R.bgI;
      scene.backgroundRotation.set(0, R.rot, 0);
      scene.environmentRotation.set(0, R.rot, 0);
    } catch (e) {
      if (portName !== name) return;
      scene.environment = fallbackEnv;
      scene.background = new THREE.Color(R.fog);
    }
  }

  // ---------- the parrot ----------
  const parrot = new THREE.Group();
  world.add(parrot);
  let parrotBody = null;
  function applyParrot() {
    const p = PARROTS.find((x) => x.id === save.parrot) || PARROTS[0];
    if (parrotBody) parrot.remove(parrotBody);
    parrotBody = modelCopy(kit[p.model] || kit.scarlet, 1.7);
    parrot.add(parrotBody);
  }
  applyParrot();
  // where it sits while you play (on the barrel behind the cards), and where it flies to
  const pr = { pos: new THREE.Vector3(PERCH.x, PERCH_Y, PERCH.z), yaw: 0, path: [], hop: 0, wait: 0, flap: 0 };
  function parrotFly(points) { pr.path = points.map((p) => p.clone()); pr.flap = 0.01; }
  function parrotHop() { if (!pr.path.length) pr.hop = 0.45; }
  function updateParrot(dt, t) {
    if (S.state === 'menu') {
      // on the chest by the cards, turning its head now and then
      parrot.position.set(menuPerch.x, menuPerch.y + Math.abs(Math.sin(t * 1.3)) * 0.04, menuPerch.z);
      parrot.rotation.set(0, 0.5 + Math.sin(t * 0.7) * 0.5, 0);
      parrot.scale.setScalar(1.25);
      return;
    }
    parrot.scale.setScalar(1);
    if (pr.path.length) {
      const goal = pr.path[0];
      const d = goal.clone().sub(pr.pos);
      const dist = d.length(), step = 9 * dt;
      const want = Math.atan2(d.x, d.z);
      let dy = want - pr.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      pr.yaw += dy * Math.min(1, dt * 8);
      if (dist <= step) { pr.pos.copy(goal); pr.path.shift(); } else pr.pos.addScaledVector(d.normalize(), step);
      // flying: wings beat (the body tilts and squashes quickly) and it bobs
      parrot.position.copy(pr.pos).add(new THREE.Vector3(0, Math.sin(t * 18) * 0.12, 0));
      parrot.rotation.set(0.35, pr.yaw, Math.sin(t * 22) * 0.2);
      parrotBody.scale.set(1 + Math.sin(t * 30) * 0.12, 1 - Math.sin(t * 30) * 0.06, 1);
      if (!pr.path.length) { pr.yaw = 0; parrotBody.scale.set(1, 1, 1); }
      return;
    }
    parrotBody.scale.set(1, 1, 1);
    let y = pr.pos.y;
    if (pr.hop > 0) { pr.hop -= dt; y += Math.sin((1 - pr.hop / 0.45) * Math.PI) * 0.6; }
    pr.wait -= dt;
    if (pr.wait < 0) { pr.wait = rand(1.5, 4); pr.look = rand(-0.9, 0.9); }
    pr.yaw += ((pr.look || 0) - pr.yaw) * Math.min(1, dt * 6);
    parrot.position.set(pr.pos.x, y, pr.pos.z);
    parrot.rotation.set(0, pr.yaw, 0);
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
  const slotMat = new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, opacity: 0.28, depthWrite: false });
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
  for (let c = 0; c < 52; c++) {
    const group = new THREE.Group();
    const face = new THREE.Mesh(faceGeos[c], faceMat);
    face.position.y = 0.0015;
    const back = new THREE.Mesh(backGeo, backMat);
    back.position.y = -0.0015;
    face.castShadow = back.castShadow = true;
    face.receiveShadow = back.receiveShadow = true;
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#ff5a8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = -0.004;
    glow.renderOrder = -1;
    group.add(face, back, glow);
    face.userData.card = back.userData.card = c;
    pickables.push(face, back);
    world.add(group);
    cards.push({ c, group, face, back, glow, pos: new THREE.Vector3(), rz: Math.PI, anim: null, glowT: 0 });
  }

  // empty slots: 4 free cells, 4 home piles and 8 columns
  function makeLabel(text, color = '#ffffff', size = 96) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.font = `900 ${size}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color;
    g.shadowColor = color; g.shadowBlur = 16;
    g.fillText(text, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false }));
  }
  const slots = { cell: [], found: [], tab: [] };
  const cellLocks = [];
  const slotGroup = new THREE.Group();
  world.add(slotGroup);
  function makeSlot(x, z, label, kind, i) {
    const m = new THREE.Mesh(cardPlane(1, 4, false), slotMat);
    m.position.set(x, 0.008, z);
    m.userData.slot = { kind, i };
    slotGroup.add(m);
    pickables.push(m);
    let l = null;
    if (label) { l = makeLabel(label.t, label.c); l.position.set(x, 0.01, z); slotGroup.add(l); }
    return { m, l };
  }
  for (let i = 0; i < 4; i++) {
    slots.cell.push(makeSlot(cellX(i), TOP_Z, { t: '⚓', c: '#9adfff' }, 'cell', i).m);
    // a locked cell (the later ports have fewer): a chain and padlock label over it
    const lock = makeLabel('🔒', '#ffd35a', 80);
    lock.position.set(cellX(i), 0.02, TOP_Z);
    lock.visible = false;
    slotGroup.add(lock);
    cellLocks.push(lock);
  }
  for (let s = 0; s < 4; s++) slots.found.push(makeSlot(foundX(s), TOP_Z, { t: SUIT_SYM[s], c: SUIT_GLOW[s] }, 'found', s).m);
  for (let i = 0; i < 8; i++) slots.tab.push(makeSlot(colX(i), TAB_Z, null, 'tab', i).m);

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
      musicBus.gain.value = save.settings.music ? 0.24 : 0;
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
    // a light sea jig in D dorian, in 6/8
    const prog = [[50, 57, 62], [48, 55, 60], [50, 57, 62], [45, 52, 57]];
    const tune = [74, 72, 69, 67, 69, 72, 74, 76, 74, 72, 69, 72, 72, 71, 67, 64, 67, 71, 74, 72, 69, 67, 64, 62];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 6) % 4, ch = prog[bar], s = step % 6;
        const t = nextT - ctx.currentTime;
        if (s === 0 || s === 3) tone(mtof(ch[0] - 12), 0.5, 'triangle', 0.08, t, null, musicBus);
        if (s === 1 || s === 4) for (const m of ch.slice(1)) tone(mtof(m), 0.18, 'square', 0.012, t, null, musicBus);
        const mel = tune[step % tune.length];
        if (step % 24 < 18 || s % 3 === 0) tone(mtof(mel), 0.22, 'triangle', 0.035, t, null, musicBus);
        step++;
        nextT += 0.2;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.24 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { swish(0.1, 0.05, 3200); },
      place() { swish(0.16, 0.08, 1800); tone(220, 0.05, 'triangle', 0.05); },
      home(n = 0) { tone(mtof(72 + (n % 13)), 0.12, 'triangle', 0.08); swish(0.08, 0.05, 3000); },
      suit() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(74 + s), 0.25, 'triangle', 0.12, i * 0.07)); },
      squawk() { tone(1400, 0.08, 'sawtooth', 0.05, 0, 900); tone(1700, 0.1, 'sawtooth', 0.04, 0.1, 1100); },
      deal() { swish(0.06, 0.04, 2800); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 2, 5, 7, 9, 12, 14, 17].forEach((s, i) => tone(mtof(62 + s), 0.3, 'triangle', 0.15, i * 0.08)); },
      lose() { [7, 3, 0, -5].forEach((s, i) => tone(mtof(62 + s), 0.4, 'triangle', 0.12, i * 0.15)); },
      hint() { tone(1318, 0.12, 'sine', 0.1); tone(1760, 0.16, 'sine', 0.08, 0.08); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | classic | daily
    level: null, deal: 0, cells: 4, score: 0, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false,
  };
  let tab = [], cells = [-1, -1, -1, -1], found = [[], [], [], []]; // tab[i] = card ids (last = top); found[s] = cards home, ace first
  let history = [];

  // ---------- where each card goes ----------
  function tabOffsets(col) {
    const need = (col.length - 1) * FAN;
    const avail = MAX_Z - CH / 2 - TAB_Z;
    const f = need > avail ? avail / need : 1;
    return col.map((_, k) => k * FAN * f);
  }
  function targetOf(c) {
    for (let i = 0; i < 4; i++) if (cells[i] === c) return { pos: new THREE.Vector3(cellX(i), CARD_Y, TOP_Z), up: true };
    for (let s = 0; s < 4; s++) {
      const i = found[s].indexOf(c);
      if (i >= 0) return { pos: new THREE.Vector3(foundX(s), CARD_Y + i * STEP_Y, TOP_Z), up: true };
    }
    for (let t = 0; t < 8; t++) {
      const i = tab[t].indexOf(c);
      if (i >= 0) return { pos: new THREE.Vector3(colX(t), CARD_Y + i * STEP_Y, TAB_Z + tabOffsets(tab[t])[i]), up: true };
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
      if (opts.instant) { cd.anim = null; cd.pos.copy(tg.pos); cd.rz = rz; cd.group.position.copy(tg.pos); cd.group.rotation.set(0, 0, rz); continue; }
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
  function glowCard(c, color = '#ff5a8a', t = 1.6) {
    const cd = cards[c];
    cd.glow.material.color.set(color);
    cd.glowT = t;
  }
  const slotGlow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#ff5a8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(slotGlow);
  let slotGlowT = 0;
  function glowSlot(pos, color = '#ff5a8a') { slotGlow.position.copy(pos).setY(0.012); slotGlow.material.color.set(color); slotGlowT = 1.6; }

  // ---------- rules ----------
  const canStack = (c, onto) => rank(onto) === rank(c) + 1 && red(onto) !== red(c);
  const top = (t) => tab[t][tab[t].length - 1];
  // the first card of the ordered run (going down, alternate colours) at the top of column t
  function seqStart(t) {
    const col = tab[t];
    let k = col.length - 1;
    if (k < 0) return 0;
    while (k > 0 && canStack(col[k], col[k - 1])) k--;
    return k;
  }
  const freeCells = () => { let n = 0; for (let i = 0; i < S.cells; i++) if (cells[i] < 0) n++; return n; };
  const emptyCols = () => tab.filter((c) => !c.length).length;
  // how many cards can move together: (free cells + 1) x 2 ^ (empty columns, not counting the one moved to)
  const capacity = (toEmpty) => (freeCells() + 1) * Math.pow(2, Math.max(0, emptyCols() - (toEmpty ? 1 : 0)));
  const homeOk = (c) => found[suit(c)].length === rank(c);
  const won = () => found.every((f) => f.length === 13);
  function snapshot() { return { tab: tab.map((c) => c.slice()), cells: cells.slice(), found: found.map((f) => f.slice()), score: S.score }; }
  function pushHistory() { history.push(snapshot()); if (history.length > 500) history.shift(); }
  function locate(c) {
    for (let i = 0; i < 4; i++) if (cells[i] === c) return { pile: 'cell', i, idx: 0 };
    for (let s = 0; s < 4; s++) { const i = found[s].indexOf(c); if (i >= 0) return { pile: 'found', i: s, idx: i }; }
    for (let t = 0; t < 8; t++) { const i = tab[t].indexOf(c); if (i >= 0) return { pile: 'tab', i: t, idx: i }; }
    return null;
  }
  const cardAt = (loc) => (loc.pile === 'cell' ? cells[loc.i] : tab[loc.i][loc.idx]);
  const runFrom = (loc) => (loc.pile === 'cell' ? [cells[loc.i]] : tab[loc.i].slice(loc.idx));
  const canPick = (loc) => !!loc && (loc.pile === 'cell' || (loc.pile === 'tab' && loc.idx >= seqStart(loc.i)));
  function legal(loc, to) {
    if (!canPick(loc) || !to) return false;
    const c = cardAt(loc), n = loc.pile === 'cell' ? 1 : tab[loc.i].length - loc.idx;
    if (to.pile === 'found') return n === 1 && to.i === suit(c) && homeOk(c);
    if (to.pile === 'cell') return n === 1 && loc.pile === 'tab' && to.i < S.cells && cells[to.i] < 0;
    if (to.pile === 'tab') {
      if (loc.pile === 'tab' && to.i === loc.i) return false;
      const col = tab[to.i];
      if (!col.length) return loc.pile === 'cell' || (loc.idx > 0 && n <= capacity(true)); // a whole column to an empty one gains nothing
      return canStack(c, col[col.length - 1]) && n <= capacity(false);
    }
    return false;
  }
  // a card is safe to send home when both home piles of the other colour already hold the card below it
  function safeHome(c) {
    if (!homeOk(c)) return false;
    const r = rank(c);
    if (r <= 1) return true;
    const opp = red(c) ? [0, 3] : [1, 2];
    return found[opp[0]].length >= r && found[opp[1]].length >= r;
  }
  function toHome(c) {
    found[suit(c)].push(c);
    S.score += 10;
    save.stats.home++;
    bump('home', 1);
    if (found[suit(c)].length === 13) setTimeout(() => { sfx.suit(); burst(new THREE.Vector3(foundX(suit(c)), 0.3, TOP_Z), SUIT_GLOW[suit(c)], 34, 4); popAt('♛', new THREE.Vector3(foundX(suit(c)), 0.3, TOP_Z)); }, 200);
  }
  // after every move: safe cards fly home on their own (free), one after another
  function autoHome() {
    const moved = [];
    let again = true;
    while (again) {
      again = false;
      for (let i = 0; i < S.cells; i++) if (cells[i] >= 0 && safeHome(cells[i])) { const c = cells[i]; cells[i] = -1; toHome(c); moved.push(c); again = true; }
      for (let t = 0; t < 8; t++) if (tab[t].length && safeHome(top(t))) { const c = tab[t].pop(); toHome(c); moved.push(c); again = true; }
    }
    return moved;
  }
  function doMove(loc, to) {
    if (!legal(loc, to)) return false;
    pushHistory();
    const hadCards = loc.pile === 'tab' && tab[loc.i].length > 0;
    let run;
    if (loc.pile === 'cell') { run = [cells[loc.i]]; cells[loc.i] = -1; } else run = tab[loc.i].splice(loc.idx);
    if (to.pile === 'found') toHome(run[0]);
    else if (to.pile === 'cell') cells[to.i] = run[0];
    else tab[to.i].push(...run);
    if (hadCards && !tab[loc.i].length) { save.stats.empties++; bump('empties', 1); }
    sfx.place();
    afterAction(to.pile === 'found' ? [run[0]] : []);
    return true;
  }
  // send every card that can go home there (not only the safe ones): one move
  function sendAllHome() {
    if (S.state !== 'play') return;
    const can = () => [...cells.slice(0, S.cells).filter((c) => c >= 0), ...tab.filter((c) => c.length).map((c) => c[c.length - 1])].some(homeOk);
    if (!can()) { sfx.bad(); toast(T('nfc_none_home')); return; }
    pushHistory();
    const moved = [];
    let again = true;
    while (again) {
      again = false;
      for (let i = 0; i < S.cells; i++) if (cells[i] >= 0 && homeOk(cells[i])) { const c = cells[i]; cells[i] = -1; toHome(c); moved.push(c); again = true; }
      for (let t = 0; t < 8; t++) if (tab[t].length && homeOk(top(t))) { const c = tab[t].pop(); toHome(c); moved.push(c); again = true; }
    }
    afterAction(moved);
  }
  function afterAction(homed) {
    S.moves++;
    if (!S.started) S.started = true;
    const auto = autoHome();
    const all = [...homed, ...auto];
    layoutCards({ delay: (c) => { const k = auto.indexOf(c); return k >= 0 ? 0.18 + k * 0.08 : 0; } });
    all.forEach((c, k) => setTimeout(() => sfx.home(found[suit(c)].length), (auto.includes(c) ? 180 + auto.indexOf(c) * 80 : 0) + 120));
    if (all.length) parrotHop();
    if (all.length >= 3) setTimeout(() => sfx.squawk(), 250);
    renderHud();
    if (won()) { setTimeout(winGame, 250 + auto.length * 80); return; }
    checkStuck();
  }
  function undo() {
    if (S.state !== 'play' || !history.length) return;
    const h = history.pop();
    tab = h.tab; cells = h.cells; found = h.found; S.score = h.score;
    S.undos++;
    S.moves++;
    sfx.pick();
    layoutCards();
    renderHud();
    $('stuck').classList.add('hidden');
  }

  // ---------- hints and stuck detection ----------
  // every legal move with a score: home first, then moves that free low cards or a column, then the rest
  function allMoves() {
    const out = [];
    const froms = [];
    for (let i = 0; i < S.cells; i++) if (cells[i] >= 0) froms.push({ pile: 'cell', i, idx: 0 });
    for (let t = 0; t < 8; t++) if (tab[t].length) for (let k = seqStart(t); k < tab[t].length; k++) froms.push({ pile: 'tab', i: t, idx: k });
    for (const loc of froms) {
      const c = cardAt(loc), single = loc.pile === 'cell' || loc.idx === tab[loc.i].length - 1;
      if (single && legal(loc, { pile: 'found', i: suit(c) })) out.push({ loc, to: { pile: 'found', i: suit(c) } });
      let empty = false;
      for (let j = 0; j < 8; j++) {
        const to = { pile: 'tab', i: j };
        if (!tab[j].length) { if (empty) continue; empty = true; }
        if (legal(loc, to)) out.push({ loc, to });
      }
      if (single && loc.pile === 'tab') { const j = cells.findIndex((x, i) => i < S.cells && x < 0); if (j >= 0) out.push({ loc, to: { pile: 'cell', i: j } }); }
    }
    return out;
  }
  // how deep the lowest card of a column lies (cards on top of it), as a measure of what a move frees
  function buried(col, upto) {
    let best = 99, depth = 0;
    for (let k = 0; k < upto; k++) if (rank(col[k]) < best) { best = rank(col[k]); depth = upto - k - 1; }
    return { low: best, depth };
  }
  function findMoves() {
    const list = [];
    for (const m of allMoves()) {
      const c = cardAt(m.loc);
      let score;
      if (m.to.pile === 'found') score = 200;
      else if (m.loc.pile === 'cell') score = m.to.pile === 'tab' && tab[m.to.i].length ? 120 : 25;
      else {
        const col = tab[m.loc.i], under = m.loc.idx > 0 ? col[m.loc.idx - 1] : null;
        const onParent = under != null && canStack(c, under);
        if (m.to.pile === 'tab' && tab[m.to.i].length) {
          if (onParent) score = 2;
          else {
            const b = buried(col, m.loc.idx);
            score = 60 + (m.loc.idx === 0 ? 50 : 0) + (under != null && homeOk(under) ? 70 : 0) + Math.max(0, 13 - b.low) * 2 - b.depth;
          }
        } else if (m.to.pile === 'tab') score = onParent || m.loc.idx === 0 ? 1 : 20 + (under != null && homeOk(under) ? 60 : 0);
        else score = onParent ? 1 : 8 + (under != null && homeOk(under) ? 70 : 0) + Math.max(0, 6 - rank(under ?? 51)) * 3;
      }
      list.push(Object.assign(m, { score }));
    }
    list.sort((a, b) => b.score - a.score);
    return list;
  }
  function hint() {
    if (S.state !== 'play') return;
    S.hints++;
    const m = findMoves()[0];
    sfx.hint();
    if (!m || m.score < 2) { toast(T('nfc_no_moves')); return; }
    for (const c of runFrom(m.loc)) glowCard(c, '#ffd34d');
    if (m.to.pile === 'found') glowSlot(slots.found[m.to.i].position, '#ffd34d');
    else if (m.to.pile === 'cell') glowSlot(slots.cell[m.to.i].position, '#ffd34d');
    else if (tab[m.to.i].length) glowCard(top(m.to.i), '#6bff9e');
    else glowSlot(slots.tab[m.to.i].position, '#6bff9e');
  }
  function checkStuck() {
    if (S.state !== 'play' || allMoves().length) return;
    setTimeout(() => {
      if (S.state !== 'play' || allMoves().length || won()) return;
      $('st-title').textContent = T('nfc_no_moves');
      $('st-undo').textContent = '↶ ' + T('nfc_undo');
      $('st-quit').textContent = T('nfc_give_up');
      $('st-undo').style.display = history.length ? '' : 'none';
      $('stuck').classList.remove('hidden');
      sfx.bad();
    }, 700);
  }
  $('b-undo').onclick = () => { sfx.init(); undo(); };
  $('b-hint').onclick = () => { sfx.init(); hint(); };
  $('b-home').onclick = () => { sfx.init(); sendAllHome(); };
  $('st-undo').onclick = () => { $('stuck').classList.add('hidden'); undo(); };
  $('st-quit').onclick = () => { $('stuck').classList.add('hidden'); finish({ win: false }); };

  // tap a card: home if it can go, else onto another column, else to an empty column, else to a free cell
  function autoMove(loc) {
    const c = cardAt(loc);
    const single = loc.pile === 'cell' || loc.idx === tab[loc.i].length - 1;
    if (single && legal(loc, { pile: 'found', i: suit(c) })) return doMove(loc, { pile: 'found', i: suit(c) });
    let best = -1, bestScore = -1;
    for (let j = 0; j < 8; j++) {
      const to = { pile: 'tab', i: j };
      if (!legal(loc, to)) continue;
      const sc = tab[j].length ? 3 : 1;
      if (sc > bestScore) { bestScore = sc; best = j; }
    }
    if (best >= 0) return doMove(loc, { pile: 'tab', i: best });
    if (single && loc.pile === 'tab') {
      const j = cells.findIndex((x, i) => i < S.cells && x < 0);
      if (j >= 0) return doMove(loc, { pile: 'cell', i: j });
    }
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
      if (loc && canPick(loc)) { if (!autoMove(loc)) { sfx.bad(); shakeCards(runFrom(loc)); tooLong(loc); } }
      else if (loc && loc.pile === 'tab') { sfx.bad(); shakeCards([p.p.card]); }
    } else if (p.p && p.p.slot && p.p.slot.kind === 'cell' && p.p.slot.i >= S.cells) { sfx.bad(); toast(T('nfc_cell_locked')); }
  };
  renderer.domElement.addEventListener('pointerup', endPress);
  renderer.domElement.addEventListener('pointercancel', (e) => { if (drag) endDrag(e, true); press = null; });
  // a run that would fit somewhere but is longer than the free cells allow: say why
  function tooLong(loc) {
    if (loc.pile !== 'tab') return;
    const n = tab[loc.i].length - loc.idx;
    if (n < 2) return;
    for (let j = 0; j < 8; j++) {
      if (j === loc.i || !tab[j].length) continue;
      if (canStack(tab[loc.i][loc.idx], top(j)) && n > capacity(false)) { toast(T('nfc_too_long', { n: capacity(false) })); return; }
    }
  }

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
      cd.glow.material.color.set('#ff5a8a');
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
      cd.group.position.set(hit.x + drag.offset.x, 0.6 + cd.dragK * STEP_Y * 2, hit.z + drag.offset.z + cd.dragK * FAN);
      cd.group.rotation.z = 0;
    }
    const tgt = dropTarget();
    if (tgt) {
      if (tgt.pile === 'tab' && tab[tgt.i].length) glowCard(top(tgt.i), '#6bff9e', 0.15);
      else glowSlot((tgt.pile === 'tab' ? slots.tab : tgt.pile === 'cell' ? slots.cell : slots.found)[tgt.i].position, '#6bff9e');
    }
  }
  function dropTarget() {
    const lead = cards[drag.run[0]].group.position;
    let best = null, bestD = 1.35;
    const tryTo = (to, pos) => {
      if (!legal(drag.loc, to)) return;
      const d = Math.hypot((lead.x - pos.x) * 1.2, lead.z - pos.z);
      if (d < bestD) { bestD = d; best = to; }
    };
    for (let u = 0; u < 8; u++) {
      const col = tab[u];
      tryTo({ pile: 'tab', i: u }, col.length ? cards[top(u)].pos.clone().setY(0).add(new THREE.Vector3(0, 0, FAN)) : new THREE.Vector3(colX(u), 0, TAB_Z));
    }
    for (let i = 0; i < 4; i++) tryTo({ pile: 'cell', i }, new THREE.Vector3(cellX(i), 0, TOP_Z));
    for (let s = 0; s < 4; s++) tryTo({ pile: 'found', i: s }, new THREE.Vector3(foundX(s), 0, TOP_Z));
    return best;
  }
  function endDrag(e, cancel) {
    const d = drag;
    drag = null;
    const to = cancel ? null : (() => { drag = d; const t = dropTarget(); drag = null; return t; })();
    for (const c of d.run) { const cd = cards[c]; cd.dragging = false; cd.glowT = 0; cd.glow.material.opacity = 0; cd.pos.copy(cd.group.position); cd.rz = 0; }
    if (to && doMove(d.loc, to)) return;
    sfx.bad();
    if (!cancel) tooLong(d.loc);
    layoutCards({ dur: 0.18 });
  }
  function shakeCards(run) {
    for (const c of run) {
      const cd = cards[c], x0 = cd.pos.x;
      tween(0.25, (k) => { if (!cd.anim && !cd.dragging) cd.group.position.x = x0 + Math.sin(k * Math.PI * 4) * 0.08 * (1 - k); });
    }
  }

  // ---------- starting a deal ----------
  function newDeal(n, cellCount) {
    S.deal = n;
    S.cells = cellCount;
    tab = dealCards(n);
    cells = [-1, -1, -1, -1];
    found = [[], [], [], []];
    history = [];
    for (let i = 0; i < 4; i++) { cellLocks[i].visible = i >= cellCount; slots.cell[i].material = i >= cellCount ? lockedSlotMat : slotMat; }
  }
  const lockedSlotMat = slotMat.clone();
  lockedSlotMat.color = new THREE.Color('#ff8a5a');
  lockedSlotMat.opacity = 0.12;
  // the deal animation: cards fly from the captain's hand (the middle of the top row), row by row
  function dealAnimation() {
    for (const cd of cards) {
      cd.anim = null;
      cd.pos.set(0, CARD_Y + 0.3, TOP_Z);
      cd.rz = Math.PI;
      cd.group.position.copy(cd.pos);
      cd.group.rotation.set(0, 0, Math.PI);
    }
    const order = new Map();
    let n = 0;
    for (let row = 0; row < 7; row++) for (let t = 0; t < 8; t++) if (tab[t][row] != null) order.set(tab[t][row], n++);
    layoutCards({ dur: 0.26, delay: (c) => (order.has(c) ? order.get(c) * 0.022 : 0) });
    for (let i = 0; i < 26; i++) setTimeout(() => sfx.deal(), i * 45);
  }
  function beginRun(mode, opt = {}) {
    S.state = 'play';
    S.mode = mode;
    S.level = opt.level || null;
    Object.assign(S, { score: 0, moves: 0, time: 0, started: false, undos: 0, hints: 0, over: false });
    let n, cellCount = 4, port = 'dawn';
    if (mode === 'level') { n = S.level.deal; cellCount = S.level.cells; port = CHAPTERS[S.level.ch - 1].port; }
    else if (mode === 'daily') { n = DAILY(dayStr()); port = 'sunset'; }
    else { n = opt.deal || CLASSIC(Math.random); port = ['dawn', 'coral', 'palm', 'storm', 'sunset', 'moon'][n % 6]; }
    setPort(port);
    newDeal(n, cellCount);
    dealAnimation();
    pr.path = []; pr.pos.set(PERCH.x, PERCH_Y, PERCH.z); pr.yaw = 0;
    slotGroup.visible = true;
    if (menuBarrel) menuBarrel.visible = false;
    save.stats.games++;
    bump('games', 1);
    saveGame();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('stuck').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('tools').classList.remove('hidden');
    showHint(mode === 'level' && S.level.tutorial ? T('nfc_tut1') : null);
    if (mode === 'level' && S.level.tutorial) setTimeout(() => { if (S.state === 'play' && S.moves < 4) showHint(T('nfc_tut2')); }, 9000);
    layout();
    renderHud();
    sfx.init();
    // a few cards may be safe to send home straight away
    setTimeout(() => { if (S.state === 'play' && S.moves === 0) { const m = autoHome(); if (m.length) { layoutCards({ delay: (c) => m.indexOf(c) * 0.08 }); renderHud(); } } }, 1500);
  }
  const startLevel = (L) => beginRun('level', { level: L });
  const startClassic = (deal) => beginRun('classic', { deal });
  const startDaily = () => beginRun('daily');

  // ---------- winning ----------
  function winGame() {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    // the cards leap off the home piles and scatter round the deck in a spiral
    const all = found.flat();
    all.forEach((c, i) => {
      const cd = cards[c];
      const ang = i * 0.42, dist = 2.5 + (i / all.length) * 6.5;
      const to = new THREE.Vector3(Math.cos(ang) * dist * 0.9, 0.05 + rand(0, 0.3), Math.sin(ang) * dist * 0.7 + 0.8);
      cd.anim = { from: cd.group.position.clone(), to, rz0: 0, rz1: rand(-0.4, 0.4), t: -0.4 - i * 0.03, dur: 0.9, lift: rand(1.5, 3.5) };
      setTimeout(() => { if (i % 5 === 0) burst(to, ['#ff5a8a', '#5ad8ff', '#ffd34d', '#7aff6a'][i % 4], 10, 3); }, 400 + i * 30);
    });
    sfx.win();
    setTimeout(() => sfx.squawk(), 500);
    const h = PERCH_Y + 2.5;
    parrotFly([new THREE.Vector3(-3, h, 0), new THREE.Vector3(0, h + 1, 3), new THREE.Vector3(3, h, 0), new THREE.Vector3(0, h, -2), new THREE.Vector3(PERCH.x, PERCH_Y, PERCH.z)]);
    setTimeout(() => finish({ win: true }), 2900);
  }

  // ---------- the end of a game ----------
  const winBonus = () => Math.max(0, 500 - S.moves * 3) + Math.max(0, 600 - Math.floor(S.time));
  function finish(o) {
    if (S.state === 'menu') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    let goalsMet = [];
    const homeCount = found.reduce((a, f) => a + f.length, 0);
    if (o.win) {
      S.score += winBonus();
      save.stats.wins++;
      save.stats.streak++;
      save.stats.bestStreak = Math.max(save.stats.bestStreak, save.stats.streak);
      if (!save.stats.fastest || S.time < save.stats.fastest) save.stats.fastest = Math.floor(S.time);
      if (!S.undos) { save.stats.noUndoWins++; bump('noundo', 1); }
      if (S.cells <= 3) { bump('cells3', 1); save.stats.wins3++; }
      if (S.cells <= 2) save.stats.wins2++;
      bump('wins', 1);
      bump('fast', S.time);
      coins += 30 + 15 * (4 - S.cells);
      xp += 80 + 25 * (4 - S.cells);
    } else {
      save.stats.streak = 0;
      coins += 5 + Math.floor(homeCount / 4);
      xp += 15 + homeCount;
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
          lines.push(T('nfc_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        coins += stars * 10;
        xp += stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nfc_unlocked_ch', { t: T(c.key) })); });
      } else sfx.lose();
    } else if (S.mode === 'daily') {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nfc_daily_bonus', { c: 100 })); }
        if (!save.daily.best || S.moves < save.daily.best) save.daily.best = S.moves;
      } else sfx.lose();
    } else {
      if (o.win) save.stats.classicWins++;
      else sfx.lose();
    }
    const isBest = o.win && S.mode === 'classic' && S.score > (save.best || 0);
    if (isBest) save.best = S.score;
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nfc_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nfc_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    label.textContent = o.win ? (S.mode === 'daily' ? T('nfc_daily_done') : T('nfc_win')) : T('nfc_over');
    label.className = 'label ' + (o.win ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' && o.win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' && o.win ? L.goals.map((g, i) => `<span class="chip ${goalsMet[i] ? 'ok' : 'no'}">${goalsMet[i] ? '✔' : '✖'} ${goalText(g)}</span>`).join('') : '';
    $('r-score').textContent = fmt(S.score);
    $('r-stats').textContent = `${T('nfc_moves', { n: S.moves })} · ⏱ ${fmtTime(S.time)} · ${T('nfc_home_n', { n: homeCount })}`;
    $('r-best').textContent = isBest ? '🏆 ' + T('nfc_new_best') : S.mode === 'daily' && save.daily.best ? T('nfc_daily_best', { n: save.daily.best }) : S.mode === 'classic' ? T('nfc_best', { n: fmt(save.best || 0) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nfc_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'classic' ? T('nfc_new_deal') : T('nfc_retry');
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
  // hub progress and leaderboards: total wins, and the fewest moves on today's Daily Voyage
  function reportRun(o, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (o.win) NP.report({ score: S.moves, board: 'neon-freecell-daily', boardName: 'Neon FreeCell · ' + T('nfc_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else if (S.mode === 'level') NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
      else NP.report(o.win ? { score: save.stats.wins, win: true, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nfc_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-freecell-daily', name: 'Neon FreeCell · ' + T('nfc_daily_t') } : { id: 'neon-freecell', name: 'Neon FreeCell' }, 'day');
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
    if (g.type === 'moves') return T('nfc_goal_moves', { n: g.n });
    if (g.type === 'time') return T('nfc_goal_time', { t: fmtTime(g.n) });
    if (g.type === 'noundo') return T('nfc_goal_noundo');
    return '';
  }
  const cellsName = (n) => T('nfc_cells_n', { n });

  // ---------- HUD ----------
  function renderHud() {
    $('score').textContent = fmt(S.score);
    $('hud-coins').textContent = fmt(save.coins);
    $('moves').textContent = T('nfc_moves', { n: S.moves });
    $('timer').textContent = '⏱ ' + fmtTime(S.time);
    const L = S.level;
    if (S.mode === 'level') {
      $('lvl-name').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('goal').innerHTML = `<span class="chip ok">★ ${T('nfc_goal_win')}</span>` + L.goals.map((g) => `<span class="chip ${goalMet(g) ? 'ok' : 'no'}">★ ${goalText(g)}</span>`).join('');
    } else {
      $('lvl-name').textContent = S.mode === 'daily' ? '📅 ' + T('nfc_daily_t') : '🃏 ' + T('nfc_classic');
      $('goal').innerHTML = S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? `<span class="chip">${T('nfc_daily_best', { n: save.daily.best })}</span>` : '';
    }
    $('best').textContent = `${T('nfc_deal_no', { n: S.deal })} · ${cellsName(S.cells)}`;
    $('b-undo').disabled = !history.length;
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
  const TILT = THREE.MathUtils.degToRad(66);
  let viewZ = MAX_Z;
  function fitColumns() {
    let z = 0;
    for (const col of tab) if (col.length) z = Math.max(z, TAB_Z + tabOffsets(col)[col.length - 1] + CH / 2);
    const want = Math.max(3.2, Math.min(MAX_Z, z + 1));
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
    const wasPortrait = portrait;
    portrait = aspect < 1;
    FAN = portrait ? 0.5 : 0.4;
    MAX_Z = portrait ? 9.4 : 6.6;
    if (wasPortrait !== portrait) { viewZ = MAX_Z; setTimeout(() => layoutCards(), 0); }
    const minX = colX(0) - 0.6, maxX = colX(7) + 0.6, minZ = TOP_Z - CH / 2 - (aspect < 1 ? 1.6 : 0.2), maxZ = viewZ + 0.1;
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = (maxZ - minZ) * Math.sin(TILT);
    const vPad = portrait ? 1.3 : 1.34; // room for the HUD at the top and the buttons at the bottom
    camDist = Math.max(depth / 2 / halfV * vPad, (maxX - minX) / 2 / (halfV * aspect) * (portrait ? 1.02 : 1.1));
    // the parrot's barrel: beside the free cells when the screen is wide enough, else just behind the middle of the top row
    PERCH.set(portrait ? 0 : colX(0) - 1.85, 0, portrait ? TOP_Z - CH / 2 - 0.55 : TOP_Z + 0.3);
    if (perch) perch.position.set(PERCH.x, 0, PERCH.z);
    if (!pr.path.length) pr.pos.set(PERCH.x, PERCH_Y, PERCH.z);
    camTarget.set(0, 0, (minZ + maxZ) / 2 + (portrait ? 0.15 : 0.1));
    // tall screens: the width sets the distance and leaves depth to spare, so keep the top row near the top of the screen
    if (portrait) {
      const halfVis = camDist * halfV / Math.sin(TILT) * 0.86;
      camTarget.z = Math.max(camTarget.z, minZ - 0.4 + halfVis);
    }
    camera.updateProjectionMatrix();
    glowA.position.set(-7, 5, -6);
    glowB.position.set(7, 5, 6);
    sun.target.position.copy(camTarget);
    sun.target.updateMatrixWorld();
  }
  const camBase = new THREE.Vector3();
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    if (menu) {
      // low over the stern, looking along the deck to the port on the horizon; the ship rolls a little
      const t = clock.elapsedTime;
      const yaw = Math.sin(t * 0.07) * 0.18 + (portrait ? 0 : -0.12);
      const d = portrait ? 30 : 23;
      camBase.set(Math.sin(yaw) * d, 7.5 + Math.sin(t * 0.5) * 0.25, 13 + Math.cos(yaw) * d * 0.45);
      camera.position.copy(camBase);
      camera.lookAt(portrait ? 0 : -1.5, 2.2, -14);
      return;
    }
    camBase.set(0, Math.sin(TILT) * camDist, camTarget.z + Math.cos(TILT) * camDist);
    camera.position.lerp(camBase, 1 - Math.exp(-dt * 5));
    camera.lookAt(camTarget.x, 0, camTarget.z);
  }

  // ---------- menu ----------
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    const L = nextLevel();
    setPort(CHAPTERS[L.ch - 1].port); // the port of your next deal
    // on the deck behind the menu: the four suits laid out ace to king in fans, as if a game was just won
    newDeal(L.deal, 4);
    tab = tab.map(() => []); cells = [-1, -1, -1, -1]; found = [[], [], [], []];
    for (const cd of cards) cd.anim = null;
    for (let s = 0; s < 4; s++) {
      for (let r = 0; r < 13; r++) {
        const c = s * 13 + r, cd = cards[c];
        const ang = -1.05 + (r / 12) * 2.1 + (s - 1.5) * 0.06;
        const cx = -1.2 + (s % 2) * 2.6, cz = -0.8 + Math.floor(s / 2) * 3.6;
        cd.pos.set(cx + Math.sin(ang) * 1.6, CARD_Y + (s * 13 + r) * STEP_Y * 0.5, cz - Math.cos(ang) * 1.1 + 1.1);
        cd.rz = 0;
        cd.group.position.copy(cd.pos);
        cd.group.rotation.set(0, -ang * 0.9, 0);
      }
    }
    for (const l of cellLocks) l.visible = false;
    slotGroup.visible = false;
    if (menuBarrel) menuBarrel.visible = true;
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
    $('m-level').textContent = T('nfc_level_short', { n: li.level });
    $('m-xp').textContent = T('nfc_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpring').style.setProperty('--p', (li.xp / li.need * 100).toFixed(1));
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nfc_tagline');
    const L = nextLevel();
    $('m-map-t').textContent = T('nfc_voyage');
    $('sail-t').textContent = T('nfc_play');
    $('sail-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('nfc_deal_n', { id: L.id })}`;
    // the ports on the map: done, the one you are at, and the ones still ahead
    CHAPTERS.forEach((c) => {
      const el = $('port-' + c.id);
      el.classList.toggle('done', chapterDone(c.id));
      el.classList.toggle('here', c.id === L.ch);
      el.classList.toggle('locked', !chapterOpen(c.id));
      el.querySelector('b').textContent = T(c.key);
      el.querySelector('small').textContent = `${chapterStars(c.id)}/${PER * 3}★ · ${c.cells}⚓`;
      el.title = cellsName(c.cells);
    });
    $('pl-classic-t').textContent = T('nfc_classic');
    $('pl-classic-s').textContent = save.best ? T('nfc_best', { n: fmt(save.best) }) : T('nfc_classic_s');
    $('deal-in').placeholder = T('nfc_deal_ph');
    $('pl-daily-t').textContent = T('nfc_daily');
    $('pl-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nfc_daily_best', { n: save.daily.best }) : T('nfc_daily_s');
    setDot($('pl-daily'), save.daily.date !== dayStr() || !save.daily.done);
    const g = giftInfo();
    const nodes = [['node-ports', 'nfc_nav_tour'], ['node-quests', 'nfc_nav_quests'], ['node-shop', 'nfc_nav_shop'], ['node-awards', 'nfc_nav_awards'],
      ['node-board', 'nfc_nav_board'], ['node-gift', 'nfc_gift_t'], ['node-settings', 'nfc_nav_settings']];
    for (const [id, key] of nodes) $(id).querySelector('b').textContent = T(key);
    const done2 = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('node-quests').querySelector('small').textContent = T('nfc_quests_s', { done: done2, all: 3 });
    $('node-gift').querySelector('small').textContent = g.ready ? '+' + g.coins : '✓';
    setDot($('node-quests'), unclaimed() > 0);
    setDot($('node-gift'), g.ready);
    $('credits').textContent = T('nfc_credits');
    $('p-title').textContent = T('nfc_pause');
    $('p-resume').textContent = T('nfc_resume');
    $('p-restart').textContent = T('nfc_restart');
    $('p-giveup').textContent = T('nfc_give_up');
    $('p-quit').textContent = T('nfc_quit');
    for (const [id, key] of [['home-btn', 'nfc_home'], ['hub-btn', 'nfc_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nfc_menu');
    $('b-undo').title = T('nfc_undo');
    $('b-hint').title = T('nfc_hint');
    $('b-home').title = T('nfc_send_home');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('sail').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  CHAPTERS.forEach((c) => {
    $('port-' + c.id).onclick = () => {
      if (!chapterOpen(c.id)) { sfx.init(); sfx.bad(); toast('🔒 ' + T('nfc_chapter_locked', { n: c.needStars })); return; }
      openPanel('levels', { ch: c.id });
    };
  });
  // Classic: tap the plank for a random deal, or type a deal number and press the arrow (or Enter)
  function playTyped() {
    const n = Math.floor(+$('deal-in').value);
    if (!(n >= 1 && n <= MAX_DEAL)) { sfx.init(); sfx.bad(); toast(T('nfc_deal_range', { n: fmt(MAX_DEAL) })); return; }
    sfx.init(); sfx.click();
    startClassic(n);
  }
  $('pl-classic').onclick = (e) => { if (e.target.closest('.dealno')) return; sfx.init(); sfx.click(); startClassic(); };
  $('deal-go').onclick = (e) => { e.stopPropagation(); playTyped(); };
  $('deal-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); playTyped(); } e.stopPropagation(); });
  $('pl-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('node-gift').onclick = () => { sfx.init(); if (giftInfo().ready) claimGift(); else { sfx.bad(); toast(T('nfc_gift_claimed')); } };
  $('node-quests').onclick = () => openPanel('quests');
  $('node-ports').onclick = () => openPanel('levels');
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
      let h = `<h2>🧭 ${T('nfc_tour_title')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${cellsName(C.cells)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nfc_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('nfc_deal_no', { n: L.deal })} · ${L.goals.map(goalText).join(' · ')}">${open ? L.n : '🔒'}<small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nfc_claimed') : T('nfc_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📜 ${T('nfc_quests_title')}</h2><h3>${T('nfc_daily_q')} <small style="opacity:.6;font-size:12px">${T('nfc_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nfc_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nfc_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('nfc_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['backs', 'decks', 'parrots']) h += `<button data-tab="${t}" class="${t === tab2 ? 'on' : ''}">${T('nfc_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nfc_in_use') : owned ? T('nfc_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      const PCOL = { scarlet: '#ff3a3a', macaw: '#ff7a2a', green: '#5ad85a', blue: '#3a8aff' };
      if (tab2 === 'backs') for (const b of BACKS) h += item('back', b, T('nfc_back_' + b.id), `<div class="sw back" style="--c:${b.col}"></div>`);
      if (tab2 === 'decks') for (const f of DECKS) h += item('deck', f, T('nfc_deck_' + f.id), `<div class="sw wood" style="--c:${f.col}"></div>`);
      if (tab2 === 'parrots') for (const p of PARROTS) h += item('parrot', p, T('nfc_parrot_' + p.id), `<div class="sw bird" style="--c:${PCOL[p.id]}">🦜</div>`);
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'back' ? BACKS : type === 'deck' ? DECKS : PARROTS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nfc_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nfc_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          if (type === 'parrot') sfx.squawk();
          saveGame();
          applyBack();
          applyDeck();
          applyParrot();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nfc_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      const st = save.stats;
      h += `<div class="statgrid"><div><b>${fmt(st.wins)}</b><small>${T('nfc_stat_wins')}</small></div><div><b>${st.games ? Math.round(st.wins / st.games * 100) : 0}%</b><small>${T('nfc_stat_rate')}</small></div>
        <div><b>${st.fastest ? fmtTime(st.fastest) : '–'}</b><small>${T('nfc_stat_fastest')}</small></div><div><b>${fmt(st.home)}</b><small>${T('nfc_stat_home')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nfc_on'), b = T('nfc_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nfc_settings_title')}</h2>${row('sound', T('nfc_sound'), st.sound)}${row('music', T('nfc_music'), st.music)}
        ${row('quality', T('nfc_quality'), st.quality === 'high', T('nfc_high'), T('nfc_low'))}
        <p class="credits-full">${T('nfc_credits_full')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nfc_reset')}</button></div>`;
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
        if (!confirm(T('nfc_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyBack();
        applyDeck();
        applyParrot();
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
    if (S.moves > 0 && !confirm(T('nfc_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else startClassic(S.deal); };
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; finish({ win: false }); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
    }
    if (S.state !== 'play') return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); }
    else if (e.code === 'KeyU') undo();
    else if (e.code === 'KeyH') hint();
    else if (e.code === 'Space' || e.code === 'KeyA') { e.preventDefault(); sendAllHome(); }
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
    updateParrot(dt, t);
    if (slotGlowT > 0) { slotGlowT -= dt; slotGlow.material.opacity = Math.max(0, Math.min(0.8, slotGlowT * 2)) * (0.65 + Math.sin(t * 8) * 0.25); }
    // the sea moves, and the ship rocks gently (only in the menu, so the cards stay still while you play)
    rippleTex.offset.set(t * 0.004, t * 0.009);
    ripple2.offset.set(-t * 0.006, t * 0.003);
    foam.material.opacity = 0.28 + Math.sin(t * 1.1) * 0.08;
    const menu = S.state === 'menu';
    ship.rotation.z = menu ? Math.sin(t * 0.6) * 0.012 : 0;
    ship.rotation.x = menu ? Math.sin(t * 0.43) * 0.008 : 0;
    ship.position.y = menu ? Math.sin(t * 0.6) * 0.06 : 0;
    for (const l of lanterns) l.L.intensity = lanternOn ? l.base * (0.85 + Math.sin(t * 7 + l.ph) * 0.08 + Math.sin(t * 19 + l.ph * 2) * 0.05) : 0;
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
    window.NFC_DEBUG = {
      S, save, LEVELS, CHAPTERS, scene, world, ship, startLevel, startClassic, startDaily, showMenu, openPanel, setPort, saveGame, finish, hint, undo, sendAllHome,
      get tab() { return tab; }, get cells() { return cells; }, get found() { return found; }, cam: camera,
      locate, doMove, legal, findMoves, allMoves, newDeal, layoutCards, winGame, checkStuck, parrotFly, capacity, pickAt: (x, y) => pick({ clientX: x, clientY: y }),
      // all but `left` cards home, the rest laid out king-down in columns so one tap finishes
      nearlyWon(left = 4) {
        tab = tab.map(() => []); cells = [-1, -1, -1, -1]; found = [[], [], [], []];
        for (let s = 0; s < 4; s++) for (let r = 0; r < 13 - (s < left ? 1 : 0); r++) found[s].push(s * 13 + r);
        for (let s = 0; s < left; s++) tab[s * 2].push(s * 13 + 12);
        layoutCards();
        renderHud();
      },
      cardScreen(c) { const v = cards[c].group.position.clone().project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      colX, TAB_Z, TOP_Z,
    };
  }
})();
