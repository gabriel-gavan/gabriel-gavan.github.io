// Neon Chess: 3D chess against the computer (six levels), a ladder of six opponents in their own rooms, 100 mate puzzles,
// a Daily Puzzle, and two players on one device or online (each on their own, through workers/leaderboard /chess/*).
// Models: Poly Haven "Chess Set" by Riley Queen and "Round Wooden Table 01" (CC0), OpenGameArt "Low Poly Chess Set v2" by
// justinaray and gubbins (CC BY 4.0); rooms are Poly Haven HDRIs (CC0). Rules and AI: chess.js (written for this game).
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
  const EN = window.NCH_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nch_loading');

  // ---------- constants ----------
  const C = window.NCH_CHESS;
  const { OPPONENTS, LADDER, PUZZLE_CHAPTERS, PUZZLES, gameStars, puzzleStars } = window.NCH_LEVELS;
  const PZ = window.NCH_PUZZLES || { campaign: [], daily: [] };
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const GLYPH = { w: ['', '♙', '♘', '♗', '♖', '♕', '♔'], b: ['', '♟', '♞', '♝', '♜', '♛', '♚'] };
  const PVAL = [0, 1, 3, 3, 5, 9, 0];
  const DAILY_SLIP = 15, DAILY_HINT = 30;
  // piece sets (the shop sells them): which model, and colours laid over its materials
  const SETS = [
    { id: 'marble', file: 'chess-classic.glb', price: 0, sq: 0.058, sw: ['♔', '♚'], swc: ['#f4efe6', '#222'] },
    { id: 'wood', file: 'chess-lowpoly.glb', price: 300, sq: 0.0577, sw: ['♔', '♚'], swc: ['#e7d7b8', '#2a1a10'] },
    { id: 'gold', file: 'chess-classic.glb', price: 900, sq: 0.058, w: { c: '#dfe4ee', metal: 0.85, rough: 0.28 }, b: { c: '#e0a93a', metal: 0.9, rough: 0.3 }, sw: ['♔', '♚'], swc: ['#dfe4ee', '#e0a93a'] },
    { id: 'candy', file: 'chess-lowpoly.glb', price: 1200, sq: 0.0577, w: { c: '#ffd0ea', rough: 0.45 }, b: { c: '#5ad0ff', rough: 0.4 }, sw: ['♔', '♚'], swc: ['#ffd0ea', '#5ad0ff'] },
    { id: 'jade', file: 'chess-classic.glb', price: 1800, sq: 0.058, w: { c: '#9dffcf', rough: 0.18 }, b: { c: '#ff4d6d', rough: 0.2 }, sw: ['♔', '♚'], swc: ['#9dffcf', '#ff4d6d'] },
    { id: 'neon', file: 'chess-lowpoly.glb', price: 2600, sq: 0.0577, w: { c: '#bff8ff', glow: '#22e6ff', rough: 0.3 }, b: { c: '#3a1040', glow: '#ff4fd8', rough: 0.3 }, sw: ['♔', '♚'], swc: ['#22e6ff', '#ff4fd8'] },
  ];
  const ROOMS = [
    { id: 'wooden_lounge', price: 0 }, { id: 'comfy_cafe', price: 300 }, { id: 'veranda', price: 400 }, { id: 'reading_room', price: 600 },
    { id: 'fireplace', price: 800 }, { id: 'ballroom', price: 1200 }, { id: 'neon_photostudio', price: 1600 },
  ];
  const TABLE_TOP = 1.004;

  // ---------- save ----------
  const SAVE_KEY = 'neonChessSave';
  const STAT_KEYS = ['games', 'aiWins', 'draws', 'losses', 'puzzles', 'checks', 'captures', 'castles', 'promos', 'friend', 'starsEarned', 'daily', 'bought', 'masterWins', 'mates'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, stars: {}, set: 'marble', room: 'wooden_lounge', owned: { set: ['marble'], room: ['wooden_lounge'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: false, quality: isTouch ? 'low' : 'high', legal: true, flip: true, moves: true },
      quick: { level: 2, color: 'w' },
      online: { name: '', color: 'r', clock: '10+5' },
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
      save.online = Object.assign(f.online, raw.online || {});
    }
  } catch (e) { /* a broken save starts fresh */ }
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
    { id: 'wins', stat: 'aiWins', n: [1, 2, 3], key: 'nch_q_wins' },
    { id: 'puzzles', stat: 'puzzles', n: [2, 4, 6], key: 'nch_q_puzzles' },
    { id: 'checks', stat: 'checks', n: [5, 10, 20], key: 'nch_q_checks' },
    { id: 'captures', stat: 'captures', n: [6, 12, 20], key: 'nch_q_captures' },
    { id: 'castles', stat: 'castles', n: [1, 2, 3], key: 'nch_q_castles' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 9], key: 'nch_q_stars' },
    { id: 'games', stat: 'games', n: [2, 3, 5], key: 'nch_q_games' },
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
    save.stats[stat] = (save.stats[stat] || 0) + amount;
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= q.n) continue;
        q.p = Math.min(q.n, q.p + amount);
        if (q.p >= q.n) done.push(q);
      }
    }
    for (const q of done) toast('✅ ' + T('nch_quest_done', { t: questText(q) }));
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
  const oppStars = (ch) => LADDER.filter((L) => L.ch === ch).reduce((a, L) => a + (save.stars[L.id] || 0), 0);
  const oppOpen = (ch) => ch === 1 || (oppOpen(ch - 1) && !!save.stars[`l${ch - 1}-5`] && oppStars(ch - 1) >= OPPONENTS[ch - 1].needStars);
  const ladderOpen = (L) => oppOpen(L.ch) && (L.n === 1 || !!save.stars[`l${L.ch}-${L.n - 1}`]);
  function nextLadder() {
    for (const L of LADDER) if (ladderOpen(L) && !save.stars[L.id]) return L;
    for (const L of LADDER) if (ladderOpen(L) && save.stars[L.id] < 3) return L;
    return LADDER[LADDER.length - 1];
  }
  const pchStars = (ch) => PUZZLES.filter((p) => p.ch === ch).reduce((a, p) => a + (save.stars[p.id] || 0), 0);
  const pchOpen = (ch) => ch === 1 || (pchOpen(ch - 1) && pchStars(ch - 1) >= PUZZLE_CHAPTERS[ch - 1].needStars);
  const puzzleOpen = (p) => pchOpen(p.ch) && (p.n === 1 || !!save.stars[`p${p.ch}-${p.n - 1}`]) && !!PZ.campaign[p.idx];
  function nextPuzzle() {
    for (const p of PUZZLES) if (puzzleOpen(p) && !save.stars[p.id]) return p;
    for (const p of PUZZLES) if (puzzleOpen(p) && save.stars[p.id] < 3) return p;
    return PUZZLES.find(puzzleOpen) || PUZZLES[0];
  }
  const puzzlesSolved = () => PUZZLES.filter((p) => save.stars[p.id]).length;

  const ACH = [
    ['first', (s) => s.aiWins >= 1, 30], ['wins10', (s) => s.aiWins >= 10, 150], ['wins50', (s) => s.aiWins >= 50, 500],
    ...OPPONENTS.map((o, i) => ['beat_' + o.id, () => !!save.stars[`l${i + 1}-5`], 100 + 80 * i, o]),
    ['master', (s) => s.masterWins >= 1, 400], ['p10', () => puzzlesSolved() >= 10, 80], ['p50', () => puzzlesSolved() >= 50, 250], ['p100', () => puzzlesSolved() >= 100, 800],
    ['mates', (s) => s.mates >= 25, 200], ['castle', (s) => s.castles >= 10, 80], ['promo', (s) => s.promos >= 5, 100], ['friend', (s) => s.friend >= 3, 80],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50], ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T('nch_ach_beat', { n: T('nch_opp_' + a[3].id) }) : T('nch_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nch_ach_beat_d') : T('nch_ach_' + a[0] + '_d'));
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
  scene.background = new THREE.Color('#1a1410');
  scene.backgroundBlurriness = 0.18;
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.02, 60);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.25, 0.45, 2.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const hemi = new THREE.HemisphereLight('#fff6e8', '#3a2a20', 0.35);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff1dc', 1.6);
  key.position.set(0.9, TABLE_TOP + 2.2, 0.7);
  key.target.position.set(0, TABLE_TOP, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.5, far: 5 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
  scene.add(key, key.target);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const gltf = new GLTFLoader();
  const rgbe = new RGBELoader();
  const loadGltf = (url) => new Promise((res, rej) => gltf.load(url, res, undefined, rej));

  // the table
  let table = null;
  loadGltf('models/table.glb').then((g) => {
    table = g.scene;
    table.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
    scene.add(table);
  }).catch((e) => console.warn('table', e));

  // the room around the table: a Poly Haven HDRI, also used for the reflections
  const roomCache = new Map();
  let roomNow = '';
  async function setRoom(id) {
    if (roomNow === id) return;
    roomNow = id;
    try {
      let tex = roomCache.get(id);
      if (!tex) {
        tex = await new Promise((res, rej) => rgbe.load(`rooms/${id}.hdr`, res, undefined, rej));
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const env = pmrem.fromEquirectangular(tex).texture;
        tex = { bg: tex, env };
        roomCache.set(id, tex);
      }
      if (roomNow !== id) return;
      scene.background = tex.bg;
      scene.environment = tex.env;
    } catch (e) { console.warn('room', id, e); }
  }

  // ---------- the board and the pieces ----------
  const boardRoot = new THREE.Group();
  boardRoot.position.y = TABLE_TOP;
  scene.add(boardRoot);
  const setCache = new Map();
  let SET = null; // { def, board, proto: { w_p: mesh ... }, sq, top }
  async function loadSet(def) {
    if (!setCache.has(def.file)) setCache.set(def.file, loadGltf('models/' + def.file));
    const g = await setCache.get(def.file);
    const src = g.scene;
    // a node with several materials loads as a group of meshes, so whole nodes are cloned
    const board = src.getObjectByName('board');
    const proto = {};
    for (const side of ['w', 'b']) for (const t of 'pnbrqk') proto[side + '_' + t] = src.getObjectByName(side + '_' + t);
    // materials: the set's colours laid over the model's own, one copy per source material
    const mats = new Map();
    const tint = (mat, side) => {
      const key = mat.uuid + side;
      if (mats.has(key)) return mats.get(key);
      const m = mat.clone(), t = def[side];
      if (t) {
        m.color = new THREE.Color(t.c);
        if (t.metal != null) m.metalness = t.metal;
        if (t.rough != null) m.roughness = t.rough;
        if (t.glow) { m.emissive = new THREE.Color(t.glow); m.emissiveIntensity = 0.35; }
      }
      m.envMapIntensity = 1.1;
      mats.set(key, m);
      return m;
    };
    const bb = new THREE.Box3().setFromObject(board);
    return { def, board, proto, tint, sq: def.sq, top: def.file === 'chess-lowpoly.glb' ? 0 : bb.max.y, lift: def.file === 'chess-lowpoly.glb' ? -bb.min.y : 0 };
  }
  let boardMesh = null;
  const pieceGroup = new THREE.Group();
  const markGroup = new THREE.Group();
  boardRoot.add(pieceGroup, markGroup);
  async function applySet(id) {
    const def = SETS.find((s) => s.id === id) || SETS[0];
    SET = await loadSet(def);
    if (boardMesh) boardRoot.remove(boardMesh);
    boardMesh = SET.board.clone();
    boardMesh.position.set(0, SET.lift, 0);
    boardMesh.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
    boardRoot.add(boardMesh);
    pieceGroup.position.y = SET.top + SET.lift;
    markGroup.position.y = SET.top + SET.lift + 0.0006;
    buildMarks();
    if (G.pos) placeAll();
  }
  const sqX = (s) => ((s & 7) - 3.5) * SET.sq;
  const sqZ = (s) => (3.5 - (s >> 3)) * SET.sq;
  function makePiece(pc) {
    const side = pc > 0 ? 'w' : 'b', t = 'pnbrqk'[Math.abs(pc) - 1];
    const src = SET.proto[side + '_' + t];
    const m = src.clone();
    m.position.set(0, 0, 0);
    m.rotation.set(0, side === 'w' ? Math.PI : 0, 0);
    m.scale.setScalar(1);
    m.traverse((o) => { if (o.isMesh) { o.material = SET.tint(o.material, side); o.castShadow = true; o.receiveShadow = true; o.userData.piece = m; } });
    m.userData.pc = pc;
    return m;
  }
  // squares: markers drawn flat on the board (effects only)
  const markTex = (() => {
    const mk = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    return {
      fill: mk((g) => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(6, 6, 116, 116, 14); g.fill(); }),
      dot: mk((g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 20, 0, Math.PI * 2); g.fill(); }),
      ring: mk((g) => { g.strokeStyle = '#fff'; g.lineWidth = 12; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke(); }),
      glow: mk((g) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }),
    };
  })();
  const marks = [];
  function buildMarks() {
    markGroup.clear();
    marks.length = 0;
    const geo = new THREE.PlaneGeometry(SET.sq, SET.sq);
    geo.rotateX(-Math.PI / 2);
    for (let s = 0; s < 64; s++) {
      const layers = {};
      for (const [k, y] of [['tint', 0], ['glow', 0.0002], ['dot', 0.0004]]) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: markTex.fill, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
        m.position.set(sqX(s), y, sqZ(s));
        m.renderOrder = 2;
        m.visible = false;
        markGroup.add(m);
        layers[k] = m;
      }
      marks.push(layers);
    }
  }
  function setMark(s, layer, tex, color, opacity) {
    const m = marks[s][layer];
    if (!tex) { m.visible = false; return; }
    m.material.map = markTex[tex]; m.material.color.set(color); m.material.opacity = opacity; m.visible = true; m.material.needsUpdate = true;
  }

  // ---------- particles ----------
  const sparkTex = markTex.glow;
  const MAXP = 600, pGeo = new THREE.BufferGeometry(), pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.012, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 16, speed = 0.35) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: 0.3 + Math.random() * 0.5, vz: Math.sin(a) * speed * u, life: 0.5 + Math.random() * 0.5, t: 0, r: c.r, g: c.g, b: c.b });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (const p of parts) {
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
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

  // ---------- sound: wooden knocks and chimes ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    function init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = save.settings.sound ? 0.5 : 0; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = save.settings.music ? 0.25 : 0; musicBus.connect(ctx.destination);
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
    function knock(vol = 0.5, freq = 900, delay = 0) {
      if (!ctx) return;
      const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * 0.06), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2.5; g.gain.value = vol;
      src.connect(f).connect(g).connect(master); src.start(t);
      tone(freq * 0.22, 0.08, 'sine', vol * 0.25, delay);
    }
    const prog = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.4) {
        const t = nextT - ctx.currentTime, bar = Math.floor(step / 8) % 4, s = step % 8, ch = prog[bar];
        if (s === 0) ch.forEach((n) => tone(mtof(n - 12), 3.2, 'sine', 0.03, t, null, musicBus));
        if (s % 2 === 1) tone(mtof(ch[(step >> 1) % 3] + 12), 0.9, 'triangle', 0.014, t, null, musicBus);
        step++; nextT += 0.42;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 120); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.25 : 0; if (on) startMusic(); else stopMusic(); },
      pick() { knock(0.18, 1800); },
      move() { knock(0.55, 950); },
      capture() { knock(0.7, 700); knock(0.4, 1300, 0.05); },
      castle() { knock(0.5, 950); knock(0.45, 1100, 0.14); },
      check() { tone(880, 0.18, 'triangle', 0.1); tone(1320, 0.22, 'triangle', 0.08, 0.08); },
      bad() { tone(220, 0.25, 'sawtooth', 0.07, 0, 140); },
      hint() { tone(1320, 0.12, 'sine', 0.1); tone(1760, 0.18, 'sine', 0.08, 0.1); },
      coin() { tone(1046, 0.08, 'square', 0.07); tone(1568, 0.15, 'square', 0.07, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.4, 'triangle', 0.1, i * 0.07)); tone(mtof(43), 1.2, 'sine', 0.1); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(62 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.07); },
    };
  })();

  // ---------- the computer player: a Web Worker, or on the page when workers can't start (file://) ----------
  let worker = null, reqId = 0;
  const pending = new Map();
  try {
    worker = new Worker('engine-worker.js');
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
    worker.onerror = () => { worker = null; };
  } catch (e) { worker = null; }
  function ask(msg) {
    if (worker) return new Promise((res) => { const id = ++reqId; pending.set(id, res); worker.postMessage(Object.assign({ id }, msg)); });
    return new Promise((res) => setTimeout(() => {
      let out = {};
      try {
        if (msg.kind === 'hint') out.move = C.hintMove(msg.fen, msg.ms);
        else if (msg.kind === 'move') out.move = C.bestMove(msg.fen, msg.level);
        else if (msg.kind === 'mates') { const p = new C.Position(msg.fen); out.moves = C.matingMoves(p, msg.n).map((m) => p.uci(m)); }
        else if (msg.kind === 'defend') { const p = new C.Position(msg.fen); const r = C.bestDefence(p, msg.n); out.move = r ? p.uci(r) : null; }
      } catch (err) { out = {}; }
      res(out);
    }, 30));
  }

  // ---------- game state ----------
  const G = {
    state: 'menu', // menu | play | over
    mode: 'quick', // ladder | quick | friend | puzzle | daily
    pos: null, sans: [], ucis: [], human: { w: true, b: false }, view: 'w', level: 2, ladder: null, puzzle: null, pdata: null,
    sel: -1, legalFrom: [], last: null, busy: false, helps: 0, slips: 0, hints: 0, time: 0, mates: null, remaining: 0, aiSide: null,
    captured: { w: [], b: [] }, hintMv: null, result: null, token: 0,
  };
  const pieces = new Array(64).fill(null);
  const graveyard = { w: [], b: [] };
  const sideKey = (side) => (side === C.WHITE ? 'w' : 'b');
  const isHumanTurn = () => G.state === 'play' && !G.busy && G.human[sideKey(G.pos.side)];

  function placeAll() {
    pieceGroup.clear();
    pieces.fill(null);
    for (let s = 0; s < 64; s++) {
      const pc = G.pos.b[s];
      if (!pc) continue;
      const m = makePiece(pc);
      m.position.set(sqX(s), 0, sqZ(s));
      pieceGroup.add(m);
      pieces[s] = m;
    }
    for (const side of ['w', 'b']) {
      graveyard[side] = [];
      for (const pc of G.captured[side]) addToGrave(side, makePiece(pc), true);
    }
    refreshMarks();
  }
  // captured pieces stand beside the board, on the side of the player who took them
  function gravePos(side, i) {
    const half = 4 * SET.sq + 0.05, col = Math.floor(i / 8), row = i % 8;
    const x = (half + 0.022 + col * 0.04) * (side === 'w' ? 1 : -1);
    const z = (side === 'w' ? 1 : -1) * (3.5 - row) * SET.sq * 0.85;
    return new THREE.Vector3(x, -SET.top - SET.lift, z);
  }
  function addToGrave(side, m, instant) {
    const i = graveyard[side].length;
    graveyard[side].push(m);
    const p = gravePos(side, i);
    m.scale.setScalar(0.8);
    if (instant) { m.position.copy(p); if (!m.parent) pieceGroup.add(m); return; }
    const a = m.position.clone();
    tween(0.45, (k) => { const e = ease(k); m.position.lerpVectors(a, p, e); m.position.y += Math.sin(k * Math.PI) * 0.06; }, null);
  }

  // ---------- markers on the board ----------
  function refreshMarks() {
    if (!marks.length) return;
    for (let s = 0; s < 64; s++) { setMark(s, 'tint', null); setMark(s, 'glow', null); setMark(s, 'dot', null); }
    if (G.last) { setMark(G.last[0], 'tint', 'fill', '#f0b400', 0.42); setMark(G.last[1], 'tint', 'fill', '#f0b400', 0.58); }
    if (G.hintMv) { setMark(G.hintMv[0], 'glow', 'fill', '#6bff9e', 0.45); setMark(G.hintMv[1], 'glow', 'fill', '#6bff9e', 0.6); }
    if (G.pos && G.pos.inCheck()) setMark(G.pos.kings[G.pos.side === C.WHITE ? 0 : 1], 'glow', 'glow', '#ff2040', 0.95);
    if (G.sel >= 0) {
      setMark(G.sel, 'tint', 'fill', '#22e6ff', 0.45);
      if (save.settings.legal) for (const m of G.legalFrom) { const t = C.mTo(m); setMark(t, 'dot', G.pos.b[t] || C.mFlags(m) & C.F_EP ? 'ring' : 'dot', '#22e6ff', 0.75); }
    }
  }

  // ---------- camera: looks at the board from the side of the player to move (or the human) ----------
  const cam = { yaw: 0, tyaw: 0, pitch: 0.95, tpitch: 0.95, dist: 1, tdist: 1, zoom: 1 };
  function fitDist() {
    const a = window.innerWidth / window.innerHeight, fov = THREE.MathUtils.degToRad(camera.fov);
    const need = 8 * SET.sq + 0.1; // the board and the pieces beside it
    const hFov = 2 * Math.atan(Math.tan(fov / 2) * a);
    const dW = (need * 1.04) / 2 / Math.tan(hFov / 2), dH = (need * 0.86) / 2 / Math.tan(fov / 2) / Math.max(0.55, Math.sin(cam.pitch));
    let d = Math.max(dW, dH);
    if (G.state !== 'menu' && window.innerWidth > 900) d *= 1.04;
    return d;
  }
  function placeCamera(dt) {
    const k = Math.min(1, dt * 5);
    let dy = cam.tyaw - cam.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    cam.yaw += dy * k;
    cam.pitch += (cam.tpitch - cam.pitch) * k;
    cam.tdist = fitDist() * (G.state === 'menu' ? 1.25 : 1) * cam.zoom;
    cam.dist += (cam.tdist - cam.dist) * k;
    const target = new THREE.Vector3(0, TABLE_TOP, 0);
    // in the menu the board sits to the right of the scoresheet
    if (G.state === 'menu' && window.innerWidth > 760) {
      const right = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
      target.addScaledVector(right, -0.16);
    } else if (G.state === 'menu') target.y -= 0.12;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    camera.position.set(target.x + Math.sin(cam.yaw) * cp * cam.dist, target.y + sp * cam.dist, target.z + Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(target);
  }
  function viewFrom(side, instant) {
    G.view = side;
    cam.tyaw = side === 'w' ? 0 : Math.PI;
    const portrait = window.innerHeight > window.innerWidth;
    cam.tpitch = portrait ? 1.22 : 0.98;
    if (instant) { cam.yaw = cam.tyaw; cam.pitch = cam.tpitch; }
  }
  function layout() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    if (G.state !== 'menu') viewFrom(G.view);
  }

  // ---------- picking ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function rayAt(x, y) { ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera); }
  function boardPoint(x, y) {
    rayAt(x, y);
    plane.constant = -(TABLE_TOP + SET.top + SET.lift);
    const p = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, p) ? p : null;
  }
  function squareAtPoint(p) {
    if (!p) return -1;
    const f = Math.floor(p.x / SET.sq + 4), r = Math.floor(4 - p.z / SET.sq);
    return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1;
  }
  function pickSquare(x, y) {
    rayAt(x, y);
    const live = pieces.filter(Boolean);
    const hit = raycaster.intersectObjects(live, true)[0];
    if (hit) { const s = pieces.indexOf(hit.object.userData.piece || hit.object); if (s >= 0) return s; }
    return squareAtPoint(boardPoint(x, y));
  }

  // ---------- input: tap a piece then a square, or drag it ----------
  let drag = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (G.state !== 'play') return;
    const s = pickSquare(e.clientX, e.clientY);
    if (!isHumanTurn()) return;
    const own = s >= 0 && G.pos.b[s] && (G.pos.b[s] > 0 ? 'w' : 'b') === sideKey(G.pos.side);
    if (G.sel >= 0 && s >= 0 && !own) { tryMove(G.sel, s); return; }
    if (own) {
      select(s);
      drag = { s, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      el.setPointerCapture(e.pointerId);
    } else select(-1);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true;
    const p = boardPoint(e.clientX, e.clientY), m = pieces[drag.s];
    if (p && m) { m.position.set(p.x, 0.03, p.z); }
  });
  el.addEventListener('pointerup', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    const to = squareAtPoint(boardPoint(e.clientX, e.clientY));
    const m = pieces[d.s];
    if (to >= 0 && to !== d.s && G.legalFrom.some((mv) => C.mTo(mv) === to)) tryMove(d.s, to, true);
    else if (m) { m.position.set(sqX(d.s), 0.012, sqZ(d.s)); }
  });
  function select(s) {
    if (G.sel >= 0 && pieces[G.sel] && G.sel !== s) pieces[G.sel].position.y = 0;
    G.sel = s;
    G.legalFrom = s >= 0 ? G.pos.legal().filter((m) => C.mFrom(m) === s) : [];
    if (s >= 0) { if (pieces[s]) pieces[s].position.y = 0.012; sfx.pick(); }
    refreshMarks();
  }
  async function tryMove(from, to, dropped) {
    const opts = G.legalFrom.filter((m) => C.mFrom(m) === from && C.mTo(m) === to);
    if (!opts.length) {
      if (pieces[from]) pieces[from].position.set(sqX(from), 0, sqZ(from));
      select(-1);
      return;
    }
    let mv = opts[0];
    if (opts.length > 1) {
      const pr = await askPromotion(G.pos.side);
      if (!pr) { if (pieces[from]) pieces[from].position.set(sqX(from), 0, sqZ(from)); select(-1); return; }
      mv = opts.find((m) => C.mPromo(m) === pr) || opts[0];
    }
    G.sel = -1; G.legalFrom = [];
    await humanMove(mv, dropped);
  }
  function askPromotion(side) {
    return new Promise((res) => {
      const k = side === C.WHITE ? 'w' : 'b';
      $('promo-t').textContent = T('nch_promote');
      $('promo-pick').innerHTML = [C.Q, C.R, C.B, C.N].map((p) => `<button data-p="${p}">${GLYPH[k][p]}</button>`).join('');
      $('promo').classList.remove('hidden');
      $('promo-pick').querySelectorAll('button').forEach((b) => { b.onclick = () => { $('promo').classList.add('hidden'); res(+b.dataset.p); }; });
      $('promo').onpointerdown = (e) => { if (e.target === $('promo')) { $('promo').classList.add('hidden'); res(0); } };
    });
  }

  // ---------- moving the pieces ----------
  // plays move m on the board with its animation; resolves when the pieces have landed
  function animateMove(m, fast) {
    return new Promise((done) => {
      const pos = G.pos, from = C.mFrom(m), to = C.mTo(m), fl = C.mFlags(m), mover = pieces[from];
      const us = sideKey(pos.side);
      const san = pos.san(m);
      let capSq = -1;
      if (fl & C.F_CAP) capSq = fl & C.F_EP ? to - (pos.side === C.WHITE ? 8 : -8) : to;
      const capPc = capSq >= 0 ? pos.b[capSq] : 0;
      const isKnight = Math.abs(pos.b[from]) === C.N;
      G.ucis.push(pos.uci(m));
      pos.make(m);
      G.sans.push(san);
      G.last = [from, to];
      G.hintMv = null;
      const dur = (fast ? 0.18 : 0.34) * (isKnight ? 1.25 : 1);
      // the captured piece goes to the side of the board
      if (capSq >= 0) {
        const cm = pieces[capSq];
        pieces[capSq] = null;
        G.captured[us].push(capPc);
        if (cm) tween(0, () => {}, () => { addToGrave(us, cm); burst(new THREE.Vector3(sqX(capSq), TABLE_TOP + SET.top + 0.03, sqZ(capSq)), capPc > 0 ? '#ffffff' : '#ff9a40', 18); }, dur * 0.8);
      }
      pieces[from] = null;
      pieces[to] = mover;
      if (mover) {
        const a = mover.position.clone(), b = new THREE.Vector3(sqX(to), 0, sqZ(to));
        const hop = isKnight ? 0.05 : capSq >= 0 ? 0.02 : 0.008;
        tween(dur, (k) => { const e = ease(k); mover.position.lerpVectors(a, b, e); mover.position.y = Math.sin(k * Math.PI) * hop; }, null);
      }
      if (fl & C.F_CASTLE) {
        const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1, rm = pieces[rf];
        pieces[rf] = null; pieces[rt] = rm;
        if (rm) { const a = rm.position.clone(), b = new THREE.Vector3(sqX(rt), 0, sqZ(rt)); tween(dur, (k) => { rm.position.lerpVectors(a, b, ease(k)); rm.position.y = Math.sin(k * Math.PI) * 0.03; }, null, dur * 0.5); }
      }
      tween(dur + (fl & C.F_CASTLE ? dur * 0.5 : 0), () => {}, () => {
        if (C.mPromo(m) && mover) {
          pieceGroup.remove(mover);
          const nm = makePiece(pos.b[to]);
          nm.position.set(sqX(to), 0, sqZ(to));
          pieceGroup.add(nm);
          pieces[to] = nm;
          burst(new THREE.Vector3(sqX(to), TABLE_TOP + SET.top + 0.05, sqZ(to)), '#ffd34d', 26);
        }
        if (fl & C.F_CASTLE) sfx.castle(); else if (capSq >= 0) sfx.capture(); else sfx.move();
        if (pos.inCheck()) sfx.check();
        refreshMarks();
        renderMoves();
        renderPlayers();
        done({ san, cap: capPc, check: pos.inCheck(), castle: !!(fl & C.F_CASTLE), promo: !!C.mPromo(m) });
      });
    });
  }
  async function humanMove(m, dropped) {
    G.busy = true;
    const tok = G.token;
    // puzzles: only a move that keeps the forced mate is right
    if (G.mode === 'puzzle' || G.mode === 'daily') {
      const fen = G.pos.fen();
      if (!G.mates) G.mates = (await ask({ kind: 'mates', fen, n: G.remaining })).moves || [];
      if (tok !== G.token) return;
      const u = G.pos.uci(m);
      if (!G.mates.includes(u)) {
        G.slips++;
        const info = await animateMove(m, dropped);
        void info;
        if (tok !== G.token) return;
        sfx.bad();
        banner('❌ ' + T('nch_wrong'), 1.4);
        await sleep(0.7);
        if (tok !== G.token) return;
        undoPlies(1);
        G.busy = false;
        renderPlayers();
        return;
      }
    }
    // online: the move counts as on its way from now, so a poll during the animation does not undo it
    if (G.mode === 'online') net.sending = { n: G.ucis.length };
    const info = await animateMove(m, dropped);
    if (tok !== G.token) return;
    if (G.mode === 'online') netSendMove(G.ucis.length - 1, G.ucis[G.ucis.length - 1], G.pos.status());
    statsForMove(info, true);
    G.busy = false;
    await afterMove();
  }
  function statsForMove(info, human) {
    if (!human || G.mode === 'friend') { if (G.mode === 'friend') { if (info.check) bump('checks'); if (info.cap) bump('captures'); } return; }
    if (info.check) bump('checks');
    if (info.cap) bump('captures');
    if (info.castle) bump('castles');
    if (info.promo) bump('promos');
  }
  async function afterMove() {
    const tok = G.token;
    const st = G.pos.status();
    if (st) { endGame(st); return; }
    if (G.mode === 'puzzle' || G.mode === 'daily') {
      // the defender replies; then the solver looks for the next mating moves
      const attacker = sideKey(G.pos.side) !== G.psSide;
      if (attacker) {
        G.busy = true;
        renderPlayers(true);
        const r = await ask({ kind: 'defend', fen: G.pos.fen(), n: G.remaining - 1 });
        if (tok !== G.token) return;
        await sleep(0.35);
        if (tok !== G.token) return;
        const mv = r.move ? G.pos.parseUci(r.move) : 0;
        if (!mv) { endGame({ result: 'x', reason: 'mate' }); return; }
        await animateMove(mv);
        if (tok !== G.token) return;
        G.remaining--;
        G.mates = null;
        G.busy = false;
        renderPlayers();
        ask({ kind: 'mates', fen: G.pos.fen(), n: G.remaining }).then((res) => { if (tok === G.token && !G.mates) G.mates = res.moves || []; });
      }
      return;
    }
    if (G.mode === 'friend') {
      if (save.settings.flip) viewFrom(sideKey(G.pos.side));
      renderPlayers();
      return;
    }
    if (G.mode === 'online') { renderPlayers(); return; }
    if (!G.human[sideKey(G.pos.side)]) await aiTurn();
  }
  async function aiTurn() {
    const tok = G.token;
    G.busy = true;
    renderPlayers(true);
    const t0 = performance.now();
    const r = await ask({ kind: 'move', fen: G.pos.fen(), level: G.level });
    if (tok !== G.token) return;
    const wait = 0.45 - (performance.now() - t0) / 1000;
    if (wait > 0) await sleep(wait);
    if (tok !== G.token) return;
    const mv = r.move ? G.pos.parseUci(r.move) : G.pos.legal()[0];
    if (!mv) { G.busy = false; return; }
    await animateMove(mv);
    if (tok !== G.token) return;
    G.busy = false;
    renderPlayers();
    await afterMove();
  }
  function undoPlies(n) {
    for (let i = 0; i < n && G.pos.stack.length > G.baseStack; i++) {
      const u = G.pos.stack[G.pos.stack.length - 1];
      const m = u.m, us = G.pos.side === C.WHITE ? 'b' : 'w';
      if (u.cap) G.captured[us].pop();
      G.pos.unmake();
      G.sans.pop();
      G.ucis.pop();
      void m;
    }
    const st = G.pos.stack[G.pos.stack.length - 1];
    G.last = st && G.pos.stack.length > G.baseStack ? [C.mFrom(st.m), C.mTo(st.m)] : null;
    G.sel = -1; G.legalFrom = []; G.hintMv = null;
    placeAll();
    renderMoves();
    renderPlayers();
  }

  // ---------- tools: take back, hint, turn the board, resign ----------
  $('t-undo').onclick = () => {
    if (G.state !== 'play' || G.busy || G.mode === 'online') return;
    sfx.click();
    if (G.mode === 'friend') { if (G.pos.stack.length > G.baseStack) undoPlies(1); if (save.settings.flip) viewFrom(sideKey(G.pos.side)); return; }
    if (G.mode === 'puzzle' || G.mode === 'daily') return;
    if (G.pos.stack.length - G.baseStack < 2) return;
    undoPlies(G.human[sideKey(G.pos.side)] ? 2 : 1);
    G.helps++;
    renderTools();
  };
  $('t-hint').onclick = async () => {
    if (!isHumanTurn() || G.mode === 'online') return;
    sfx.hint();
    const tok = G.token;
    G.busy = true;
    let u = null;
    if (G.mode === 'puzzle' || G.mode === 'daily') {
      if (!G.mates) G.mates = (await ask({ kind: 'mates', fen: G.pos.fen(), n: G.remaining })).moves || [];
      u = G.mates[0];
      G.slips++; G.hints++;
    } else {
      banner('💡 ' + T('nch_thinking'), 1.2);
      u = (await ask({ kind: 'hint', fen: G.pos.fen(), ms: 900 })).move;
      if (G.mode !== 'friend') G.helps++;
    }
    if (tok !== G.token) return;
    G.busy = false;
    if (u) { const m = G.pos.parseUci(u); if (m) { G.hintMv = [C.mFrom(m), C.mTo(m)]; refreshMarks(); } }
    renderTools();
  };
  $('t-flip').onclick = () => { sfx.click(); viewFrom(G.view === 'w' ? 'b' : 'w'); };
  $('t-resign').onclick = () => {
    if (G.state !== 'play') return;
    if (G.mode === 'puzzle' || G.mode === 'daily') { if (!confirm(T('nch_skip_confirm'))) return; endGame({ result: 'x', reason: 'gaveup' }); return; }
    if (!confirm(T('nch_resign_confirm'))) return;
    if (G.mode === 'online') { netAct('resign'); return; }
    const side = G.mode === 'friend' ? G.pos.side : (G.human.w ? C.WHITE : C.BLACK);
    endGame({ result: side === C.WHITE ? '0-1' : '1-0', reason: 'resign' });
  };
  $('home-btn').onclick = () => {
    if (G.mode === 'online' && G.state === 'play') { if (!confirm(T('nch_on_leave_confirm'))) return; }
    else if (G.state === 'play' && G.pos.stack.length > G.baseStack && !confirm(T('nch_home_confirm'))) return;
    if (G.mode === 'online' && G.state === 'over') netStore(null);
    showMenu();
  };
  $('t-draw').onclick = async () => {
    if (G.mode !== 'online' || G.state !== 'play') return;
    sfx.click();
    const d = await netAct('draw');
    if (d && d.ok) toast('½ ' + T('nch_on_offered'));
  };
  $('offer-yes').onclick = () => { sfx.click(); $('offer').classList.add('hidden'); netAct('accept'); };
  $('offer-no').onclick = () => { sfx.click(); $('offer').classList.add('hidden'); netAct('decline'); };

  // ---------- starting games ----------
  function resetBoard(fen) {
    G.token++;
    G.pos = new C.Position(fen);
    G.baseStack = 0;
    G.sans = []; G.ucis = []; G.last = null; G.sel = -1; G.legalFrom = []; G.hintMv = null; G.busy = false;
    G.captured = { w: [], b: [] };
    G.helps = 0; G.slips = 0; G.hints = 0; G.time = 0; G.mates = null; G.result = null;
    placeAll();
  }
  function enterPlay() {
    G.state = 'play';
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('panel').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('moves').classList.toggle('hidden', !save.settings.moves || G.mode === 'puzzle' || G.mode === 'daily');
    $('clock-pill').classList.toggle('hidden', !(G.mode === 'puzzle' || G.mode === 'daily'));
    renderTools(); renderPlayers(); renderMoves();
  }
  async function startLadder(L) {
    sfx.init();
    G.mode = 'ladder'; G.ladder = L; G.level = L.ai;
    G.human = { w: L.you === 'w', b: L.you === 'b' };
    await setRoom(L.opp.room);
    resetBoard(C.START);
    viewFrom(L.you, false);
    enterPlay();
    banner(`${L.opp.emoji} ${T('nch_opp_' + L.opp.id)} · ${T(L.title ? 'nch_title_match' : 'nch_game_n', { n: L.n })}`, 2.2);
    if (L.you === 'b') aiTurn();
  }
  async function startQuick(level, color) {
    sfx.init();
    if (color === 'r') color = Math.random() < 0.5 ? 'w' : 'b';
    G.mode = 'quick'; G.ladder = null; G.level = level;
    G.human = { w: color === 'w', b: color === 'b' };
    await setRoom(save.room);
    resetBoard(C.START);
    viewFrom(color);
    enterPlay();
    if (color === 'b') aiTurn();
  }
  async function startFriend() {
    sfx.init();
    G.mode = 'friend'; G.ladder = null;
    G.human = { w: true, b: true };
    await setRoom(save.room);
    resetBoard(C.START);
    viewFrom('w');
    enterPlay();
  }
  async function startPuzzle(p, daily) {
    sfx.init();
    const data = daily ? PZ.daily[utcDay() % PZ.daily.length] : PZ.campaign[p.idx];
    if (!data) { toast(T('nch_no_puzzle')); return; }
    G.mode = daily ? 'daily' : 'puzzle'; G.puzzle = p; G.pdata = data;
    await setRoom(save.room);
    resetBoard(data[0]);
    G.remaining = data[1];
    G.psSide = sideKey(G.pos.side);
    G.human = { w: G.psSide === 'w', b: G.psSide === 'b' };
    viewFrom(G.psSide);
    enterPlay();
    const tok = G.token;
    ask({ kind: 'mates', fen: G.pos.fen(), n: G.remaining }).then((r) => { if (tok === G.token && !G.mates) G.mates = r.moves || []; });
    banner(T(G.psSide === 'w' ? 'nch_white_mates' : 'nch_black_mates', { n: data[1] }), 2.4);
  }

  // ---------- the end of a game ----------
  function endGame(st) {
    if (G.state !== 'play') return;
    G.state = 'over';
    G.busy = false;
    G.token++;
    let outcome; // win | lose | draw | solved | failed
    if (G.mode === 'puzzle' || G.mode === 'daily') outcome = st.reason === 'mate' && st.result !== 'x' ? 'solved' : st.reason === 'gaveup' ? 'failed' : 'solved';
    else if (G.mode === 'friend') outcome = st.result === '1/2-1/2' ? 'draw' : 'win';
    else {
      const humanW = G.human.w;
      outcome = st.result === '1/2-1/2' ? 'draw' : (st.result === '1-0') === humanW ? 'win' : 'lose';
    }
    G.result = { st, outcome };
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    bump('games', G.mode === 'puzzle' || G.mode === 'daily' ? 0 : 1);
    if (G.mode === 'ladder' || G.mode === 'quick') {
      if (outcome === 'win') { bump('aiWins'); if (st.reason === 'mate') bump('mates'); if (G.level >= 6) bump('masterWins'); }
      else if (outcome === 'draw') bump('draws'); else bump('losses');
      const lv = G.level;
      coins += outcome === 'win' ? 20 + Math.round(15 * lv) : outcome === 'draw' ? 10 + 5 * Math.round(lv) : 5;
      xp += outcome === 'win' ? 40 + Math.round(20 * lv) : outcome === 'draw' ? 25 + 5 * Math.round(lv) : 15;
    }
    if (G.mode === 'ladder') {
      const L = G.ladder;
      stars = gameStars(outcome, G.helps);
      const old = save.stars[L.id] || 0;
      const wasOpen = OPPONENTS.map((o, i) => oppOpen(i + 1));
      if (stars > old) {
        save.stars[L.id] = stars;
        bump('starsEarned', stars - old);
        coins += (stars - old) * 25;
        lines.push(T('nch_stars_new', { n: stars - old, c: (stars - old) * 25 }));
      }
      if (G.helps) lines.push(T('nch_helps_n', { n: G.helps }));
      OPPONENTS.forEach((o, i) => { if (!wasOpen[i] && oppOpen(i + 1)) lines.push('🔓 ' + T('nch_unlocked_opp', { n: T('nch_opp_' + o.id) })); });
    } else if (G.mode === 'friend' || G.mode === 'online') {
      bump('friend');
      xp += G.mode === 'online' && outcome === 'win' ? 40 : 20;
    } else if (G.mode === 'puzzle') {
      const p = G.puzzle;
      if (outcome === 'solved') {
        stars = puzzleStars(G.slips);
        bump('puzzles');
        const old = save.stars[p.id] || 0;
        const wasOpen = PUZZLE_CHAPTERS.map((c) => pchOpen(c.id));
        if (stars > old) { save.stars[p.id] = stars; bump('starsEarned', stars - old); coins += (stars - old) * 10; lines.push(T('nch_stars_new', { n: stars - old, c: (stars - old) * 10 })); }
        coins += 8 + 4 * p.mate; xp += 15 + 10 * p.mate;
        PUZZLE_CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && pchOpen(c.id)) lines.push('🔓 ' + T('nch_unlocked_ch', { n: T('nch_mate_in', { n: c.mate }) })); });
      }
      if (G.slips) lines.push(T('nch_slips_n', { n: G.slips }));
    } else if (G.mode === 'daily') {
      if (outcome === 'solved') {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        const sc = dailyScore();
        if (!save.daily.done) { save.daily.done = true; bump('daily'); bump('puzzles'); coins += 100; lines.push(T('nch_daily_bonus', { c: 100 })); }
        if (!save.daily.best || sc < save.daily.best) save.daily.best = sc;
        if (G.slips - G.hints > 0) lines.push(T('nch_daily_penalty', { n: G.slips - G.hints, s: (G.slips - G.hints) * DAILY_SLIP }));
        if (G.hints) lines.push(T('nch_daily_hints', { n: G.hints, s: G.hints * DAILY_HINT }));
        coins += 30; xp += 80;
      }
    }
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nch_level_up', { n: up.level, c: up.bonus }));
    for (const a of checkAchievements()) lines.push(T('nch_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    // the label and the why
    const lab = $('r-label');
    let why = '';
    const reasonKey = { mate: 'nch_r_mate', stalemate: 'nch_r_stalemate', fifty: 'nch_r_fifty', repetition: 'nch_r_repetition', material: 'nch_r_material', resign: 'nch_r_resign', gaveup: 'nch_r_gaveup', agreed: 'nch_r_agreed', time: 'nch_r_time', invalid: 'nch_r_invalid' };
    if (outcome === 'solved') { lab.textContent = T('nch_solved'); lab.className = 'label win'; why = T('nch_mate_in', { n: G.pdata[1] }); }
    else if (outcome === 'failed') { lab.textContent = T('nch_not_solved'); lab.className = 'label lose'; why = T('nch_solution', { m: solutionSan() }); }
    else if (G.mode === 'friend') {
      lab.textContent = outcome === 'draw' ? T('nch_draw') : T(st.result === '1-0' ? 'nch_white_wins' : 'nch_black_wins');
      lab.className = 'label win'; why = T(reasonKey[st.reason] || 'nch_r_mate');
    } else {
      lab.textContent = outcome === 'win' ? T('nch_you_win') : outcome === 'draw' ? T('nch_draw') : T('nch_you_lose');
      lab.className = 'label ' + (outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : '');
      why = T(reasonKey[st.reason] || 'nch_r_mate');
    }
    $('r-why').textContent = why;
    const showStars = G.mode === 'ladder' || (G.mode === 'puzzle' && outcome === 'solved');
    $('stars').style.display = showStars ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = G.mode === 'daily' && outcome === 'solved' ? fmtTime(dailyScore()) : G.mode === 'puzzle' || G.mode === 'daily' ? '' : G.mode === 'friend' ? '' : `${G.sans.length ? Math.ceil(G.sans.length / 2) : 0} ${T('nch_moves')}`;
    $('r-best').textContent = G.mode === 'daily' && save.daily.best ? T('nch_daily_best', { t: fmtTime(save.daily.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    // buttons
    let nx = null;
    if (G.mode === 'ladder') { const i = LADDER.indexOf(G.ladder); nx = LADDER[i + 1] && ladderOpen(LADDER[i + 1]) && stars ? LADDER[i + 1] : null; }
    if (G.mode === 'puzzle') { const i = PUZZLES.indexOf(G.puzzle); nx = PUZZLES[i + 1] && puzzleOpen(PUZZLES[i + 1]) ? PUZZLES[i + 1] : null; }
    $('r-next').textContent = T('nch_next');
    $('r-next').style.display = nx ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (G.mode === 'ladder') startLadder(nx); else startPuzzle(nx); };
    $('r-again').textContent = G.mode === 'puzzle' || G.mode === 'daily' ? T('nch_retry') : T('nch_rematch');
    $('r-again').style.display = G.mode === 'daily' ? 'none' : '';
    $('r-again').disabled = false;
    $('offer').classList.add('hidden');
    renderRematch();
    $('r-view').textContent = T('nch_view_board');
    $('r-menu').textContent = T('nch_menu');
    $('r-board').style.display = (G.mode === 'daily' || G.mode === 'ladder' || G.mode === 'quick') && window.NeonProgress ? '' : 'none';
    $('banner').classList.add('hidden');
    if (outcome === 'win' || outcome === 'solved') { sfx.win(); const k = G.pos.kings[G.pos.side === C.WHITE ? 0 : 1]; burst(new THREE.Vector3(sqX(k), TABLE_TOP + SET.top + 0.06, sqZ(k)), '#ffd34d', 60, 0.5); }
    else if (outcome === 'lose' || outcome === 'failed') sfx.lose(); else sfx.win();
    refreshMarks();
    tween(0, () => {}, () => {
      if (G.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      report(outcome, stars);
    }, 1.1);
  }
  const dailyScore = () => Math.max(3, Math.floor(G.time)) + (G.slips - G.hints) * DAILY_SLIP + G.hints * DAILY_HINT;
  function solutionSan() {
    try { const p = new C.Position(G.pdata[0]); const m = p.parseUci(G.pdata[2].split(' ')[0]); return m ? p.san(m) : ''; } catch (e) { return ''; }
  }
  function report(outcome, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (G.mode === 'daily' && outcome === 'solved') NP.report({ score: dailyScore(), board: 'neon-chess-daily', boardName: 'Neon Chess · ' + T('nch_daily_t'), lower: true, win: true });
      else if ((G.mode === 'ladder' || G.mode === 'quick') && outcome === 'win') NP.report({ score: save.stats.aiWins, stars: G.mode === 'ladder' ? stars : undefined, win: true });
      else if (G.mode === 'puzzle' && outcome === 'solved') NP.report({ stars, win: true, final: false });
      else if (G.mode === 'ladder' || G.mode === 'quick') NP.report({ win: false });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nch_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-chess-daily', name: 'Neon Chess · ' + T('nch_daily_t') } : { id: 'neon-chess', name: 'Neon Chess' }, daily ? 'day' : 'all');
  }
  $('r-board').onclick = () => openBoard(G.mode === 'daily');
  $('r-again').onclick = () => {
    sfx.click();
    if (G.mode === 'ladder') startLadder(G.ladder);
    else if (G.mode === 'quick') startQuick(G.level, G.human.w ? 'b' : 'w');
    else if (G.mode === 'friend') startFriend();
    else if (G.mode === 'online') netAct('rematch');
    else if (G.mode === 'puzzle') startPuzzle(G.puzzle);
  };
  $('r-menu').onclick = () => { sfx.click(); if (G.mode === 'online') netStore(null); showMenu(); };
  $('r-view').onclick = () => {
    // look at the final position; a tap anywhere brings the result back
    $('result').classList.add('hidden');
    const back = () => { $('result').classList.remove('hidden'); el.removeEventListener('pointerdown', back); };
    setTimeout(() => el.addEventListener('pointerdown', back), 50);
  };

  // ---------- HUD ----------
  function banner(text, secs) {
    const b = $('banner');
    b.textContent = text;
    b.classList.remove('hidden');
    clearTimeout(banner.t);
    banner.t = setTimeout(() => b.classList.add('hidden'), secs * 1000);
  }
  function capsText(side) {
    const list = G.captured[side].slice().sort((a, b) => Math.abs(b) - Math.abs(a));
    const glyph = list.map((pc) => GLYPH[pc > 0 ? 'w' : 'b'][Math.abs(pc)]).join('');
    const mat = (s) => G.captured[s].reduce((a, pc) => a + PVAL[Math.abs(pc)], 0);
    const d = mat(side) - mat(side === 'w' ? 'b' : 'w');
    return glyph + (d > 0 ? `<i>+${d}</i>` : '');
  }
  function renderPlayers(thinking) {
    if (!G.pos) return;
    const bottom = G.mode === 'friend' ? G.view : G.human.w ? 'w' : 'b';
    const top = bottom === 'w' ? 'b' : 'w';
    const fill = (slot, side) => {
      let name, sub, av, c;
      if (G.mode === 'online') { const st = net.st || { names: {} }; name = st.names[side] || T(side === 'w' ? 'nch_white' : 'nch_black'); if (G.human[side]) name += ' · ' + T('nch_you'); sub = T(side === 'w' ? 'nch_white' : 'nch_black'); av = side === 'w' ? '♔' : '♚'; c = G.human[side] ? '#22e6ff' : '#ff4fd8'; }
      else if (G.mode === 'friend') { name = T(side === 'w' ? 'nch_white' : 'nch_black'); sub = T('nch_player_n', { n: side === 'w' ? 1 : 2 }); av = side === 'w' ? '♔' : '♚'; c = side === 'w' ? '#f4efe6' : '#555'; }
      else if (G.human[side]) { name = T('nch_you'); sub = T(side === 'w' ? 'nch_white' : 'nch_black'); av = side === 'w' ? '♔' : '♚'; c = '#22e6ff'; }
      else if (G.mode === 'ladder') { const o = G.ladder.opp; name = T('nch_opp_' + o.id); sub = T('nch_lvl_' + Math.round(o.level)); av = o.emoji; c = o.color; }
      else if (G.mode === 'quick') { name = T('nch_computer'); sub = T('nch_lvl_' + Math.round(G.level)); av = '🤖'; c = '#ff4fd8'; }
      else { name = T('nch_defender'); sub = T(side === 'w' ? 'nch_white' : 'nch_black'); av = '🛡️'; c = '#ff9f43'; }
      $(slot + '-av').textContent = av;
      $(slot + '-av').style.setProperty('--c', c);
      $(slot + '-name').textContent = name;
      $(slot + '-sub').textContent = sub;
      if (G.mode === 'online' && !G.human[side]) { const away = oppAway(); $(slot + '-sub').innerHTML = `<span class="net ${away ? 'away' : ''}"></span>` + esc(sub + ' · ' + T(away ? 'nch_on_away' : 'nch_on_online')); }
      $(slot + '-time').classList.toggle('hidden', !(G.mode === 'online' && net.st && net.st.clock));
      $(slot + '-caps').innerHTML = G.mode === 'puzzle' || G.mode === 'daily' ? '' : capsText(side);
      const turn = G.state === 'play' && sideKey(G.pos.side) === side;
      $('who-' + slot).classList.toggle('turn', turn);
      $('who-' + slot).classList.toggle('thinking', !!(turn && (thinking || G.mode === 'online') && !G.human[side]));
      $(slot + '-think').textContent = T('nch_thinking');
    };
    fill('top', top); fill('bot', bottom);
    if (G.mode === 'online') renderClocks();
    if (G.mode === 'puzzle' || G.mode === 'daily') $('bot-sub').textContent = T('nch_mate_in', { n: G.remaining });
  }
  function renderMoves() {
    const box = $('moves');
    let h = '';
    const startBlack = G.pos && G.pos.stack.length === 0 && false;
    void startBlack;
    for (let i = 0; i < G.sans.length; i += 2) {
      const last = i + 2 >= G.sans.length;
      h += `<div class="mv"><span>${i / 2 + 1}.</span><span class="${last && G.sans.length % 2 === 1 ? 'last' : ''}">${G.sans[i]}</span><span class="${last && G.sans.length % 2 === 0 ? 'last' : ''}">${G.sans[i + 1] || ''}</span></div>`;
    }
    box.innerHTML = h || `<div style="opacity:.5">${T('nch_no_moves')}</div>`;
    box.scrollTop = box.scrollHeight;
  }
  function renderTools() {
    const puzzle = G.mode === 'puzzle' || G.mode === 'daily';
    const online = G.mode === 'online';
    $('t-undo').classList.toggle('hidden', puzzle || online);
    $('t-hint').classList.toggle('hidden', online);
    $('t-draw').classList.toggle('hidden', !online);
    $('t-draw-t').textContent = T('nch_on_draw');
    $('t-undo-t').textContent = T('nch_undo');
    $('t-hint-t').textContent = T('nch_hint');
    $('t-flip-t').textContent = T('nch_flip');
    $('t-resign-t').textContent = puzzle ? T('nch_give_up') : T('nch_resign');
  }

  // ---------- online: two players on their own devices; the room and its moves live in the leaderboard Worker ----------
  // The pages check every move with chess.js; the Worker checks whose turn it is and keeps the clocks.
  const API = (DEBUG && new URLSearchParams(location.search).get('api')) || 'https://neon-leaderboard.gabi-gabz.workers.dev';
  const NET_KEY = 'neonChessOnline';
  const NET_CLOCKS = ['0+0', '3+2', '5+3', '10+5', '15+10', '30+0'];
  const net = { room: null, st: null, at: 0, timer: 0, fails: 0, sending: null, applying: false, game: 0, offerShown: false, remToast: false, flagAsk: false };
  let netJoinCode = '';
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const clockLabel = (c) => { const [m, i] = String(c).split('+').map(Number); return !m ? T('nch_on_noclock') : i ? `${m} + ${i}` : T('nch_on_min', { n: m }); };
  const joinLink = (code) => location.origin + location.pathname.replace(/index\.html$/, '') + '?join=' + code;
  function netLoad() { try { const r = JSON.parse(localStorage.getItem(NET_KEY)); if (r && /^[A-Z0-9]{6}$/.test(r.code) && /^[a-z0-9]{24}$/.test(r.key)) return r; } catch (e) { /* none */ } return null; }
  function netStore(r) { try { if (r) localStorage.setItem(NET_KEY, JSON.stringify(r)); else localStorage.removeItem(NET_KEY); } catch (e) { /* private mode */ } }
  async function api(path, body) {
    const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' };
    let r;
    try { r = await fetch(API + path, opt); } catch (e) { throw { error: 'net' }; }
    let data = {};
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok || data.ok === false) throw Object.assign({ status: r.status }, data, { error: data.error || (r.status === 404 ? 'gone' : 'server') });
    return data;
  }
  function netError(e) {
    const k = { gone: 'nch_on_err_gone', full: 'nch_on_err_full', 'slow down': 'nch_on_err_slow', code: 'nch_on_err_code' }[e && e.error] || 'nch_on_err_net';
    sfx.bad();
    if ($('on-err')) $('on-err').textContent = T(k); else toast(T(k));
  }
  function setNetPill(on) { $('net-pill').classList.toggle('hidden', !on); $('net-t').textContent = T('nch_on_reconnect'); }
  function netStop() { clearTimeout(net.timer); net.room = null; net.sending = null; setNetPill(false); }
  function netGone() { const playing = G.mode === 'online' && G.state === 'play'; netStop(); netStore(null); toast(T('nch_on_gone')); if (playing) showMenu(); }
  function netPoll(ms) { clearTimeout(net.timer); if (net.room) net.timer = setTimeout(netTick, ms); }
  function netDelay() {
    const s = net.st;
    if (net.fails) return Math.min(8000, 1500 * net.fails);
    if (document.hidden) return 6000;
    if (!s || s.status !== 'play') return 2000;
    return (s.moves.length % 2 === 0 ? 'w' : 'b') === s.side ? 2500 : 1100;
  }
  async function netTick() {
    const room = net.room;
    if (!room) return;
    try {
      const d = await api(`/chess/state?code=${room.code}&key=${room.key}`);
      if (net.room !== room) return;
      net.fails = 0; setNetPill(false);
      await netApply(d.state);
    } catch (e) {
      if (net.room !== room) return;
      if (e.error === 'gone' || e.error === 'key') { netGone(); return; }
      net.fails++;
      if (net.fails >= 2) setNetPill(true);
    }
    if (net.room === room) netPoll(netDelay());
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && net.room) netPoll(50); });
  const oppSide = () => (net.st && net.st.side === 'w' ? 'b' : 'w');
  const oppName = () => (net.st && net.st.names[oppSide()]) || T('nch_on_friend');
  const oppAway = () => !net.st || net.st.oppAge < 0 || net.st.oppAge + (performance.now() - net.at) > 75000;
  // plays a list of moves at once (joining a game in progress, or catching up)
  function replayInstant(list) {
    for (const u of list) {
      const pos = G.pos, m = pos.parseUci(u);
      if (!m) break;
      const fl = C.mFlags(m), to = C.mTo(m);
      if (fl & C.F_CAP) { const capSq = fl & C.F_EP ? to - (pos.side === C.WHITE ? 8 : -8) : to; G.captured[sideKey(pos.side)].push(pos.b[capSq]); }
      G.sans.push(pos.san(m)); G.ucis.push(u);
      pos.make(m);
      G.last = [C.mFrom(m), to];
    }
    placeAll(); renderMoves(); renderPlayers();
  }
  async function startOnline(st) {
    sfx.init();
    Object.assign(net, { st, at: performance.now(), game: st.game, sending: null, applying: false, offerShown: false, remToast: false, flagAsk: false });
    G.mode = 'online'; G.ladder = null;
    G.human = { w: st.side === 'w', b: st.side === 'b' };
    $('panel').classList.add('hidden');
    await setRoom(save.room);
    resetBoard(C.START);
    replayInstant(st.moves);
    viewFrom(st.side);
    enterPlay();
    banner(`🌐 ${T('nch_vs', { n: oppName() })} · ${T(st.side === 'w' ? 'nch_white' : 'nch_black')}`, 2.4);
    sfx.castle();
    if (st.status === 'over') endGame({ result: st.result, reason: st.reason });
    netPoll(400);
  }
  async function netResume(r) {
    net.room = r;
    try {
      const d = await api(`/chess/state?code=${r.code}&key=${r.key}`);
      if (net.room !== r) return;
      const st = d.state;
      if (st.status === 'wait') { net.st = st; net.at = performance.now(); net.game = 0; openPanel('onwait'); netPoll(1500); }
      else if (st.status === 'over') { netStop(); netStore(null); toast(T('nch_on_ended')); if (!$('panel').classList.contains('hidden')) renderPanel(); }
      else startOnline(st);
    } catch (e) {
      if (e.error === 'gone' || e.error === 'key') { netStop(); netStore(null); toast(T('nch_on_gone')); if (!$('panel').classList.contains('hidden')) renderPanel(); }
      else { netStop(); netError(e); }
    }
  }
  async function netSendMove(n, uci, end) {
    const room = net.room;
    if (!room) return;
    net.sending = { n, uci };
    for (let tries = 0; net.room === room; tries++) {
      try {
        const d = await api('/chess/move', { code: room.code, key: room.key, n, uci, end: end || undefined });
        if (net.room !== room) return;
        net.sending = null; setNetPill(false);
        net.st = d.state; net.at = performance.now();
        renderPlayers();
        return;
      } catch (e) {
        if (net.room !== room) return;
        // the server tells another story (the time ran out, the other side resigned): follow it
        if (e.error === 'turn') { net.sending = null; if (e.state) await netApply(e.state); return; }
        if (e.error === 'gone' || e.error === 'key') { netGone(); return; }
        setNetPill(true);
        await new Promise((res) => setTimeout(res, Math.min(8000, 1000 * (tries + 1))));
      }
    }
  }
  async function netAct(act) {
    const room = net.room;
    if (!room) return null;
    try {
      const d = await api('/chess/act', { code: room.code, key: room.key, act });
      if (net.room === room && d.state) await netApply(d.state);
      return d;
    } catch (e) {
      if (net.room === room && e.state) await netApply(e.state);
      else if (e.error === 'gone' || e.error === 'key') netGone();
      else toast(T('nch_on_err_net'));
      return null;
    }
  }
  // a new state from the server: the other player's moves, a draw offer, the end, a rematch
  async function netApply(st) {
    if (!st || !net.room) return;
    const prev = net.st;
    net.st = st; net.at = performance.now();
    if (st.status === 'wait') return;
    if (G.mode !== 'online' || st.game !== net.game) { await startOnline(st); return; }
    if (net.applying) return;
    const loc = G.ucis, srv = st.moves;
    let same = true;
    for (let i = 0; i < Math.min(loc.length, srv.length); i++) if (loc[i] !== srv[i]) { same = false; break; }
    if (!same || (srv.length < loc.length && !net.sending)) {
      // the boards disagree: the server's game wins
      resetBoard(C.START);
      replayInstant(srv);
    } else if (srv.length > loc.length && G.state === 'play') {
      net.applying = true; G.busy = true;
      const tok = G.token;
      for (let i = loc.length; i < srv.length; i++) {
        const m = G.pos.parseUci(srv[i]);
        if (!m) { net.applying = false; G.busy = false; netAct('invalid'); return; }
        await animateMove(m, srv.length - i > 1);
        if (tok !== G.token) { net.applying = false; return; }
      }
      net.applying = false; G.busy = false;
      const ls = G.pos.status();
      if (ls && st.status !== 'over') { endGame(ls); return; }
    }
    if (st.status === 'over' && G.state === 'play') endGame({ result: st.result, reason: st.reason });
    // my draw offer was turned down
    if (prev && prev.offer === st.side && !st.offer && st.status === 'play' && srv.length === prev.moves.length) toast('½ ' + T('nch_on_declined'));
    renderOffer();
    renderRematch();
    renderPlayers();
  }
  function renderOffer() {
    const st = net.st;
    const show = G.mode === 'online' && G.state === 'play' && !!st && st.status === 'play' && st.offer === oppSide();
    $('offer').classList.toggle('hidden', !show);
    if (show) {
      $('offer-t').textContent = '½ ' + T('nch_on_offer', { n: oppName() });
      $('offer-yes').textContent = T('nch_on_accept');
      $('offer-no').textContent = T('nch_on_decline');
      if (!net.offerShown) sfx.check();
    }
    net.offerShown = show;
    $('t-draw').disabled = !!(st && st.offer);
  }
  function renderRematch() {
    if (G.mode !== 'online' || G.state !== 'over' || !net.st) return;
    const st = net.st, b = $('r-again');
    if (st.rematch === st.side) { b.textContent = T('nch_on_rematch_wait', { n: oppName() }); b.disabled = true; }
    else if (st.rematch === oppSide()) {
      b.textContent = T('nch_on_rematch_accept'); b.disabled = false;
      if (!net.remToast) { net.remToast = true; toast('♟ ' + T('nch_on_rematch_asked', { n: oppName() })); sfx.check(); }
    } else { b.textContent = T('nch_rematch'); b.disabled = false; }
  }
  // the clocks: the server's times, run down here for the side to move
  function clockLeft(side) {
    const st = net.st;
    if (!st || !st.clock) return 0;
    let t = st[side + 'time'];
    if (st.status === 'play' && (st.moves.length % 2 === 0 ? 'w' : 'b') === side) t -= st.turnAge + (performance.now() - net.at);
    return Math.max(0, t);
  }
  function renderClocks() {
    const st = net.st;
    if (!st || !st.clock) return;
    const bottom = G.human.w ? 'w' : 'b';
    for (const [slot, side] of [['bot', bottom], ['top', bottom === 'w' ? 'b' : 'w']]) {
      const ms = clockLeft(side), e = $(slot + '-time');
      const txt = ms < 10000 ? (ms / 1000).toFixed(1) : fmtTime(ms / 1000);
      if (e.textContent !== txt) e.textContent = txt;
      e.classList.toggle('low', ms < 20000);
      // a flag fell: ask the server now instead of at the next poll
      if (ms <= 0 && st.status === 'play' && !net.flagAsk) { net.flagAsk = true; netPoll(200); }
    }
  }

  // ---------- menu ----------
  function showMenu() {
    netStop();
    $('offer').classList.add('hidden');
    G.token++;
    G.state = 'menu';
    G.busy = false;
    $('hud').classList.add('hidden');
    $('result').classList.add('hidden');
    $('banner').classList.add('hidden');
    $('menu').classList.remove('hidden');
    setRoom(save.room);
    // a game in progress on the board behind the scoresheet
    resetBoard('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5');
    cam.tpitch = 0.62; cam.tyaw = 0.5;
    refreshQuests();
    renderMenu();
  }
  function renderMenu() {
    const li = levelInfo();
    $('m-level').textContent = T('nch_level_short', { n: li.level });
    $('m-xp').textContent = T('nch_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100).toFixed(1) + '%';
    $('m-stars').textContent = totalStars();
    $('m-coins').textContent = fmt(save.coins);
    const L = nextLadder(), o = L.opp;
    $('meta-event-l').textContent = T('nch_meta_event'); $('meta-event').textContent = T('nch_ladder');
    $('meta-round-l').textContent = T('nch_meta_round'); $('meta-round').textContent = `${L.ch}.${L.n}`;
    $('meta-white-l').textContent = T('nch_white'); $('meta-white').textContent = L.you === 'w' ? T('nch_you') : T('nch_opp_' + o.id);
    $('meta-black-l').textContent = T('nch_black'); $('meta-black').textContent = L.you === 'b' ? T('nch_you') : T('nch_opp_' + o.id);
    $('rowh-a').textContent = T('nch_mode'); $('rowh-b').textContent = '';
    $('play-t').textContent = T('nch_play');
    $('play-s').textContent = `${T('nch_vs', { n: T('nch_opp_' + o.id) })} · ${T(L.title ? 'nch_title_match' : 'nch_game_n', { n: L.n })}`;
    const np = nextPuzzle();
    $('puzzle-t').textContent = T('nch_puzzles');
    $('puzzle-s').textContent = `${T('nch_mate_in', { n: np.mate })} · #${np.n} · ${puzzlesSolved()}/${PUZZLES.length} ✓`;
    $('quick-t').textContent = T('nch_quick');
    $('quick-s').textContent = T('nch_quick_s', { l: T('nch_lvl_' + save.quick.level) });
    $('friend-t').textContent = T('nch_friend');
    $('friend-s').textContent = T('nch_friend_s');
    $('online-t').textContent = T('nch_on_menu');
    $('online-s').textContent = netLoad() ? '🟢 ' + T('nch_on_resume') : T('nch_on_menu_s');
    $('daily-t').textContent = T('nch_daily_t');
    const today = dayStr(), dd = save.daily.date === today && save.daily.done;
    $('daily-s').textContent = dd ? T('nch_daily_best', { t: fmtTime(save.daily.best) }) : T('nch_daily_s');
    $('daily-new').textContent = T('nch_new');
    $('daily-new').classList.toggle('hidden', dd);
    for (const k of ['levels', 'quests', 'shop', 'awards', 'board', 'settings']) $('nav-' + k + '-t').textContent = T('nch_nav_' + k);
    const uc = unclaimed();
    $('nav-quests-n').textContent = uc; $('nav-quests-n').classList.toggle('hidden', !uc);
    $('sig-a').textContent = T('nch_sig_white'); $('sig-b').textContent = T('nch_sig_black');
    // the next opponent's photo
    $('pol-ph').textContent = o.emoji;
    $('polaroid').style.setProperty('--c', o.color);
    $('pol-ph').style.setProperty('--c', o.color);
    $('pol-name').textContent = T('nch_opp_' + o.id);
    $('pol-lvl').textContent = '★'.repeat(o.level) + '☆'.repeat(6 - o.level);
    $('pol-sub').textContent = T('nch_lvl_' + o.level) + ' · ' + T('nch_room_' + o.room);
    // the chess clock: gift and quests
    const g = giftInfo();
    $('c-gift-t').textContent = T('nch_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nch_gift_s', { d: g.streak, c: g.coins }) : T('nch_gift_claimed');
    const qd = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = T('nch_quests_t');
    $('c-quests-s').textContent = T('nch_quests_s', { done: qd, all: save.quests.list.length });
    $('credits').textContent = T('nch_credits');
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLadder(nextLadder()); };
  $('puzzle-btn').onclick = () => { sfx.init(); sfx.click(); startPuzzle(nextPuzzle()); };
  $('quick-btn').onclick = () => openPanel('quick');
  $('friend-btn').onclick = () => openPanel('friend');
  $('online-btn').onclick = () => openPanel('online');
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); startPuzzle(null, true); };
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
  function closePanel() {
    // closing the waiting room keeps the game open: "Back to it" in Two players brings it back
    if (panelState.kind === 'onwait' && G.mode !== 'online') netStop();
    $('panel').classList.add('hidden');
    if (G.state === 'menu') renderMenu();
  }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  const lvlName = (n) => T('nch_lvl_' + n);
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      const tab = panelState.tab || 'ladder';
      let h = `<h2>♜ ${T('nch_nav_levels')}</h2><div class="tabs">${['ladder', 'puzzles'].map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T(t === 'ladder' ? 'nch_ladder' : 'nch_puzzles')}</button>`).join('')}</div>`;
      if (tab === 'ladder') {
        if (!panelState.ch) panelState.ch = nextLadder().ch;
        const ch = panelState.ch, o = OPPONENTS[ch - 1];
        h += '<div class="chap">' + OPPONENTS.map((x, i) => `<button data-ch="${i + 1}" class="${i + 1 === ch ? 'on' : ''} ${oppOpen(i + 1) ? '' : 'locked'}">${x.emoji} ${T('nch_opp_' + x.id)}<br><small>${oppStars(i + 1)}/15 ⭐</small></button>`).join('') + '</div>';
        h += `<div class="opp"><div class="av" style="--c:${o.color}">${o.emoji}</div><div><b>${T('nch_opp_' + o.id)}</b> · <small style="display:inline">${lvlName(o.level)}</small><br><small>${T('nch_bio_' + o.id)}</small></div></div>`;
        if (!oppOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nch_opp_locked', { n: o.needStars, p: T('nch_opp_' + OPPONENTS[ch - 2].id) })}</p>`;
        const nx = nextLadder();
        h += '<div class="levels">' + LADDER.filter((L) => L.ch === ch).map((L) => {
          const s = save.stars[L.id] || 0, open = ladderOpen(L);
          return `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-lv="${L.id}"><span class="sub">${L.title ? '🏆' : ''} ${L.you === 'w' ? '♔' : '♚'}</span>${open ? L.n : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
        }).join('') + '</div>';
      } else {
        if (!panelState.ch) panelState.ch = nextPuzzle().ch;
        const ch = panelState.ch, c = PUZZLE_CHAPTERS[ch - 1];
        h += '<div class="chap">' + PUZZLE_CHAPTERS.map((x) => `<button data-ch="${x.id}" class="${x.id === ch ? 'on' : ''} ${pchOpen(x.id) ? '' : 'locked'}">${x.icon} ${T('nch_mate_in', { n: x.mate })}<br><small>${pchStars(x.id)}/${x.count * 3} ⭐</small></button>`).join('') + '</div>';
        if (!pchOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nch_ch_locked', { n: c.needStars })}</p>`;
        const nx = nextPuzzle();
        h += '<div class="levels">' + PUZZLES.filter((p) => p.ch === ch).map((p) => {
          const s = save.stars[p.id] || 0, open = puzzleOpen(p);
          return `<button class="lv ${p === nx ? 'next' : ''} ${open ? '' : 'locked'} ${s ? 'solved' : ''}" data-pz="${p.id}">${open ? p.n : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small></button>`;
        }).join('') + '</div>';
      }
      body.innerHTML = h;
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; panelState.ch = 0; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { panelState.ch = +b.dataset.ch; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => { const L = LADDER.find((x) => x.id === b.dataset.lv); if (!ladderOpen(L)) { sfx.bad(); return; } closePanel(); startLadder(L); }; });
      body.querySelectorAll('[data-pz]').forEach((b) => { b.onclick = () => { const p = PUZZLES.find((x) => x.id === b.dataset.pz); if (!puzzleOpen(p)) { sfx.bad(); return; } closePanel(); startPuzzle(p); }; });
    } else if (k === 'quick') {
      const q = save.quick;
      body.innerHTML = `<h2>♝ ${T('nch_quick')}</h2>
        <div class="set"><span>${T('nch_strength')}</span><div class="choice">${[1, 2, 3, 4, 5, 6].map((n) => `<button data-lvl="${n}" class="${q.level === n ? 'on' : ''}">${n} · ${lvlName(n)}</button>`).join('')}</div></div>
        <div class="set"><span>${T('nch_you_play')}</span><div class="choice">${[['w', '♔ ' + T('nch_white')], ['b', '♚ ' + T('nch_black')], ['r', '🎲 ' + T('nch_random')]].map(([c, l]) => `<button data-col="${c}" class="${q.color === c ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <p style="text-align:center;opacity:.75;font-size:13px">${T('nch_quick_note')}</p>
        <div style="text-align:center"><button class="btn" id="quick-go">${T('nch_start')}</button></div>`;
      body.querySelectorAll('[data-lvl]').forEach((b) => { b.onclick = () => { q.level = +b.dataset.lvl; saveGame(); sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-col]').forEach((b) => { b.onclick = () => { q.color = b.dataset.col; saveGame(); sfx.click(); renderPanel(); }; });
      $('quick-go').onclick = () => { closePanel(); startQuick(q.level, q.color); };
    } else if (k === 'friend') {
      const se = save.settings;
      body.innerHTML = `<h2>♟ ${T('nch_friend')}</h2><p style="text-align:center;opacity:.8">${T('nch_friend_note')}</p>
        <div class="set">${T('nch_auto_flip')}<button class="toggle ${se.flip ? 'on' : ''}" id="flip-t">${se.flip ? T('nch_on') : T('nch_off')}</button></div>
        <div style="text-align:center"><button class="btn" id="friend-go">${T('nch_start')}</button></div>`;
      $('flip-t').onclick = () => { se.flip = !se.flip; saveGame(); sfx.click(); renderPanel(); };
      $('friend-go').onclick = () => { closePanel(); startFriend(); };
    } else if (k === 'online') {
      const on = save.online, saved = netLoad();
      const nm = on.name || localStorage.getItem('nr_lb_name') || '';
      body.innerHTML = `<h2>🌐 ${T('nch_on_menu')}</h2><p style="text-align:center;opacity:.8;margin-top:0">${T('nch_on_note')}</p>
        ${saved ? `<div class="resume"><span style="font-size:24px">🌐</span><div class="grow">${T('nch_on_resume')}<small>${T('nch_on_code')}: ${esc(saved.code)}</small></div><button class="mini" id="on-resume">${T('nch_on_resume_btn')}</button></div>` : ''}
        <div class="two">
          <div class="card"><h3>♘ ${T('nch_on_create')}</h3>
            <label class="onlabel" for="on-name">${T('nch_on_name')}</label><input class="oninput" id="on-name" maxlength="16" autocomplete="nickname" value="${esc(nm)}" placeholder="${esc(T('nch_on_name_ph'))}">
            <span class="onlabel">${T('nch_you_play')}</span><div class="choice" style="justify-content:flex-start">${[['w', '♔ ' + T('nch_white')], ['b', '♚ ' + T('nch_black')], ['r', '🎲 ' + T('nch_random')]].map(([c, l]) => `<button data-ocol="${c}" class="${on.color === c ? 'on' : ''}">${l}</button>`).join('')}</div>
            <span class="onlabel">⏱ ${T('nch_on_clock')}</span><div class="choice" style="justify-content:flex-start">${NET_CLOCKS.map((c) => `<button data-oclk="${c}" class="${on.clock === c ? 'on' : ''}">${clockLabel(c)}</button>`).join('')}</div>
            <div style="text-align:center;margin-top:12px"><button class="btn cyan" id="on-create">${T('nch_on_create')}</button></div></div>
          <div class="card"><h3>🔑 ${T('nch_on_have_code')}</h3>
            <div class="onrow" style="margin:0;flex-wrap:nowrap"><input class="oninput code" id="on-code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(netJoinCode)}" style="flex:1;min-width:0"><button class="btn ghost" id="on-join">${T('nch_on_join')}</button></div>
            <div class="onerr" id="on-err"></div></div>
        </div>`;
      const keepName = () => { on.name = $('on-name').value.trim().slice(0, 16); saveGame(); };
      $('on-name').onchange = keepName;
      body.querySelectorAll('[data-ocol]').forEach((b) => { b.onclick = () => { keepName(); on.color = b.dataset.ocol; saveGame(); sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-oclk]').forEach((b) => { b.onclick = () => { keepName(); on.clock = b.dataset.oclk; saveGame(); sfx.click(); renderPanel(); }; });
      $('on-code').oninput = () => { netJoinCode = $('on-code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
      $('on-code').onkeydown = (e) => { if (e.key === 'Enter') $('on-join').click(); };
      if (saved) $('on-resume').onclick = () => { sfx.click(); netResume(saved); };
      $('on-create').onclick = async () => {
        keepName(); sfx.click();
        const b = $('on-create'); b.disabled = true;
        const [mins, inc] = on.clock.split('+').map(Number);
        try {
          const d = await api('/chess/new', { name: on.name || T('nch_on_name_ph'), color: on.color, clock: mins, inc });
          if (saved) netStore(null);
          net.room = { code: d.state.code, key: d.key };
          netStore(net.room);
          net.st = d.state; net.at = performance.now(); net.game = 0;
          openPanel('onwait');
          netPoll(1500);
        } catch (e) { b.disabled = false; netError(e); }
      };
      $('on-join').onclick = async () => {
        keepName(); sfx.click();
        const code = $('on-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 6) { netError({ error: 'code' }); return; }
        if (saved && saved.code === code) { netResume(saved); return; }
        const b = $('on-join'); b.disabled = true;
        try {
          const d = await api('/chess/join', { code, name: on.name || T('nch_on_name_ph') });
          net.room = { code, key: d.key };
          netStore(net.room);
          netJoinCode = '';
          startOnline(d.state);
        } catch (e) { b.disabled = false; netError(e); }
      };
    } else if (k === 'onwait') {
      const st = net.st, link = joinLink(st.code);
      body.innerHTML = `<h2>🌐 ${T('nch_on_title')}</h2><p style="text-align:center;opacity:.85;margin:0">${T('nch_on_send')}</p>
        <div class="oncode">${esc(st.code)}</div><div class="onlink">${esc(link)}</div>
        <div class="onrow"><button class="btn cyan" id="on-copy">📋 ${T('nch_on_copy')}</button>${navigator.share ? `<button class="btn" id="on-share">📤 ${T('nch_on_share')}</button>` : ''}</div>
        <p style="text-align:center;font-size:13px;opacity:.8">${T('nch_on_you_are', { c: T(st.side === 'w' ? 'nch_white' : 'nch_black') })} · ⏱ ${clockLabel(st.clock + '+' + st.inc)}</p>
        <p class="onwait">${T('nch_on_waiting')}</p>
        <div style="text-align:center"><button class="btn ghost" id="on-cancel">${T('nch_on_cancel')}</button></div>`;
      $('on-copy').onclick = () => {
        sfx.click();
        const done = () => toast('📋 ' + T('nch_on_copied'));
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, () => prompt(T('nch_on_copy'), link));
        else prompt(T('nch_on_copy'), link);
      };
      if (navigator.share) $('on-share').onclick = () => { sfx.click(); navigator.share({ title: 'Neon Chess', text: T('nch_on_share_text', { c: st.code }), url: link }).catch(() => {}); };
      $('on-cancel').onclick = () => {
        sfx.click();
        const room = net.room;
        netStop(); netStore(null);
        closePanel();
        if (room) api('/chess/act', { code: room.code, key: room.key, act: 'cancel' }).catch(() => {});
      };
    } else if (k === 'quests') {
      refreshQuests();
      const g = giftInfo();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nch_claimed') : T('nch_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nch_quests_title')}</h2>
        <div class="row"><span style="font-size:26px">🎁</span><div class="grow"><b>${T('nch_gift_t')}</b><small>${g.ready ? T('nch_gift_s', { d: g.streak, c: g.coins }) : T('nch_gift_claimed')}</small></div><button class="mini" id="gift-claim" ${g.ready ? '' : 'disabled'}>${T('nch_claim')}</button></div>
        <h3>${T('nch_daily_q')}</h3>${rows(save.quests.list, false)}<h3>${T('nch_weekly_q')}</h3>${rows(save.weekly.list, true)}`;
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
      const tab = panelState.tab || 'set';
      let h = `<h2>♕ ${T('nch_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">${['set', 'room'].map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('nch_tab_' + t)}</button>`).join('')}</div><div class="grid">`;
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nch_in_use') : owned ? T('nch_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'set') for (const s of SETS) h += item('set', s, T('nch_set_' + s.id), `<div class="sw"><span style="color:${s.swc[0]};text-shadow:0 0 6px rgba(0,0,0,.6)">${s.sw[0]}</span><span style="color:${s.swc[1]};text-shadow:0 0 4px rgba(255,255,255,.5)">${s.sw[1]}</span></div>`);
      else for (const r of ROOMS) h += item('room', r, T('nch_room_' + r.id), `<div class="sw" style="font-size:26px">${['🛋️', '☕', '🌿', '📚', '🔥', '💃', '🌈'][ROOMS.indexOf(r)]}</div>`);
      body.innerHTML = h + '</div>' + (tab === 'room' ? `<p style="text-align:center;font-size:12px;opacity:.7">${T('nch_room_note')}</p>` : '');
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = async () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'set' ? SETS : ROOMS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nch_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            bump('bought');
            toast(T('nch_bought'));
            checkAchievements();
          }
          save[type] = id;
          saveGame(); sfx.coin();
          if (type === 'set') await applySet(id); else setRoom(id);
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>♔ ${T('nch_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('nch_on'), b = T('nch_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nch_settings_title')}</h2>${row('sound', T('nch_sound'), se.sound)}${row('music', T('nch_music'), se.music)}
        ${row('legal', T('nch_show_legal'), se.legal)}${row('moves', T('nch_show_moves'), se.moves)}${row('flip', T('nch_auto_flip'), se.flip)}
        ${row('quality', T('nch_quality'), se.quality === 'high', T('nch_high'), T('nch_low'))}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('nch_credits_long')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a;color:#fff" id="reset-btn">${T('nch_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const kk = b.dataset.set;
          if (kk === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high'; else se[kk] = !se[kk];
          if (kk === 'sound') sfx.setSound(se.sound);
          if (kk === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (kk === 'quality') applyQuality();
          if (kk === 'moves' && G.state === 'play') $('moves').classList.toggle('hidden', !se.moves || G.mode === 'puzzle' || G.mode === 'daily');
          refreshMarks();
          saveGame(); sfx.click(); renderPanel();
        };
      });
      $('reset-btn').onclick = async () => {
        if (!confirm(T('nch_reset_confirm'))) return;
        save = freshSave(); saveGame();
        await applySet(save.set);
        closePanel(); showMenu();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    key.castShadow = !low;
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
    if (e.code === 'Escape') {
      if (!$('promo').classList.contains('hidden')) return;
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (G.state === 'play' && G.sel >= 0) select(-1);
      return;
    }
    if (G.state !== 'play') return;
    if (e.code === 'KeyH') $('t-hint').click();
    else if (e.code === 'KeyU' || (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey))) $('t-undo').click();
    else if (e.code === 'KeyF') $('t-flip').click();
  });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    updateTweens(dt);
    updateParticles(dt);
    if (G.state === 'play' && (G.mode === 'puzzle' || G.mode === 'daily')) {
      G.time += dt;
      const txt = G.mode === 'daily' ? fmtTime(dailyScore()) : fmtTime(G.time);
      if ($('clock').textContent !== txt) $('clock').textContent = txt;
    }
    if (G.mode === 'online' && G.state === 'play' && net.st && net.st.clock) renderClocks();
    if (G.state === 'menu') cam.tyaw += dt * 0.05;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  await applySet(save.set);
  applyQuality();
  refreshQuests();
  showMenu();
  cam.yaw = cam.tyaw; cam.pitch = cam.tpitch; cam.dist = fitDist() * 1.25;
  $('loading').classList.add('hidden');
  frame();

  // a link from a friend: ?join=CODE opens Play online with the code filled in (or brings back your own game)
  {
    const jc = (new URLSearchParams(location.search).get('join') || '').toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(jc)) {
      const saved = netLoad();
      if (saved && saved.code === jc) netResume(saved);
      else { netJoinCode = jc; openPanel('online'); }
    }
  }

  if (DEBUG) {
    window.NCH_DEBUG = {
      G, save, C, net, netApply, startLadder, startQuick, startFriend, startPuzzle, showMenu, openPanel, saveGame, endGame, applySet, setRoom, camera, cam, pieces, renderer, scene,
      set anim(v) { ANIM = v; }, get tweens() { return tweens; }, ask,
      screenOf(s) { const v = new THREE.Vector3(sqX(s), TABLE_TOP + SET.top + SET.lift, sqZ(s)).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      // plays a move given in UCI through the same path as a tap
      async play(u) { const m = G.pos.parseUci(u); if (!m) return 'illegal'; G.sel = C.mFrom(m); G.legalFrom = G.pos.legal().filter((x) => C.mFrom(x) === G.sel); await humanMove(m); return G.pos.fen(); },
    };
  }
})();
