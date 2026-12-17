// Neon Color Sort: pour coloured liquid between glass tubes until each tube holds one colour. 6 chapters of 30 levels, a Rush mode and a Daily Mix.
// 3D models: a test tube by Jakob Hippe and a rack by CreativeTechLab, lab props by Ali12, Colonel Cthulu, Username12, Don Carson, matt bower,
// Poly by Google, Zsky, mario tofani and MiniPoly (CC BY 3.0, via Poly Pizza); potions and a cauldron by Quaternius, jars by Kay Lousberg and
// Kenney's Food, Furniture, Space, Pirate, Holiday and Platformer Kits (CC0). All packed into models/ by scripts/pack_models.py.
// The liquid is drawn in code. A classic script that loads Three.js with import(), so it also runs from disk.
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
  const EN = window.NCS_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('ncs_loading');

  // ---------- constants ----------
  const { CHAPTERS, LEVELS, PER, moveLimit, starsFor } = window.NCS_LEVELS;
  const G = window.NCS_CORE; // the rules (cs.js)
  const seeded = G.seeded;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);
  const HINT_COST = 40, UNDO_COST = 60, TUBE_COST = 100;
  // liquid palettes (the shop sells them): 12 colours each, easy to tell apart
  const PALETTES = [
    { id: 'neon', price: 0, c: ['#ff3b4a', '#ff8a1f', '#ffd92e', '#9be22d', '#1fbf5b', '#19d3c5', '#3aa8ff', '#2a3fd6', '#9b4dff', '#ff5cc8', '#f2f2f2', '#8a5a2b'] },
    { id: 'candy', price: 500, c: ['#ff6b81', '#ffa45b', '#ffe066', '#b8f35a', '#4cd98a', '#5ee6d8', '#74c0fc', '#5c7cfa', '#b197fc', '#f783ac', '#fff4e6', '#a9745a'] },
    { id: 'jewel', price: 900, c: ['#c9182b', '#e8590c', '#f2b705', '#66a80f', '#087f5b', '#0b9aa6', '#1c7ed6', '#2b2fa8', '#7048e8', '#c2255c', '#dee2e6', '#6b3f1d'] },
    { id: 'glow', price: 1500, glow: true, c: ['#ff2244', '#ff7700', '#ffee00', '#88ff00', '#00ff66', '#00ffee', '#00aaff', '#3355ff', '#aa33ff', '#ff33cc', '#ffffff', '#ff9966'] },
  ];
  const RACKS = [
    { id: 'oak', price: 0, col: '#6b4423' },
    { id: 'white', price: 300, col: '#e8e4dc' },
    { id: 'steel', price: 600, col: '#8a96a6', metal: true },
    { id: 'black', price: 800, col: '#22242c' },
    { id: 'gold', price: 2500, col: '#ffcf4a', metal: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonColorSortSave';
  const STAT_KEYS = ['tubes', 'pours', 'reveals', 'locks', 'hints', 'fast', 'levels', 'rush', 'daily', 'bestRush', 'starsEarned', 'bought', 'waves', 'nohint'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, moves: {}, palette: 'neon', rack: 'oak',
      owned: { palette: ['neon'], rack: ['oak'] }, boosters: { hint: 3, undo: 5, tube: 1 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', shake: true, symbols: false },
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
    { id: 'tubes', stat: 'tubes', n: [8, 20, 40], key: 'ncs_q_tubes' },
    { id: 'pours', stat: 'pours', n: [40, 100, 200], key: 'ncs_q_pours' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 10], key: 'ncs_q_stars' },
    { id: 'wins', stat: 'wins', n: [1, 3, 5], key: 'ncs_q_wins' },
    { id: 'rush', stat: 'rushScore', n: [300, 800, 1600], key: 'ncs_q_rush', max: true },
    { id: 'fast', stat: 'fast', n: [1, 2, 4], key: 'ncs_q_fast' },
    { id: 'reveal', stat: 'reveals', n: [10, 25, 50], key: 'ncs_q_reveal' },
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
    for (const e of done) toast('✅ ' + T('ncs_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.tubes >= 1, 20], ['tubes500', (s) => s.tubes >= 500, 100], ['tubes5000', (s) => s.tubes >= 5000, 400],
    ['reveal100', (s) => s.reveals >= 100, 150], ['locks25', (s) => s.locks >= 25, 150], ['fast25', (s) => s.fast >= 25, 200], ['nohint10', (s) => s.nohint >= 10, 150],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars200', () => totalStars() >= 200, 200], ['stars540', () => totalStars() >= LEVELS.length * 3, 1000],
    ['r2000', (s) => s.bestRush >= 2000, 150], ['r6000', (s) => s.bestRush >= 6000, 500], ['waves10', (s) => s.waves >= 10, 200],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('ncs_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('ncs_ach_chapter_d') : T('ncs_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('ncs_ach_done', { t: achName(a), c: a[2] }));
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
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a1238');
  scene.fog = new THREE.Fog('#1a1238', 40, 110);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.3, 300);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.4, 0.5, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 20, 40, 1.6);
  const accentB = new THREE.PointLight('#22e6ff', 20, 40, 1.6);
  scene.add(accentA, accentB);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  if (location.protocol !== 'file:') {
    new RGBELoader().load('models/room.hdr', (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    }, undefined, () => { /* keep the generated room */ });
  }

  // ---------- 3D models: bundles loaded when first needed ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NCS_KIT) return resolve(window.NCS_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NCS_KIT ? resolve(window.NCS_KIT) : reject(new Error('kit-data')));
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
  const ENV_I = 0.5;
  const kit = {};
  const kitLoading = {};
  function loadBundle(name) {
    if (kit[name]) return Promise.resolve(kit[name]);
    if (!kitLoading[name]) {
      kitLoading[name] = loadGlb(name).then((gl) => {
        const k = {};
        for (const c of gl.scene.children) k[c.name.replace(/_\d+$/, '')] = c;
        for (const c of Object.values(k)) c.traverse((o) => { if (o.isMesh && o.material) o.material.envMapIntensity = ENV_I; });
        kit[name] = k;
        return k;
      });
    }
    return kitLoading[name];
  }
  try {
    await Promise.all([loadBundle('common'), loadBundle('lab')]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }

  // one model as geometries with the node transforms baked in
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
  const bakeCache = new Map();
  const baked = (src) => { if (!bakeCache.has(src)) bakeCache.set(src, bakeGeometry(src)); return bakeCache.get(src); };
  // a copy of a model scaled to `size` (its height with byHeight, else its largest side), standing on y = 0 and centred
  function modelCopy(src, size, opts = {}) {
    const g = new THREE.Group();
    for (const { g: geo, m } of baked(src)) {
      const mesh = new THREE.Mesh(geo, opts.material || m);
      mesh.castShadow = opts.shadow !== false;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(g);
    const dx = box.max.x - box.min.x, dy = box.max.y - box.min.y, dz = box.max.z - box.min.z;
    const s = opts.scale || size / (opts.byHeight ? dy : Math.max(dx, dz));
    const wrap = new THREE.Group();
    g.scale.setScalar(s);
    g.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
    wrap.add(g);
    wrap.userData.size = new THREE.Vector3(dx * s, dy * s, dz * s);
    return wrap;
  }
  function blockGeometry(src, w, h, d = w) {
    const parts = bakeGeometry(src);
    const g = parts[0].g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    const fit = (want, have) => (have > 1e-4 ? want / have : 1);
    g.scale(fit(w, b.max.x - b.min.x), fit(h, b.max.y - b.min.y), fit(d, b.max.z - b.min.z));
    g.computeVertexNormals();
    return g;
  }
  // the block pack's colour texture as grey shades, so a tint keeps its soft edges
  const greyMap = (() => {
    const src = kit.common.colored_block_blue.getObjectByProperty('isMesh', true).material.map;
    const img = src && src.image;
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.min(255, 60 + Math.max(d.data[i], d.data[i + 1], d.data[i + 2]) * 0.9);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    g.putImageData(d, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = src.flipY;
    tex.wrapS = src.wrapS; tex.wrapT = src.wrapT;
    return tex;
  })();

  // ---------- the glass tube ----------
  // the test tube model's glass, made 2.4 tall; the liquid inside is drawn as stacked units
  const TUBE_H = 2.4;
  const tubeParts = bakeGeometry(kit.common.TestTubeBlue_JakobHippe);
  const glassPart = tubeParts.reduce((a, b) => (b.g.attributes.position.count > a.g.attributes.position.count ? b : a));
  const glassGeo = (() => {
    const g = glassPart.g.clone();
    g.computeBoundingBox();
    const b = g.boundingBox, s = TUBE_H / (b.max.y - b.min.y);
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(s, s, s);
    g.computeBoundingBox();
    return g;
  })();
  const TUBE_R = (glassGeo.boundingBox.max.x - glassGeo.boundingBox.min.x) / 2;
  const IN_R = TUBE_R * 0.7, IN_BOTTOM = TUBE_H * 0.03, IN_TOP = TUBE_H * 0.86;
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#eefaff', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.2, specularIntensity: 0.4,
    depthWrite: false, side: THREE.FrontSide, envMapIntensity: 0.45 });
  const glassSel = glassMat.clone();
  glassSel.emissive = new THREE.Color('#22e6ff'); glassSel.emissiveIntensity = 0.5; glassSel.opacity = 0.4;
  const glassHint = glassMat.clone();
  glassHint.emissive = new THREE.Color('#ffc21a'); glassHint.emissiveIntensity = 0.55; glassHint.opacity = 0.4;
  const glassDone = glassMat.clone();
  glassDone.emissive = new THREE.Color('#6bff9e'); glassDone.emissiveIntensity = 0.25;
  // unit geometries: the bottom one rounded like the tube, the others plain cylinders; each starts at y = 0 so it grows from its base
  const unitGeoCache = new Map();
  function unitGeo(h, bottom) {
    const k = h.toFixed(3) + bottom;
    if (unitGeoCache.has(k)) return unitGeoCache.get(k);
    let g;
    if (bottom) {
      const pts = [];
      const r = IN_R;
      for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r, r - Math.cos(a) * r)); }
      pts.push(new THREE.Vector2(r, Math.max(h, r + 0.01)));
      pts.push(new THREE.Vector2(0, Math.max(h, r + 0.01)));
      g = new THREE.LatheGeometry(pts, 24);
      g.scale(1, h / Math.max(h, r + 0.01), 1);
    } else {
      g = new THREE.CylinderGeometry(IN_R, IN_R, h, 24, 1);
      g.translate(0, h / 2, 0);
    }
    unitGeoCache.set(k, g);
    return g;
  }
  // a liquid material per colour, and the dark one of hidden units
  const liquidMats = new Map();
  function liquidMat(c) {
    const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
    const key = pal.id + ':' + c;
    if (liquidMats.has(key)) return liquidMats.get(key);
    const col = new THREE.Color(pal.c[c % 12]);
    const m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.4, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.2,
      emissive: col, emissiveIntensity: pal.glow ? 0.5 : 0.16, envMapIntensity: ENV_I * 0.45 });
    liquidMats.set(key, m);
    return m;
  }
  const hiddenMat = new THREE.MeshPhysicalMaterial({ color: '#2a2838', roughness: 0.4, clearcoat: 0.6, envMapIntensity: ENV_I });
  // a small label texture: "?" on hidden units, numbers on locks, symbols for colour-blind players
  const labelCache = new Map();
  function labelTex(text, fg = '#ffffff', bg = null) {
    const k = text + fg + bg;
    if (labelCache.has(k)) return labelCache.get(k);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = fg;
    g.font = 'bold 84px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    labelCache.set(k, t);
    return t;
  }
  const SYMBOLS = ['●', '▲', '■', '◆', '★', '♥', '✚', '◐', '✿', '☾', '⬢', '✦'];

  // ---------- the chapter scenes ----------
  const world = new THREE.Group();
  scene.add(world);
  const room = new THREE.Group();
  world.add(room);
  const LOOKS = {
    lab: { bg: '#cfe3ee', hemiSky: '#ffffff', hemiGround: '#8aa0b0', hemi: 0.8, sun: '#ffffff', sunI: 1.6, a: '#7fe6ff', b: '#c3a6ff', acc: 8, exp: 0.9, table: '#34404c', bundle: 'lab', floor: ['floorFull', 3.2, 0.85], walls: ['wall', 'wallWindow', 0.9] },
    juice: { bg: '#ffe2c4', hemiSky: '#fff6e8', hemiGround: '#a8744a', hemi: 0.8, sun: '#fff0d8', sunI: 2.0, a: '#ffb347', b: '#ff6f91', acc: 10, exp: 0.92, table: '#f4a259', bundle: 'juice', floor: ['floorFull', 3.2, 0.8], walls: ['wall', 'wallWindow', 0.85] },
    alchemy: { bg: '#1c1430', hemiSky: '#b8a8ff', hemiGround: '#2a1a20', hemi: 0.5, sun: '#ffcf8a', sunI: 1.5, a: '#ff7a2a', b: '#9b4dff', acc: 30, exp: 0.95, table: '#5a3a22', bundle: 'alchemy', floor: ['floorFull', 3.2, 0.45], walls: ['wall', 'wallWindow', 0.4], glow: 0.55 },
    space: { bg: '#05060f', hemiSky: '#9ab0ff', hemiGround: '#141828', hemi: 0.55, sun: '#e0e8ff', sunI: 1.6, a: '#22e6ff', b: '#ff4fd8', acc: 34, exp: 0.95, table: '#3a4254', bundle: 'space', stars: true },
    pirate: { bg: '#7cc8f0', hemiSky: '#e8f8ff', hemiGround: '#c8a060', hemi: 0.75, sun: '#fff0d0', sunI: 1.6, a: '#ffd06a', b: '#4ad8ff', acc: 6, exp: 0.82, table: '#8a5a32', bundle: 'pirate', ground: '#d9bd84', sea: '#2a9ad8' },
    winter: { bg: '#cfe0f4', hemiSky: '#f4f8ff', hemiGround: '#9ab0c8', hemi: 0.75, sun: '#fff6e8', sunI: 1.5, a: '#ff6a6a', b: '#6ad5ff', acc: 10, exp: 0.8, table: '#7a4a2a', bundle: 'winter', ground: '#dde6f0' },
  };
  // props: [model, x, z, rotY, height, y]; the table is about 14 wide and 6 deep around the middle, the camera looks from +z
  const PROPS = {
    lab: [['LabDesk_ColonelCthulu', -11, -9, 0, 3.4], ['LabDesk_ColonelCthulu', 11, -9, 0, 3.4], ['BlocksLabEquipment_DonCarson', -11, -9, 0.3, 3, 3.4],
      ['Microscope_Username12', 10, -9, -0.5, 1.8, 3.4], ['ErlenmeyerFlask_PolyByGoogle', 12.6, -8.6, 0, 1.6, 3.4], ['bookcaseClosed', -3.5, -12, 0, 7],
      ['books', -3.5, -12, 0, 0.8, 4.2], ['LabTable_Ali12', 4, -12, 0, 3.6], ['Beaker_PolyByGoogle', 2.8, -11.6, 0, 1.2, 3.6], ['ErlenmeyerFlask2_PolyByGoogle', 4.6, -11.8, 0, 1.4, 3.6],
      ['ScienceTubes_RyanDonaldson', 6, -11.6, 0, 0.9, 3.6], ['pottedPlant', -15, -6, 0, 4], ['chairDesk', 15, -5, -0.8, 3.4], ['LabEquipment_MattBower', 9.5, -8.4, 0.3, 1.6, 3.4]],
    juice: [['kitchenBar', -12, -9, 0, 3.6], ['kitchenBarEnd', -8.2, -9, 0, 3.6], ['kitchenFridgeLarge', 14, -11, 0, 7.5], ['kitchenCabinet', 9, -11, 0, 3.6], ['kitchenCabinetUpper', 9, -11.4, 0, 2.6, 6],
      ['kitchenBlender', 9, -10.6, 0, 1.4, 3.6], ['stoolBar', -12, -6.4, 0, 2.6], ['stoolBar', -8.6, -6.4, 0.4, 2.6], ['cocktail', -12.4, -9, 0, 1, 3.6], ['frappe', -10.6, -8.8, 0, 1, 3.6],
      ['pineapple', -9, -9, 0.6, 1.2, 3.6], ['watermelon', 3, -11, 0, 1.4, 0], ['orange', -3, -11, 0, 0.8, 0], ['pottedPlant', -16, -5, 0, 4.5], ['plantSmall1', 16, -4, 0, 2]],
    alchemy: [['JarShelf_DonCarson', -10, -11, 0, 7], ['WizardTable_MarioTofani', 10.5, -9, -0.3, 3.6], ['Cauldron_Quaternius', -12, -4, 0.5, 2.6, 0, 'glow'],
      ['bookcaseOpen', 1, -12.5, 0, 7.5], ['books', 1, -12.4, 0, 0.9, 3.8], ['MagicPotions_MiniPoly', 10, -9, 0, 1.2, 3.6, 'glow'], ['PotionBottle_Quaternius', 13.5, -5, 0, 1.4, 0, 'glow'],
      ['PotionBottle2_Quaternius', -15, -7, 0.3, 1.4, 0, 'glow'], ['Jars_KayLousberg', 5.5, -11.5, 0, 1.6, 0], ['lantern', -5, -12, 0, 2.2, 0, 'glow'],
      ['hanukkah-menorah-candles', 15, -9, 0, 1.6, 0, 'glow']],
    space: [['corridor_window', -8, -12, 0, 6, 0, null, 8], ['corridor_window', 0, -12, 0, 6, 0, null, 8], ['corridor_window', 8, -12, 0, 6, 0, null, 8],
      ['desk_computer', -12, -7, 0.4, 2.6], ['desk_computerScreen', 12, -7, -0.4, 2.6], ['desk_chair', 11, -4.5, 2.6, 2.2], ['machine_generator', -16, -4, 0, 4],
      ['machine_wireless', 16, -6, 0, 4.5], ['astronautA', -13.5, -4.5, 0.6, 3], ['alien', 14.5, -3.2, -0.6, 2], ['barrels', -6, -9.5, 0, 2], ['rock_crystals', 6, -9.5, 0, 1.6, 0, 'glow'],
      ['platform_large', 0, 0, 0, 0.6, -0.6, null, 34]],
    pirate: [['ship-pirate-medium', 4, -36, 0.4, 10], ['palm-detailed-bend', -14, -9, 0.6, 9], ['palm-straight', 15, -10, 0, 10], ['palm-detailed-bend', 18, -4, 2.5, 8],
      ['chest', -11, -5, 0.4, 1.8], ['barrel', 11, -5, 0, 2], ['crate-bottles', 12.8, -6.6, 0.3, 1.6], ['crate', -13.4, -6.6, 0.2, 1.8], ['cannon', -6, -10, 0.4, 2],
      ['rocks-sand-a', 8, -12, 0, 1.6], ['patch-sand-foliage', -6, -6, 0, 0.6], ['flag-pirate', 8, -9, 0, 5], ['structure-platform-dock', 0, -18, 0, 2, -1.5, null, 12],
      ['bottle-large', -9.5, -4.4, 0.6, 1.2]],
    winter: [['cabin-wall', -8, -12, 0, 7, 0, null, 8], ['cabin-window-large', 0, -12, 0, 7, 0, null, 8], ['cabin-wall-wreath', 8, -12, 0, 7, 0, null, 8],
      ['tree-decorated-snow', -15, -8, 0, 9], ['tree-snow-a', 16, -9, 0, 8], ['tree-snow-b', 19, -4, 0.5, 6], ['snowman-hat', 12, -5, -0.4, 3.4], ['present-a-cube', -11, -4.5, 0.3, 1.4],
      ['present-b-round', -12.6, -6, 0, 1.6], ['present-a-rectangle', -10, -6.4, 0.6, 1.2], ['sled-long', 14, -1, 1.2, 1.4], ['lantern', -6, -10, 0, 2.2, 0, 'glow'],
      ['lights-colored', 0, -11.4, 0, 1, 7.4, 'glow', 11], ['candy-cane-red', 9, -9, 0, 2.6], ['gingerbread-man', -8, -8.5, 0.3, 1.4]],
  };
  const FLOOR_Y = -4;
  const tableGroup = new THREE.Group();
  world.add(tableGroup);
  let starField = null;
  function buildRoom(lookName) {
    room.clear();
    const L = LOOKS[lookName];
    const K = Object.assign({}, kit.common || {}, kit[L.bundle] || {});
    const ground = new THREE.Mesh(new THREE.CircleGeometry(140, 48), new THREE.MeshStandardMaterial({ color: L.ground || L.bg, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = FLOOR_Y - (L.floor ? 0.3 : 0);
    ground.receiveShadow = true;
    room.add(ground);
    if (L.sea) {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(300, 140), new THREE.MeshStandardMaterial({ color: L.sea, roughness: 0.2, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, FLOOR_Y - 0.4, -90);
      room.add(sea);
    }
    const fsrc = L.floor && K[L.floor[0]];
    if (fsrc) tileFloor(fsrc, L.floor[1], L.floor[2]);
    if (L.walls && K[L.walls[0]]) {
      // a back wall of Kenney wall pieces with windows
      for (let i = -5; i <= 5; i++) {
        const name = Math.abs(i) % 3 === 1 ? L.walls[1] : L.walls[0];
        const o = modelCopy(K[name], 4.4);
        o.position.set(i * 4.4, FLOOR_Y, -14.5);
        o.scale.y = 2.2;
        tint(o, L.walls[2]);
        room.add(o);
      }
    }
    for (const pr of PROPS[lookName] || []) {
      const [name, x, z, rot, h, y = 0, glow, w] = pr;
      if (!K[name]) continue;
      const o = w ? modelCopy(K[name], w) : modelCopy(K[name], h, { byHeight: true });
      o.position.set(x, FLOOR_Y + y, z);
      o.rotation.y = rot;
      if (glow) o.userData.glow = true;
      room.add(o);
    }
    if (starField) { scene.remove(starField); starField = null; }
    if (L.stars) {
      const g = new THREE.BufferGeometry(), pts = [];
      for (let i = 0; i < 700; i++) { const a = rand(-2.6, -0.5), e = rand(-0.1, 1.2), r = 120; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      starField = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.8, color: '#cfe0ff', fog: false }));
      scene.add(starField);
    }
  }
  function tileFloor(src, size, dim) {
    const parts = baked(src);
    const box = new THREE.Box3();
    for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
    const sx = size / (box.max.x - box.min.x), sz = size / (box.max.z - box.min.z);
    const n = 14, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(sx, sx, sz);
    for (const p of parts) {
      const mat = p.m.clone();
      mat.color.multiplyScalar(dim || 1);
      const inst = new THREE.InstancedMesh(p.g, mat, n * n);
      let k = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        m4.compose(new THREE.Vector3((i - n / 2 + 0.5) * size - (box.min.x + box.max.x) / 2 * sx, FLOOR_Y - box.max.y * sx, (j - n / 2 - 2) * size - (box.min.z + box.max.z) / 2 * sz), q, sc);
        inst.setMatrixAt(k++, m4);
      }
      inst.receiveShadow = true;
      room.add(inst);
    }
  }
  function tint(o, k) {
    o.traverse((m) => {
      if (!m.isMesh) return;
      m.material = [].concat(m.material).map((x) => { const c = x.clone(); c.color.multiplyScalar(k); return c; });
      if (m.material.length === 1) m.material = m.material[0];
    });
  }
  function setLook(name) {
    const L = LOOKS[name] || LOOKS.lab;
    S.look = name;
    scene.background.set(L.bg);
    scene.fog.color.set(L.bg);
    hemi.color.set(L.hemiSky);
    hemi.groundColor.set(L.hemiGround);
    hemi.intensity = L.hemi;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    accentA.color.set(L.a);
    accentB.color.set(L.b);
    accentA.intensity = accentB.intensity = L.acc;
    renderer.toneMappingExposure = L.exp;
    buildRoom(name);
    // lanterns, candles and crystals glow
    room.traverse((o) => {
      if (!o.isMesh) return;
      let glow = false;
      for (let p = o; p; p = p.parent) if (p.userData.glow) { glow = true; break; }
      if (!glow) return;
      o.material = [].concat(o.material).map((m) => m.clone());
      if (o.material.length === 1) o.material = o.material[0];
      for (const m of [].concat(o.material)) if (m.emissive) { m.emissive.copy(m.color).lerp(new THREE.Color('#ff9a3a'), 0.3); m.emissiveIntensity = L.glow || 0.6; }
    });
    buildTable();
  }

  // ---------- the tubes on the table ----------
  const board = new THREE.Group(); // racks and tubes
  world.add(board);
  let tubeObjs = []; // per tube: { root, glass, units: [mesh], hit, base: Vector3, labels }
  let rowsInfo = { perRow: 1, rows: 1, w: 4, d: 2 };
  const SPACING = 1.05, ROW_DZ = 1.9, ROW_DY = 2.9;
  function tableSize() { return { w: Math.max(rowsInfo.w + 3, 10), d: Math.max(rowsInfo.d + 2.4, 4.6) }; }
  function buildTable() {
    tableGroup.clear();
    const L = LOOKS[S.look] || LOOKS.lab;
    const { w, d } = tableSize();
    const top = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, 0.35, d),
      new THREE.MeshPhysicalMaterial({ color: L.table, roughness: 0.55, clearcoat: 0.4, map: greyMap, envMapIntensity: ENV_I }));
    top.position.set(0, -0.175, -rowsInfo.d / 2 + 0.2);
    top.receiveShadow = true;
    top.castShadow = true;
    tableGroup.add(top);
    const legM = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.table).multiplyScalar(0.55), roughness: 0.6, map: greyMap });
    const legH = -0.35 - FLOOR_Y;
    const legG = blockGeometry(kit.common.colored_block_blue, 0.45, legH, 0.45);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legG, legM);
      leg.position.set(sx * (w / 2 - 0.5), FLOOR_Y + legH / 2, top.position.z + sz * (d / 2 - 0.5));
      leg.castShadow = true;
      tableGroup.add(leg);
    }
  }
  const rackMat = () => {
    const r = RACKS.find((x) => x.id === save.rack) || RACKS[0];
    return new THREE.MeshPhysicalMaterial({ color: r.col, roughness: r.metal ? 0.3 : 0.6, metalness: r.metal ? 0.85 : 0, clearcoat: 0.3, envMapIntensity: ENV_I });
  };
  // where tube i stands: rows of up to perRow tubes, back rows higher on a step
  function layoutTubes(n) {
    const aspect = window.innerWidth / window.innerHeight;
    let perRow;
    if (aspect < 0.8) perRow = n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    else if (aspect < 1.3) perRow = n <= 6 ? n : Math.ceil(n / 2);
    else perRow = n <= 8 ? n : Math.ceil(n / 2);
    const rows = Math.ceil(n / perRow);
    rowsInfo = { perRow, rows, w: perRow * SPACING, d: (rows - 1) * ROW_DZ + 1 };
    const pos = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / perRow), inRow = Math.min(perRow, n - r * perRow), k = i - r * perRow;
      const back = rows - 1 - r; // the first row is the back row
      pos.push(new THREE.Vector3((k - (inRow - 1) / 2) * SPACING, back * ROW_DY, -back * ROW_DZ));
    }
    return pos;
  }
  function buildBoard() {
    board.clear();
    const n = st.tubes.length;
    const pos = layoutTubes(n);
    const rm = rackMat();
    // racks of three holes, and a step under each back row
    const rows = rowsInfo.rows;
    for (let r = 0; r < rows; r++) {
      const ids = pos.map((p, i) => i).filter((i) => Math.floor(i / rowsInfo.perRow) === r);
      const back = rows - 1 - r;
      const y = back * ROW_DY, z = -back * ROW_DZ;
      for (let k = 0; k < ids.length; k += 3) {
        const grp = ids.slice(k, k + 3);
        const cx = grp.reduce((a, i) => a + pos[i].x, 0) / grp.length;
        const rack = modelCopy(kit.common.PotionHolder_CreativeTechLab, SPACING * 3, { material: rm });
        rack.position.set(grp.length === 3 ? cx : pos[grp[0]].x + SPACING, y, z);
        if (grp.length < 3) rack.position.x = pos[grp[0]].x + SPACING;
        board.add(rack);
      }
      if (back > 0) {
        const xs = ids.map((i) => pos[i].x);
        const w = Math.max(...xs) - Math.min(...xs) + SPACING * 1.6;
        const step = new THREE.Mesh(blockGeometry(kit.common.colored_block_blue, w, y, 1.4), rm);
        step.position.set((Math.max(...xs) + Math.min(...xs)) / 2, y / 2, z);
        step.castShadow = step.receiveShadow = true;
        board.add(step);
      }
    }
    tubeObjs = st.tubes.map((t, i) => makeTube(t, i, pos[i]));
    buildTable();
  }
  function makeTube(t, i, base) {
    const root = new THREE.Group();
    root.position.copy(base);
    const sy = t.cap / st.C;
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.scale.y = sy;
    glass.renderOrder = 2;
    root.add(glass);
    // a wider invisible cylinder catches taps
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(SPACING * 0.48, SPACING * 0.48, TUBE_H * sy + 0.6, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = TUBE_H * sy / 2;
    hit.userData.tube = i;
    root.add(hit);
    const liquid = new THREE.Group();
    root.add(liquid);
    board.add(root);
    const o = { i, root, glass, liquid, hit, base: base.clone(), sy, units: [], deco: new THREE.Group() };
    root.add(o.deco);
    fillTube(o, t);
    return o;
  }
  const unitH = () => (IN_TOP - IN_BOTTOM) / st.C;
  // the liquid units of a tube, from the state
  function fillTube(o, t) {
    o.liquid.clear();
    o.deco.clear();
    o.units = [];
    const h = unitH();
    t.u.forEach((c, k) => {
      const hidden = t.h[k];
      const m = new THREE.Mesh(unitGeo(h, k === 0), hidden ? hiddenMat : liquidMat(c));
      m.position.y = IN_BOTTOM * o.sy + k * h;
      m.renderOrder = 1;
      o.liquid.add(m);
      o.units.push(m);
      if (hidden || save.settings.symbols) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(hidden ? '?' : SYMBOLS[c], hidden ? '#cfd4ff' : 'rgba(0,0,0,.55)'), depthWrite: false, transparent: true }));
        sp.scale.setScalar(h * 0.62);
        sp.position.set(0, m.position.y + h * 0.5, IN_R + 0.02);
        sp.renderOrder = 3;
        o.deco.add(sp);
      }
    });
    o.glass.material = S.sel >= 0 && S.sel === o.i ? glassSel : S.hint && S.hint.includes(o.i) ? glassHint : G.full(st, t) ? glassDone : glassMat;
    if (t.lock) {
      const lock = modelCopy(kit.common.lock, 0.7, { byHeight: true });
      lock.position.set(0, TUBE_H * o.sy * 0.45, TUBE_R + 0.12);
      o.deco.add(lock);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(String(t.lock), '#1a1238', '#ffd34d'), depthWrite: false }));
      sp.scale.setScalar(0.5);
      sp.position.set(0.32, TUBE_H * o.sy * 0.45 + 0.6, TUBE_R + 0.2);
      sp.renderOrder = 4;
      o.deco.add(sp);
    }
    if (G.full(st, t)) {
      // a cap on a finished tube
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(TUBE_R * 1.08, TUBE_R * 1.08, 0.16, 20), liquidMat(t.u[0]));
      cap.position.y = TUBE_H * o.sy + 0.02;
      o.deco.add(cap);
    }
  }
  function refreshTubes() {
    st.tubes.forEach((t, i) => { if (tubeObjs[i]) fillTube(tubeObjs[i], t); });
  }

  // ---------- layout: the tubes framed by the camera ----------
  const camTarget = new THREE.Vector3();
  let camDist = 14, camSnap = true;
  const viewTarget = new THREE.Vector3();
  let viewDist = 14, menuShift = 0;
  const PITCH = THREE.MathUtils.degToRad(16);
  function layout() {
    const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // a new aspect may need another arrangement of the tubes
    if (st.tubes.length && S.state !== 'menu') {
      const before = rowsInfo.perRow;
      layoutTubes(st.tubes.length);
      if (rowsInfo.perRow !== before && !S.busy) buildBoard();
    }
    const pts = [];
    for (const o of tubeObjs) for (const dx of [-0.5, 0.5]) for (const dy of [0, TUBE_H * o.sy + 0.7]) pts.push(new THREE.Vector3(o.base.x + dx * SPACING, o.base.y + dy, o.base.z));
    if (!pts.length) pts.push(new THREE.Vector3(-3, 0, 0), new THREE.Vector3(3, 3, 0));
    const box = new THREE.Box3().setFromPoints(pts);
    camTarget.copy(box.getCenter(new THREE.Vector3()));
    const top = 1 - 2 * (isTouch && aspect < 1 ? 128 : 104) / h, bottom = -1 + 2 * (aspect < 1 ? 100 : 90) / h;
    const fits = (d) => {
      placeCam(d, 0);
      camera.updateMatrixWorld(true);
      let minY = 9, maxY = -9, minX = 9, maxX = -9;
      for (const p of pts) { const v = p.clone().project(camera); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      return { ok: maxY <= top && minY >= bottom && maxX <= 0.94 && minX >= -0.94, minY, maxY };
    };
    const up = new THREE.Vector3(0, Math.cos(PITCH), -Math.sin(PITCH));
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let pass = 0; pass < 3; pass++) {
      let lo = 3, hi = 90;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
      camDist = Math.max(hi, 12.5); // a board of few tubes must not fill the whole screen
      const f = fits(camDist);
      camTarget.addScaledVector(up, -((top + bottom) / 2 - (f.maxY + f.minY) / 2) / 2 * camDist * tanH);
    }
    sun.position.set(-8, 22, 14);
    sun.target.position.set(0, 0, -1);
    accentA.position.set(-9, 6, 5);
    accentB.position.set(9, 6, 4);
  }
  function placeCam(d, yaw, tg = camTarget) {
    camera.position.set(tg.x + Math.sin(yaw) * Math.cos(PITCH) * d, tg.y + Math.sin(PITCH) * d, tg.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(tg);
  }
  function placeCamera(dt) {
    const menu = S.state === 'menu';
    const yaw = menu ? Math.sin(clock.elapsedTime * 0.15) * 0.25 : 0;
    const d = camDist * (menu ? 1.25 : 1);
    if (camSnap) { viewDist = d; viewTarget.copy(camTarget); camSnap = false; }
    else { const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5); viewDist += (d - viewDist) * k; viewTarget.lerp(camTarget, k); }
    placeCam(viewDist, yaw, viewTarget);
    // the menu's table of buttons sits at the bottom left of wide screens: lift the tubes up and a little to the right
    const w = window.innerWidth, h = window.innerHeight, want = menu && w > 760 && w > h ? 1 : 0;
    menuShift += (want - menuShift) * (1 - Math.exp(-Math.min(dt, 0.1) * 6));
    if (menuShift > 0.002) camera.setViewOffset(w, h, -menuShift * w * 0.06, menuShift * h * 0.14, w, h);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    if (S.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * S.shake;
      camera.position.y += (Math.random() - 0.5) * S.shake;
      S.shake = Math.max(0, S.shake - dt * 2.5);
    }
  }

  // ---------- particles ----------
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
  const pMat = new THREE.PointsMaterial({ size: 0.22, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  function burst(pos, color, n = 14, speed = 3) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * speed * u, vy: rand(2, 5), vz: Math.sin(a) * speed * u, life: rand(0.45, 0.85), t: 0,
        r: Math.min(1, c.r * 1.5), g: Math.min(1, c.g * 1.5), b: Math.min(1, c.b * 1.5) });
    }
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= 12 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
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

  // ---------- sound: glassy clinks, a pour gurgle and a light loop ----------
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
      musicBus.gain.value = save.settings.music ? 0.3 : 0;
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
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
    const melody = [0, 2, 4, 2, 5, 4, 2, 1, 0, 1, 2, 4, 5, 4, 2, 0];
    const bass = [48, 45, 41, 43];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const t = nextT - ctx.currentTime, s = step % 16, bar = Math.floor(step / 16) % 4;
        if (s % 4 === 0) tone(mtof(bass[bar]), 0.9, 'triangle', 0.05, t, null, musicBus);
        if (s % 2 === 0) tone(mtof(72 + SCALE[melody[(s + bar * 2) % 16]]), 0.25, 'sine', 0.045, t, null, musicBus);
        if (s % 4 === 2) tone(mtof(84 + SCALE[(bar + s) % 6]), 0.12, 'triangle', 0.02, t, null, musicBus);
        step++;
        nextT += 0.2;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.3 : 0; if (on) startMusic(); else stopMusic(); },
      // glass clinks
      select() { tone(2400, 0.08, 'sine', 0.09); tone(3600, 0.06, 'sine', 0.05, 0.01); },
      bad() { tone(180, 0.15, 'sawtooth', 0.08, 0, 130); },
      // a gurgle that rises as the tube fills
      pour(level) { for (let i = 0; i < 5; i++) tone(300 + level * 80 + i * 40 + Math.random() * 60, 0.07, 'sine', 0.08, i * 0.06, 500 + level * 90); },
      done() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(76 + s), 0.25, 'triangle', 0.12, i * 0.06)); tone(3200, 0.2, 'sine', 0.05, 0.25); },
      reveal() { tone(1500, 0.1, 'sine', 0.06); tone(2000, 0.12, 'sine', 0.05, 0.05); },
      unlock() { tone(900, 0.08, 'square', 0.06); tone(1400, 0.15, 'triangle', 0.08, 0.08); },
      hint() { tone(1320, 0.12, 'sine', 0.12); tone(1760, 0.18, 'sine', 0.1, 0.1); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 2, 4, 5, 7, 9, 12].forEach((s, i) => tone(mtof(72 + s), 0.3, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 2, 0].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.14, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | rush | daily
    level: null, look: 'lab', time: 0, limit: 0, started: false, score: 0, shake: 0, rescued: false, over: false,
    wave: 0, sel: -1, hint: null, hintUntil: 0, busy: false, usedHint: false, extraTube: false, moveCap: 0, tut: 0,
  };
  let st = { C: 4, n: 0, moves: 0, tubes: [] };
  let undos = [];

  // ---------- input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitTube(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(tubeObjs.map((o) => o.hit), false);
    return hits.length ? hits[0].object.userData.tube : -1;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play' || S.over || S.paused) return;
    sfx.init();
    const i = hitTube(e);
    if (i < 0) { if (S.sel >= 0) deselect(); return; }
    tapTube(i);
  });
  let hover = -1;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const i = S.state === 'play' && !S.over ? hitTube(e) : -1;
    if (i === hover) return;
    hover = i;
    renderer.domElement.style.cursor = i >= 0 ? 'pointer' : '';
  });

  // ---------- tapping and pouring ----------
  function lift(i, up) {
    const o = tubeObjs[i];
    if (!o) return;
    const y0 = o.root.position.y, y1 = o.base.y + (up ? 0.55 : 0);
    tween(0.12, (k) => { o.root.position.y = y0 + (y1 - y0) * ease(k); });
  }
  function deselect() { const i = S.sel; S.sel = -1; lift(i, false); refreshTubes(); }
  function tapTube(i) {
    if (S.busy) return;
    const t = st.tubes[i];
    if (t.lock) { sfx.bad(); wiggle(i); toast('🔒 ' + T('ncs_locked_n', { n: t.lock })); return; }
    if (S.sel < 0) {
      if (!t.u.length || G.full(st, t)) { sfx.bad(); wiggle(i); return; }
      S.sel = i;
      if (!S.started) S.started = true;
      sfx.select();
      lift(i, true);
      if (S.tut === 0) S.tut = 1;
      refreshTubes();
      renderHud();
      return;
    }
    if (S.sel === i) { deselect(); return; }
    const a = S.sel;
    if (!G.canPour(st, a, i)) {
      sfx.bad();
      wiggle(i);
      // tapping another tube with liquid picks that one instead
      if (st.tubes[i].u.length && !G.full(st, st.tubes[i])) { lift(a, false); S.sel = i; lift(i, true); sfx.select(); refreshTubes(); }
      return;
    }
    doPour(a, i);
  }
  function wiggle(i) {
    const o = tubeObjs[i];
    if (!o) return;
    const r = o.root;
    tween(0.3, (k) => { r.rotation.z = Math.sin(k * Math.PI * 5) * 0.08 * (1 - k); }, () => { r.rotation.z = 0; });
  }
  // the source tube flies over the target, tips, and its top units drain into the target
  function doPour(a, b) {
    undos.push(G.clone(st));
    if (undos.length > 80) undos.shift();
    const before = G.clone(st);
    const doneBefore = G.doneCount(st);
    const k = G.pour(st, a, b);
    S.sel = -1;
    S.hint = null;
    S.busy = true;
    S.tut = 2;
    save.stats.pours++;
    bump('pours', 1);
    const A = tubeObjs[a], B = tubeObjs[b];
    const side = A.base.x <= B.base.x ? -1 : 1; // pour from the left or the right of the target
    const from = A.root.position.clone();
    // tip the tube towards the target so that its mouth ends just above the target's mouth
    const tilt = side * 1.25, len = TUBE_H * A.sy;
    const over = new THREE.Vector3(B.base.x + Math.sin(tilt) * len, B.base.y + TUBE_H * B.sy + 0.75 - Math.cos(tilt) * len, B.base.z + 0.6);
    const colour = before.tubes[a].u[before.tubes[a].u.length - 1];
    const h = unitH();
    // the units that move
    const leaving = A.units.slice(A.units.length - k);
    const startLen = before.tubes[b].u.length;
    const growing = [];
    for (let j = 0; j < k; j++) {
      const m = new THREE.Mesh(unitGeo(h, startLen + j === 0), liquidMat(colour));
      m.position.y = IN_BOTTOM * B.sy + (startLen + j) * h;
      m.scale.y = 0.02;
      m.visible = false;
      m.renderOrder = 1;
      B.liquid.add(m);
      growing.push(m);
    }
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 10), liquidMat(colour));
    stream.visible = false;
    board.add(stream);
    tween(0.22, (q) => {
      const e = ease(q);
      A.root.position.lerpVectors(from, over, e);
      A.root.rotation.z = tilt * e;
    }, () => {
      sfx.pour(startLen);
      // the liquid falls from the mouth of the tipped tube into the target
      const mouth = new THREE.Vector3(0, TUBE_H * A.sy, 0).applyEuler(A.root.rotation).add(A.root.position);
      const bottomY = B.base.y + IN_BOTTOM * B.sy + startLen * h;
      stream.position.set(B.base.x, (mouth.y + bottomY) / 2, B.base.z);
      stream.scale.y = Math.max(0.1, mouth.y - bottomY);
      stream.visible = true;
      tween(0.32, (q) => {
        // never scale a mesh to 0: its normals turn to NaN and the bloom smears them into black flashes
        leaving.forEach((m, j) => { const kk = Math.min(1, Math.max(0, q * k - (k - 1 - j))); m.scale.y = Math.max(0.02, 1 - kk); m.visible = kk < 0.98; });
        growing.forEach((m, j) => { const kk = Math.min(1, Math.max(0, q * k - j)); m.scale.y = Math.max(0.02, kk); m.visible = kk > 0.02; });
        const lvl = B.base.y + IN_BOTTOM * B.sy + (startLen + q * k) * h;
        stream.position.y = (mouth.y + lvl) / 2;
        stream.scale.y = Math.max(0.05, mouth.y - lvl);
      }, () => {
        stream.visible = false;
        board.remove(stream);
        tween(0.2, (q) => {
          const e = ease(q);
          A.root.position.lerpVectors(over, A.base, e);
          A.root.rotation.z = tilt * (1 - e);
        }, () => {
          A.root.rotation.z = 0;
          A.root.position.copy(A.base);
          S.busy = false;
          afterPour(a, b, before, doneBefore);
        });
      });
    });
    renderHud();
  }
  function afterPour(a, b, before, doneBefore) {
    // hidden units that came to the top
    const shown = before.tubes[a].h.filter((x) => x).length - st.tubes[a].h.filter((x) => x).length;
    if (shown > 0) {
      save.stats.reveals += shown;
      bump('reveals', shown);
      sfx.reveal();
      const o = tubeObjs[a];
      burst(new THREE.Vector3(o.base.x, o.base.y + IN_BOTTOM + st.tubes[a].u.length * unitH(), o.base.z), '#cfd4ff', 10, 1.5);
    }
    // locks that opened
    before.tubes.forEach((t, i) => {
      if (t.lock && !st.tubes[i].lock) {
        save.stats.locks++;
        sfx.unlock();
        const o = tubeObjs[i];
        burst(new THREE.Vector3(o.base.x, o.base.y + TUBE_H * 0.5, o.base.z + 0.3), '#ffd34d', 18, 2);
        toast('🔓 ' + T('ncs_unlocked'));
      }
    });
    refreshTubes();
    const done = G.doneCount(st);
    if (done > doneBefore) {
      save.stats.tubes += done - doneBefore;
      bump('tubes', done - doneBefore);
      sfx.done();
      const o = tubeObjs[b];
      const pal = PALETTES.find((p) => p.id === save.palette) || PALETTES[0];
      burst(new THREE.Vector3(o.base.x, o.base.y + TUBE_H + 0.2, o.base.z), pal.c[st.tubes[b].u[0] % 12], 26, 2.6);
      if (S.mode === 'rush') { S.score += 10 * (done - doneBefore); S.limit += 2; }
    }
    renderHud();
    if (G.won(st)) { S.over = true; setTimeout(() => boardDone(), 500 * ANIM + 50); return; }
    if (S.moveCap && st.moves >= S.moveCap) { S.over = true; setTimeout(() => finish({ win: false, reason: T('ncs_lose_moves') }), 500 * ANIM); return; }
    checkStuck();
  }
  function checkStuck() {
    if (S.over || !G.stuck(st)) return;
    S.over = true;
    setTimeout(() => offerRescue(), 450 * ANIM);
  }

  // ---------- boosters ----------
  function useHint() {
    if (S.state !== 'play' || S.over || S.busy) return;
    const sol = G.solve(st, 20000);
    if (!sol || !sol.length) { toast(T('ncs_hint_none')); sfx.bad(); return; }
    if (!payBooster('hint', HINT_COST)) return;
    if (!S.started) S.started = true;
    S.usedHint = true;
    save.stats.hints++;
    if (S.sel >= 0) { lift(S.sel, false); S.sel = -1; }
    S.hint = sol[0];
    S.hintUntil = clock.elapsedTime + 4;
    sfx.hint();
    refreshTubes();
    renderHud();
  }
  function useUndo() {
    if (S.state !== 'play' || S.over || S.busy) return;
    if (!undos.length) { toast(T('ncs_undo_none')); sfx.bad(); return; }
    if (!payBooster('undo', UNDO_COST)) return;
    const prev = undos.pop();
    // keep what was already seen: a hidden unit never moves, so it stays hidden only if it still is now
    prev.tubes.forEach((t, i) => { t.h = t.h.map((x, k) => x && st.tubes[i].h[k] === true); });
    prev.moves = st.moves + 1; // an undo counts as a move
    st = prev;
    if (S.sel >= 0) { lift(S.sel, false); S.sel = -1; }
    S.hint = null;
    refreshTubes();
    sfx.coin();
    renderHud();
  }
  function useTube() {
    if (S.state !== 'play' || S.busy) return;
    if (S.extraTube) { toast(T('ncs_tube_used')); sfx.bad(); return; }
    if (!payBooster('tube', TUBE_COST)) return;
    addTube();
  }
  function addTube() {
    S.extraTube = true;
    st.tubes.push({ cap: st.C, u: [], h: [], lock: 0 });
    if (S.sel >= 0) S.sel = -1;
    S.hint = null;
    buildBoard();
    layout();
    sfx.unlock();
    renderHud();
  }
  function payBooster(kind, cost) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= cost) save.coins -= cost;
    else { toast(T('ncs_not_enough')); sfx.bad(); return false; }
    saveGame();
    return true;
  }
  $('b-hint').onclick = () => useHint();
  $('b-undo').onclick = () => useUndo();
  $('b-tube').onclick = () => useTube();

  // ---------- starting runs ----------
  const rushSpec = (wave) => ({ n: Math.min(12, 3 + wave), C: 4, seed: hash('rush' + Math.random()), hidden: wave > 4 && wave % 2 === 1, spares: [{ cap: 4 }, { cap: 4 }],
    look: CHAPTERS[(wave - 1) % CHAPTERS.length].look });
  function dailySpec() {
    const day = Math.floor(new Date(dayStr() + 'T00:00:00').getTime() / 86400000);
    return { n: 10, C: 4, seed: hash('daily' + dayStr()), hidden: false, spares: [{ cap: 4 }, { cap: 4 }], look: CHAPTERS[day % CHAPTERS.length].look };
  }
  const bundleOf = (look) => LOOKS[look].bundle;
  function newDeal(spec) {
    return G.build(spec);
  }
  async function beginRun(mode, L) {
    const spec = L ? { n: L.colors, C: L.C, seed: L.seed, hidden: L.hidden, spares: L.spares, look: CHAPTERS[L.ch - 1].look } : mode === 'daily' ? dailySpec() : rushSpec(1);
    $('loading').classList.remove('hidden');
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    const deal = newDeal(spec);
    $('loading').classList.add('hidden');
    if (!deal) { toast('…'); return; }
    Object.assign(S, { state: 'play', mode, level: L || null, time: 0, started: false, score: 0, rescued: false, over: false, paused: false, wave: 1,
      sel: -1, hint: null, busy: false, usedHint: false, extraTube: false, tut: 0 });
    st = deal;
    S.moveCap = L && L.limit ? moveLimit(st.par) : 0;
    S.limit = mode === 'rush' ? 120 : 0;
    undos = [];
    if (S.look !== spec.look || !room.children.length) setLook(spec.look);
    buildBoard();
    layout();
    camSnap = true;
    introTubes();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('boosters').classList.remove('hidden');
    renderHud();
    sfx.init();
  }
  // the tubes drop into the racks one after another
  function introTubes() {
    tubeObjs.forEach((o, i) => {
      const y = o.base.y;
      o.root.position.y = y + 5;
      tween(0.35, (k) => { o.root.position.y = y + 5 * (1 - k) * (1 - k); }, null, i * 0.04);
    });
  }
  async function nextWave() {
    S.wave++;
    save.stats.waves = Math.max(save.stats.waves, S.wave - 1);
    const spec = rushSpec(S.wave);
    try { await loadBundle(bundleOf(spec.look)); } catch (e) { console.error(e); }
    if (S.state !== 'play') return;
    const deal = newDeal(spec);
    if (!deal) return;
    st = deal;
    S.limit += 25;
    undos = [];
    S.sel = -1;
    S.hint = null;
    S.extraTube = false;
    if (S.look !== spec.look) setLook(spec.look);
    buildBoard();
    layout();
    introTubes();
    S.over = false;
    renderHud();
  }
  function boardDone() {
    if (S.state !== 'play') return;
    if (S.mode === 'rush') {
      const bonus = 50 * S.wave;
      S.score += bonus;
      showCombo(T('ncs_wave_clear', { n: S.wave, p: bonus }), '#6bff9e');
      sfx.win();
      nextWave();
      return;
    }
    finish({ win: true });
  }
  function introHint() {
    const L = S.level;
    if (!L || st.moves >= 2) return null;
    if (L.tutorial) return S.tut === 0 ? T(isTouch ? 'ncs_tut1_touch' : 'ncs_tut1') : T('ncs_tut2');
    if (L.ch === 1 && L.n === 2) return T('ncs_tut3');
    if (L.n > 2) return null;
    return T(['', '', 'ncs_intro_hidden', 'ncs_intro_lock', 'ncs_intro_small', 'ncs_intro_moves', 'ncs_intro_mix'][L.ch]);
  }
  const startLevel = (L) => beginRun('level', L);

  // ---------- the end of a run ----------
  function finish(o) {
    if (S.state !== 'play') return;
    S.state = 'over';
    S.over = true;
    showHint(null);
    const L = S.level;
    let stars = 0, coins = 0, xp = 0, newStars = 0;
    const lines = [];
    const moves = st.moves;
    if (S.mode === 'level') {
      if (o.win) {
        stars = starsFor(st.par, moves);
        if (stars === 3) { save.stats.fast++; bump('fast', 1); }
        if (!S.usedHint) save.stats.nohint++;
        bump('wins', 1);
        const old = save.stars[L.id] || 0;
        const wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          newStars = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += newStars;
          bump('starsEarned', newStars);
          coins += newStars * 30;
          lines.push(T('ncs_stars_new', { n: newStars, c: newStars * 30 }));
        }
        if (!save.moves[L.id] || moves < save.moves[L.id]) save.moves[L.id] = moves;
        lines.push(T('ncs_par', { n: st.par + 1 }));
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 60 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('ncs_unlocked_ch', { t: T(c.key) })); });
        sfx.win();
      } else {
        coins += 5;
        xp += 15;
        sfx.lose();
      }
    } else if (S.mode === 'rush') {
      coins += Math.floor(S.score / 15) + 5;
      xp += Math.floor(S.score / 8) + 20;
      save.stats.rush++;
      save.stats.bestRush = Math.max(save.stats.bestRush, S.score);
      bump('rushScore', S.score);
      lines.push(T('ncs_waves', { n: S.wave - 1 }));
      sfx.lose();
    } else {
      if (o.win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('ncs_daily_bonus', { c: 100 })); }
        if (!save.daily.best || moves < save.daily.best) save.daily.best = moves;
        coins += 30;
        xp += 80;
        sfx.win();
      } else { coins += 5; xp += 15; sfx.lose(); }
    }
    const isBest = S.mode === 'rush' && S.score > save.best;
    if (isBest) save.best = S.score;
    addCoins(coins);
    const up = addXp(xp);
    if (up) lines.push(T('ncs_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('ncs_ach_done', { t: achName(a), c: a[2] }));
    saveGame();

    const label = $('r-label');
    if (S.mode === 'rush') { label.textContent = o.reason || T('ncs_over'); label.className = 'label'; }
    else { label.textContent = o.win ? (S.mode === 'daily' ? T('ncs_daily_done') : T('ncs_win')) : o.reason; label.className = 'label ' + (o.win ? 'win' : 'lose'); }
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-score').textContent = S.mode === 'rush' ? fmt(S.score) : o.win ? T('ncs_moves_n', { n: moves }) : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('ncs_new_best') : S.mode === 'daily' && save.daily.best ? T('ncs_daily_best', { n: save.daily.best })
      : S.mode === 'rush' ? T('ncs_best', { n: fmt(save.best) }) : L && save.moves[L.id] ? T('ncs_best_moves', { n: save.moves[L.id] }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && o.win ? LEVELS[LEVELS.indexOf(L) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('ncs_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' ? T('ncs_retry') : T('ncs_again');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('boosters').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(o, stars, moves);
    }, o.win ? 500 : 900);
  }
  // no pours left: a free extra tube once per run (if not used yet), else the run ends
  function offerRescue() {
    if (S.state !== 'play') return;
    if (S.rescued || S.extraTube) { finish({ win: false, reason: T('ncs_lose_stuck') }); return; }
    $('rs-title').textContent = T('ncs_lose_stuck');
    $('rs-text').textContent = T('ncs_rescue_text');
    $('rs-yes').textContent = T('ncs_rescue_yes');
    $('rs-no').textContent = T('ncs_rescue_no');
    $('rescue').classList.remove('hidden');
    S.paused = true;
    sfx.bad();
  }
  $('rs-yes').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    S.rescued = true;
    S.over = false;
    addTube();
  };
  $('rs-no').onclick = () => {
    $('rescue').classList.add('hidden');
    S.paused = false;
    finish({ win: false, reason: T('ncs_lose_stuck') });
  };
  function reportRun(o, stars, moves) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'rush') NP.report({ score: Math.floor(S.score), final: true });
      else if (S.mode === 'daily') { if (o.win) NP.report({ score: moves, board: 'neon-color-sort-daily', boardName: 'Neon Color Sort · ' + T('ncs_daily_t'), lower: true, win: true }); else NP.report({ win: false }); }
      else NP.report({ stars: o.win ? stars : 0, win: !!o.win, final: !o.win });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('ncs_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-color-sort-daily', name: 'Neon Color Sort · ' + T('ncs_daily_t') } : { id: 'neon-color-sort', name: 'Neon Color Sort' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginRun(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  function renderHud() {
    $('hud-coins').textContent = fmt(save.coins);
    const L = S.level;
    const done = G.doneCount(st);
    if (S.mode === 'level') {
      $('goal').innerHTML = `🧪 ${T('ncs_sorted', { a: done, b: st.n })}`;
      $('lvl-name').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
    } else if (S.mode === 'rush') {
      $('goal').innerHTML = `⚡ ${T('ncs_rush')} · ${T('ncs_wave', { n: S.wave })}`;
      $('lvl-name').textContent = T('ncs_sorted', { a: done, b: st.n });
    } else {
      $('goal').innerHTML = `📅 ${T('ncs_daily_t')}`;
      $('lvl-name').textContent = T('ncs_sorted', { a: done, b: st.n });
    }
    // the middle: moves (and the limit) in levels and the daily, the clock in Rush
    if (S.mode === 'rush') {
      $('clock').textContent = '⏳ ' + fmtTime(S.limit - S.time);
      $('score').textContent = fmt(S.score);
      $('score').style.display = '';
      $('best').textContent = T('ncs_best', { n: fmt(save.best) });
    } else {
      $('clock').textContent = S.moveCap ? `${st.moves}/${S.moveCap}` : String(st.moves);
      $('clock').classList.toggle('low', !!S.moveCap && S.moveCap - st.moves <= 3);
      $('score').textContent = T('ncs_moves');
      $('score').style.display = '';
      $('best').textContent = S.mode === 'level' ? T('ncs_par', { n: st.par + 1 }) : save.daily.date === dayStr() && save.daily.best ? T('ncs_daily_best', { n: save.daily.best }) : '';
    }
    const set = (id, kind, cost) => {
      const n = $(id).querySelector('.n');
      n.textContent = save.boosters[kind] > 0 ? save.boosters[kind] : cost;
      n.classList.toggle('cost', save.boosters[kind] <= 0);
    };
    set('b-hint', 'hint', HINT_COST);
    set('b-undo', 'undo', UNDO_COST);
    set('b-tube', 'tube', TUBE_COST);
    $('b-tube').classList.toggle('used', S.extraTube);
    if (S.state === 'play') showHint(introHint());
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
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- menu: a periodic table ----------
  function decorateMenuBoard() {
    // a half-sorted set of tubes waits on the table in the menu
    st = newDeal({ n: 6, C: 4, seed: hash(dayStr()), spares: [{ cap: 4 }, { cap: 4 }] }) || st;
    S.sel = -1;
    S.hint = null;
    buildBoard();
    layout();
  }
  function showMenu() {
    S.state = 'menu';
    S.over = true;
    document.body.classList.remove('playing');
    if (S.look !== 'lab' || !room.children.length) setLook('lab');
    decorateMenuBoard();
    camSnap = true;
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
    $('m-level').textContent = T('ncs_level_short', { n: li.level });
    $('m-xp').textContent = T('ncs_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('ncs_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('ncs_play');
    $('play-s').textContent = `${T(CHAPTERS[L.ch - 1].key)} · ${T('ncs_level_n', { id: L.id })}`;
    $('play-n').textContent = LEVELS.indexOf(L) + 1;
    $('endless-t').textContent = T('ncs_rush');
    $('daily-t').textContent = T('ncs_daily');
    $('nav-levels-t').textContent = T('ncs_nav_levels');
    $('nav-quests-t').textContent = T('ncs_nav_quests');
    $('nav-shop-t').textContent = T('ncs_nav_shop');
    $('nav-awards-t').textContent = T('ncs_nav_awards');
    $('nav-board-t').textContent = T('ncs_nav_board');
    const done = save.quests.list.filter((q) => q.p >= q.n).length;
    $('c-quests-t').textContent = '📋 ' + T('ncs_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < q.n) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('ncs_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('ncs_gift_t');
    $('c-gift-s').textContent = g.ready ? T('ncs_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('ncs_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('ncs_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('ncs_daily_best', { n: save.daily.best }) : T('ncs_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('clip-t').textContent = T('ncs_notes');
    $('credits').textContent = T('ncs_credits');
    $('p-title').textContent = T('ncs_pause');
    $('p-resume').textContent = T('ncs_resume');
    $('p-restart').textContent = T('ncs_restart');
    $('p-quit').textContent = T('ncs_quit');
    for (const [id, key] of [['home-btn', 'ncs_home'], ['hub-btn', 'ncs_all_games'], ['b-hint', 'ncs_boost_hint'], ['b-undo', 'ncs_boost_undo'], ['b-tube', 'ncs_boost_tube']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('ncs_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  $('playbtn').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('endless-btn').onclick = () => { sfx.init(); sfx.click(); beginRun('rush'); };
  $('daily-btn').onclick = () => { sfx.init(); sfx.click(); beginRun('daily'); };
  $('c-daily').onclick = () => { sfx.init(); sfx.click(); beginRun('daily'); };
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
      const ch = panelState.ch;
      let h = `<h2>🗺️ ${T('ncs_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += '</div>';
      h += `<p style="text-align:center;opacity:.8;margin:0 0 10px">${T('ncs_ch_new' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('ncs_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const s = save.stars[L.id] || 0, open = levelOpen(L);
        const tag = L.limit ? '🎯' : L.hidden ? '❔' : L.spares.some((x) => x.lock) ? '🔒' : L.spares.some((x) => x.cap < L.C) ? '🧫' : '';
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}">${open ? L.n : '🔒'}<small>${'★'.repeat(s)}${'☆'.repeat(open ? 3 - s : 0)}</small>${open && tag ? `<i class="tg">${tag}</i>` : ''}</button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('ncs_claimed') : T('ncs_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('ncs_quests_title')}</h2><h3>${T('ncs_daily_q')} <small style="opacity:.6;font-size:12px">${T('ncs_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('ncs_weekly_q')} <small style="opacity:.6;font-size:12px">${T('ncs_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      let h = `<h2>🛍️ ${T('ncs_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['colors', 'racks', 'boosters']) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${T('ncs_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('ncs_in_use') : owned ? T('ncs_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab === 'colors') for (const p of PALETTES) h += item('palette', p, T('ncs_pal_' + p.id), `<div class="sw">${p.c.slice(0, 8).map((c) => `<i style="background:${c}"></i>`).join('')}</div>`);
      if (tab === 'racks') for (const r of RACKS) h += item('rack', r, T('ncs_rack_' + r.id), `<div class="sw"><i style="background:${r.col};height:40%;align-self:flex-end"></i></div>`);
      if (tab === 'boosters') {
        for (const [kind, em, price] of [['hint', '💡', 100], ['undo', '↩️', 150], ['tube', '🧪', 250]]) {
          h += `<button class="item" data-booster="${kind}" data-price="${price}"><span class="em">${em}</span>${T('ncs_boost_' + kind)}<br><small><span class="coin"></span> ${price} · ${T('ncs_you_have', { n: save.boosters[kind] })}</small></button>`;
        }
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const list = { palette: PALETTES, rack: RACKS }[type], it = list.find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('ncs_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('ncs_bought'));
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
          const kind = b.dataset.booster, price = +b.dataset.price;
          if (save.coins < price) { toast(T('ncs_not_enough')); sfx.bad(); return; }
          save.coins -= price;
          save.boosters[kind] += kind === 'tube' ? 1 : 3;
          sfx.coin();
          saveGame();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('ncs_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const se = save.settings;
      const row = (key, label, on, a = T('ncs_on'), b = T('ncs_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('ncs_settings_title')}</h2>${row('sound', T('ncs_sound'), se.sound)}${row('music', T('ncs_music'), se.music)}
        ${row('symbols', T('ncs_symbols'), se.symbols)}${row('quality', T('ncs_quality'), se.quality === 'high', T('ncs_high'), T('ncs_low'))}${row('shake', T('ncs_shake'), se.shake)}
        <p style="font-size:12px;opacity:.7;text-align:center">${T('ncs_credits')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('ncs_reset')}</button></div>`;
      body.querySelectorAll('[data-set]').forEach((b) => {
        b.onclick = () => {
          const key = b.dataset.set;
          if (key === 'quality') se.quality = se.quality === 'high' ? 'low' : 'high';
          else se[key] = !se[key];
          if (key === 'sound') sfx.setSound(se.sound);
          if (key === 'music') { sfx.init(); sfx.setMusic(se.music); }
          if (key === 'quality') applyQuality();
          if (key === 'symbols') refreshTubes();
          saveGame();
          sfx.click();
          renderPanel();
        };
      });
      $('reset-btn').onclick = () => {
        if (!confirm(T('ncs_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyLookItems();
        closePanel();
      };
    }
  }
  function applyLookItems() {
    liquidMats.clear();
    buildBoard();
    layout();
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
    if (S.started && !confirm(T('ncs_home_confirm'))) return;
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
    } else if (S.state === 'play') {
      if (e.code === 'KeyH') useHint();
      else if (e.code === 'KeyZ' || e.code === 'Backspace') useUndo();
      else if (e.code === 'KeyT') useTube();
      else if (/^Digit[1-9]$/.test(e.code)) { const i = +e.code.slice(5) - 1; if (i < st.tubes.length) tapTube(i); }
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
    if (S.state === 'play' && S.started && !S.over && !S.paused) {
      S.time += dt;
      if (S.limit && S.time >= S.limit) {
        S.over = true;
        finish({ win: false, reason: T('ncs_time_up') });
      }
      if (S.mode === 'rush') {
        const txt = '⏳ ' + fmtTime(S.limit - S.time);
        if ($('clock').textContent !== txt) $('clock').textContent = txt;
        $('clock').classList.toggle('low', S.limit - S.time <= 10);
      }
    }
    // the hinted pair glows for a few seconds
    if (S.hint && t > S.hintUntil) { S.hint = null; refreshTubes(); }
    // the liquid in the menu sways a little
    if (S.state === 'menu') for (const o of tubeObjs) o.root.rotation.z = Math.sin(t * 1.2 + o.base.x) * 0.012;
    if (starField) starField.rotation.y = t * 0.004;
    placeCamera(dt);
    composer.render();
  }

  // ---------- start ----------
  window.addEventListener('resize', layout);
  setLook('lab');
  applyQuality();
  refreshQuests();
  showMenu();
  $('loading').classList.add('hidden');
  frame();
  // the other scenes load in the background
  for (const b of ['juice', 'alchemy', 'space', 'pirate', 'winter']) loadBundle(b).catch(() => { /* loaded again when needed */ });

  if (DEBUG) {
    window.NCS_DEBUG = {
      S, save, LEVELS, startLevel, beginRun, showMenu, openPanel, setLook, saveGame, finish, G, renderer, scene, camera, layout, kit, loadBundle,
      set anim(v) { ANIM = v; }, get st() { return st; }, tapTube, useHint, useUndo, useTube, offerRescue,
      tubeScreen(i) { const o = tubeObjs[i]; const v = o.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, TUBE_H * 0.5, 0)).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
      solveAll() { const sol = G.solve(st, 60000); if (!sol) return 'none'; for (const [a, b] of sol.slice(0, -1)) G.pour(st, a, b); buildBoard(); layout(); renderHud(); const [a, b] = sol[sol.length - 1]; tapTube(a); tapTube(b); return sol.length; },
      solve() { const sol = G.solve(st, 20000); if (sol && sol.length) { const [a, b] = sol[0]; tapTube(a); tapTube(b); } return sol && sol[0]; },
    };
  }
})();
