// Neon Darts: 3D darts. 301/501 against the computer (six levels), a ladder of six pub opponents, 30 checkout
// challenges, Daily Checkouts, Target practice and 2-4 players on one device (each seat a person or the computer).
// The player picks the dartboard and the darts from every downloaded model (see CREDITS.txt). Rules: darts.js.
// A classic script that loads Three.js with import(), so it also runs from disk.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, GLTFLoader, RGBELoader;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/RGBELoader.js'),
    ]);
    THREE = mods[0];
    ({ EffectComposer } = mods[1]); ({ RenderPass } = mods[2]); ({ UnrealBloomPass } = mods[3]); ({ OutputPass } = mods[4]);
    ({ GLTFLoader } = mods[5]); ({ RGBELoader } = mods[6]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text ----------
  const EN = window.NDR_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('ndr_loading');

  // ---------- constants ----------
  const D = window.NDR_DARTS;
  const LV = window.NDR_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const BOARD_Y = 1.73; // the bull's height
  const ASSET_V = 2; // raise when a model changes, so browsers fetch it again
  // every dartboard and dart that was downloaded: the player chooses (the target board is Target mode's)
  const BOARDS = [
    { id: 'ph', surround: true }, { id: 'gb', surround: true }, { id: 'ch', surround: false },
    { id: 'inc', surround: true }, { id: 'jp', surround: false },
  ];
  const TARGET_BOARD = { id: 'oga', surround: false };
  const DARTS = ['gb', 'ch_green', 'ch_red', 'inc', 'jp_yellow', 'jp_red', 'oga_green', 'oga_purple'];
  const ROOMS = [
    { id: 'pub', wall: 'brick_wall_001', hdr: 'comfy_cafe', rep: 2.2, price: 0, tint: '#ffffff' },
    { id: 'cabin', wall: 'brown_planks_03', hdr: 'wooden_lounge', rep: 1.6, price: 300, tint: '#ffffff' },
    { id: 'loft', wall: 'concrete_wall_003', hdr: 'colorful_studio', rep: 1.5, price: 500, tint: '#ffffff' },
    { id: 'beach', wall: 'blue_painted_planks', hdr: 'comfy_cafe', rep: 1.6, price: 700, tint: '#ffffff' },
    { id: 'lounge', wall: 'beige_wall_001', hdr: 'wooden_lounge', rep: 1.4, price: 900, tint: '#e8d8c8' },
    { id: 'club', wall: 'black_painted_planks', hdr: 'neon_photostudio', rep: 1.6, price: 1500, tint: '#ffffff' },
  ];
  const SIGNS = [
    { id: 'darts', text: 'DARTS', color: '#22e6ff', price: 0 },
    { id: 'ton', text: '180!', color: '#ff4fd8', price: 400 },
    { id: 'bull', text: 'BULLSEYE', color: '#ffd34d', price: 800 },
    { id: 'gameon', text: 'GAME ON', color: '#6bff9e', price: 1200 },
  ];
  // who made each model (names, not translated)
  const MAKER = { ph: 'Poly Haven', gb: 'Glowbox 3D', ch: 'chaschinkaa', inc: 'Incg5764', jp: 'Jarlan Perez', oga: 'OpenGameArt' };
  const PCOLORS = ['#22e6ff', '#ff4fd8', '#ffd34d', '#6bff9e'];
  const PEMOJI = ['🙂', '😎', '🤩', '🥳'];

  // ---------- save ----------
  const SAVE_KEY = 'neonDartsSave';
  const STAT_KEYS = ['games', 'wins', 'legs', 'darts', 'tons', 'max180', 'bulls', 'trebles', 'checkouts', 'bigout', 'party', 'starsEarned', 'daily', 'bought', 'targets', 'co100'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, stars: {}, board: 'ph', dart: 'inc', room: 'pub', sign: 'darts', owned: { room: ['pub'], sign: ['darts'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false }, targetBest: 0, best501: 0,
      settings: { sound: true, music: false, quality: isTouch ? 'low' : 'high', hints: true },
      quick: { level: 2, start: 501, dbl: true, legs: 1 },
      party: { game: 'x01', start: 301, dbl: false, seats: [{ cpu: 0 }, { cpu: 0 }] },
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
      save.quick = Object.assign(f.quick, raw.quick || {});
      save.party = Object.assign(f.party, raw.party || {});
    }
  } catch (e) { /* a broken save starts fresh */ }
  if (!BOARDS.some((b) => b.id === save.board)) save.board = 'ph';
  if (!DARTS.includes(save.dart)) save.dart = 'inc';
  function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }

  const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const utcDay = () => Math.floor(Date.now() / 864e5);
  function weekKey(d = new Date()) { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); return dayStr(m); }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- XP, quests, gift, achievements ----------
  function levelInfo() {
    let L = 1, xp = save.xp;
    while (xp >= 300 + 150 * L) { xp -= 300 + 150 * L; L++; }
    return { level: L, xp, need: 300 + 150 * L };
  }
  const QUEST_POOL = [
    { id: 'wins', stat: 'wins', n: [1, 2, 3], key: 'ndr_q_wins' },
    { id: 'tons', stat: 'tons', n: [2, 4, 8], key: 'ndr_q_tons' },
    { id: 'bulls', stat: 'bulls', n: [2, 4, 8], key: 'ndr_q_bulls' },
    { id: 'trebles', stat: 'trebles', n: [6, 12, 20], key: 'ndr_q_trebles' },
    { id: 'checkouts', stat: 'checkouts', n: [2, 4, 6], key: 'ndr_q_checkouts' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 9], key: 'ndr_q_stars' },
    { id: 'darts', stat: 'darts', n: [60, 120, 200], key: 'ndr_q_darts' },
  ];
  const QUEST_COINS = [60, 100, 160], WEEK_COINS = [300, 400, 500];
  function pickQuests(seedStr, mult) {
    const rng = seeded(hash(seedStr)), pool = QUEST_POOL.slice(), list = [];
    for (let i = 0; i < 3; i++) { const q = pool.splice(Math.floor(rng() * pool.length), 1)[0]; list.push({ id: q.id, tier: i, n: q.n[i] * mult, p: 0, claimed: false }); }
    return list;
  }
  function refreshQuests() {
    const d = dayStr(), w = weekKey();
    if (save.quests.date !== d) save.quests = { date: d, list: pickQuests('q' + d, 1) };
    if (save.weekly.week !== w) save.weekly = { week: w, list: pickQuests('w' + w, 4) };
  }
  const qdef = (q) => QUEST_POOL.find((x) => x.id === q.id);
  const questText = (q) => T(qdef(q).key, { n: fmt(q.n) });
  const questCoins = (q, week) => (week ? WEEK_COINS : QUEST_COINS)[q.tier];
  function bump(stat, amount = 1) {
    if (!amount) return;
    save.stats[stat] = (save.stats[stat] || 0) + amount;
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= q.n) continue;
        q.p = Math.min(q.n, q.p + amount);
        if (q.p >= q.n) done.push(q);
      }
      void week;
    }
    for (const q of done) toast('✅ ' + T('ndr_quest_done', { t: questText(q) }));
  }
  const unclaimed = () => [...save.quests.list, ...save.weekly.list].filter((q) => q.p >= q.n && !q.claimed).length;
  function giftInfo() {
    const today = dayStr(), y = new Date(); y.setDate(y.getDate() - 1);
    const streak = save.gift.last === dayStr(y) ? save.gift.streak + 1 : 1;
    return { ready: save.gift.last !== today, streak: save.gift.last === today ? save.gift.streak : streak, coins: 50 + 25 * (Math.min(7, streak) - 1) };
  }
  function claimGift() {
    const g = giftInfo();
    if (!g.ready) { openPanel('quests'); return; }
    save.gift = { last: dayStr(), streak: g.streak };
    save.coins += g.coins;
    saveGame(); sfx.coin();
    toast(`🎁 +${g.coins} <span class="coin"></span>`);
    renderMenu();
  }

  const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const oppStars = (ch) => LV.LADDER.filter((L) => L.ch === ch).reduce((a, L) => a + (save.stars[L.id] || 0), 0);
  const oppOpen = (ch) => ch === 1 || (oppOpen(ch - 1) && !!save.stars[`l${ch - 1}-3`] && oppStars(ch - 1) >= LV.OPPONENTS[ch - 1].needStars);
  const ladderOpen = (L) => oppOpen(L.ch) && (L.n === 1 || !!save.stars[`l${L.ch}-${L.n - 1}`]);
  function nextLadder() {
    for (const L of LV.LADDER) if (ladderOpen(L) && !save.stars[L.id]) return L;
    for (const L of LV.LADDER) if (ladderOpen(L) && save.stars[L.id] < 3) return L;
    return LV.LADDER[LV.LADDER.length - 1];
  }
  const coStars = (ch) => LV.CHECKOUTS.filter((c) => c.ch === ch).reduce((a, c) => a + (save.stars[c.id] || 0), 0);
  const coChOpen = (ch) => ch === 1 || (coChOpen(ch - 1) && coStars(ch - 1) >= LV.CHECKOUT_CHAPTERS[ch - 1].needStars);
  const coOpen = (c) => coChOpen(c.ch) && (c.n === 1 || !!save.stars[`c${c.ch}-${c.n - 1}`]);
  function nextCheckout() {
    for (const c of LV.CHECKOUTS) if (coOpen(c) && !save.stars[c.id]) return c;
    for (const c of LV.CHECKOUTS) if (coOpen(c) && save.stars[c.id] < 3) return c;
    return LV.CHECKOUTS[0];
  }
  const coDone = () => LV.CHECKOUTS.filter((c) => save.stars[c.id]).length;

  const ACH = [
    ['first', (s) => s.wins >= 1, 30], ['wins10', (s) => s.wins >= 10, 150], ['wins50', (s) => s.wins >= 50, 500],
    ...LV.OPPONENTS.map((o, i) => ['beat_' + o.id, () => !!save.stars[`l${i + 1}-3`], 100 + 80 * i, o]),
    ['ton', (s) => s.tons >= 1, 40], ['ton50', (s) => s.tons >= 50, 250], ['max', (s) => s.max180 >= 1, 300],
    ['bull', (s) => s.bulls >= 1, 30], ['bull50', (s) => s.bulls >= 50, 250], ['out100', (s) => s.co100 >= 1, 150], ['bigfish', (s) => s.bigout >= 1, 500],
    ['co10', () => coDone() >= 10, 80], ['co30', () => coDone() >= 30, 400], ['party', (s) => s.party >= 3, 80], ['target', () => save.targetBest >= 600, 150],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50], ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T('ndr_ach_beat', { n: T('ndr_opp_' + a[3].id) }) : T('ndr_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('ndr_ach_beat_d') : T('ndr_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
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
  scene.background = new THREE.Color('#14110d');
  const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.02, 40);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const hemi = new THREE.HemisphereLight('#fff4e0', '#302018', 0.35);
  scene.add(hemi);
  // the lamp over the board
  const spot = new THREE.SpotLight('#fff1d8', 7, 4, 0.62, 0.65, 1.4);
  spot.position.set(0, BOARD_Y + 0.9, 0.95);
  spot.target.position.set(0, BOARD_Y - 0.05, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0005; spot.shadow.normalBias = 0.01;
  scene.add(spot, spot.target);
  const fill = new THREE.DirectionalLight('#d8e6ff', 0.25);
  fill.position.set(-1, 2.5, 3);
  scene.add(fill);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const gltf = new GLTFLoader();
  const rgbe = new RGBELoader();
  const texLoader = new THREE.TextureLoader();
  const loadGltf = (url) => new Promise((res, rej) => gltf.load(url, res, undefined, rej));

  // the wall, a floor below the view (where missed darts fall) and the neon sign
  const wallMat = new THREE.MeshStandardMaterial({ color: '#777', roughness: 0.92 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.2), wallMat);
  wall.position.set(0, 1.6, -0.05);
  wall.receiveShadow = true;
  scene.add(wall);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 2);
  scene.add(floor);
  const signMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.3), signMat);
  sign.position.set(-0.95, BOARD_Y + 0.42, -0.04);
  scene.add(sign);
  const signGlow = new THREE.PointLight('#22e6ff', 0.6, 2.2, 2);
  signGlow.position.set(-0.95, BOARD_Y + 0.42, 0.15);
  scene.add(signGlow);
  function setSign(id) {
    const s = SIGNS.find((x) => x.id === id) || SIGNS[0];
    const c = document.createElement('canvas'); c.width = 1024; c.height = 280;
    const g = c.getContext('2d');
    g.font = '900 150px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(s.text).width, sc = Math.min(1, 940 / w);
    g.save(); g.translate(512, 140); g.scale(sc, 1);
    g.lineJoin = 'round';
    g.shadowColor = s.color; g.shadowBlur = 40; g.strokeStyle = s.color; g.lineWidth = 18; g.strokeText(s.text, 0, 0);
    g.shadowBlur = 12; g.lineWidth = 7; g.strokeStyle = '#ffffff'; g.strokeText(s.text, 0, 0);
    g.restore();
    if (signMat.map) signMat.map.dispose();
    signMat.map = new THREE.CanvasTexture(c);
    signMat.map.colorSpace = THREE.SRGBColorSpace;
    signMat.needsUpdate = true;
    signGlow.color.set(s.color);
  }
  const wallCache = new Map(), hdrCache = new Map();
  let roomNow = '';
  async function setRoom(id) {
    const r = ROOMS.find((x) => x.id === id) || ROOMS[0];
    if (roomNow === r.id) return;
    roomNow = r.id;
    try {
      if (!wallCache.has(r.wall)) {
        const [map, nor] = await Promise.all([`walls/${r.wall}_diff.jpg`, `walls/${r.wall}_nor.jpg`].map((u) => new Promise((res, rej) => texLoader.load(u, res, undefined, rej))));
        map.colorSpace = THREE.SRGBColorSpace;
        for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
        wallCache.set(r.wall, { map, nor });
      }
      if (!hdrCache.has(r.hdr)) {
        const tex = await new Promise((res, rej) => rgbe.load(`rooms/${r.hdr}.hdr`, res, undefined, rej));
        tex.mapping = THREE.EquirectangularReflectionMapping;
        hdrCache.set(r.hdr, pmrem.fromEquirectangular(tex).texture);
        tex.dispose();
      }
      if (roomNow !== r.id) return;
      const w = wallCache.get(r.wall);
      for (const t of [w.map, w.nor]) t.repeat.set(r.rep * 1.75, r.rep);
      wallMat.map = w.map; wallMat.normalMap = w.nor; wallMat.color.set(r.tint); wallMat.needsUpdate = true;
      scene.environment = hdrCache.get(r.hdr);
      scene.environmentIntensity = 0.55;
    } catch (e) { console.warn('room', id, e); }
  }

  // ---------- the board ----------
  const boardRoot = new THREE.Group();
  boardRoot.position.set(0, BOARD_Y, 0);
  scene.add(boardRoot);
  const glbCache = new Map();
  function glb(url) { if (!glbCache.has(url)) glbCache.set(url, loadGltf(url)); return glbCache.get(url); }
  let boardObj = null, surround = null, boardNow = '';
  async function setBoard(def) {
    if (boardNow === def.id) return;
    boardNow = def.id;
    const g = await glb(`models/boards/${def.id}.glb?v=${ASSET_V}`);
    if (boardNow !== def.id) return;
    if (boardObj) boardRoot.remove(boardObj);
    if (surround) { boardRoot.remove(surround); surround = null; }
    boardObj = g.scene.clone();
    boardObj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = true;
      const m = o.material;
      if (!m) return;
      m.envMapIntensity = 0.6;
      if (m.metalness > 0.4 && !m.metalnessMap) m.metalness = 0.15; // a sisal board is not metal: some exports say it is, which washes it out
    });
    boardRoot.add(boardObj);
    const backZ = new THREE.Box3().setFromObject(boardObj).min.z; // the face is at z=0, the back hangs on the wall
    wall.position.z = backZ - 0.002;
    sign.position.z = backZ + 0.001;
    if (def.surround) {
      // the black rubber ring that catches the misses
      const shape = new THREE.Shape(); shape.absarc(0, 0, 0.36, 0, Math.PI * 2, false);
      const hole = new THREE.Path(); hole.absarc(0, 0, 0.2235, 0, Math.PI * 2, true); shape.holes.push(hole);
      const depth = Math.max(0.006, -backZ - 0.006);
      surround = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 64 }),
        new THREE.MeshStandardMaterial({ color: '#0b0b0b', roughness: 0.9, envMapIntensity: 0.3 }));
      surround.position.z = backZ;
      surround.receiveShadow = true;
      boardRoot.add(surround);
    }
  }
  // the darts: one model, cloned for each throw
  let dartProto = null, dartNow = '';
  async function setDart(id) {
    if (dartNow === id && dartProto) return;
    dartNow = id;
    const g = await glb(`models/darts/${id}.glb?v=${ASSET_V}`);
    if (dartNow !== id) return;
    dartProto = g.scene;
    dartProto.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material) o.material.envMapIntensity = 1; } });
  }
  function makeDart() {
    const d = dartProto.clone();
    const wrap = new THREE.Group();
    wrap.add(d);
    scene.add(wrap);
    return wrap;
  }

  // ---------- particles ----------
  const sparkTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const MAXP = 600, pGeo = new THREE.BufferGeometry(), pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.014, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 20, speed = 0.5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z + 0.01, vx: Math.cos(a) * speed * u, vy: Math.sin(a) * speed * u + 0.2, vz: 0.15 + Math.random() * 0.3, life: 0.5 + Math.random() * 0.6, t: 0, r: c.r, g: c.g, b: c.b });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (const p of parts) {
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 1.4 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = 1 - p.t / p.life;
      pPos[j * 3] = p.x; pPos[j * 3 + 1] = p.y; pPos[j * 3 + 2] = p.z;
      pCol[j * 3] = p.r * k; pCol[j * 3 + 1] = p.g * k; pCol[j * 3 + 2] = p.b * k;
      parts[j++] = p;
    }
    parts.length = j;
    pGeo.setDrawRange(0, j);
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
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
  const sleep = (s) => new Promise((r) => tween(s, () => {}, r));

  // ---------- sound ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    function init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = save.settings.sound ? 0.5 : 0; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = save.settings.music ? 0.22 : 0; musicBus.connect(ctx.destination);
      if (save.settings.music) startMusic();
    }
    function tone(f, dur, type = 'sine', vol = 0.2, delay = 0, f2 = null, bus = null) {
      if (!ctx) return;
      const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus || master); o.start(t); o.stop(t + dur + 0.05);
    }
    function noise(dur, freq, q, vol, delay = 0, sweep = 0) {
      if (!ctx) return;
      const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
      if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(master); src.start(t);
    }
    const prog = [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.4) {
        const t = nextT - ctx.currentTime, bar = Math.floor(step / 8) % 4, s = step % 8, ch = prog[bar];
        if (s === 0) tone(mtof(ch[0] - 24), 1.4, 'triangle', 0.05, t, null, musicBus);
        if (s === 4) tone(mtof(ch[0] - 17), 0.9, 'triangle', 0.04, t, null, musicBus);
        if (s % 2 === 1) tone(mtof(ch[(step >> 1) % 3]), 0.25, 'square', 0.012, t, null, musicBus);
        step++; nextT += 0.27;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 120); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.22 : 0; if (on) startMusic(); else stopMusic(); },
      whoosh() { noise(0.28, 900, 0.8, 0.12, 0, 2600); },
      thunk(hard) { noise(0.07, hard ? 1300 : 700, 1.2, 0.6); tone(hard ? 180 : 120, 0.09, 'sine', 0.3); },
      wall() { noise(0.05, 2400, 2, 0.4); tone(520, 0.05, 'triangle', 0.08); },
      drop() { noise(0.12, 1800, 3, 0.25, 0.25); tone(900, 0.06, 'triangle', 0.08, 0.25); },
      bust() { tone(160, 0.45, 'sawtooth', 0.08, 0, 90); },
      cheer(big) { noise(big ? 1.6 : 0.9, 1400, 0.6, big ? 0.35 : 0.2, 0, big ? 2200 : 1800); if (big) [0, 4, 7, 12].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.08, 0.1 + i * 0.08)); },
      coin() { tone(1046, 0.08, 'square', 0.07); tone(1568, 0.15, 'square', 0.07, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.4, 'triangle', 0.1, i * 0.07)); tone(mtof(43), 1.2, 'sine', 0.1); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(62 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.07); },
      bad() { tone(220, 0.25, 'sawtooth', 0.07, 0, 140); },
    };
  })();

  // ---------- camera ----------
  const cam = { zoom: false, menu: true, pos: new THREE.Vector3(0, BOARD_Y, 3), look: new THREE.Vector3(0, BOARD_Y, 0) };
  function camTarget() {
    const a = window.innerWidth / window.innerHeight, t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (G.state === 'menu') {
      // the board on the right of the chalkboard, the neon sign in view
      const wide = window.innerWidth > 760;
      const h = wide ? 1.35 : 1.5;
      const d = Math.max(h, (wide ? 1.9 : 1.1) / a) / 2 / t;
      const lx = wide ? -0.42 * Math.min(1.6, a) : 0;
      return { pos: new THREE.Vector3(lx + 0.25, BOARD_Y + (wide ? 0.05 : -0.32), d), look: new THREE.Vector3(lx, BOARD_Y + (wide ? 0.05 : -0.32), 0) };
    }
    // metres of wall in view: room above the board for the scoreboard and below it for the visit bar
    const hv = a >= 1 ? (cam.zoom ? 0.46 : 0.74) : Math.max(cam.zoom ? 0.4 : 0.56, (cam.zoom ? 0.36 : 0.5) / a);
    const d = hv / 2 / t;
    const up = cam.zoom ? 0 : hv * 0.03;
    return { pos: new THREE.Vector3(0, BOARD_Y + up - 0.03, d), look: new THREE.Vector3(0, BOARD_Y + up, 0) };
  }
  function placeCamera(dt, instant) {
    if (cam.hold) return; // the debug tools hold the camera still
    const tg = camTarget(), k = instant ? 1 : Math.min(1, dt * 4);
    cam.pos.lerp(tg.pos, k); cam.look.lerp(tg.look, k);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
  }
  function layout() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
  const project = (bx, by) => { const v = new THREE.Vector3(bx, by + BOARD_Y, 0).project(camera); return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight]; };

  // ---------- game state ----------
  const G = {
    state: 'menu', // menu | play | over
    mode: 'quick', // ladder | quick | party | checkout | daily | target
    rules: null, players: [], turn: 0, legStarter: 0, visit: null, busy: false, token: 0, stuck: [], ladder: null, co: null,
    dailyList: null, dailyIdx: 0, dailyDarts: 0, dailyFails: 0, coDarts: 0,
  };

  // ---------- aiming and throwing ----------
  const aim = { on: false, x: 0, y: 0, hold: 0, holding: false, pointer: null, t: 0, cpu: false };
  const WOBBLE = 0.021; // how far the hand drifts (metres) before it steadies
  function steadiness() {
    const t = aim.hold;
    if (!aim.holding) return 1;
    if (t < 0.7) return 1 - 0.66 * (t / 0.7);
    if (t < 1.9) return 0.34;
    return Math.min(1.5, 0.34 + (t - 1.9) * 0.55);
  }
  function wobble() {
    const A = WOBBLE * steadiness(), t = aim.t;
    return { x: A * (0.62 * Math.sin(1.7 * t) + 0.38 * Math.sin(2.9 * t + 1.3)), y: A * (0.6 * Math.sin(2.1 * t + 2.2) + 0.4 * Math.sin(3.4 * t + 0.4)) };
  }
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), facePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  function boardAt(sx, sy) {
    ndc.set((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(facePlane, p)) return null;
    return { x: p.x, y: p.y - BOARD_Y };
  }
  const humanTurn = () => G.state === 'play' && !G.busy && G.visit && !cur().cpu;
  const TOUCH_LIFT = 70; // px: on a touch screen the aim sits above the finger
  const el = renderer.domElement;
  function pointerAim(e) {
    const lift = e.pointerType === 'touch' ? TOUCH_LIFT : 0;
    const p = boardAt(e.clientX, e.clientY - lift);
    if (p) { aim.x = Math.max(-0.4, Math.min(0.4, p.x)); aim.y = Math.max(-0.4, Math.min(0.4, p.y)); }
  }
  el.addEventListener('pointermove', (e) => {
    if (!humanTurn()) return;
    if (e.pointerType === 'touch' && aim.pointer !== e.pointerId) return;
    aim.on = true;
    pointerAim(e);
  });
  el.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (!humanTurn() || aim.pointer != null) return;
    aim.pointer = e.pointerId;
    el.setPointerCapture(e.pointerId);
    aim.on = true; aim.holding = true; aim.hold = 0;
    pointerAim(e);
    $('aimhint').classList.add('hidden');
  });
  const release = (e) => {
    if (aim.pointer !== e.pointerId) return;
    aim.pointer = null;
    if (!humanTurn() || !aim.holding) { aim.holding = false; return; }
    const w = wobble();
    aim.holding = false;
    if (e.pointerType === 'touch') aim.on = false;
    const p = D.scatter({ x: aim.x + w.x, y: aim.y + w.y }, 0.0035);
    throwDart(p);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', (e) => { if (aim.pointer === e.pointerId) { aim.pointer = null; aim.holding = false; } });

  function updateReticle(dt) {
    const r = $('reticle');
    aim.t += dt * (aim.cpu ? 0.8 : 1);
    if (aim.holding) aim.hold += dt;
    const show = G.state === 'play' && aim.on && G.visit && (!G.busy || aim.cpu);
    r.classList.toggle('hidden', !show);
    if (!show) return;
    const w = aim.cpu ? { x: 0, y: 0 } : wobble();
    const [sx, sy] = project(aim.x + w.x, aim.y + w.y);
    r.style.transform = `translate(${sx}px, ${sy}px)`;
    const s = steadiness();
    r.classList.toggle('steady', aim.holding && s < 0.4);
    r.classList.toggle('shaky', aim.holding && s > 1.05);
  }

  // the dart flies from the thrower's hand to p (board coordinates) and sticks, or bounces out and drops
  function flyDart(p, hit) {
    return new Promise((done) => {
      const d = makeDart();
      const from = camera.position.clone().add(new THREE.Vector3(0.1, -0.14, -0.25).applyQuaternion(camera.quaternion));
      const off = hit.off === true || (hit.label === 'MISS' && Math.hypot(p.x, p.y) > (boardNow === 'ch' ? 0.3 : surround ? 0.36 : 0.23));
      const to = new THREE.Vector3(p.x, p.y + BOARD_Y, 0);
      const dur = 0.3;
      const tilt = new THREE.Vector3(0.22 + (Math.random() - 0.5) * 0.16, -0.2 - Math.random() * 0.12, 1).normalize(); // the tail leans back toward the throwing hand
      sfx.whoosh();
      tween(dur, (k) => {
        const pos = from.clone().lerp(to, k);
        pos.y += Math.sin(k * Math.PI) * 0.05;
        const dir = to.clone().sub(from).normalize();
        const back = dir.clone().negate().lerp(tilt, k * k);
        d.position.copy(pos);
        d.lookAt(pos.clone().add(back)); // the dart's +Z (its tail) points back along its path
        d.rotateZ(k * 3);
      }, () => {
        if (hit.label === 'MISS' && off) {
          // into the wall or off the surround: it drops to the floor
          sfx.wall(); sfx.drop();
          const a = d.position.clone();
          tween(0.7, (k) => { d.position.set(a.x, a.y - k * k * (a.y - 0.05), a.z + k * 0.25); d.rotation.x += 0.2; }, () => { scene.remove(d); }, 0.05);
        } else {
          sfx.thunk(hit.m === 3 || hit.label === 'BULL');
          G.stuck.push(d);
          const c = hit.label === 'BULL' || hit.label === '25' ? '#ff4060' : hit.m === 3 ? '#ffd34d' : hit.m === 2 ? '#6bff9e' : '#22e6ff';
          if (hit.v >= 40 || hit.m === 3) burst(to, c, hit.label === 'BULL' ? 40 : 18, 0.45);
        }
        done();
      });
    });
  }
  function popHit(p, text) {
    const [sx, sy] = project(p.x, p.y);
    const n = document.createElement('div');
    n.id = 'hit'; n.textContent = text;
    n.style.left = (sx - 20) + 'px'; n.style.top = (sy - 40) + 'px';
    document.body.appendChild(n);
    setTimeout(() => n.remove(), 1000);
  }
  function clearStuck() {
    for (const d of G.stuck) {
      const a = d.position.clone();
      tween(0.35, (k) => { d.position.set(a.x, a.y, a.z + k * 0.5); d.scale.setScalar(1 - k * 0.6); }, () => scene.remove(d));
    }
    G.stuck = [];
  }

  // ---------- matches ----------
  const cur = () => G.players[G.turn];
  function makePlayer(o) {
    return Object.assign({ name: '', cpu: 0, emoji: '🙂', color: '#22e6ff', rem: 0, legs: 0, darts: 0, scored: 0, best: 0, legDarts: 0, vdarts: 0, bestLeg: 0, clock: 1, pts: 0, visits: 0, tons: 0, hiOut: 0 }, o);
  }
  async function startMatch(mode, rules, players, extra = {}) {
    sfx.init();
    G.token++;
    G.mode = mode; G.rules = rules; G.players = players.map(makePlayer);
    Object.assign(G, { ladder: null, co: null }, extra);
    await Promise.all([setBoard(rules.type === 'target' ? TARGET_BOARD : BOARDS.find((b) => b.id === save.board) || BOARDS[0]), setDart(save.dart),
      setRoom(G.ladder ? G.ladder.opp.room : save.room)]);
    clearStuck();
    G.state = 'play';
    $('menu').classList.add('hidden'); $('result').classList.add('hidden'); $('panel').classList.add('hidden');
    $('hud').classList.remove('hidden');
    G.legStarter = 0;
    startLeg();
  }
  function startLeg() {
    for (const p of G.players) { p.rem = G.rules.start || 0; p.legDarts = 0; p.clock = 1; p.pts = 0; p.tdarts = 0; }
    G.turn = G.legStarter;
    beginVisit();
  }
  function beginVisit() {
    const p = cur();
    G.visit = { darts: [], start: p.rem, startClock: p.clock, startPts: p.pts };
    G.busy = false;
    renderHud();
    if (p.cpu) cpuVisit();
    else {
      aim.on = !isTouch; aim.cpu = false; aim.holding = false;
      if (!isTouch) { aim.x = 0; aim.y = 0.1; }
      if (save.settings.hints && save.stats.darts < 12) { $('aimhint').textContent = T(isTouch ? 'ndr_aim_touch' : 'ndr_aim_mouse'); $('aimhint').classList.remove('hidden'); }
    }
  }
  const dartsPerVisit = () => 3;
  async function throwDart(p) {
    const tok = G.token;
    G.busy = true;
    const pl = cur();
    const hit = G.rules.type === 'target' ? Object.assign(D.scoreTarget(p.x, p.y), { m: 1 }) : D.score(p.x, p.y);
    await flyDart(p, hit);
    if (tok !== G.token) return;
    pl.darts++; pl.legDarts++;
    if (!pl.cpu) bump('darts');
    G.visit.darts.push(hit);
    if (!pl.cpu) {
      if (hit.label === 'BULL' || hit.label === '25') bump('bulls');
      if (hit.m === 3) bump('trebles');
    }
    popHit(p, hit.label === 'MISS' ? T('ndr_miss') : hit.label === 'BULL' ? T('ndr_bull') : hit.label);
    let end = G.visit.darts.length >= dartsPerVisit();
    let outcome = null;
    if (G.rules.type === 'x01') {
      const r = D.applyX01(pl.rem, hit, G.rules.dbl);
      if (r.bust) { outcome = 'bust'; end = true; pl.rem = G.visit.start; }
      else { pl.rem = r.rem; if (r.done) { outcome = 'out'; end = true; } }
    } else if (G.rules.type === 'clock') {
      const want = pl.clock <= 20 ? pl.clock : 25;
      if (hit.n === want) { pl.clock++; if (pl.clock > 21) { outcome = 'out'; end = true; } }
    } else if (G.rules.type === 'target') {
      pl.pts += hit.v; pl.tdarts++;
    }
    // checkouts allow 9 darts
    if (G.rules.maxDarts && pl.legDarts >= G.rules.maxDarts && outcome !== 'out') end = true;
    renderHud();
    if (end) await endVisit(outcome);
    else G.busy = false;
  }
  async function endVisit(outcome) {
    const tok = G.token;
    const pl = cur();
    G.busy = true;
    aim.on = false;
    const total = G.visit.darts.reduce((a, h) => a + h.v, 0);
    pl.visits++;
    if (G.rules.type === 'x01') {
      pl.vdarts += G.visit.darts.length;
      if (outcome !== 'bust') { pl.scored += total; if (total > pl.best) pl.best = total; }
      if (outcome === 'bust') { banner(T('ndr_bust'), 1.2, '#ff5c7a'); sfx.bust(); }
      else if (total === 180) { banner('180!', 1.8, '#ff4fd8'); sfx.cheer(true); burst(new THREE.Vector3(0, BOARD_Y + 0.1, 0), '#ff4fd8', 90, 0.9); if (!pl.cpu) bump('max180'); }
      else if (total >= 100) { banner(T('ndr_ton', { n: total }), 1.2, '#ffd34d'); sfx.cheer(false); }
      if (!pl.cpu && outcome !== 'bust' && total >= 100) bump('tons');
      if (outcome === 'out') {
        pl.hiOut = Math.max(pl.hiOut, G.visit.start);
        if (!pl.cpu && G.rules.dbl) { bump('checkouts'); if (G.visit.start >= 100) bump('co100'); if (G.visit.start === 170) bump('bigout'); }
      }
    } else if (G.rules.type === 'target') pl.scored += total;
    await sleep(outcome === 'out' ? 0.9 : 1.0);
    if (tok !== G.token) return;
    clearStuck();
    // what happens next
    if (G.mode === 'checkout' || G.mode === 'daily') return checkoutNext(outcome);
    if (G.rules.type === 'target') {
      if (G.players.every((p) => p.tdarts >= 9)) return finishMatch();
      nextTurn(); return;
    }
    if (outcome === 'out') {
      pl.legs++;
      if (pl.legDarts && G.rules.start === 501 && !pl.cpu && (!pl.bestLeg || pl.legDarts < pl.bestLeg)) pl.bestLeg = pl.legDarts;
      if (!pl.cpu) bump('legs');
      banner(T('ndr_game_shot', { n: pl.name }), 1.6, '#6bff9e');
      sfx.cheer(true);
      await sleep(1.4);
      if (tok !== G.token) return;
      if (pl.legs >= (G.rules.legs || 1)) return finishMatch(pl);
      G.legStarter = (G.legStarter + 1) % G.players.length;
      startLeg();
      return;
    }
    nextTurn();
  }
  function nextTurn() {
    G.turn = (G.turn + 1) % G.players.length;
    if (G.rules.type === 'target') { let n = 0; while (cur().tdarts >= 9 && n++ < 8) G.turn = (G.turn + 1) % G.players.length; }
    if (G.players.length > 1 && !cur().cpu && G.players.filter((p) => !p.cpu).length > 1) banner(T('ndr_your_turn', { n: cur().name }), 1.1, cur().color);
    beginVisit();
  }
  // the computer's visit: it looks at the board, aims, and throws
  async function cpuVisit() {
    const tok = G.token;
    G.busy = true;
    const pl = cur();
    aim.cpu = true; aim.on = true; aim.holding = false;
    for (let i = G.visit.darts.length; i < 3; i++) {
      let label;
      if (G.rules.type === 'x01') label = D.aiTarget(pl.rem, 3 - i, G.rules.dbl, pl.cpu);
      else if (G.rules.type === 'clock') label = pl.clock <= 20 ? 'S' + pl.clock : '25';
      else label = 'BULL';
      const tgt = D.aimPoint(label);
      const sx = aim.x, sy = aim.y;
      await new Promise((r) => tween(0.55, (k) => { const e = ease(k); aim.x = sx + (tgt.x - sx) * e; aim.y = sy + (tgt.y - sy) * e; }, r, 0.25));
      if (tok !== G.token) return;
      await sleep(0.2);
      if (tok !== G.token) return;
      const p = D.scatter(tgt, D.aiSigma(pl.cpu));
      const before = G.visit;
      await throwDart(p);
      if (tok !== G.token || G.visit !== before) return; // the visit ended inside throwDart
      G.busy = true;
    }
  }

  // ---------- checkouts and the daily ----------
  async function checkoutNext(outcome) {
    const tok = G.token;
    const pl = cur();
    const finished = outcome === 'out';
    const outOfDarts = pl.legDarts >= G.rules.maxDarts;
    if (!finished && !outOfDarts) { beginVisit(); return; }
    if (G.mode === 'checkout') { finishMatch(finished ? pl : null); return; }
    // the daily: 5 checkouts in a row
    G.dailyDarts += finished ? pl.legDarts : 12;
    if (!finished) G.dailyFails++;
    banner(finished ? T('ndr_daily_ok', { n: pl.legDarts }) : T('ndr_daily_fail'), 1.3, finished ? '#6bff9e' : '#ff5c7a');
    await sleep(1.3);
    if (tok !== G.token) return;
    G.dailyIdx++;
    if (G.dailyIdx >= G.dailyList.length) { finishMatch(pl); return; }
    G.rules = Object.assign({}, G.rules, { start: G.dailyList[G.dailyIdx] });
    startLeg();
  }
  function dailyList(day) {
    const rng = seeded(hash('ndr-daily-' + day)), out = [];
    const pools = [[24, 60], [61, 100], [81, 120], [101, 140], [121, 170]];
    for (const [a, b] of pools) {
      let s;
      do { s = a + Math.floor(rng() * (b - a + 1)); } while (D.BOGEY.includes(s) || !D.checkout(s, 3, true) || out.includes(s));
      out.push(s);
    }
    return out;
  }

  // ---------- starting each mode ----------
  const me = () => ({ name: T('ndr_you'), cpu: 0, emoji: '🙂', color: '#22e6ff' });
  function startLadder(L) {
    startMatch('ladder', { type: 'x01', start: L.start, dbl: L.dbl, legs: L.legs }, [me(), { name: T('ndr_opp_' + L.opp.id), cpu: L.ai, emoji: L.opp.emoji, color: L.opp.color }], { ladder: L });
    setTimeout(() => banner(`${L.opp.emoji} ${T('ndr_opp_' + L.opp.id)} · ${L.title ? T('ndr_title_match') : T('ndr_match_n', { n: L.n })}`, 2.2, L.opp.color), 300);
  }
  function startQuick() {
    const q = save.quick;
    startMatch('quick', { type: 'x01', start: q.start, dbl: q.dbl, legs: q.legs }, [me(), { name: T('ndr_computer'), cpu: q.level, emoji: '🤖', color: '#ff4fd8' }]);
  }
  function startParty() {
    const p = save.party;
    const rules = p.game === 'x01' ? { type: 'x01', start: p.start, dbl: p.dbl, legs: 1 } : { type: p.game };
    const players = p.seats.map((s, i) => (s.cpu ? { name: T('ndr_cpu_lvl', { n: s.cpu }), cpu: s.cpu, emoji: '🤖', color: PCOLORS[i] } : { name: T('ndr_player_n', { n: i + 1 }), cpu: 0, emoji: PEMOJI[i], color: PCOLORS[i] }));
    startMatch('party', rules, players);
  }
  function startCheckout(c) {
    startMatch('checkout', { type: 'x01', start: c.start, dbl: true, legs: 1, maxDarts: 9 }, [me()], { co: c });
    setTimeout(() => banner(T('ndr_co_banner', { n: c.start }), 2, '#6bff9e'), 300);
  }
  function startDaily() {
    G.dailyList = dailyList(utcDay()); G.dailyIdx = 0; G.dailyDarts = 0; G.dailyFails = 0;
    startMatch('daily', { type: 'x01', start: G.dailyList[0], dbl: true, legs: 1, maxDarts: 9 }, [me()]);
    setTimeout(() => banner(T('ndr_daily_t'), 1.6, '#ffd34d'), 300);
  }
  function startTarget() {
    startMatch('target', { type: 'target' }, [me()]);
    setTimeout(() => banner(T('ndr_target_banner'), 2, '#ff5c7a'), 300);
  }

  // ---------- the end of a match ----------
  function finishMatch(winner) {
    if (G.state !== 'play') return;
    G.state = 'over'; G.busy = true; G.token++;
    aim.on = false;
    const human = G.players.find((p) => !p.cpu);
    let stars = 0, coins = 0, xp = 0, outcome = 'win';
    const lines = [];
    const mode = G.mode;
    if (mode === 'ladder' || mode === 'quick') {
      bump('games');
      const won = winner && !winner.cpu;
      outcome = won ? 'win' : 'lose';
      const lv = G.players[1].cpu;
      if (won) { bump('wins'); coins += 25 + Math.round(15 * lv); xp += 50 + Math.round(20 * lv); } else { coins += 8; xp += 20; }
      if (won && human.bestLeg && (!save.best501 || human.bestLeg < save.best501)) { save.best501 = human.bestLeg; lines.push(T('ndr_best501_new', { n: human.bestLeg })); }
      if (mode === 'ladder') {
        const L = G.ladder;
        const legsWon = human.legs || 1;
        stars = LV.matchStars(won, human.darts / Math.max(1, legsWon), L.start);
        const old = save.stars[L.id] || 0;
        const wasOpen = LV.OPPONENTS.map((o, i) => oppOpen(i + 1));
        if (stars > old) { save.stars[L.id] = stars; bump('starsEarned', stars - old); coins += (stars - old) * 25; lines.push(T('ndr_stars_new', { n: stars - old, c: (stars - old) * 25 })); }
        LV.OPPONENTS.forEach((o, i) => { if (!wasOpen[i] && oppOpen(i + 1)) lines.push('🔓 ' + T('ndr_unlocked_opp', { n: T('ndr_opp_' + o.id) })); });
      }
    } else if (mode === 'party') {
      bump('party'); xp += 30;
      outcome = 'party';
    } else if (mode === 'checkout') {
      const c = G.co, par = D.minDarts(c.start, true);
      outcome = winner ? 'win' : 'lose';
      if (winner) {
        stars = LV.checkoutStars(human.legDarts, par);
        const old = save.stars[c.id] || 0;
        const wasOpen = LV.CHECKOUT_CHAPTERS.map((x) => coChOpen(x.id));
        if (stars > old) { save.stars[c.id] = stars; bump('starsEarned', stars - old); coins += (stars - old) * 12; lines.push(T('ndr_stars_new', { n: stars - old, c: (stars - old) * 12 })); }
        coins += 10 + Math.round(c.start / 10); xp += 20 + Math.round(c.start / 5);
        LV.CHECKOUT_CHAPTERS.forEach((x, i) => { if (!wasOpen[i] && coChOpen(x.id)) lines.push('🔓 ' + T('ndr_unlocked_ch', { n: T('ndr_co_ch_' + x.id) })); });
        lines.push(T('ndr_par', { n: par }));
      } else { xp += 8; }
    } else if (mode === 'daily') {
      outcome = 'daily';
      const today = dayStr();
      if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
      if (!save.daily.done) { save.daily.done = true; bump('daily'); coins += 100; lines.push(T('ndr_daily_bonus', { c: 100 })); }
      if (!save.daily.best || G.dailyDarts < save.daily.best) save.daily.best = G.dailyDarts;
      if (G.dailyFails) lines.push(T('ndr_daily_fails', { n: G.dailyFails }));
      coins += 30; xp += 80;
    } else if (mode === 'target') {
      outcome = 'target';
      bump('targets');
      stars = LV.targetStars(human.pts);
      if (human.pts > save.targetBest) { save.targetBest = human.pts; lines.push(T('ndr_target_best', { n: human.pts })); }
      coins += Math.round(human.pts / 30); xp += 20 + Math.round(human.pts / 20);
    }
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('ndr_level_up', { n: up.level, c: up.bonus }));
    for (const a of checkAchievements()) lines.push(T('ndr_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the result screen
    const lab = $('r-label');
    let why = '', big = '';
    if (outcome === 'win') { lab.textContent = mode === 'checkout' ? T('ndr_co_done') : T('ndr_you_win'); lab.className = 'label win'; }
    else if (outcome === 'lose') { lab.textContent = mode === 'checkout' ? T('ndr_co_fail') : T('ndr_you_lose'); lab.className = 'label lose'; }
    else if (outcome === 'party') {
      const w = G.rules.type === 'target' ? G.players.slice().sort((a, b) => b.pts - a.pts)[0] : winner;
      lab.textContent = T('ndr_wins', { n: w ? w.name : '' }); lab.className = 'label win';
    } else if (outcome === 'daily') { lab.textContent = T('ndr_daily_t'); lab.className = 'label win'; big = T('ndr_n_darts', { n: G.dailyDarts }); }
    else if (outcome === 'target') { lab.textContent = T('ndr_target_t'); lab.className = 'label win'; big = T('ndr_n_points', { n: human.pts }); }
    if (mode === 'checkout') { why = T('ndr_co_banner', { n: G.co.start }); if (winner) big = T('ndr_n_darts', { n: human.legDarts }); }
    if (mode === 'ladder') why = `${G.ladder.opp.emoji} ${T('ndr_opp_' + G.ladder.opp.id)} · ${G.ladder.start}${G.ladder.dbl ? ' · ' + T('ndr_double_out') : ''}`;
    $('r-why').textContent = why;
    $('r-score').textContent = big;
    $('r-best').textContent = mode === 'daily' && save.daily.best ? T('ndr_daily_best', { n: save.daily.best }) : mode === 'target' && save.targetBest ? T('ndr_target_best_is', { n: save.targetBest }) : '';
    const showStars = mode === 'ladder' || (mode === 'checkout' && winner) || mode === 'target';
    $('stars').style.display = showStars ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    // a table of the players
    if (G.rules.type === 'x01' && G.players.length > 1 || mode === 'party') {
      const avg = (p) => (p.vdarts ? (p.scored / p.vdarts * 3).toFixed(1) : '-');
      const cols = G.rules.type === 'x01' ? ['ndr_col_legs', 'ndr_col_avg', 'ndr_col_best', 'ndr_col_out'] : G.rules.type === 'target' ? ['ndr_col_points'] : ['ndr_col_darts'];
      let h = `<tr><th></th>${cols.map((c) => `<th>${T(c)}</th>`).join('')}</tr>`;
      for (const p of G.players) {
        const v = G.rules.type === 'x01' ? [p.legs, avg(p), p.best, p.hiOut || '-'] : G.rules.type === 'target' ? [p.pts] : [p.darts];
        h += `<tr><td style="text-align:left">${p.emoji} ${p.name}</td>${v.map((x) => `<td>${x}</td>`).join('')}</tr>`;
      }
      $('r-table').innerHTML = h;
    } else $('r-table').innerHTML = '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    let nx = null;
    if (mode === 'ladder') { const i = LV.LADDER.indexOf(G.ladder); nx = LV.LADDER[i + 1] && ladderOpen(LV.LADDER[i + 1]) && stars ? LV.LADDER[i + 1] : null; }
    if (mode === 'checkout') { const i = LV.CHECKOUTS.indexOf(G.co); nx = LV.CHECKOUTS[i + 1] && coOpen(LV.CHECKOUTS[i + 1]) ? LV.CHECKOUTS[i + 1] : null; }
    $('r-next').textContent = T('ndr_next');
    $('r-next').style.display = nx ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (mode === 'ladder') startLadder(nx); else startCheckout(nx); };
    $('r-again').textContent = mode === 'checkout' || mode === 'target' ? T('ndr_retry') : T('ndr_rematch');
    $('r-again').style.display = mode === 'daily' ? 'none' : '';
    $('r-menu').textContent = T('ndr_menu');
    $('r-board').style.display = (mode === 'daily' || mode === 'ladder' || mode === 'quick') && window.NeonProgress ? '' : 'none';
    $('banner').classList.add('hidden');
    if (outcome === 'lose') sfx.lose(); else sfx.win();
    tween(0, () => {}, () => {
      if (G.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      report(outcome, stars, human);
    }, 1.0);
  }
  function report(outcome, stars, human) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (G.mode === 'daily') NP.report({ score: G.dailyDarts, board: 'neon-darts-daily', boardName: 'Neon Darts · ' + T('ndr_daily_t'), lower: true, win: true });
      else if ((G.mode === 'ladder' || G.mode === 'quick') && outcome === 'win' && human.bestLeg) NP.report({ score: human.bestLeg, lower: true, stars: G.mode === 'ladder' ? stars : undefined, win: true });
      else if (G.mode === 'ladder' || G.mode === 'quick') NP.report({ win: outcome === 'win', stars: G.mode === 'ladder' ? stars : undefined });
      else if (G.mode === 'checkout' && outcome === 'win') NP.report({ stars, win: true, final: false });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('ndr_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-darts-daily', name: 'Neon Darts · ' + T('ndr_daily_t') } : { id: 'neon-darts', name: 'Neon Darts' }, daily ? 'day' : 'all');
  }
  $('r-board').onclick = () => openBoard(G.mode === 'daily');
  $('r-again').onclick = () => {
    sfx.click();
    if (G.mode === 'ladder') startLadder(G.ladder);
    else if (G.mode === 'quick') startQuick();
    else if (G.mode === 'party') startParty();
    else if (G.mode === 'checkout') startCheckout(G.co);
    else if (G.mode === 'target') startTarget();
  };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };
  $('home-btn').onclick = () => { if (G.state === 'play' && !confirm(T('ndr_home_confirm'))) return; showMenu(); };
  $('zoom-btn').onclick = () => { cam.zoom = !cam.zoom; sfx.click(); };

  // ---------- HUD ----------
  function banner(text, secs, color) {
    const b = $('banner');
    b.textContent = text;
    b.style.color = color || ''; b.style.borderColor = color || '';
    b.classList.remove('hidden', 'pop'); void b.offsetWidth; b.classList.add('pop');
    clearTimeout(banner.t);
    banner.t = setTimeout(() => b.classList.add('hidden'), secs * 1000);
  }
  function renderHud() {
    if (!G.players.length) return;
    const ty = G.rules.type;
    $('scores').innerHTML = G.players.map((p, i) => {
      const big = ty === 'x01' ? p.rem : ty === 'clock' ? (p.clock > 21 ? '✓' : p.clock > 20 ? T('ndr_bull') : p.clock) : p.pts;
      const avg = ty === 'x01' && p.vdarts ? (p.scored / p.vdarts * 3).toFixed(1) : '';
      const sub = ty === 'x01' ? (avg ? T('ndr_avg', { n: avg }) : '\u00a0') : ty === 'target' ? T('ndr_darts_left', { n: 9 - p.tdarts }) : T('ndr_darts_n', { n: p.darts });
      const legs = (G.rules.legs || 1) > 1 ? '●'.repeat(p.legs) + '○'.repeat(Math.max(0, G.rules.legs - p.legs)) : '';
      return `<div class="ps ${i === G.turn ? 'turn' : ''}" style="--c:${p.color}"><div class="nm"><i>${p.emoji}</i>${p.name}</div><div class="rm">${big}</div><div class="legs">${legs}</div><div class="sub">${sub}</div></div>`;
    }).join('');
    const v = G.visit ? G.visit.darts : [];
    for (let i = 0; i < 3; i++) {
      const s = $('d' + i), h = v[i];
      s.textContent = h ? (h.label === 'MISS' ? '—' : h.label === 'BULL' ? T('ndr_bull') : h.label) : '';
      s.classList.toggle('on', !!h);
      s.classList.toggle('next', !h && i === v.length && !cur().cpu);
    }
    $('v-total').textContent = v.reduce((a, h) => a + h.v, 0);
    // the checkout a player could go for
    const p = cur(), co = $('checkout');
    let txt = '';
    if (ty === 'x01' && p && !p.cpu && G.visit) {
      const left = 3 - v.length;
      if (left > 0 && p.rem <= (G.rules.dbl ? 170 : 180)) { const r = D.checkout(p.rem, left, G.rules.dbl); if (r) txt = T('ndr_out', { r: r.map((x) => (x === 'BULL' ? T('ndr_bull') : x)).join(' ') }); }
      if (G.rules.maxDarts) txt = (txt ? txt + ' · ' : '') + T('ndr_darts_left', { n: G.rules.maxDarts - p.legDarts });
    } else if (ty === 'clock' && p && !p.cpu) txt = T('ndr_aim_at', { n: p.clock > 20 ? T('ndr_bull') : p.clock });
    co.textContent = txt;
    co.classList.toggle('hidden', !txt);
  }

  // ---------- menu ----------
  function showMenu() {
    G.token++;
    G.state = 'menu'; G.busy = false;
    aim.on = false;
    clearStuck();
    $('hud').classList.add('hidden'); $('result').classList.add('hidden'); $('banner').classList.add('hidden');
    $('menu').classList.remove('hidden');
    setRoom(save.room);
    setBoard(BOARDS.find((b) => b.id === save.board) || BOARDS[0]);
    setDart(save.dart).then(menuDarts);
    refreshQuests();
    renderMenu();
  }
  // a dart standing in the board at a bed
  function stickDart(label) {
    const p = D.aimPoint(label), d = makeDart();
    p.x += (Math.random() - 0.5) * 0.012; p.y += (Math.random() - 0.5) * 0.008;
    d.position.set(p.x, p.y + BOARD_Y, 0);
    d.lookAt(d.position.clone().add(new THREE.Vector3(0.22 + (Math.random() - 0.5) * 0.16, -0.24, 1).normalize()));
    G.stuck.push(d);
  }
  // three darts in the board behind the menu
  function menuDarts() {
    if (G.state !== 'menu' || !dartProto) return;
    clearStuck();
    for (const l of ['T20', 'T20', 'S20']) stickDart(l);
  }
  const boardName = (id) => T('ndr_board_' + id), dartName = (id) => T('ndr_dart_' + id);
  function renderMenu() {
    const li = levelInfo();
    $('m-level').textContent = T('ndr_level_short', { n: li.level });
    $('m-xp').textContent = T('ndr_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100).toFixed(1) + '%';
    $('m-stars').textContent = totalStars();
    $('m-coins').textContent = fmt(save.coins);
    $('tagline').textContent = T('ndr_tagline');
    const L = nextLadder(), o = L.opp;
    $('play-t').textContent = T('ndr_play');
    $('play-s').textContent = `${T('ndr_vs', { n: T('ndr_opp_' + o.id) })} · ${L.start}${L.dbl ? ' ' + T('ndr_double_out') : ''} · ${L.title ? T('ndr_title_match') : T('ndr_match_n', { n: L.n })}`;
    $('play-r').textContent = `${L.ch}.${L.n}`;
    const c = nextCheckout();
    $('co-t').textContent = T('ndr_checkouts');
    $('co-s').textContent = T('ndr_co_s', { n: c.start });
    $('co-r').textContent = `${coDone()}/${LV.CHECKOUTS.length}`;
    $('quick-t').textContent = T('ndr_quick');
    $('quick-s').textContent = T('ndr_quick_s', { l: T('ndr_lvl_' + save.quick.level), s: save.quick.start });
    $('party-t').textContent = T('ndr_party');
    $('party-s').textContent = T('ndr_party_s');
    $('daily-t').textContent = T('ndr_daily_t');
    const dd = save.daily.date === dayStr() && save.daily.done;
    $('daily-s').textContent = dd ? T('ndr_daily_best', { n: save.daily.best }) : T('ndr_daily_s');
    $('daily-new').textContent = T('ndr_new'); $('daily-new').classList.toggle('hidden', dd);
    $('target-t').textContent = T('ndr_target_t');
    $('target-s').textContent = T('ndr_target_s');
    $('target-r').textContent = save.targetBest ? '★ ' + save.targetBest : '';
    $('gear-board').src = `img/board_${save.board}.webp`;
    $('gear-dart').src = `img/dart_${save.dart}.webp`;
    $('gear-t').textContent = T('ndr_gear');
    $('gear-s').textContent = `${boardName(save.board)} · ${dartName(save.dart)}`;
    for (const k of ['levels', 'quests', 'shop', 'awards', 'board', 'settings']) $('nav-' + k + '-t').textContent = T('ndr_nav_' + k);
    const uc = unclaimed();
    $('nav-quests-n').textContent = uc; $('nav-quests-n').classList.toggle('hidden', !uc);
    $('opp-ph').textContent = o.emoji;
    $('oppmat').style.setProperty('--c', o.color);
    $('opp-name').textContent = T('ndr_opp_' + o.id);
    $('opp-lvl').textContent = '★'.repeat(o.level) + '☆'.repeat(6 - o.level);
    $('opp-sub').textContent = T('ndr_lvl_' + o.level);
    const g = giftInfo();
    $('c-gift-t').textContent = T('ndr_gift_t');
    $('c-gift-s').textContent = g.ready ? T('ndr_gift_s', { d: g.streak, c: g.coins }) : T('ndr_gift_claimed');
    $('c-gift-dot').classList.toggle('hidden', !g.ready);
    const qd = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = T('ndr_quests_t');
    $('c-quests-s').textContent = T('ndr_quests_s', { done: qd, all: save.quests.list.length });
    $('credits').textContent = T('ndr_credits');
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLadder(nextLadder()); };
  $('co-btn').onclick = () => { sfx.init(); sfx.click(); startCheckout(nextCheckout()); };
  $('quick-btn').onclick = () => openPanel('quick');
  $('party-btn').onclick = () => openPanel('party');
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('target-btn').onclick = () => { sfx.init(); sfx.click(); startTarget(); };
  $('gear').onclick = () => openPanel('gear');
  $('nav-levels').onclick = () => openPanel('levels');
  $('nav-quests').onclick = () => openPanel('quests');
  $('c-quests').onclick = () => openPanel('quests');
  $('nav-shop').onclick = () => openPanel('shop');
  $('nav-awards').onclick = () => openPanel('awards');
  $('nav-board').onclick = () => { sfx.click(); openBoard(false); };
  $('nav-settings').onclick = () => openPanel('settings');
  $('settings-btn').onclick = () => openPanel('settings');
  $('c-gift').onclick = () => { sfx.init(); claimGift(); };

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', ch: 0 };
  function openPanel(kind, opt = {}) {
    sfx.init(); sfx.click();
    panelState = Object.assign({ kind, tab: panelState.kind === kind ? panelState.tab : '', ch: panelState.kind === kind ? panelState.ch : 0 }, opt);
    $('panel').classList.remove('hidden');
    renderPanel();
  }
  function closePanel() { $('panel').classList.add('hidden'); if (G.state === 'menu') renderMenu(); }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  const lvlName = (n) => T('ndr_lvl_' + n);
  const choice = (key, opts, val) => `<div class="choice">${opts.map(([v, l]) => `<button data-${key}="${v}" class="${String(val) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      const tab = panelState.tab || 'ladder';
      let h = `<h2>🗺️ ${T('ndr_nav_levels')}</h2><div class="tabs">${['ladder', 'checkouts'].map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T(t === 'ladder' ? 'ndr_ladder' : 'ndr_checkouts')}</button>`).join('')}</div>`;
      if (tab === 'ladder') {
        if (!panelState.ch) panelState.ch = nextLadder().ch;
        const ch = panelState.ch, o = LV.OPPONENTS[ch - 1];
        h += '<div class="chap">' + LV.OPPONENTS.map((x, i) => `<button data-ch="${i + 1}" class="${i + 1 === ch ? 'on' : ''} ${oppOpen(i + 1) ? '' : 'locked'}">${x.emoji} ${T('ndr_opp_' + x.id)}<br><small>${oppStars(i + 1)}/9 ⭐</small></button>`).join('') + '</div>';
        h += `<div class="opp"><div class="av" style="--c:${o.color}">${o.emoji}</div><div><b>${T('ndr_opp_' + o.id)}</b> · <small style="display:inline">${lvlName(o.level)}</small><br><small>${T('ndr_bio_' + o.id)}</small></div></div>`;
        if (!oppOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ndr_opp_locked', { n: o.needStars, p: T('ndr_opp_' + LV.OPPONENTS[ch - 2].id) })}</p>`;
        const nx = nextLadder();
        h += '<div class="levels three">' + LV.LADDER.filter((L) => L.ch === ch).map((L) => {
          const s = save.stars[L.id] || 0, open = ladderOpen(L);
          return `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-lv="${L.id}"><span class="sub">${L.title ? '🏆 ' : ''}${L.start}${L.dbl ? ' D' : ''}${L.legs > 1 ? ' · ' + T('ndr_best_of', { n: L.legs * 2 - 1 }) : ''}</span>${open ? L.n : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
        }).join('') + '</div>';
      } else {
        if (!panelState.ch) panelState.ch = nextCheckout().ch;
        const ch = panelState.ch, c = LV.CHECKOUT_CHAPTERS[ch - 1];
        h += '<div class="chap">' + LV.CHECKOUT_CHAPTERS.map((x) => `<button data-ch="${x.id}" class="${x.id === ch ? 'on' : ''} ${coChOpen(x.id) ? '' : 'locked'}">${x.icon} ${T('ndr_co_ch_' + x.id)}<br><small>${coStars(x.id)}/30 ⭐</small></button>`).join('') + '</div>';
        if (!coChOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ndr_ch_locked', { n: c.needStars })}</p>`;
        const nx = nextCheckout();
        h += '<div class="levels">' + LV.CHECKOUTS.filter((x) => x.ch === ch).map((x) => {
          const s = save.stars[x.id] || 0, open = coOpen(x);
          return `<button class="lv ${x === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-co="${x.id}"><span class="sub">#${x.n}</span>${open ? x.start : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
        }).join('') + '</div>';
      }
      body.innerHTML = h;
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; panelState.ch = 0; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { panelState.ch = +b.dataset.ch; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => { const L = LV.LADDER.find((x) => x.id === b.dataset.lv); if (!ladderOpen(L)) { sfx.bad(); return; } closePanel(); startLadder(L); }; });
      body.querySelectorAll('[data-co]').forEach((b) => { b.onclick = () => { const c = LV.CHECKOUTS.find((x) => x.id === b.dataset.co); if (!coOpen(c)) { sfx.bad(); return; } closePanel(); startCheckout(c); }; });
    } else if (k === 'quick') {
      const q = save.quick;
      body.innerHTML = `<h2>🤖 ${T('ndr_quick')}</h2>
        <div class="set"><span>${T('ndr_strength')}</span>${choice('lvl', [1, 2, 3, 4, 5, 6].map((n) => [n, n + ' · ' + lvlName(n)]), q.level)}</div>
        <div class="set"><span>${T('ndr_game')}</span>${choice('start', [[301, '301'], [501, '501']], q.start)}</div>
        <div class="set"><span>${T('ndr_double_out_l')}</span>${choice('dbl', [[1, T('ndr_on')], [0, T('ndr_off')]], q.dbl ? 1 : 0)}</div>
        <div class="set"><span>${T('ndr_legs')}</span>${choice('legs', [[1, '1'], [2, T('ndr_best_of', { n: 3 })], [3, T('ndr_best_of', { n: 5 })]], q.legs)}</div>
        <div style="text-align:center"><button class="btn" id="quick-go">${T('ndr_start')}</button></div>`;
      const set = (key, fn) => body.querySelectorAll(`[data-${key}]`).forEach((b) => { b.onclick = () => { fn(b.dataset[key]); saveGame(); sfx.click(); renderPanel(); }; });
      set('lvl', (v) => { q.level = +v; }); set('start', (v) => { q.start = +v; }); set('dbl', (v) => { q.dbl = v === '1'; }); set('legs', (v) => { q.legs = +v; });
      $('quick-go').onclick = () => { closePanel(); startQuick(); };
    } else if (k === 'party') {
      const p = save.party;
      let h = `<h2>🍻 ${T('ndr_party')}</h2><p style="text-align:center;opacity:.8;margin-top:0">${T('ndr_party_note')}</p>
        <div class="set"><span>${T('ndr_game')}</span>${choice('game', [['x01', '301 / 501'], ['clock', T('ndr_clock')], ['target', T('ndr_target_t')]], p.game)}</div>`;
      if (p.game === 'x01') h += `<div class="set"><span>${T('ndr_start_score')}</span>${choice('start', [[301, '301'], [501, '501']], p.start)}</div>
        <div class="set"><span>${T('ndr_double_out_l')}</span>${choice('dbl', [[1, T('ndr_on')], [0, T('ndr_off')]], p.dbl ? 1 : 0)}</div>`;
      h += `<p style="font-size:13px;opacity:.75;margin:4px 0 8px">${T('ndr_rules_' + p.game)}</p>`;
      h += p.seats.map((s, i) => `<div class="slot" style="--c:${PCOLORS[i]}"><span class="pn">${i + 1}</span>${choice('seat' + i, [[0, '🙂 ' + T('ndr_person')], ...[1, 2, 3, 4, 5, 6].map((n) => [n, '🤖 ' + n])], s.cpu)}${i > 1 ? `<button class="mini" data-rm="${i}" style="background:#ff5c7a;color:#fff">✕</button>` : ''}</div>`).join('');
      if (p.seats.length < 4) h += `<div style="text-align:center;margin:6px 0"><button class="mini" id="seat-add">＋ ${T('ndr_add_player')}</button></div>`;
      h += `<div style="text-align:center;margin-top:10px"><button class="btn" id="party-go">${T('ndr_start')}</button></div>`;
      body.innerHTML = h;
      const set = (key, fn) => body.querySelectorAll(`[data-${key}]`).forEach((b) => { b.onclick = () => { fn(b.dataset[key]); saveGame(); sfx.click(); renderPanel(); }; });
      set('game', (v) => { p.game = v; }); set('start', (v) => { p.start = +v; }); set('dbl', (v) => { p.dbl = v === '1'; });
      p.seats.forEach((s, i) => set('seat' + i, (v) => { s.cpu = +v; }));
      body.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { p.seats.splice(+b.dataset.rm, 1); saveGame(); renderPanel(); }; });
      if ($('seat-add')) $('seat-add').onclick = () => { p.seats.push({ cpu: 0 }); saveGame(); sfx.click(); renderPanel(); };
      $('party-go').onclick = () => { if (!p.seats.some((s) => !s.cpu)) { toast(T('ndr_need_person')); return; } closePanel(); startParty(); };
    } else if (k === 'gear') {
      let h = `<h2>🎯 ${T('ndr_gear')}</h2><h3>${T('ndr_pick_board')}</h3><div class="grid">`;
      for (const b of BOARDS) h += `<button class="item ${save.board === b.id ? 'on' : ''}" data-board="${b.id}"><div class="sw"><img src="img/board_${b.id}.webp" alt=""></div>${boardName(b.id)}<small>${MAKER[b.id]}</small></button>`;
      h += `</div><h3>${T('ndr_pick_dart')}</h3><div class="grid">`;
      for (const d of DARTS) h += `<button class="item ${save.dart === d ? 'on' : ''}" data-dart="${d}"><div class="sw"><img src="img/dart_${d}.webp" alt=""></div>${dartName(d)}<small>${MAKER[d.split('_')[0]]}</small></button>`;
      h += `</div><h3>${T('ndr_target_board')}</h3><div class="row"><img src="img/board_oga.webp" alt="" style="width:56px;height:56px"><div class="grow"><b>${boardName('oga')}</b><small>${T('ndr_target_board_note')}</small></div></div>`;
      body.innerHTML = h;
      body.querySelectorAll('[data-board]').forEach((b) => { b.onclick = async () => { save.board = b.dataset.board; saveGame(); sfx.click(); renderPanel(); await setBoard(BOARDS.find((x) => x.id === save.board)); menuDarts(); }; });
      body.querySelectorAll('[data-dart]').forEach((b) => { b.onclick = async () => { save.dart = b.dataset.dart; saveGame(); sfx.click(); renderPanel(); await setDart(save.dart); menuDarts(); }; });
    } else if (k === 'quests') {
      refreshQuests();
      const g = giftInfo();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('ndr_claimed') : T('ndr_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('ndr_quests_title')}</h2>
        <div class="row"><span style="font-size:26px">🎁</span><div class="grow"><b>${T('ndr_gift_t')}</b><small>${g.ready ? T('ndr_gift_s', { d: g.streak, c: g.coins }) : T('ndr_gift_claimed')}</small></div><button class="mini" id="gift-claim" ${g.ready ? '' : 'disabled'}>${T('ndr_claim')}</button></div>
        <h3>${T('ndr_daily_q')}</h3>${rows(save.quests.list, false)}<h3>${T('ndr_weekly_q')}</h3>${rows(save.weekly.list, true)}`;
      $('gift-claim').onclick = () => { claimGift(); renderPanel(); };
      body.querySelectorAll('[data-q]').forEach((b) => {
        b.onclick = () => {
          const week = b.dataset.q[0] === 'w', q = (week ? save.weekly.list : save.quests.list)[+b.dataset.q.slice(1)];
          if (q.claimed || q.p < q.n) return;
          q.claimed = true; save.coins += questCoins(q, week); saveGame(); sfx.coin();
          toast(`+${questCoins(q, week)} <span class="coin"></span>`);
          renderPanel();
        };
      });
    } else if (k === 'shop') {
      const tab = panelState.tab || 'room';
      let h = `<h2>🛒 ${T('ndr_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">${['room', 'sign'].map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('ndr_tab_' + t)}</button>`).join('')}</div><div class="grid">`;
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<small>${on ? T('ndr_in_use') : owned ? T('ndr_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'room') for (const r of ROOMS) h += item('room', r, T('ndr_room_' + r.id), `<div class="sw wall" style="background-image:url(walls/${r.wall}_diff.jpg)"></div>`);
      else for (const s of SIGNS) h += item('sign', s, s.text, `<div class="sw" style="font:900 18px 'Segoe UI';color:#fff;text-shadow:0 0 6px ${s.color},0 0 14px ${s.color}">${s.text}</div>`);
      body.innerHTML = h + '</div>' + (tab === 'room' ? `<p style="text-align:center;font-size:12px;opacity:.7">${T('ndr_room_note')}</p>` : '');
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = async () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'room' ? ROOMS : SIGNS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('ndr_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            bump('bought');
            toast(T('ndr_bought'));
            checkAchievements();
          }
          save[type] = id;
          saveGame(); sfx.coin();
          if (type === 'room') setRoom(id); else setSign(id);
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('ndr_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('ndr_on'), b = T('ndr_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('ndr_settings_title')}</h2>${row('sound', T('ndr_sound'), se.sound)}${row('music', T('ndr_music'), se.music)}
        ${row('hints', T('ndr_show_hints'), se.hints)}${row('quality', T('ndr_quality'), se.quality === 'high', T('ndr_high'), T('ndr_low'))}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('ndr_credits_long')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a;color:#fff" id="reset-btn">${T('ndr_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const kk = b.dataset.set;
          if (kk === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high'; else se[kk] = !se[kk];
          if (kk === 'sound') sfx.setSound(se.sound);
          if (kk === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (kk === 'quality') applyQuality();
          saveGame(); sfx.click(); renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('ndr_reset_confirm'))) return;
        save = freshSave(); saveGame();
        setSign(save.sign);
        closePanel(); showMenu();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    spot.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }
  function toast(html) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.innerHTML = html;
    $('toasts').appendChild(d);
    setTimeout(() => d.remove(), 3300);
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !$('panel').classList.contains('hidden')) closePanel();
    if (G.state === 'play' && e.code === 'KeyZ') cam.zoom = !cam.zoom;
  });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    updateTweens(dt);
    updateParticles(dt);
    updateReticle(dt);
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setSign(save.sign);
  await Promise.all([setRoom(save.room), setBoard(BOARDS.find((b) => b.id === save.board) || BOARDS[0]), setDart(save.dart)]);
  applyQuality();
  refreshQuests();
  showMenu();
  placeCamera(0, true);
  $('loading').classList.add('hidden');
  frame();

  if (DEBUG) {
    window.NDR_DEBUG = {
      G, save, D, LV, cam, camera, scene, aim, startLadder, startQuick, startParty, startCheckout, startDaily, startTarget, showMenu, openPanel, finishMatch, setBoard, setDart, setRoom, saveGame,
      set anim(v) { ANIM = v; },
      project, stickDart, clearStuck, setSign,
      // throws the human's next dart at a bed ('T20') or at x,y metres
      throwAt(t, y) { const p = typeof t === 'string' ? D.aimPoint(t) : { x: t, y }; if (!humanTurn()) return 'not your turn'; return throwDart(p).then(() => 'ok'); },
    };
  }
})();
