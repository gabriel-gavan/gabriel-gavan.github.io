// Neon Bowling: ten-pin bowling in a neon bowling hall, with real physics (cannon-es) for the ball and the pins.
// A Tour of 6 alleys x 10 challenges (games, strikes, spares, pins), Classic 10-frame games and the Daily Spares.
// 3D models: "Bowling Club" by tiunov.se, "Bowling Pin" by Piterus13, "Bowling Ball" by MSerdar Tekin (Sketchfab, CC BY 4.0),
// fitted by scripts/nbw_club_blender.py and nbw_models_blender.py; Poly Haven HDRI (CC0); packed by scripts/pack_models.py.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  // the page language, so long words (German alley names) can break with a hyphen
  try { document.documentElement.lang = localStorage.getItem('site-lang') || 'en'; } catch (e) { /* storage is optional */ }
  let THREE, CANNON, mergeVertices, GLTFLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment;
  try {
    const mods = await Promise.all([
      import('three'),
      import('cannon-es'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/RGBELoader.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/environments/RoomEnvironment.js'),
      import('three/addons/utils/BufferGeometryUtils.js'),
    ]);
    THREE = mods[0];
    CANNON = mods[1];
    ({ GLTFLoader } = mods[2]);
    ({ RGBELoader } = mods[3]);
    ({ EffectComposer } = mods[4]);
    ({ RenderPass } = mods[5]);
    ({ UnrealBloomPass } = mods[6]);
    ({ OutputPass } = mods[7]);
    ({ RoomEnvironment } = mods[8]);
    ({ mergeVertices } = mods[9]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NBW_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nbw_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, starsFor, DAILY, seeded, hash } = window.NBW_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);

  // the lane, in metres: the foul line is at z = 0 and the ball rolls towards -z.
  // The sizes match the "Bowling Club" model (scripts/nbw_club_blender.py): the lane, its half-pipe gutters, the cappings
  // between the lanes, and the pinsetter opening with its side walls, deck and pit.
  const LANE_W = 1.11, HALF = LANE_W / 2, GUT_W = 0.31, WALL_X = HALF + GUT_W, GUT_D = 0.14, CAP_H = 0.09;
  const HEAD_Z = -16; // the head pin
  const ROW_DZ = 0.2638, PIN_DX = 0.1524;
  const MASK_Z = -16.12, KICK_X = 0.567, OPEN_H = 0.55; // the pinsetter opening: its front, side walls and height
  const DECK_END = -16.92, PIT_END = -17.34, PIT_Y = -0.26;
  const BALL_R = 0.108, PIN_H = 0.381, PIN_COM = 0.13;
  const PIN_SPOTS = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]].map(([c, r]) => ({ x: c * PIN_DX, z: HEAD_Z - r * ROW_DZ }));

  // the shop: balls, pin stripes and lane woods
  const BALLS = [
    { id: 'pink', col: '#ff3a7a', col2: '#ffd0e0', price: 0 }, { id: 'cyan', col: '#1ab8ff', col2: '#c8f4ff', price: 300 },
    { id: 'lime', col: '#6aff2a', col2: '#1a5a10', price: 500 }, { id: 'ember', col: '#ff6a1a', col2: '#ffe05a', price: 800 },
    { id: 'galaxy', col: '#4a1a9a', col2: '#ff7ae8', price: 1200, glow: 0.35 }, { id: 'gold', col: '#ffc21a', col2: '#fff4c0', price: 1800, metal: 0.6 },
    { id: 'onyx', col: '#16161e', col2: '#5ad8ff', price: 2500, glow: 0.25 },
  ];
  const PINS = [
    { id: 'classic', col: '#e01a1a', price: 0 }, { id: 'neon', col: '#ff3aa8', price: 250, glow: 0.8 }, { id: 'ice', col: '#3ad8ff', price: 400, glow: 0.8 },
    { id: 'gold', col: '#ffc21a', price: 700, glow: 0.4 }, { id: 'lime', col: '#7aff3a', price: 1000, glow: 0.8 }, { id: 'royal', col: '#7a4aff', price: 1400, glow: 0.6 },
  ];
  const LANES = [
    { id: 'maple', col: '#ffe8c8', price: 0 }, { id: 'cherry', col: '#e8a088', price: 300 }, { id: 'ice', col: '#c8e8ff', price: 500 },
    { id: 'sunset', col: '#ffb878', price: 800 }, { id: 'galaxy', col: '#9a8ac8', price: 1200 }, { id: 'mint', col: '#b8f0d0', price: 1600 },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonBowlingSave';
  const STAT_KEYS = ['games', 'wins', 'balls', 'pins', 'strikes', 'spares', 'gutters', 'levels', 'starsEarned', 'daily', 'bought', 'perfect', 'clean',
    'splits', 'bestRow', 'classic', 'fastest'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, ball: 'pink', pin: 'classic', lane: 'maple',
      owned: { ball: ['pink'], pin: ['classic'], lane: ['maple'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', guide: true },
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

  // ---------- XP, levels, quests, gift, achievements ----------
  function levelInfo() {
    let L = 1, xp = save.xp;
    while (xp >= 300 + 150 * L) { xp -= 300 + 150 * L; L++; }
    return { level: L, xp, need: 300 + 150 * L };
  }
  // quests: most count a stat; 'score' is met by one game that scores enough
  const QUEST_POOL = [
    { id: 'strikes', stat: 'strikes', n: [2, 4, 6], key: 'nbw_q_strikes' },
    { id: 'spares', stat: 'spares', n: [2, 4, 6], key: 'nbw_q_spares' },
    { id: 'pins', stat: 'pins', n: [60, 120, 200], key: 'nbw_q_pins' },
    { id: 'games', stat: 'games', n: [2, 3, 5], key: 'nbw_q_games' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'nbw_q_stars' },
    { id: 'score', stat: 'score', n: [90, 120, 150], key: 'nbw_q_score', once: true },
    { id: 'wins', stat: 'wins', n: [1, 2, 3], key: 'nbw_q_wins' },
    { id: 'row', stat: 'row', n: [2, 2, 3], key: 'nbw_q_row', once: true },
  ];
  const QUEST_COINS = [60, 100, 160], WEEK_COINS = [300, 400, 500];
  function pickQuests(seedStr, mult) {
    const rng = seeded(hash(seedStr)), pool = QUEST_POOL.slice(), list = [];
    for (let i = 0; i < 3; i++) {
      const q = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      list.push({ id: q.id, tier: i, n: q.once ? q.n[i] + (mult > 1 ? (q.id === 'score' ? 40 : 1) : 0) : q.n[i] * mult, p: 0, claimed: false });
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
  // record progress for every quest that counts this stat ('once' quests get one value to beat)
  function bump(stat, amount) {
    const done = [];
    for (const [list, week] of [[save.quests.list, false], [save.weekly.list, true]]) {
      for (const q of list) {
        const d = qdef(q);
        if (!d || d.stat !== stat || q.p >= questGoal(q)) continue;
        if (d.once) { if (amount >= q.n) q.p = 1; } else q.p += amount;
        if (q.p >= questGoal(q)) { q.p = questGoal(q); done.push({ q, week }); }
      }
    }
    for (const e of done) toast('✅ ' + T('nbw_quest_done', { t: questText(e.q) }));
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
    ['strike', (s) => s.strikes >= 1, 30], ['spare', (s) => s.spares >= 1, 30], ['turkey', (s) => s.bestRow >= 3, 150], ['four', (s) => s.bestRow >= 4, 250],
    ['six', (s) => s.bestRow >= 6, 500], ['g150', (s) => s.best >= 150, 150], ['g200', (s) => s.best >= 200, 400], ['g250', (s) => s.best >= 250, 800],
    ['perfect', (s) => s.perfect >= 1, 3000], ['clean', (s) => s.clean >= 1, 300], ['split', (s) => s.splits >= 1, 200],
    ['strikes100', (s) => s.strikes >= 100, 400], ['spares100', (s) => s.spares >= 100, 400], ['pins1000', (s) => s.pins >= 1000, 200],
    ['pins10000', (s) => s.pins >= 10000, 800],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars90', () => totalStars() >= 90, 300], ['stars180', () => totalStars() >= LEVELS.length * 3, 1500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nbw_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nbw_ach_chapter_d') : T('nbw_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    const st = Object.assign({ best: save.best }, save.stats);
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](st)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nbw_ach_done', { t: achName(a), c: a[2] }));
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
  scene.background = new THREE.Color('#080614');
  scene.fog = new THREE.Fog('#080614', 26, 60);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 200);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.45, 1.02);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#c8d0ff', '#2a1a30', 0.55);
  scene.add(hemi);
  // a bright spot over the pins, a softer one along the lane, and the neon of the hall
  const pinSpot = new THREE.SpotLight('#fff4e8', 26, 9, 0.55, 0.5, 1.4);
  pinSpot.position.set(0, 2.35, HEAD_Z + 1.3);
  pinSpot.target.position.set(0, 0, HEAD_Z - 0.4);
  pinSpot.castShadow = true;
  pinSpot.shadow.mapSize.set(1024, 1024);
  pinSpot.shadow.bias = -0.0004;
  pinSpot.shadow.camera.near = 0.5;
  pinSpot.shadow.camera.far = 8;
  scene.add(pinSpot, pinSpot.target);
  const laneLight = new THREE.DirectionalLight('#fff0e0', 0.9);
  laneLight.position.set(1.5, 6, 4);
  laneLight.target.position.set(0, 0, -6);
  scene.add(laneLight, laneLight.target);
  const neonA = new THREE.PointLight('#ff3a9a', 6, 14, 1.6);
  const neonB = new THREE.PointLight('#3ad8ff', 6, 14, 1.6);
  neonA.position.set(-2.6, 2.2, -6);
  neonB.position.set(2.6, 2.2, -11);
  scene.add(neonA, neonB);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  new RGBELoader().load('hall/neon_photostudio_1k.hdr', (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
  }, undefined, () => { /* the room environment stays */ });

  // ---------- 3D models ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NBW_KIT) return resolve(window.NBW_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NBW_KIT ? resolve(window.NBW_KIT) : reject(new Error('kit-data')));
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
    const hall = await loadGlb('hall');
    for (const c of hall.scene.children) kit[c.name.replace(/_\d+$/, '')] = c;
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

  // ---------- textures made in code: the lane markings and the sign over our lane ----------
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  // the lane markings: the foul line, the dots and the seven aiming arrows (all on one long, thin texture)
  const MARK_LEN = 7; // metres from the foul line
  const markTex = canvasTex(128, 1024, (g, w, h) => {
    const px = (m) => h - (m / MARK_LEN) * h; // metres from the foul line to y
    const bx = (b) => w / 2 + (b / 19.5) * (w / 2); // board (-19.5 .. 19.5) to x
    g.fillStyle = '#ff2a6a';
    g.fillRect(0, h - 6, w, 6);
    g.fillStyle = 'rgba(30, 10, 40, .85)';
    for (const b of [-15, -10, -5, -2.5, 2.5, 5, 10, 15]) { g.beginPath(); g.arc(bx(b), px(2.1), 2.6, 0, 7); g.fill(); }
    for (const b of [-15, -10, -5, 0, 5, 10, 15]) {
      const z = 4.6 + Math.abs(b) / 5 * 0.3;
      g.beginPath(); g.moveTo(bx(b), px(z + 0.45)); g.lineTo(bx(b) - 4, px(z)); g.lineTo(bx(b) + 4, px(z)); g.closePath(); g.fill();
    }
  });
  const markMat = new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  // the sign over the pins
  function signTex(col) {
    return canvasTex(1024, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#120a24'); gr.addColorStop(1, '#05030c');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = col; g.lineWidth = 6; g.shadowColor = col; g.shadowBlur = 24;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.font = '900 96px "Segoe UI", system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.shadowColor = col; g.shadowBlur = 30;
      g.fillText('NEON  BOWLING', w / 2, h / 2 + 4);
      g.shadowBlur = 0;
      for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#5ad8ff' : '#ff5a8a'; g.fillRect(40 + i * 36.5, h - 40, 18, 6); }
    });
  }

  // ---------- the hall: "Bowling Club" by tiunov.se, fitted to the game by scripts/nbw_club_blender.py ----------
  // the foul line of our lane is at the origin; the other lanes have their pinsetters shut
  const world3 = new THREE.Group();
  scene.add(world3);
  const club = kit.club;
  const clubGlow = []; // its neon (the gutter edges, the lines on the masking, the wall logos): each alley's colour
  const clubMats = new Set(); // everything else: dimmed for the dark alleys
  let clubWood = null, clubLights = null;
  club.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = true;
    const m = o.material;
    if (m.name === 'podsvetka' && !clubGlow.includes(m)) clubGlow.push(m);
    if (m.name === 'Material_25') clubWood = m;
    if (m.name === 'Material_438') clubLights = m; // the ceiling lights
    else if (m.name !== 'podsvetka') clubMats.add(m);
  });
  world3.add(club);
  // our lane: the club's wood again, on its own material so the shop can tint it, glossy like a fresh lane
  const laneMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.16, metalness: 0, envMapIntensity: 1.0 });
  if (clubWood && clubWood.map) {
    const t = clubWood.map.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI / 2; // the boards run along the lane
    t.repeat.set(9, 0.5);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.needsUpdate = true;
    laneMat.map = t;
  }
  const laneTop = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W - 0.03, -MASK_Z), laneMat);
  laneTop.rotation.x = -Math.PI / 2;
  laneTop.position.set(0, 0.0015, MASK_Z / 2);
  laneTop.receiveShadow = true;
  world3.add(laneTop);
  const markings = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, MARK_LEN), markMat);
  markings.rotation.x = -Math.PI / 2;
  markings.position.set(0, 0.003, -MARK_LEN / 2);
  world3.add(markings);
  // our sign on the screen over our lane
  const signMat = new THREE.MeshBasicMaterial({ map: signTex('#ff5a8a') });
  signMat.color.setScalar(1.6); // bright enough to bloom
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.27), signMat);
  sign.position.set(0, 1.62, -15.385);
  world3.add(sign);
  const trimMats = [];

  // ---------- the pins and the ball: from the models ----------
  // "Bowling Pin" by Piterus13, made 0.381 m tall by scripts/nbw_models_blender.py; its stripe has its own material so the shop can colour it
  const pinSrc = kit.pin;
  const pinWhite = new THREE.MeshStandardMaterial({ color: '#d6d2ca', roughness: 0.36, metalness: 0, envMapIntensity: 0.45 });
  const pinStripe = new THREE.MeshStandardMaterial({ color: '#e01a1a', roughness: 0.25, emissive: '#000000' });
  // the pin's parts, baked once, with the pin's centre of mass at the origin
  const pinParts = (() => {
    const parts = bakeGeometry(pinSrc);
    const box = new THREE.Box3();
    for (const { g } of parts) { g.computeBoundingBox(); box.union(g.boundingBox); }
    const sc = PIN_H / (box.max.y - box.min.y);
    return parts.map(({ g, m }) => {
      g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
      g.scale(sc, sc, sc);
      g.translate(0, -PIN_COM, 0);
      const red = m.name === 'pin_stripe' || (m.color && m.color.r > 0.9 && m.color.g < 0.2);
      return { g, mat: red ? pinStripe : pinWhite };
    });
  })();
  function pinMesh() {
    const wrap = new THREE.Group();
    for (const { g, mat } of pinParts) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      wrap.add(mesh);
    }
    return wrap;
  }
  // the ball: "Bowling Ball" by MSerdar Tekin, 0.216 m across, with its finger holes; the shop colours it with a swirl
  const ballSrc = kit.ball;
  const ballMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, emissive: '#000000' });
  const holeMat = new THREE.MeshStandardMaterial({ color: '#07050a', roughness: 0.9 });
  const ball = new THREE.Group();
  {
    const inner = modelCopy(ballSrc, BALL_R * 2, { across: true });
    inner.traverse((o) => { if (o.isMesh) { o.material = o.material.name === 'ball_hole' ? holeMat : ballMat; o.castShadow = true; } });
    inner.position.y = -BALL_R; // the model's centre on the ball's centre
    // the finger holes face up and back while the ball waits on the approach: turned about the centre, so it rolls true
    const pivot = new THREE.Group();
    pivot.rotation.x = -0.5;
    pivot.add(inner);
    ball.add(pivot);
  }
  scene.add(ball);
  // a resin swirl in the ball's two colours, drawn in code
  function ballTex(c1, c2) {
    const a = new THREE.Color(c1), b = new THREE.Color(c2);
    return canvasTex(512, 256, (g, w, h) => {
      const img = g.createImageData(w, h), d = img.data;
      for (let y = 0; y < h; y++) {
        const v = y / h * Math.PI;
        for (let x = 0; x < w; x++) {
          const u = x / w * Math.PI * 2;
          const n = Math.sin(3 * u + 2.2 * Math.sin(2 * u + 3 * v) + 4 * v) + 0.6 * Math.sin(5 * u - 2 * v + 1.7 * Math.sin(u + 5 * v));
          const t = Math.min(1, Math.max(0, (n - 0.55) / 0.7)) * 0.9;
          const i = (y * w + x) * 4;
          d[i] = 255 * (a.r + (b.r - a.r) * t) ** (1 / 2.2);
          d[i + 1] = 255 * (a.g + (b.g - a.g) * t) ** (1 / 2.2);
          d[i + 2] = 255 * (a.b + (b.b - a.b) * t) ** (1 / 2.2);
          d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    });
  }

  // ---------- physics ----------
  // tuned so that pocket hits carry: lively pins that slide and bounce off each other and the side walls
  const PHYS = Object.assign({ pinLane: 0.16, ballPin: 0.7, pinPin: 0.75, pinDamp: 0.01, com: PIN_COM }, DEBUG && window.NBW_PHYS ? window.NBW_PHYS : {});
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.allowSleep = true;
  world.solver.iterations = 14;
  world.broadphase = new CANNON.SAPBroadphase(world);
  const mLane = new CANNON.Material('lane'), mBall = new CANNON.Material('ball'), mPin = new CANNON.Material('pin'), mWall = new CANNON.Material('wall');
  world.addContactMaterial(new CANNON.ContactMaterial(mBall, mLane, { friction: 0.05, restitution: 0.05 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mPin, mLane, { friction: PHYS.pinLane, restitution: 0.2 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mBall, mPin, { friction: 0.1, restitution: PHYS.ballPin }));
  world.addContactMaterial(new CANNON.ContactMaterial(mPin, mPin, { friction: 0.12, restitution: PHYS.pinPin }));
  world.addContactMaterial(new CANNON.ContactMaterial(mPin, mWall, { friction: 0.05, restitution: 0.8 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mBall, mWall, { friction: 0.05, restitution: 0.3 }));
  function staticBox(hx, hy, hz, x, y, z, mat) {
    const b = new CANNON.Body({ mass: 0, material: mat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    b.position.set(x, y, z);
    world.addBody(b);
    return b;
  }
  // the lane top at y = 0 (with the approach in front), the gutters GUT_D lower, the cappings beside them;
  // past the front of the pinsetter: its side walls, its roof and the wall above it, the pit and the back wall
  staticBox(HALF, 0.1, (4 - DECK_END) / 2, 0, -0.1, (4 + DECK_END) / 2, mLane);
  for (const s of [-1, 1]) {
    staticBox(GUT_W / 2, 0.1, (4 - PIT_END) / 2, s * (HALF + GUT_W / 2), -GUT_D - 0.1, (4 + PIT_END) / 2, mLane);
    staticBox(0.12, 0.4, (4 - PIT_END) / 2, s * (WALL_X + 0.12), CAP_H + 0.03 - 0.4, (4 + PIT_END) / 2, mWall);
    staticBox(0.05, 0.45, (MASK_Z - PIT_END) / 2, s * (KICK_X + 0.05), 0.35, (MASK_Z + PIT_END) / 2, mWall);
  }
  staticBox(KICK_X + 0.1, 0.05, (MASK_Z - PIT_END) / 2, 0, OPEN_H + 0.05, (MASK_Z + PIT_END) / 2, mWall);
  staticBox(WALL_X + 0.3, 0.6, 0.05, 0, OPEN_H + 0.6, MASK_Z - 0.05, mWall);
  staticBox(WALL_X + 0.3, 0.1, (DECK_END - PIT_END) / 2 + 0.5, 0, PIT_Y - 0.1, (DECK_END + PIT_END) / 2 - 0.25, mLane);
  staticBox(WALL_X + 0.3, 1, 0.1, 0, 0.3, PIT_END - 0.1, mWall);
  // bumpers (Rookie Lanes) and the sliding blockers (Blocker Bay)
  const bumperBodies = [-1, 1].map((s) => {
    const b = new CANNON.Body({ mass: 0, material: mWall });
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.04, 0.09, (-HEAD_Z - 0.6) / 2)));
    b.position.set(s * (HALF + 0.04), 0.04, (HEAD_Z + 0.6) / 2 - 0.3);
    return b;
  });
  const bumperMat = new THREE.MeshStandardMaterial({ color: '#ff5a8a', emissive: '#ff5a8a', emissiveIntensity: 0.9, roughness: 0.4, transparent: true, opacity: 0.85 });
  const bumpers = bumperBodies.map((b) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, -HEAD_Z - 0.6, 10), bumperMat);
    m.rotation.x = Math.PI / 2;
    m.position.set(b.position.x, 0.06, b.position.z);
    m.visible = false;
    scene.add(m);
    return m;
  });
  const blockerMat = new THREE.MeshStandardMaterial({ color: '#c8ff5a', emissive: '#c8ff5a', emissiveIntensity: 1.1, roughness: 0.3 });
  const blockers = [-8, -11.5].map((z, i) => {
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: mWall });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.17, 0.07, 0.05)));
    body.position.set(0, 0.07, z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.1), blockerMat);
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    return { body, mesh, z, phase: i * Math.PI * 0.7, speed: 1.1 + i * 0.35, on: false };
  });
  function setLaneFeatures(C) {
    for (const b of bumperBodies) { if (world.bodies.includes(b)) world.removeBody(b); if (C.bumpers) world.addBody(b); }
    for (const m of bumpers) m.visible = !!C.bumpers;
    blockers.forEach((bk, i) => {
      const on = !!C.blockers && (i === 0 || (S.level && S.level.n >= 5));
      if (world.bodies.includes(bk.body)) world.removeBody(bk.body);
      if (on) world.addBody(bk.body);
      bk.on = on;
      bk.mesh.visible = on;
    });
  }

  // the pins: a body each, made of three cylinders (belly, shoulder, neck), the centre of mass low like a real pin
  const pins = PIN_SPOTS.map((spot, i) => {
    const body = new CANNON.Body({ mass: 1.55, material: mPin, allowSleep: true, sleepSpeedLimit: 0.06, sleepTimeLimit: 0.4, linearDamping: PHYS.pinDamp, angularDamping: PHYS.pinDamp });
    const add = (rt, rb, h, y) => body.addShape(new CANNON.Cylinder(rt, rb, h, 10), new CANNON.Vec3(0, y - PIN_COM, 0));
    add(0.06, 0.036, 0.15, 0.075);
    add(0.032, 0.06, 0.12, 0.21);
    add(0.03, 0.03, 0.1, 0.32);
    const mesh = pinMesh();
    scene.add(mesh);
    return { n: i + 1, spot, body, mesh, standing: true, inPlay: true, home: new THREE.Vector3(spot.x, 0, spot.z) };
  });
  // the ball body
  const ballBody = new CANNON.Body({ mass: 6.5, material: mBall, linearDamping: 0.035, angularDamping: 0.02, allowSleep: false });
  ballBody.addShape(new CANNON.Sphere(BALL_R));
  ballBody.position.set(0, BALL_R, 0.5);
  world.addBody(ballBody);

  function placePin(p, x, z) {
    p.body.position.set(x, PIN_COM + 0.002, z);
    p.body.quaternion.set(0, 0, 0, 1);
    p.body.velocity.setZero();
    p.body.angularVelocity.setZero();
    p.home.set(x, 0, z);
    if (!world.bodies.includes(p.body)) world.addBody(p.body);
    p.body.sleep();
    p.inPlay = true;
    p.standing = true;
    p.mesh.visible = true;
    p.mesh.scale.setScalar(1);
    syncPin(p);
  }
  function takePin(p) {
    if (world.bodies.includes(p.body)) world.removeBody(p.body);
    p.inPlay = false;
    p.standing = false;
    p.mesh.visible = false;
  }
  function syncPin(p) {
    p.mesh.position.copy(p.body.position);
    p.mesh.quaternion.copy(p.body.quaternion);
  }
  const _up = new CANNON.Vec3();
  // a pin is down when it tips past ~30 degrees, falls off the deck or into the pit
  function pinDown(p) {
    if (!p.inPlay) return true;
    p.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), _up);
    const b = p.body.position;
    return _up.y < 0.86 || b.y < PIN_COM - 0.06 || Math.abs(b.x) > HALF + 0.02 || b.z < DECK_END;
  }
  function rack(standingNums) {
    for (const p of pins) {
      if (standingNums.includes(p.n)) placePin(p, p.spot.x, p.spot.z);
      else takePin(p);
    }
  }

  // ---------- particles ----------
  const sparkTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const MAXP = 1400;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.06, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 1.5, up = [1, 3]) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y + 0.05, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(up[0], up[1]), vz: Math.sin(a) * speed * u, life: rand(0.5, 1.0), t: 0,
        r: Math.min(1, c.r * 1.6), g: Math.min(1, c.g * 1.6), b: Math.min(1, c.b * 1.6) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.01) { p.y = 0.01; p.vy *= -0.35; }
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
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0, roll = null;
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
      musicBus.gain.value = save.settings.music ? 0.22 : 0;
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
    function noise(vol = 0.12, dur = 0.07, freq = 2400, q = 0.8, delay = 0, type = 'bandpass') {
      if (!ctx) return;
      const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start(ctx.currentTime + delay);
    }
    // the rolling rumble: looped noise through a low-pass filter, louder and brighter with speed
    function rollStart() {
      if (!ctx || roll) return;
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = last * 6; }
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0;
      src.connect(f).connect(g).connect(master);
      src.start();
      roll = { src, f, g };
    }
    function rollSet(speed) { if (roll) { roll.g.gain.setTargetAtTime(Math.min(0.5, speed * 0.05), ctx.currentTime, 0.05); roll.f.frequency.setTargetAtTime(160 + speed * 40, ctx.currentTime, 0.05); } }
    function rollStop() { if (!roll) return; const r = roll; roll = null; r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.08); setTimeout(() => { try { r.src.stop(); } catch (e) { /* stopped */ } }, 400); }
    // a funky groove in E minor: bass, a clap on two and four, a few keys
    const bass = [40, 0, 40, 43, 0, 45, 0, 47, 40, 0, 40, 50, 0, 47, 45, 43];
    const keys = [[64, 67, 71], [62, 66, 69], [60, 64, 67], [62, 66, 69]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const s = step % 16, bar = Math.floor(step / 16) % 4;
        const t = nextT - ctx.currentTime;
        if (bass[s]) tone(mtof(bass[s]), 0.16, 'sawtooth', 0.05, t, mtof(bass[s]) * 0.98, musicBus);
        if (s === 4 || s === 12) { const len = 0.08; tone(180, len, 'triangle', 0.03, t, 90, musicBus); }
        if (s % 2 === 0) tone(8000, 0.02, 'square', 0.004, t, null, musicBus);
        if (s === 2 || s === 10) for (const m of keys[bar]) tone(mtof(m), 0.12, 'square', 0.01, t, null, musicBus);
        step++;
        nextT += 0.13;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init, rollStart, rollSet, rollStop,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.22 : 0; if (on) startMusic(); else stopMusic(); },
      release() { noise(0.25, 0.12, 300, 0.7, 0, 'lowpass'); tone(90, 0.12, 'sine', 0.2, 0, 60); },
      // pins hitting: a hollow wooden knock, higher and brighter for pin on pin
      pinHit(v, pinPin) {
        const vol = Math.min(0.35, 0.04 + v * 0.05);
        noise(vol, 0.09, pinPin ? 2200 : 1400, 2.5);
        tone(pinPin ? rand(520, 760) : rand(300, 420), 0.08, 'triangle', vol * 0.6, 0, null);
      },
      crash(n) { for (let i = 0; i < Math.min(8, n); i++) noise(0.2, 0.15, rand(900, 2600), 1.5, i * 0.03); },
      gutter() { noise(0.12, 0.3, 200, 0.7, 0, 'lowpass'); },
      thud() { tone(70, 0.2, 'sine', 0.25, 0, 45); noise(0.18, 0.2, 180, 0.7, 0, 'lowpass'); },
      sweep() { noise(0.08, 0.5, 600, 0.6); tone(140, 0.3, 'square', 0.02, 0, 120); },
      strike() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(64 + s), 0.3, 'square', 0.06, i * 0.06)); noise(0.1, 0.5, 6000, 0.5, 0.35, 'highpass'); },
      spare() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(67 + s), 0.25, 'triangle', 0.12, i * 0.07)); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 2, 4, 7, 9, 12, 16, 19].forEach((s, i) => tone(mtof(64 + s), 0.3, 'triangle', 0.15, i * 0.08)); },
      lose() { [7, 3, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.4, 'triangle', 0.12, i * 0.15)); },
      tick() { tone(900, 0.03, 'square', 0.03); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();
  // collision sounds: listen to the pins' collide events
  let lastHit = 0;
  for (const p of pins) {
    p.body.addEventListener('collide', (e) => {
      const now = performance.now();
      if (now - lastHit < 25 || S.phase !== 'roll') return;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 0.4) return;
      lastHit = now;
      sfx.pinHit(v, e.body !== ballBody);
    });
  }

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | classic | daily
    phase: 'aim', // aim | roll | settle | sweep
    level: null, chapter: CHAPTERS[0],
    aimX: 0, aimAng: 0, spin: 0, power: 0, charging: false,
    frames: [], frame: 0, ball: 0, // classic and game challenges: rolls per frame
    turn: 0, turns: 0, leaves: null, count: 0, strikes: 0, spares: 0, pinsDown: 0, row: 0, bestRow: 0, standing: [],
    rollT: 0, settleT: 0, reachedPins: false, gutterd: false, speed: 0, splitLeave: false, over: false,
  };

  // ---------- ten-pin scoring ----------
  // frames: an array of 10 arrays of pins knocked by each ball; returns the running total after each frame (null while unknown)
  function scoreFrames(frames) {
    const rolls = [], starts = [];
    frames.forEach((f, i) => { starts[i] = rolls.length; rolls.push(...f); });
    const out = [];
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const f = frames[i] || [], r = starts[i];
      if (!f.length) { out.push(null); continue; }
      let v = null;
      if (i === 9) { if (f.length === 3 || (f.length === 2 && f[0] + f[1] < 10)) v = f.reduce((a, b) => a + b, 0); }
      else if (f[0] === 10) { if (rolls.length > r + 2) v = 10 + rolls[r + 1] + rolls[r + 2]; }
      else if (f.length === 2) { if (f[0] + f[1] === 10) { if (rolls.length > r + 2) v = 10 + rolls[r + 2]; } else v = f[0] + f[1]; }
      if (v == null) { out.push(null); for (let j = i + 1; j < 10; j++) out.push(null); return out; }
      total += v;
      out.push(total);
    }
    return out;
  }
  const gameTotal = () => { const s = scoreFrames(S.frames); let t = 0; for (const v of s) if (v != null) t = v; return t; };
  // the best score still possible from here: for the HUD and quitting early
  function marks(f, i) {
    const m = [];
    for (let k = 0; k < f.length; k++) {
      const v = f[k];
      if (i === 9) {
        const prev = k > 0 ? f[k - 1] : null;
        const fresh = k === 0 || prev === 10 || (k === 2 && f[0] + f[1] === 10 && f[0] !== 10) || (k === 2 && f[0] === 10 && f[1] === 10);
        if (v === 10 && fresh) m.push('X');
        else if (!fresh && prev + v === 10 && k > 0) m.push('/');
        else m.push(v === 0 ? '-' : String(v));
      } else if (k === 0) m.push(v === 10 ? 'X' : v === 0 ? '-' : String(v));
      else m.push(f[0] + v === 10 ? '/' : v === 0 ? '-' : String(v));
    }
    return m;
  }
  // which split leaves count as splits: the head pin down and the standing pins in two or more groups that do not touch
  function isSplit(standing) {
    if (standing.includes(1) || standing.length < 2) return false;
    const near = (a, b) => { const pa = PIN_SPOTS[a - 1], pb = PIN_SPOTS[b - 1]; return Math.hypot(pa.x - pb.x, pa.z - pb.z) < 0.32; };
    const seen = new Set([standing[0]]), stack = [standing[0]];
    while (stack.length) { const a = stack.pop(); for (const b of standing) if (!seen.has(b) && near(a, b)) { seen.add(b); stack.push(b); } }
    return seen.size < standing.length;
  }

  // ---------- starting ----------
  const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  function beginRun(mode, opt = {}) {
    S.state = 'play';
    S.mode = mode;
    S.level = opt.level || null;
    S.chapter = mode === 'level' ? CHAPTERS[S.level.ch - 1] : mode === 'daily' ? Object.assign({}, CHAPTERS[1], { guide: 0.6 }) : Object.assign({}, CHAPTERS[1], { guide: save.settings.guide ? 0.6 : 0 });
    S.run = (S.run || 0) + 1;
    sweepBar.visible = false;
    Object.assign(S, { openFrames: 0, frames: [], frame: 0, ball: 0, turn: 0, count: 0, strikes: 0, spares: 0, pinsDown: 0, row: 0, bestRow: 0, over: false, aimX: 0, aimAng: 0, spin: S.spin });
    const type = mode === 'level' ? S.level.type : mode === 'daily' ? 'spare' : 'game';
    S.type = type;
    S.leaves = mode === 'daily' ? DAILY(dayStr()) : type === 'spare' ? S.level.leaves : null;
    S.turns = type === 'game' ? (mode === 'level' ? S.level.size : 10) : type === 'spare' ? S.leaves.length : S.level.size;
    if (type === 'game') S.frames = Array.from({ length: 10 }, () => []);
    applyTheme(S.chapter);
    setLaneFeatures(S.chapter);
    save.stats.games++;
    bump('games', 1);
    saveGame();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('controls').classList.remove('hidden');
    newTurn(true);
    const tut = mode === 'level' && S.level.tutorial;
    showHint(tut ? T(isTouch ? 'nbw_tut_touch' : 'nbw_tut_keys') : null);
    if (tut) setTimeout(() => { if (S.state === 'play' && S.phase === 'aim' && S.count === 0) showHint(T('nbw_tut_spin')); }, 9000);
    layout();
    renderHud();
    sfx.init();
  }
  const startLevel = (L) => beginRun('level', { level: L });
  const startClassic = () => beginRun('classic');
  const startDaily = () => beginRun('daily');

  // the rack for this ball: a full rack, the pins left from the first ball, or a spare leave
  function newTurn(fresh) {
    if (S.type === 'spare') rack(S.leaves[S.turn]);
    else if (fresh) rack(ALL);
    S.standing = pins.filter((p) => p.inPlay).map((p) => p.n);
    S.splitLeave = S.type === 'spare' ? isSplit(S.standing) : false;
    resetBall();
    S.phase = 'aim';
    updateGuide(S.aimAng, S.spin, 8);
    renderHud();
  }
  function resetBall() {
    S.aimX = clamp(S.aimX, -HALF + BALL_R, HALF - BALL_R);
    ballBody.velocity.setZero();
    ballBody.angularVelocity.setZero();
    ballBody.position.set(S.aimX, BALL_R + 0.001, 0.35);
    ballBody.quaternion.setFromEuler(0, 0, 0);
    ballBody.wakeUp();
    ball.visible = true;
    sfx.rollStop();
  }

  // ---------- throwing ----------
  const SPEED_MIN = 5.2, SPEED_MAX = 10.2;
  function throwBall(power, ang, spin) {
    if (S.state !== 'play' || S.phase !== 'aim') return;
    const v = SPEED_MIN + clamp(power, 0, 1) * (SPEED_MAX - SPEED_MIN);
    S.speed = v;
    S.throwSpin = clamp(spin, -1, 1);
    S.throwAng = ang;
    const vx = Math.sin(ang) * v, vz = -Math.cos(ang) * v;
    ballBody.position.set(S.aimX, BALL_R + 0.001, 0.05);
    ballBody.velocity.set(vx, 0, vz);
    ballBody.angularVelocity.set(vz / BALL_R, -S.throwSpin * 6, -vx / BALL_R);
    S.phase = 'roll';
    S.rollT = 0;
    S.settleT = 0;
    S.reachedPins = false;
    S.gutterd = false;
    S.stillT = 0;
    S.inPit = false;
    S.count++;
    save.stats.balls++;
    showHint(null);
    for (const p of pins) if (p.inPlay) p.body.wakeUp();
    sfx.release();
    sfx.rollStart();
    $('speed').textContent = (v * 3.6).toFixed(1) + ' km/h';
    $('speed').classList.remove('hidden');
    hideGuide();
  }
  // the hook: on the dry part of the lane past the oil, the spinning ball curves (strongest just before the pins)
  function applyHook(dt) {
    const p = ballBody.position, C = S.chapter;
    if (Math.abs(p.x) > HALF || p.y < BALL_R - 0.02 || p.z < HEAD_Z + 0.3) return;
    const dry = -p.z - C.oil;
    if (dry <= 0) return;
    const ramp = Math.min(1, dry / 3);
    const a = S.throwSpin * 1.7 * C.hook * ramp;
    ballBody.velocity.x += a * dt;
  }
  function updateBlockers(t) {
    for (const bk of blockers) {
      if (!bk.on) continue;
      const x = Math.sin(t * bk.speed + bk.phase) * 0.36;
      const vx = Math.cos(t * bk.speed + bk.phase) * 0.36 * bk.speed;
      bk.body.position.set(x, 0.07, bk.z);
      bk.body.velocity.set(vx, 0, 0);
      bk.mesh.position.set(x, 0.07, bk.z);
    }
  }

  // ---------- after each ball: count, score and set up the next ----------
  function rollOver() {
    if (S.phase !== 'roll') return;
    S.phase = 'settle';
    sfx.rollStop();
    $('speed').classList.add('hidden');
    const before = S.standing.slice();
    const downNow = pins.filter((p) => p.inPlay && pinDown(p)).map((p) => p.n);
    const down = before.filter((n) => downNow.includes(n));
    const left = before.filter((n) => !downNow.includes(n));
    const k = down.length;
    S.pinsDown += k;
    save.stats.pins += k;
    bump('pins', k);
    if (S.gutterd && k === 0) save.stats.gutters++;
    // what kind of ball it was
    let call = null;
    const firstBall = S.type !== 'game' ? S.type !== 'spare' : isFirstOfRack();
    if (left.length === 0 && before.length === 10 && firstBall) call = 'strike';
    else if (left.length === 0) call = 'spare';
    if (call === 'strike') { S.strikes++; save.stats.strikes++; bump('strikes', 1); S.row++; S.bestRow = Math.max(S.bestRow, S.row); bump('row', S.row); save.stats.bestRow = Math.max(save.stats.bestRow, S.row); }
    else if (firstBall || S.type === 'spare') S.row = 0;
    if (call === 'spare') { S.spares++; save.stats.spares++; bump('spares', 1); if (S.splitLeave) save.stats.splits++; }
    // the show
    const head = new THREE.Vector3(0, 0.4, HEAD_Z - 0.3);
    if (call === 'strike') { sfx.strike(); bigText(S.row >= 3 ? (S.row === 3 ? T('nbw_turkey') : T('nbw_n_bagger', { n: S.row })) : T('nbw_strike'), 'strike'); for (let i = 0; i < 4; i++) setTimeout(() => burst(head, ['#ff5a8a', '#5ad8ff', '#ffd34d', '#c8ff5a'][i], 40, 2.2, [1.5, 3.5]), i * 120); }
    else if (call === 'spare') { sfx.spare(); bigText(S.splitLeave ? T('nbw_split_made') : T('nbw_spare'), 'spare'); burst(head, S.chapter.col, 40, 1.8); }
    else if (k === 0) { bigText(S.gutterd ? T('nbw_gutter') : T('nbw_miss'), 'miss'); sfx.bad(); }
    else { bigText(T('nbw_pins_n', { n: k }), 'pins'); }
    if (k >= 6) sfx.crash(k);
    // the record of this ball
    let nextFresh = true, done = false;
    if (S.type === 'game') {
      const f = S.frames[S.frame];
      f.push(k);
      const last = S.frame === 9;
      if (!last) {
        if (f[0] === 10 || f.length === 2) { S.frame++; nextFresh = true; } else nextFresh = false;
        if (S.frame >= S.turns) done = true;
      } else if (f.length === 1) nextFresh = f[0] === 10;
      else if (f.length === 2) {
        if (f[0] !== 10 && f[0] + f[1] < 10) done = true; // an open tenth frame: no third ball
        else nextFresh = f[0] === 10 ? f[1] === 10 : true; // after X and a count, the third ball is at what is left
      } else done = true;
      // the frame is open: two balls that left pins standing
      if ((!last && f.length === 2 && f[0] + f[1] < 10) || (last && done && f.length === 2)) S.openFrames = (S.openFrames || 0) + 1;
    } else {
      S.turn++;
      if (S.turn >= S.turns) done = true;
    }
    S.lastLeft = left;
    S.nextFresh = nextFresh;
    S.done = done;
    renderHud();
    // a moment to see the pins fall, then the pinsetter
    const run = S.run;
    setTimeout(() => { if (S.run === run) sweep(left, nextFresh, done); }, call === 'strike' ? 1500 : 1100);
  }
  function isFirstOfRack() {
    const f = S.frames[S.frame];
    if (!f) return true;
    if (S.frame < 9) return f.length === 0;
    if (f.length === 0) return true;
    if (f.length === 1) return f[0] === 10;
    return (f[0] === 10 && f[1] === 10) || (f[0] !== 10 && f[0] + f[1] === 10);
  }
  // the pinsetter: the sweep bar clears the fallen pins; the standing ones are lifted and set down straight on their spots
  const sweepBar = new THREE.Mesh(new THREE.BoxGeometry(KICK_X * 2 - 0.02, 0.16, 0.05), new THREE.MeshStandardMaterial({ color: '#2a2a3a', metalness: 0.7, roughness: 0.3, emissive: '#5ad8ff', emissiveIntensity: 0.15 }));
  sweepBar.position.set(0, OPEN_H, HEAD_Z + 0.25);
  sweepBar.visible = false;
  scene.add(sweepBar);
  function sweep(left, nextFresh, done) {
    if (S.state !== 'play' && S.state !== 'paused') return;
    S.phase = 'sweep';
    // a new run (restart, menu) while the sweep is still going stops it here
    const run = S.run, gone = () => S.run !== run;
    ball.visible = false;
    sweepBar.visible = true;
    sweepBar.position.set(0, OPEN_H, HEAD_Z + 0.25);
    sfx.sweep();
    const keep = nextFresh ? [] : left;
    // lift the standing ones
    const lifted = pins.filter((p) => p.inPlay && keep.includes(p.n));
    for (const p of lifted) { world.removeBody(p.body); p.liftFrom = p.mesh.position.clone(); p.liftQ = p.mesh.quaternion.clone(); }
    const upQ = new THREE.Quaternion();
    tween(0.45, (k) => {
      if (gone()) return;
      sweepBar.position.y = OPEN_H - easeInOut(k) * (OPEN_H - 0.09);
      for (const p of lifted) { p.mesh.position.set(p.liftFrom.x, p.liftFrom.y + easeInOut(k) * 0.3, p.liftFrom.z); p.mesh.quaternion.slerpQuaternions(p.liftQ, upQ, k); }
    }, () => {
      if (gone()) return;
      tween(0.6, (k) => {
        if (gone()) return;
        sweepBar.position.z = HEAD_Z + 0.25 - easeInOut(k) * 1.1;
        for (const p of pins) if (p.inPlay && !keep.includes(p.n) && p.mesh.visible) { p.mesh.scale.setScalar(Math.max(0.01, 1 - k)); }
      }, () => {
        if (gone()) return;
        for (const p of pins) if (!keep.includes(p.n)) takePin(p);
        tween(0.5, (k) => {
          if (gone()) return;
          sweepBar.position.z = HEAD_Z - 0.85 + easeInOut(k) * 1.1;
          sweepBar.position.y = 0.09 + easeInOut(k) * (OPEN_H - 0.09);
          for (const p of lifted) p.mesh.position.y = p.liftFrom.y + 0.3 - easeInOut(Math.min(1, k * 1.4)) * 0.3 + (PIN_COM - p.liftFrom.y) * Math.min(1, k * 1.4);
        }, () => {
          if (gone()) return;
          // the standing pins go back on the deck where they stood, upright
          for (const p of lifted) placePin(p, p.liftFrom.x, p.liftFrom.z);
          sweepBar.visible = false;
          if (done) { finish(); return; }
          newTurn(nextFresh);
        });
      });
    });
  }

  // ---------- the end of a run ----------
  function resultValue() {
    if (S.type === 'game') return gameTotal();
    if (S.type === 'strike') return S.strikes;
    if (S.type === 'pins') return S.pinsDown;
    return S.spares;
  }
  function finish(gaveUp) {
    if (S.state === 'menu') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    hideGuide();
    sfx.rollStop();
    const L = S.level, value = resultValue();
    let stars = 0, coins = 0, xp = 0, win = false;
    const lines = [];
    coins += Math.floor(S.pinsDown / 3) + S.strikes * 4 + S.spares * 2;
    xp += S.pinsDown * 2 + S.strikes * 10 + S.spares * 5;
    const fullGame = S.type === 'game' && S.turns === 10 && !gaveUp;
    if (fullGame) {
      bump('score', value);
      if (value === 300) save.stats.perfect++;
      if (!S.openFrames) save.stats.clean++;
    }
    if (S.mode === 'level') {
      if (!gaveUp) stars = starsFor(L, value);
      win = stars > 0;
      if (win) {
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          const newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('nbw_stars_new', { n: newStars, c: newStars * 30 }));
        }
        save.stats.levels++;
        save.stats.wins++;
        bump('wins', 1);
        coins += stars * 10;
        xp += stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nbw_unlocked_ch', { t: T(c.key) })); });
      }
    } else if (S.mode === 'daily') {
      win = !gaveUp;
      if (win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nbw_daily_bonus', { c: 100 })); }
        if (dailyScore() > save.daily.best) save.daily.best = dailyScore();
      }
    } else {
      win = !gaveUp;
      if (win) { save.stats.classic++; save.stats.wins++; bump('wins', 1); }
    }
    const isBest = S.mode === 'classic' && !gaveUp && value > (save.best || 0);
    if (isBest) save.best = value;
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nbw_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nbw_ach_done', { t: achName(a), c: a[2] }));
    saveGame();
    if (win) sfx.win(); else sfx.lose();

    const label = $('r-label');
    label.textContent = gaveUp ? T('nbw_over') : S.mode === 'daily' ? T('nbw_daily_done') : S.mode === 'classic' ? T('nbw_game_over') : win ? T('nbw_win') : T('nbw_not_yet');
    label.className = 'label ' + (win ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' ? L.th.map((t, i) => `<span class="chip ${value >= t ? 'ok' : 'no'}">${'★'.repeat(i + 1)} ${goalText(L, t)}</span>`).join('') : '';
    $('r-score').textContent = S.mode === 'daily' ? fmt(dailyScore()) : fmt(value);
    $('r-stats').textContent = [T('nbw_strikes_n', { n: S.strikes }), T('nbw_spares_n', { n: S.spares }), T('nbw_pins_total', { n: S.pinsDown })].join(' · ');
    $('r-sheet').innerHTML = S.type === 'game' ? sheetHtml() : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('nbw_new_best') : S.mode === 'daily' && save.daily.best ? T('nbw_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'classic' ? T('nbw_best', { n: fmt(save.best || 0) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nbw_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'classic' ? T('nbw_new_game') : T('nbw_retry');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('controls').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(win, stars, value, gaveUp);
    }, 500);
  }
  // the Daily Spares score: 100 for each spare made, plus 1 for each pin
  const dailyScore = () => S.spares * 100 + S.pinsDown;
  // hub progress and leaderboards: the Classic game score, and the Daily Spares score
  function reportRun(win, stars, value, gaveUp) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (!gaveUp) NP.report({ score: dailyScore(), board: 'neon-bowling-daily', boardName: 'Neon Bowling · ' + T('nbw_daily_t'), win: true }); else NP.report({ win: false }); }
      else if (S.mode === 'level') NP.report({ stars: win ? stars : 0, win, final: !win });
      else if (!gaveUp && value > 0) NP.report({ score: value, win: value >= 100, final: true });
      else NP.report({ win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nbw_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-bowling-daily', name: 'Neon Bowling · ' + T('nbw_daily_t') } : { id: 'neon-bowling', name: 'Neon Bowling' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  function goalText(L, t) {
    if (L.type === 'game') return T('nbw_goal_score', { n: t });
    if (L.type === 'strike') return T('nbw_goal_strikes', { n: t });
    if (L.type === 'pins') return T('nbw_goal_pins', { n: t });
    return T('nbw_goal_spares', { n: t, m: L.size });
  }
  function levelTitle(L) {
    if (L.type === 'game') return T('nbw_lv_game', { n: L.size });
    if (L.type === 'strike') return T('nbw_lv_strike', { n: L.size });
    if (L.type === 'pins') return T('nbw_lv_pins', { n: L.size });
    return T('nbw_lv_spare', { n: L.size });
  }

  // ---------- HUD ----------
  function sheetHtml() {
    const tot = scoreFrames(S.frames);
    let h = '<div class="sheet">';
    for (let i = 0; i < S.turns; i++) {
      const f = S.frames[i] || [], m = marks(f, i);
      const cells = i === 9 ? 3 : 2;
      let cs = '';
      for (let k = 0; k < cells; k++) {
        let v = m[k] || '';
        if (i < 9 && k === 0 && v === 'X') { cs += '<i></i>'; v = 'X'; cs += `<i class="x">${v}</i>`; k++; continue; }
        cs += `<i class="${v === 'X' ? 'x' : v === '/' ? 's' : ''}">${v}</i>`;
      }
      h += `<div class="fr ${i === S.frame && S.state === 'play' ? 'cur' : ''} ${i === 9 ? 'tenth' : ''}"><b>${i + 1}</b><span>${cs}</span><em>${tot[i] != null ? tot[i] : ''}</em></div>`;
    }
    return h + '</div>';
  }
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    $('lvl-name').textContent = S.mode === 'level' ? `${S.chapter.icon} ${T(S.chapter.key)} · ${L.id} · ${levelTitle(L)}` : S.mode === 'daily' ? '📅 ' + T('nbw_daily_t') : '🎳 ' + T('nbw_classic');
    if (S.type === 'game') {
      $('sheetbox').innerHTML = sheetHtml();
      $('sheetbox').classList.remove('hidden');
      $('countbox').classList.add('hidden');
    } else {
      $('sheetbox').classList.add('hidden');
      $('countbox').classList.remove('hidden');
      const n = Math.min(S.turn + 1, S.turns);
      const val = S.type === 'strike' ? T('nbw_strikes_n', { n: S.strikes }) : S.type === 'pins' ? T('nbw_pins_total', { n: S.pinsDown }) : S.mode === 'daily' ? T('nbw_daily_pts', { n: fmt(dailyScore()) }) : T('nbw_spares_n', { n: S.spares });
      $('countbox').innerHTML = `<div class="big">${val}</div><div>${T(S.type === 'spare' ? 'nbw_leave_n' : 'nbw_ball_n', { a: n, b: S.turns })}</div>`;
    }
    $('goal').innerHTML = S.mode === 'level' ? L.th.map((t, i) => `<span class="chip ${resultValue() >= t ? 'ok' : ''}">${'★'.repeat(i + 1)} ${goalText(L, t)}</span>`).join('') : '';
    // the pin diagram: lit pins are standing
    const st = S.phase === 'aim' ? S.standing : pins.filter((p) => p.inPlay && !pinDown(p)).map((p) => p.n);
    $('pindia').innerHTML = [7, 8, 9, 10, 4, 5, 6, 2, 3, 1].map((n) => `<i class="${st.includes(n) ? 'on' : ''}"></i>`).join('');
    $('spin-v').textContent = spinText();
  }
  function spinText() {
    const s = Math.round(S.spin * 4);
    return s === 0 ? T('nbw_spin_none') : (s < 0 ? '↶ ' : '↷ ') + '●'.repeat(Math.abs(s));
  }
  function showHint(text) {
    const h = $('hint');
    if (!text) { h.classList.add('hidden'); return; }
    h.innerHTML = text;
    h.classList.remove('hidden');
  }
  function bigText(text, kind) {
    const el = $('call');
    el.textContent = text;
    el.className = 'call ' + kind;
    void el.offsetWidth;
    el.classList.add('show');
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- the aim guide: a dotted line along the path the ball would take ----------
  const GUIDE_N = 80, GUIDE_W = 0.022;
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GUIDE_N * 2 * 3), 3));
  const guideAlpha = new Float32Array(GUIDE_N * 2);
  guideGeo.setAttribute('alpha', new THREE.BufferAttribute(guideAlpha, 1));
  guideGeo.setAttribute('seg', new THREE.BufferAttribute(Float32Array.from({ length: GUIDE_N * 2 }, (_, i) => Math.floor(i / 2)), 1));
  const gIdx = [];
  for (let i = 0; i < GUIDE_N - 1; i++) { const a = i * 2; gIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  guideGeo.setIndex(gIdx);
  const guideMat = new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color('#ff5a8a') }, t: { value: 0 } },
    vertexShader: 'attribute float alpha; attribute float seg; varying float vA; varying float vS; void main() { vA = alpha; vS = seg; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 col; uniform float t; varying float vA; varying float vS; void main() { float dash = step(0.45, fract(vS * 0.25 - t)); gl_FragColor = vec4(col * 1.5 + 0.15, vA * (0.35 + 0.65 * dash)); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const guide = new THREE.Mesh(guideGeo, guideMat);
  guide.frustumCulled = false;
  guide.visible = false;
  scene.add(guide);
  // simulate the hook without the pins, at a middling speed
  function updateGuide(ang, spin, speed) {
    const reach = S.chapter.guide;
    if (!reach) { guide.visible = false; return; }
    guide.visible = true;
    const arr = guideGeo.attributes.position.array;
    let x = S.aimX, z = 0.05, vx = Math.sin(ang) * speed, vz = -Math.cos(ang) * speed;
    const endZ = 0.05 + (HEAD_Z - 0.05) * reach, dt = (endZ - 0.05) / vz / (GUIDE_N - 1);
    for (let i = 0; i < GUIDE_N; i++) {
      // two points across the path; it fades out towards its far end
      const nx = -vz, nz = vx, nl = Math.hypot(nx, nz) || 1, cx = clamp(x, -HALF, HALF), w = GUIDE_W * (1 + i / GUIDE_N * 1.5);
      arr[i * 6] = cx + nx / nl * w; arr[i * 6 + 1] = 0.006; arr[i * 6 + 2] = z + nz / nl * w;
      arr[i * 6 + 3] = cx - nx / nl * w; arr[i * 6 + 4] = 0.006; arr[i * 6 + 5] = z - nz / nl * w;
      guideAlpha[i * 2] = guideAlpha[i * 2 + 1] = Math.min(1, (1 - i / GUIDE_N) * 2.2) * 0.9;
      const dry = -z - S.chapter.oil;
      if (dry > 0 && Math.abs(x) < HALF) vx += clamp(spin, -1, 1) * 1.7 * S.chapter.hook * Math.min(1, dry / 3) * dt;
      x += vx * dt; z += vz * dt;
    }
    guideGeo.attributes.position.needsUpdate = true;
    guideGeo.attributes.alpha.needsUpdate = true;
    guideMat.uniforms.col.value.set(S.chapter.col);
  }
  function hideGuide() { guide.visible = false; }

  // ---------- input ----------
  // aim: drag sideways to move the ball along the foul line; then swipe up to roll it (a faster swipe is a faster ball,
  // the swipe's direction is the angle). Spin comes from the spin buttons (or Q / E).
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
  function lanePoint(e) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, hitP) ? hitP.clone() : null;
  }
  let gest = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.phase !== 'aim') return;
    sfx.init();
    const p = lanePoint(e);
    gest = { id: e.pointerId, x0: e.clientX, y0: e.clientY, pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }], mode: 'wait', ax0: S.aimX, lp0: p ? p.x : 0 };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!gest || e.pointerId !== gest.id) return;
    const now = performance.now();
    gest.pts.push({ x: e.clientX, y: e.clientY, t: now });
    if (gest.pts.length > 40) gest.pts.shift();
    const dx = e.clientX - gest.x0, dy = gest.y0 - e.clientY;
    if (gest.mode === 'wait') {
      if (Math.abs(dx) > 12 && Math.abs(dx) > dy * 1.2) gest.mode = 'move';
      else if (dy > 18) gest.mode = 'swipe';
    }
    if (gest.mode === 'move') {
      const p = lanePoint(e);
      if (p) { S.aimX = clamp(gest.ax0 + (p.x - gest.lp0), -HALF + BALL_R, HALF - BALL_R); resetBall(); }
    } else if (gest.mode === 'swipe') {
      updateGuide(swipeAngle(gest), S.spin, 8);
    }
  });
  function swipeAngle(g) {
    const last = g.pts[g.pts.length - 1];
    const dx = last.x - g.x0, dy = Math.max(30, g.y0 - last.y);
    return clamp(Math.atan2(dx, dy) * 0.11, -0.07, 0.07);
  }
  function endGesture(e) {
    if (!gest || e.pointerId !== gest.id) return;
    const g = gest;
    gest = null;
    if (g.mode !== 'swipe') { if (S.phase === 'aim') updateGuide(S.aimAng, S.spin, 8); return; }
    // the speed of the last part of the swipe, in screen heights per second
    const now = performance.now(), pts = g.pts.filter((p) => now - p.t < 160);
    const a = pts[0] || g.pts[0], b = g.pts[g.pts.length - 1];
    const dt = Math.max(16, b.t - a.t) / 1000;
    const vy = (a.y - b.y) / innerHeight / dt;
    const total = (g.y0 - b.y) / innerHeight;
    if (total < 0.08 || vy < 0.4) { updateGuide(S.aimAng, S.spin, 8); toast(T('nbw_swipe_more')); return; }
    const power = clamp((vy - 0.6) / 3.2, 0, 1);
    throwBall(power, swipeAngle(g), S.spin);
  }
  cv.addEventListener('pointerup', endGesture);
  cv.addEventListener('pointercancel', (e) => { if (gest && e.pointerId === gest.id) gest = null; });
  function setSpin(v) {
    S.spin = clamp(Math.round(v * 4) / 4, -1, 1);
    sfx.tick();
    if (S.phase === 'aim') updateGuide(S.aimAng, S.spin, 8);
    renderHud();
  }
  $('spin-l').onclick = () => setSpin(S.spin - 0.25);
  $('spin-r').onclick = () => setSpin(S.spin + 0.25);
  // keyboard: arrows move, A / D aim, Q / E spin, hold Space (or Up) to charge the power and let go to roll
  const keys = {};
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('panel').classList.contains('hidden')) closePanel();
      else if (S.state === 'play') pauseGame();
      else if (S.state === 'paused') resumeGame();
      return;
    }
    if (S.state !== 'play') return;
    keys[e.code] = true;
    if (S.phase !== 'aim') return;
    if (e.code === 'KeyQ') setSpin(S.spin - 0.25);
    if (e.code === 'KeyE') setSpin(S.spin + 0.25);
    if ((e.code === 'Space' || e.code === 'ArrowUp') && !S.charging) { e.preventDefault(); sfx.init(); S.charging = true; S.power = 0; S.powerDir = 1; $('power').classList.remove('hidden'); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if ((e.code === 'Space' || e.code === 'ArrowUp') && S.charging) {
      S.charging = false;
      $('power').classList.add('hidden');
      throwBall(S.power, S.aimAng, S.spin);
    }
  });
  function updateKeys(dt) {
    if (S.state !== 'play' || S.phase !== 'aim') return;
    let moved = false;
    if (keys.ArrowLeft) { S.aimX -= 0.5 * dt; moved = true; }
    if (keys.ArrowRight) { S.aimX += 0.5 * dt; moved = true; }
    if (keys.KeyA) { S.aimAng = clamp(S.aimAng - 0.035 * dt, -0.07, 0.07); moved = true; }
    if (keys.KeyD) { S.aimAng = clamp(S.aimAng + 0.035 * dt, -0.07, 0.07); moved = true; }
    if (moved) { resetBall(); updateGuide(S.aimAng, S.spin, 8); }
    if (S.charging) {
      S.power += S.powerDir * dt / 1.1;
      if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
      if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
      $('power-fill').style.height = (S.power * 100).toFixed(0) + '%';
    }
  }

  // ---------- the camera ----------
  let portrait = false;
  const camPos = new THREE.Vector3(0, 1.2, 3), camLook = new THREE.Vector3(0, 0.2, HEAD_Z);
  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    portrait = aspect < 1;
    camera.fov = portrait ? 58 : 40;
    camera.updateProjectionMatrix();
  }
  function placeCamera(dt, t) {
    if (S.state === 'menu') {
      // a slow drift over the lanes, from the arcade corner towards the pins
      const k = Math.sin(t * 0.06);
      wantPos.set(2.2 + k * 0.8, 2.0 + Math.sin(t * 0.11) * 0.15, 5.2 + k * 0.6);
      wantLook.set(portrait ? 0 : -0.8, 0.4, -9);
      camPos.lerp(wantPos, 1 - Math.exp(-dt * 1.5));
      camLook.lerp(wantLook, 1 - Math.exp(-dt * 1.5));
    } else {
      const bp = ballBody.position;
      if (S.phase === 'aim' || (S.phase === 'roll' && bp.z > -2)) {
        wantPos.set(S.aimX * 0.6, portrait ? 1.15 : 0.95, portrait ? 2.5 : 1.35);
        wantLook.set(S.aimX * 0.25, portrait ? -0.2 : 0.05, HEAD_Z * 0.55);
        if (S.phase === 'roll') { wantPos.z = bp.z + 2.3; }
      } else if (S.phase === 'roll' && bp.z > HEAD_Z + 4.2) {
        // follow the ball down the lane
        wantPos.set(bp.x * 0.6, 0.85, bp.z + 2.2);
        wantLook.set(bp.x * 0.4, 0.05, bp.z - 6);
      } else {
        // the pin cam
        wantPos.set(0, portrait ? 1.45 : 1.2, HEAD_Z + (portrait ? 3.6 : 3.0));
        wantLook.set(0, 0.05, HEAD_Z - 0.4);
      }
      const k = S.phase === 'roll' ? 1 - Math.exp(-dt * 6) : 1 - Math.exp(-dt * 3);
      camPos.lerp(wantPos, k);
      camLook.lerp(wantLook, k);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // ---------- the look of each alley ----------
  let theme = null;
  function applyTheme(C) {
    theme = C;
    const col = new THREE.Color(C.col);
    for (const m of trimMats) m.color.copy(col).multiplyScalar(1.6);
    for (const m of clubGlow) { if (m.emissive) { m.emissive.copy(col); m.emissiveIntensity = 1.6; } m.color.copy(col).multiplyScalar(0.3); }
    signMat.map.dispose();
    signMat.map = signTex(C.col);
    neonA.color.copy(col);
    bumperMat.color.copy(col); bumperMat.emissive.copy(col);
    const dark = !!C.dark;
    hemi.intensity = dark ? 0.08 : 0.28;
    laneLight.intensity = dark ? 0.1 : 0.45;
    pinSpot.intensity = dark ? 6 : 16;
    neonA.intensity = dark ? 10 : 6;
    neonB.intensity = dark ? 10 : 6;
    // in the dark, the pins and the ball glow under the black light
    const pc = PINS.find((p) => p.id === save.pin) || PINS[0];
    pinWhite.emissive.set(dark ? '#9ab8ff' : '#000000');
    pinWhite.emissiveIntensity = dark ? 0.5 : 0;
    pinStripe.emissive.set(dark || pc.glow ? pc.col : '#000000');
    pinStripe.emissiveIntensity = dark ? 1.4 : (pc.glow || 0) * 0.5;
    markMat.color.set(dark ? '#7affe8' : '#ffffff');
    renderer.toneMappingExposure = dark ? 0.95 : 0.82;
    for (const m of clubMats) if (m.envMapIntensity !== undefined) m.envMapIntensity = dark ? 0.05 : 0.35;
    if (clubLights) clubLights.emissiveIntensity = dark ? 0.08 : 0.55; // bright, not a blur
  }
  function applyBall() {
    const b = BALLS.find((x) => x.id === save.ball) || BALLS[0];
    if (ballMat.map) ballMat.map.dispose();
    ballMat.map = ballTex(b.col, b.col2);
    ballMat.needsUpdate = true;
    ballMat.metalness = b.metal || 0.1;
    ballMat.emissive.set(b.glow ? b.col2 : '#000000');
    ballMat.emissiveIntensity = b.glow || 0;
  }
  function applyPins() {
    const p = PINS.find((x) => x.id === save.pin) || PINS[0];
    pinStripe.color.set(p.col);
    if (theme) applyTheme(theme);
  }
  function applyLane() {
    const l = LANES.find((x) => x.id === save.lane) || LANES[0];
    laneMat.color.set(l.col);
  }

  // ---------- menu ----------
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    S.run = (S.run || 0) + 1;
    sweepBar.visible = false;
    S.phase = 'aim';
    document.body.classList.remove('playing');
    const L = nextLevel();
    applyTheme(CHAPTERS[L.ch - 1]);
    setLaneFeatures({});
    rack(ALL);
    ball.visible = true;
    ballBody.position.set(0.25, BALL_R, 0.8);
    ballBody.velocity.setZero();
    ballBody.angularVelocity.setZero();
    hideGuide();
    sfx.rollStop();
    $('hud').classList.add('hidden');
    $('controls').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('speed').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
  }

  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nbw_level_short', { n: li.level });
    $('m-xp').textContent = T('nbw_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100).toFixed(1) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nbw_tagline');
    $('m-best').textContent = save.best ? fmt(save.best) : '---';
    $('m-best-l').textContent = T('nbw_high');
    const L = nextLevel();
    $('play-t').textContent = T('nbw_play');
    $('play-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${L.id} · ${levelTitle(L)}`;
    $('m-tour-t').textContent = T('nbw_tour');
    // the alleys as lane strips: stars, the one you are on, locks
    CHAPTERS.forEach((c) => {
      const el = $('alley-' + c.id);
      el.classList.toggle('done', chapterDone(c.id));
      el.classList.toggle('here', c.id === L.ch);
      el.classList.toggle('locked', !chapterOpen(c.id));
      el.style.setProperty('--c', c.col);
      el.querySelector('b').textContent = T(c.key);
      el.querySelector('small').textContent = `${chapterStars(c.id)}/${PER * 3}★`;
      el.title = T(c.key + '_d');
    });
    $('card-classic-t').textContent = T('nbw_classic');
    $('card-classic-s').textContent = save.best ? T('nbw_best', { n: fmt(save.best) }) : T('nbw_classic_s');
    $('card-daily-t').textContent = T('nbw_daily');
    $('card-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nbw_daily_best', { n: fmt(save.daily.best) }) : T('nbw_daily_s');
    setDot($('card-daily'), save.daily.date !== dayStr() || !save.daily.done);
    const g = giftInfo();
    const nodes = [['node-quests', 'nbw_nav_quests'], ['node-gift', 'nbw_gift_t'], ['node-shop', 'nbw_nav_shop'], ['node-awards', 'nbw_nav_awards'],
      ['node-board', 'nbw_nav_board'], ['node-settings', 'nbw_nav_settings']];
    for (const [id, key] of nodes) $(id).querySelector('b').textContent = T(key);
    setDot($('node-quests'), unclaimed() > 0);
    setDot($('node-gift'), g.ready);
    $('credits').textContent = T('nbw_credits');
    $('p-title').textContent = T('nbw_pause');
    $('p-resume').textContent = T('nbw_resume');
    $('p-restart').textContent = T('nbw_restart');
    $('p-giveup').textContent = T('nbw_give_up');
    $('p-quit').textContent = T('nbw_quit');
    for (const [id, key] of [['home-btn', 'nbw_home'], ['hub-btn', 'nbw_all_games'], ['pause-btn', 'nbw_pause']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('nbw_menu');
    $('spin-t').textContent = T('nbw_spin');
    $('spin-l').title = T('nbw_spin_left');
    $('spin-r').title = T('nbw_spin_right');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('play').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  CHAPTERS.forEach((c) => {
    $('alley-' + c.id).onclick = () => {
      if (!chapterOpen(c.id)) { sfx.init(); sfx.bad(); toast('🔒 ' + T('nbw_chapter_locked', { n: c.needStars })); return; }
      openPanel('levels', { ch: c.id });
    };
  });
  $('card-classic').onclick = () => { sfx.init(); sfx.click(); startClassic(); };
  $('card-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('node-gift').onclick = () => { sfx.init(); if (giftInfo().ready) claimGift(); else { sfx.bad(); toast(T('nbw_gift_claimed')); } };
  $('node-quests').onclick = () => openPanel('quests');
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
      let h = `<h2>🎳 ${T('nbw_tour')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${T(C.key + '_d')}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nbw_chapter_locked', { n: C.needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        const icon = { game: '🎳', strike: '💥', pins: '📍', spare: '🎯' }[L.type];
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${levelTitle(L)} · ${L.th.map((t) => goalText(L, t)).join(' · ')}">${open ? L.n : '🔒'}<span class="ic">${icon}</span><small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nbw_claimed') : T('nbw_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nbw_quests_title')}</h2><h3>${T('nbw_daily_q')} <small style="opacity:.6;font-size:12px">${T('nbw_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nbw_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nbw_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab2 = panelState.tab || 'balls';
      let h = `<h2>🛍️ ${T('nbw_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['balls', 'pins', 'lanes']) h += `<button data-tab="${t}" class="${t === tab2 ? 'on' : ''}">${T('nbw_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nbw_in_use') : owned ? T('nbw_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab2 === 'balls') for (const b of BALLS) h += item('ball', b, T('nbw_ball_' + b.id), `<div class="sw ball" style="--c:${b.col};--c2:${b.col2}"></div>`);
      if (tab2 === 'pins') for (const p of PINS) h += item('pin', p, T('nbw_pin_' + p.id), `<div class="sw pin" style="--c:${p.col}"></div>`);
      if (tab2 === 'lanes') for (const l of LANES) h += item('lane', l, T('nbw_lane_' + l.id), `<div class="sw wood" style="--c:${l.col}"></div>`);
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'ball' ? BALLS : type === 'pin' ? PINS : LANES).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nbw_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nbw_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          applyBall();
          applyPins();
          applyLane();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nbw_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      const st = save.stats;
      h += `<div class="statgrid"><div><b>${fmt(save.best || 0)}</b><small>${T('nbw_stat_best')}</small></div><div><b>${fmt(st.strikes)}</b><small>${T('nbw_stat_strikes')}</small></div>
        <div><b>${fmt(st.spares)}</b><small>${T('nbw_stat_spares')}</small></div><div><b>${fmt(st.pins)}</b><small>${T('nbw_stat_pins')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nbw_on'), b = T('nbw_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nbw_settings_title')}</h2>${row('sound', T('nbw_sound'), st.sound)}${row('music', T('nbw_music'), st.music)}
        ${row('quality', T('nbw_quality'), st.quality === 'high', T('nbw_high'), T('nbw_low'))}
        ${row('guide', T('nbw_guide_classic'), st.guide)}
        <p class="credits-full">${T('nbw_credits_full')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nbw_reset')}</button></div>`;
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
        if (!confirm(T('nbw_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyBall();
        applyPins();
        applyLane();
        closePanel();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    renderer.shadowMap.enabled = !low;
    pinSpot.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play') return;
    S.state = 'paused';
    S.charging = false;
    $('power').classList.add('hidden');
    sfx.rollSet(0);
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
    if (S.count > 0 && !confirm(T('nbw_home_confirm'))) return;
    tweens.length = 0;
    S.run++;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; tweens.length = 0; if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; tweens.length = 0; finish(true); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); tweens.length = 0; S.run++; showMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  const STEP = 1 / 240;
  let hudTick = 0;
  function frame() {
    requestAnimationFrame(frame);
    // (?debug only: window.NBW_TURBO runs the game faster, for slow test machines)
    const dt = Math.min(0.05, clock.getDelta()) * (DEBUG && window.NBW_TURBO ? window.NBW_TURBO : 1), t = clock.elapsedTime;
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    const running = S.state === 'play';
    if (running) {
      updateTweens(dt);
      updateKeys(dt);
      updateBlockers(t);
      if (S.phase === 'roll' || S.phase === 'settle') {
        // fixed small steps: fast balls and thin pins need them
        const n = Math.ceil(dt / STEP);
        for (let i = 0; i < n; i++) { if (S.phase === 'roll') applyHook(STEP); world.step(STEP); }
      }
      if (S.phase === 'roll') watchRoll(dt);
    } else if (S.state === 'over' || S.state === 'menu') updateTweens(dt);
    // the meshes follow the bodies
    for (const p of pins) if (p.inPlay && S.phase !== 'sweep') syncPin(p);
    if (ball.visible) { ball.position.copy(ballBody.position); ball.quaternion.copy(ballBody.quaternion); }
    updateParticles(dt);
    guideMat.uniforms.t.value = t * 1.5;
    if (S.state === 'menu') {
      // the ball on the approach turns slowly in the menu
      ball.rotation.y = t * 0.4;
    }
    if (running && S.phase === 'roll') { hudTick += dt; if (hudTick > 0.15) { hudTick = 0; renderHud(); } }
    placeCamera(dt, t);
    composer.render();
  }
  // during a roll: gutter, reaching the pins, the ball stopping, and when everything is still
  function watchRoll(dt) {
    S.rollT += dt;
    const bp = ballBody.position, v = ballBody.velocity.length();
    sfx.rollSet(bp.y > 0 && bp.z > HEAD_Z - 0.5 ? v : 0);
    if (!S.gutterd && Math.abs(bp.x) > HALF + 0.02 && bp.z > HEAD_Z) { S.gutterd = true; sfx.gutter(); }
    if (!S.reachedPins && bp.z < HEAD_Z + 0.4) S.reachedPins = true;
    if (bp.z < DECK_END - 0.2 && !S.inPit) { S.inPit = true; sfx.thud(); }
    if (bp.z < PIT_END + 0.3 || bp.y < -1) { ballBody.velocity.set(0, 0, 0); ballBody.angularVelocity.setZero(); }
    if (S.reachedPins || S.inPit) S.settleT += dt;
    const moving = pins.some((p) => p.inPlay && (p.body.velocity.length() > 0.05 || p.body.angularVelocity.length() > 0.4));
    if (!moving && v < 0.15) S.stillT += dt; else S.stillT = 0;
    if ((S.settleT > 1.2 && !moving) || S.settleT > 4.5 || S.stillT > 1.0 || S.rollT > 12) { S.inPit = false; rollOver(); }
  }

  // ---------- start ----------
  applyBall();
  applyPins();
  applyLane();
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();

  if (DEBUG) {
    window.NBW_DEBUG = {
      S, save, LEVELS, CHAPTERS, scene, world, pins, ballBody, startLevel, startClassic, startDaily, showMenu, openPanel, saveGame, finish,
      throwBall, setSpin, rack, scoreFrames, marks, isSplit, pinDown, camera,
      // roll one ball at a full rack without drawing, and count the pins down (for tuning)
      sim(x, ang = 0, spin = 0, power = 0.6) {
        rack(ALL); S.aimX = x; S.phase = 'aim'; S.state = 'play'; S.spin = spin; resetBall();
        throwBall(power, ang, spin);
        let hit = null;
        for (let i = 0; i < 240 * 7; i++) { applyHook(STEP); world.step(STEP); if (hit == null && ballBody.position.z < HEAD_Z + 0.2) hit = +ballBody.position.x.toFixed(3); }
        const down = pins.filter((p) => p.inPlay && pinDown(p)).map((p) => p.n);
        S.phase = 'aim'; rack(ALL); resetBall();
        return { n: down.length, hit, left: ALL.filter((n) => !down.includes(n)).join(',') };
      },
      aim(x, ang = 0, spin = 0) { S.aimX = x; S.aimAng = ang; S.spin = spin; resetBall(); updateGuide(ang, spin, 8); },
    };
  }
})();
