// Neon Penalty: a 3D penalty shootout. You shoot with a swipe and keep goal with a tap. A career of 48 matches in 6 cups, sudden death and a Daily Cup.
// 3D models: players by Kay Lousberg, pitch by tiko479, props by Kenney (CC0); stadium, goal and ball by Poly by Google (CC-BY, see models/CREDITS.txt),
// lighting from Poly Haven, packed into models/ by scripts/pack_models.py. The ball's flight, the keepers and the bot kickers are in penalty.js.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment, skeletonClone;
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
      import('three/addons/utils/SkeletonUtils.js'),
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    ({ RGBELoader } = mods[2]);
    ({ EffectComposer } = mods[3]);
    ({ RenderPass } = mods[4]);
    ({ UnrealBloomPass } = mods[5]);
    ({ OutputPass } = mods[6]);
    ({ RoomEnvironment } = mods[7]);
    skeletonClone = mods[8].clone;
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NPEN_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('npen_loading');

  // ---------- constants ----------
  const P = window.PEN;
  const { GOAL, BALL, SPOT, KEEPER_Z, seeded, clamp, lerp } = P;
  const { CHAPTERS, LEVELS, PER, DAILY, CLUBS } = window.NPEN_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);

  // the shop: kits (shirt, shorts, socks), balls (leather, patches, glow) and players (the head)
  const KITS = [
    { id: 'blue', c: ['#1f6bff', '#ffffff', '#1f6bff'], price: 0 }, { id: 'red', c: ['#e0243a', '#ffffff', '#e0243a'], price: 200 },
    { id: 'green', c: ['#12a854', '#0c3a22', '#12a854'], price: 350 }, { id: 'gold', c: ['#ffc21a', '#1c2a6a', '#ffc21a'], price: 600 },
    { id: 'night', c: ['#1a1a28', '#1a1a28', '#ff4fd8'], price: 900 }, { id: 'sky', c: ['#8ad8ff', '#ffffff', '#1c2a6a'], price: 1200 },
    { id: 'fire', c: ['#ff6a1a', '#8a1208', '#ffc21a'], price: 1800 }, { id: 'neon', c: ['#22f0e0', '#2a0a5a', '#ff4fd8'], price: 2600 },
  ];
  const BALLS = [
    { id: 'classic', a: '#ffffff', b: '#14141c', price: 0 }, { id: 'sun', a: '#ffd23a', b: '#2a2a3a', price: 300 }, { id: 'cherry', a: '#ffffff', b: '#e0243a', price: 500 },
    { id: 'ocean', a: '#d8f4ff', b: '#1f6bff', price: 800 }, { id: 'gold', a: '#ffc21a', b: '#8a5200', price: 1400, metal: 0.8 }, { id: 'lava', a: '#2a1410', b: '#ff5a1a', price: 2000, glow: 1.4 },
    { id: 'neon', a: '#14103a', b: '#22f0ff', price: 2800, glow: 1.6 },
  ];
  const PLAYERS = [
    { id: 'knight', name: 'Leo', price: 0 }, { id: 'rogue', name: 'Rosa', price: 0 }, { id: 'ranger', name: 'Rico', price: 500 }, { id: 'mage', name: 'Kai', price: 1000 }, { id: 'barbarian', name: 'Boris', price: 1600 },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonPenaltySave';
  const STAT_KEYS = ['goals', 'saves', 'corners', 'curls', 'kicks', 'games', 'duels', 'perfect', 'row', 'bestRow', 'levels', 'starsEarned', 'daily', 'bought'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, kit: 'blue', ball: 'classic', player: 'knight',
      owned: { kit: ['blue'], ball: ['classic'], player: ['knight', 'rogue'] },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {}, seen: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high' },
    };
  }
  let save = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && raw.v === 1) {
      const f = freshSave();
      save = Object.assign({}, f, raw);
      for (const k of ['stats', 'settings', 'owned']) save[k] = Object.assign(f[k], raw[k] || {});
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
    { id: 'goals', stat: 'goals', n: [8, 15, 25], key: 'npen_q_goals' },
    { id: 'saves', stat: 'saves', n: [3, 6, 10], key: 'npen_q_saves' },
    { id: 'corners', stat: 'corners', n: [3, 5, 8], key: 'npen_q_corners' },
    { id: 'duels', stat: 'duels', n: [2, 3, 4], key: 'npen_q_duels' },
    { id: 'stars', stat: 'starsEarned', n: [2, 4, 6], key: 'npen_q_stars' },
    { id: 'games', stat: 'games', n: [3, 5, 8], key: 'npen_q_games' },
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
    for (const e of done) toast('✅ ' + T('npen_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.goals >= 1, 30], ['goals50', (s) => s.goals >= 50, 150], ['goals250', (s) => s.goals >= 250, 400], ['goals1000', (s) => s.goals >= 1000, 1000],
    ['saves25', (s) => s.saves >= 25, 150], ['saves150', (s) => s.saves >= 150, 500], ['corners25', (s) => s.corners >= 25, 200], ['curls10', (s) => s.curls >= 10, 150],
    ['perfect', (s) => s.perfect >= 1, 100], ['row10', (s) => s.bestRow >= 10, 250], ['duels10', (s) => s.duels >= 10, 200], ['endless25', () => save.best >= 25, 300],
    ...CHAPTERS.map((c) => ['ch' + c.id, () => chapterDone(c.id), 150 + 50 * c.id, c]),
    ['stars72', () => totalStars() >= 72, 300], ['stars144', () => totalStars() >= LEVELS.length * 3, 1500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('npen_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('npen_ach_chapter_d') : T('npen_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('npen_ach_done', { t: achName(a), c: a[2] }));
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
  scene.fog = new THREE.Fog('#1a1238', 70, 260);
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 420);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.45, 0.96); // only emissive things glow
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight('#dfe8ff', '#4a3a5a', 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.8);
  sun.position.set(-13, 26, 20);
  sun.target.position.set(0, 0, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 15, bottom: -15, near: 1, far: 70 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);
  const accentA = new THREE.PointLight('#ff4fd8', 0, 60, 1.7);
  const accentB = new THREE.PointLight('#22e6ff', 0, 60, 1.7);
  scene.add(accentA, accentB);
  accentA.position.set(-17, 10, 2);
  accentB.position.set(17, 10, 2);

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
      if (window.NPEN_KIT) return resolve(window.NPEN_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NPEN_KIT ? resolve(window.NPEN_KIT) : reject(new Error('kit-data')));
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
    const files = ['players', 'fan', 'goal', 'pitch', 'stadium', 'ball', 'clips-General', 'clips-MovementBasic'];
    (await Promise.all(files.map(loadGlb))).forEach((g, i) => { kit[files[i]] = g; });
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
  const pMat = new THREE.PointsMaterial({ size: 0.22, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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
      if (!p.calm) p.vy -= 14 * dt;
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
    let noiseBuf = null;
    function noise() {
      if (noiseBuf) return noiseBuf;
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0, v = 0; i < d.length; i++) { v = v * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = v; }
      return noiseBuf;
    }
    // a light, bouncing marimba loop
    const prog = [[62, 66, 69, 74], [59, 62, 66, 71], [67, 71, 74, 79], [69, 73, 76, 81]], tune = [0, 1, 2, 3, 1, 2, 3, 2];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8, t = nextT - ctx.currentTime;
        if (s !== 3 && s !== 6) tone(mtof(ch[tune[(s + bar) % 8]]), 0.22, 'sine', 0.06, t, null, musicBus);
        if (s % 4 === 2) for (const m of ch.slice(1)) tone(mtof(m), 0.12, 'triangle', 0.018, t, null, musicBus);
        if (s === 0 || s === 4) tone(mtof(ch[0] - (s ? 17 : 24)), 0.3, 'triangle', 0.08, t, null, musicBus);
        step++;
        nextT += 0.17;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.28 : 0; if (on) startMusic(); else stopMusic(); },
      kick(p) { tone(150, 0.14, 'sine', 0.5, 0, 48); swish(0.45, 0.06, 500 + p * 700); swish(0.1, 0.35, 900); },
      bounce() { tone(110, 0.09, 'sine', 0.14, 0, 60); },
      post() { for (const [f, v] of [[523, 0.2], [1318, 0.12], [2217, 0.07]]) tone(f, 0.7, 'sine', v); swish(0.3, 0.05, 1800); },
      glove() { swish(0.5, 0.08, 420); tone(120, 0.1, 'sine', 0.3, 0, 60); },
      net() { swish(0.3, 0.28, 3200); },
      dive() { swish(0.14, 0.22, 700); },
      whistle() { for (const d of [0, 0.2]) { tone(2350, 0.14, 'square', 0.025, d, 2420); tone(2480, 0.14, 'sine', 0.05, d, 2560); } },
      // the crowd: a swell of noise, high and long for a goal, a short "ooh" otherwise
      crowd(v) {
        if (!ctx) return;
        const dur = 0.9 + v * 1.8, t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noise(); src.loop = true;
        f.type = 'bandpass'; f.Q.value = 0.7;
        f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(700 + v * 700, t + 0.25); f.frequency.linearRampToValueAtTime(500, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 + v * 0.4, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f).connect(g).connect(master);
        src.start(t); src.stop(t + dur + 0.05);
      },
      goal() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(72 + s), 0.2, 'triangle', 0.13, i * 0.07)); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.32, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- the pitch, the goal and the stands ----------
  // metres; the goal's mouth is on z = 0, the field goes towards +z (see penalty.js)
  const world = new THREE.Group();
  scene.add(world);
  const named = (file, name) => { let r = null; kit[file].scene.traverse((o) => { if (!r && o.name === name) r = o; }); return r; };
  const matOf = (root, name, f) => root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name.startsWith(name)) f(m, o); });
  const field = named('pitch', 'field');
  const grassMats = [];
  function stripe(m) { // mown stripes, across the pitch
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrass;').replace('#include <project_vertex>', '#include <project_vertex>\nvGrass = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrass;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat st = step(0.5, fract(vGrass.z / 11.0)); diffuseColor.rgb *= mix(0.8, 1.06, st) * (0.97 + 0.03 * sin(vGrass.x * 9.0) * sin(vGrass.z * 7.0));');
    };
  }
  matOf(field, 'Green', (m) => { m.roughness = 1; m.envMapIntensity = 0.25; stripe(m); grassMats.push(m); });
  const lineMats = [];
  matOf(field, 'White', (m) => { lineMats.push(m); m.color.set('#c8d2c8'); m.roughness = 1; m.envMapIntensity = 0.2; });
  field.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  world.add(field);
  // the grass around it: the same field again, much bigger and without its lines
  const around = field.clone();
  around.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name.startsWith('White')) { o.visible = false; return; }
    o.material = o.material.clone();
    stripe(o.material);
    grassMats.push(o.material);
  });
  around.scale.set(7, 1, 4);
  around.position.set(0, -0.06, -140);
  world.add(around);

  const goalRoot = new THREE.Group(), goalFrame = named('goal', 'frame'), goalNet = named('goal', 'net');
  goalRoot.add(goalFrame, goalNet);
  world.add(goalRoot);
  matOf(goalRoot, '', (m, o) => { m.envMapIntensity = 0.6; o.castShadow = true; });
  goalNet.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.material.transparent = true; } });
  const netMat = (() => { let m; goalNet.traverse((o) => { if (o.isMesh) m = o.material; }); return m; })();

  // cuts away the stands between the keeper's camera and the goal
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1000), CUT = [cutPlane];
  renderer.localClippingEnabled = true;
  const stadium = kit.stadium.scene;
  const stadMats = {};
  stadium.traverse((o) => { if (o.isMesh) { stadMats[o.material.name] = o.material; o.material.envMapIntensity = 0.3; o.material.roughness = 0.95; o.material.clippingPlanes = CUT; o.receiveShadow = false; } });
  stadium.position.y = -3.1; // brings the first rows down to the boards
  world.add(stadium);
  // glowing advert boards in front of the stands
  const boards = new THREE.Group(), boardMat = (() => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#0a0820'; g.fillRect(0, 0, 2048, 64);
    g.font = '900 44px "Segoe UI", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    ['#22e6ff', '#ff4fd8', '#ffd34d', '#6bff9e'].forEach((col, i) => { g.fillStyle = col; g.fillText(i % 2 ? '★ NEON MINI GAMES ★' : '⚽ NEON PENALTY ⚽', 256 + i * 512, 34); g.fillRect(i * 512 + 2, 58, 508, 6); });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.6, envMapIntensity: 0.2, clippingPlanes: CUT });
  })();
  for (const [x, z, r, w] of [[0, -6.4, 0, 52], [-27, 22, Math.PI / 2, 58], [27, 22, -Math.PI / 2, 58], [0, 60, Math.PI, 56]]) {
    const geo = new THREE.BoxGeometry(w, 1, 0.15), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 32);
    const m = new THREE.Mesh(geo, boardMat);
    m.position.set(x, 0.5, z); m.rotation.y = r; m.castShadow = true;
    boards.add(m);
  }
  world.add(boards);
  const bleacherSrc = named('pitch', 'bleacher');
  const bleachers = new THREE.Group();
  for (const [x, z, r, s] of [[-7.4, -9, Math.PI], [7.4, -9, Math.PI], [-31, 4, -Math.PI / 2], [-31, 19, -Math.PI / 2], [31, 4, Math.PI / 2], [31, 19, Math.PI / 2], [-21.6, -8.4, Math.PI * 0.94], [21.6, -8.4, -Math.PI * 0.94],
    [-29, 33, 0, 1.4], [-9.7, 35, 0, 1.4], [9.7, 35, 0, 1.4], [29, 33, 0, 1.4]]) { // the last row is what the keeper sees
    const b = bleacherSrc.clone();
    b.position.set(x, 0, z);
    b.rotation.y = r;
    if (s) b.scale.setScalar(s);
    bleachers.add(b);
  }
  matOf(bleachers, '', (m) => { m.envMapIntensity = 0.4; m.clippingPlanes = CUT; });
  world.add(bleachers);

  // ---------- the crowd: one light fan, drawn many times ----------
  const FAN_PARTS = [];
  kit.fan.scene.updateMatrixWorld(true);
  kit.fan.scene.traverse((o) => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); FAN_PARTS.push({ g, m: o.material }); } });
  const crowd = new THREE.Group();
  world.add(crowd);
  // places to sit: points on the flat tops of the seats
  function seatsOn(root, matName, near) {
    const spots = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.material.name.startsWith(matName)) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(o.matrixWorld);
        n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
        const area = n.length() / 2;
        if (n.normalize().y < 0.8) continue;
        for (let k = Math.floor(area / 1.1 + Math.random()); k > 0; k--) {
          let u = Math.random(), v = Math.random();
          if (u + v > 1) { u = 1 - u; v = 1 - v; }
          const p = new THREE.Vector3().copy(a).addScaledVector(ab, u).addScaledVector(ac, v);
          if (near(p)) spots.push(p);
        }
      }
    });
    return spots;
  }
  const SHIRTS = ['#ff4fd8', '#22e6ff', '#ffd23a', '#ff5a4a', '#6bff9e', '#ffffff', '#8a5cff', '#ff9a3a'], HAIRS = ['#2a1a10', '#5a3418', '#c89a4a', '#151518', '#8a3a1a', '#b8b8b8'], SKINS = ['#f0c8a0', '#d9a07c', '#a86a44', '#6a4028', '#e8b48c'];
  const crowds = {};
  function buildCrowd(name) {
    if (crowds[name]) return crowds[name];
    const max = save.settings.quality === 'low' ? 420 : 1300, g = new THREE.Group();
    let spots = name === 'stadium' ? seatsOn(stadium, 'seat', (p) => p.y < 22) : seatsOn(bleachers, 'Metal', () => true);
    spots.sort(() => Math.random() - 0.5);
    // the stands the cameras look at fill up first: behind the goal, then the far end
    if (name === 'stadium') { const w = (p) => (p.z < 0 ? Math.abs(p.x) * 0.5 + p.y : 34 + p.y - p.z * 0.16) + Math.abs(p.x * 7.3 % 1) * 16; spots = spots.map((p) => [w(p), p]).sort((a, b) => a[0] - b[0]).map((e) => e[1]); }
    // thin them out so that nobody sits inside somebody else
    const taken = new Set(), used = [];
    for (const p of spots) {
      const key = `${Math.round(p.x / 0.95)},${Math.round(p.y * 2)},${Math.round(p.z / 0.95)}`;
      if (taken.has(key)) continue;
      taken.add(key);
      used.push(p);
      if (used.length >= max) break;
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), col = new THREE.Color();
    for (let wave = 0; wave < 4; wave++) {
      const mine = used.filter((_, i) => i % 4 === wave), part = new THREE.Group();
      for (const { g: geo, m } of FAN_PARTS) {
        const im = new THREE.InstancedMesh(geo, m.clone(), mine.length);
        im.material.envMapIntensity = 0.3;
        im.material.clippingPlanes = CUT;
        im.frustumCulled = false;
        const tint = m.name === 'shirt' ? SHIRTS : m.name === 'hair' ? HAIRS : m.name === 'skin' ? SKINS : null;
        if (tint) im.material.color.set('#ffffff');
        mine.forEach((p, i) => {
          q.setFromAxisAngle(up, Math.atan2(-p.x, 8 - p.z) + (i % 5 - 2) * 0.08);
          im.setMatrixAt(i, m4.compose(p, q, s.setScalar(0.92 + (i % 7) * 0.025)));
          if (tint) im.setColorAt(i, col.set(tint[(i * 7 + wave * 3 + Math.floor(i / 9)) % tint.length]));
        });
        part.add(im);
      }
      g.add(part);
    }
    crowd.add(g);
    return (crowds[name] = g);
  }
  let cheer = 0; // 0 calm .. 1 everybody jumps
  function updateCrowd(dt, time) {
    cheer = Math.max(0, cheer - dt * 0.35);
    for (const g of crowd.children) if (g.visible) g.children.forEach((w, i) => { w.position.y = Math.abs(Math.sin(time * (2.2 + cheer * 4.5) + i * 1.7)) * (0.05 + cheer * 0.5); });
  }

  // ---------- looks: one for every cup ----------
  const LOOKS = {
    park: { bg: '#8fd0f4', grass: '#4fa83e', hemiSky: '#f0fbff', hemiGround: '#6a9a5a', hemi: 0.9, sun: '#fff0d0', sunI: 2.1, exp: 0.92, a: '#ffffff', acc: 0, stadium: false, seat: '#d8c020' },
    city: { bg: '#161a44', grass: '#2f8a3c', hemiSky: '#a8b4ff', hemiGround: '#2a3a4a', hemi: 0.75, sun: '#e4eaff', sunI: 1.7, exp: 1, a: '#22e6ff', b: '#ff4fd8', acc: 90, stadium: false, seat: '#22a6d8' },
    wind: { bg: '#7aa8c8', grass: '#3f9438', hemiSky: '#e0f0ff', hemiGround: '#4a6a4a', hemi: 0.8, sun: '#ffffff', sunI: 1.7, exp: 0.92, a: '#ffffff', acc: 0, stadium: true, seat: '#2a7ad8', wall: '#1a3a6a' },
    sunset: { bg: '#f08a5a', grass: '#4a8a34', hemiSky: '#ffd8b0', hemiGround: '#5a4a3a', hemi: 0.7, sun: '#ffb070', sunI: 2.2, exp: 0.92, a: '#ff7a3a', b: '#ffd23a', acc: 50, stadium: true, seat: '#d8542a', wall: '#5a1f2a' },
    snow: { bg: '#c4d8ec', grass: '#dfeaf2', hemiSky: '#ffffff', hemiGround: '#a8b8d0', hemi: 0.85, sun: '#f4f8ff', sunI: 1.3, exp: 0.86, a: '#8ac8ff', b: '#ffffff', acc: 30, stadium: true, seat: '#3a8ac8', wall: '#22406a', snow: true },
    final: { bg: '#0c0a2e', grass: '#2a8a3a', hemiSky: '#b8b4ff', hemiGround: '#2a3a3a', hemi: 0.75, sun: '#f0ecff', sunI: 1.9, exp: 1, a: '#ff4fd8', b: '#22e6ff', acc: 130, stadium: true, seat: '#8a2ad0', wall: '#1c1250' },
  };
  // scenery behind the stands for the cups without a stadium (and snowy trees): [model, x, z, size, turn]
  const SCENES = {
    park: [['tree', -13, -23, 6], ['tree-pine', -5, -26, 5.5], ['tree', 4, -24, 6], ['tree-pine', 13, -25, 6], ['tree', 25, -22, 7], ['tree', -25, -22, 7], ['tree', -19, -28, 6.5], ['tree-pine', 19, -29, 6], ['building-type-a', -38, -34, 16, 0.5], ['building-type-c', 39, -33, 16, -0.5], ['building-type-g', -14, -42, 16, 0.2], ['building-type-n', 16, -42, 16, -0.2],
      ['tree', -42, 0, 10], ['tree', 42, 2, 10], ['tree-pine', -42, 16, 9], ['tree-pine', 42, 18, 9], ['tree', -40, 34, 10], ['tree', 40, 34, 10], ['tree', -26, 48, 12], ['tree-pine', -14, 52, 11], ['tree', -3, 50, 12], ['tree-pine', 8, 53, 11], ['tree', 18, 49, 12], ['tree', 30, 50, 12], ['building-type-a', -40, 62, 20, 2.8], ['building-type-g', 2, 66, 20, 3.1], ['building-type-c', 40, 62, 20, 3.4], ['hedge', -13, -15.6, 6], ['hedge', 13, -15.6, 6]],
    city: [...Array.from({ length: 26 }, (_, i) => { // a skyline on both sides of the ground
      const far = i >= 13, k = i % 13;
      return [['building-skyscraper-a', 'building-skyscraper-c', 'building-skyscraper-b', 'building-skyscraper-e'][(i * 3 + (far ? 1 : 0)) % 4], (k - 6) * 8.5 + (i % 3) * 1.4, far ? 66 + (i * 7) % 13 : -36 - (i * 7) % 15, 7.5 + (i * 5) % 4, far ? Math.PI : 0];
    }), ['building-c', -44, -18, 11, 0.7], ['building-c', 45, -18, 11, -0.7], ['building-skyscraper-b', -48, 4, 10, 1.4], ['building-skyscraper-c', 48, 6, 10, -1.4], ['building-skyscraper-a', -50, 24, 10, 1.4], ['building-skyscraper-e', 50, 26, 10, -1.4], ['tree', -16, -18, 4.5], ['tree', 16, -18, 4.5], ['tree', -27, -17, 4.5], ['tree', 27, -17, 4.5]],
  };
  const sceneGroups = {}, props = {};
  let look = LOOKS.park, lookName = 'park';
  function setLook(name) {
    lookName = LOOKS[name] ? name : 'park';
    look = LOOKS[lookName];
    scene.background.set(look.bg);
    scene.fog.color.set(look.bg);
    hemi.color.set(look.hemiSky);
    hemi.groundColor.set(look.hemiGround);
    hemi.intensity = look.hemi;
    sun.color.set(look.sun);
    sun.intensity = look.sunI;
    accentA.color.set(look.a);
    accentB.color.set(look.b || look.a);
    accentA.intensity = accentB.intensity = look.acc;
    renderer.toneMappingExposure = look.exp;
    for (const m of grassMats) m.color.set(look.grass);
    for (const m of lineMats) m.color.set(look.snow ? '#3f78d8' : '#c8d2c8'); // blue lines on snow
    stadium.visible = look.stadium;
    bleachers.visible = !look.stadium;
    if (look.stadium) {
      stadMats.seat.color.set(look.seat);
      stadMats.wall.color.set(look.wall);
      stadMats.concrete.color.set(look.wall).lerp(new THREE.Color('#ffffff'), 0.12);
      stadMats.grass.color.set(look.grass).multiplyScalar(0.8);
      stadMats.lamp.emissive.set('#ffffff');
      stadMats.lamp.emissiveIntensity = lookName === 'final' ? 2.2 : 0.5;
    } else matOf(bleachers, 'Metal', (m) => m.color.set(look.seat));
    const c = buildCrowd(look.stadium ? 'stadium' : 'bleachers');
    for (const g of crowd.children) g.visible = g === c;
    for (const [k, g] of Object.entries(sceneGroups)) g.visible = k === lookName;
    snow.visible = !!look.snow;
    boards.visible = look.stadium;
    boardMat.emissiveIntensity = lookName === 'final' ? 0.9 : 0.4;
  }
  // loaded after the game starts: the first match doesn't wait for it
  function loadScenes() {
    loadGlb('props').then((gl) => {
      for (const c of gl.scene.children) {
        c.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = 0.6; });
        props[c.name.replace(/\(Clone\)$/, '')] = c;
      }
      for (const [name, list] of Object.entries(SCENES)) {
        const g = new THREE.Group();
        for (const [model, x, z, size, turn] of list) {
          const o = modelCopy(props[model], size, { shadow: false, cloneMat: name === 'city' });
          if (name === 'city') o.traverse((m) => { if (m.isMesh && m.material.map) { m.material.emissiveMap = m.material.map; m.material.emissive.set(x % 2 > 0.7 ? '#6a4ad8' : '#3a6ad8'); m.material.emissiveIntensity = 0.45; } }); // lit at night
          o.position.set(x, -0.05, z);
          o.rotation.y = turn || 0;
          g.add(o);
        }
        world.add(g);
        sceneGroups[name] = g;
      }
      const star = modelCopy(props.star, 0.8, { cloneMat: true, shadow: false });
      star.position.y = -star.userData.height / 2;
      star.traverse((o) => { if (o.isMesh) { o.material.emissive.set('#ffb400'); o.material.emissiveIntensity = 0.5; } });
      target.add(star);
      setLook(lookName);
    }).catch((e) => console.warn('scenes', e));
  }
  // falling snow
  const snow = (() => {
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(-18, 18); pos[i * 3 + 1] = rand(0, 12); pos[i * 3 + 2] = rand(-8, 18); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pt = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    pt.frustumCulled = false;
    pt.visible = false;
    scene.add(pt);
    return pt;
  })();
  function updateSnow(dt) {
    if (!snow.visible) return;
    const a = snow.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      let y = a.getY(i) - dt * (1.1 + (i % 5) * 0.16), x = a.getX(i) + dt * (S.kick ? S.kick.wind * 0.35 : 0.2);
      if (y < 0) y += 12;
      if (x > 18) x -= 36; else if (x < -18) x += 36;
      a.setXY(i, x, y);
    }
    a.needsUpdate = true;
  }

  // ---------- markers: the target star, rings on the goal, the ball's shadow ----------
  const ringTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.shadowColor = '#fff'; g.shadowBlur = 12;
    g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.stroke();
    return new THREE.CanvasTexture(c);
  })();
  const makeRing = (col, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: ringTex, color: col, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
    m.renderOrder = 5;
    m.visible = false;
    world.add(m);
    return m;
  };
  const TARGET_R = 0.62;
  const target = new THREE.Group();
  target.visible = false;
  world.add(target);
  const targetRing = makeRing('#ffd23a', TARGET_R * 2.7), endRing = makeRing('#ff3d5e', 1.3), tapRing = makeRing('#6bff9e', 1.2);

  // ---------- the ball ----------
  const ball = new THREE.Group();
  const ballMats = {};
  {
    const src = kit.ball.scene;
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      ballMats[o.material.name] = o.material;
      const m = new THREE.Mesh(g, o.material);
      m.castShadow = true;
      ball.add(m);
    });
    ball.scale.setScalar(BALL);
    world.add(ball);
  }
  function paintBall(mats, def) {
    mats.leather.color.set(def.a);
    mats.patch.color.set(def.b);
    for (const m of [mats.leather, mats.patch]) { m.roughness = def.metal ? 0.25 : 0.55; m.metalness = def.metal || 0; m.envMapIntensity = def.metal ? 1.2 : 0.6; }
    mats.patch.emissive.set(def.glow ? def.b : '#000000');
    mats.patch.emissiveIntensity = def.glow || 0;
  }
  const applyBall = () => paintBall(ballMats, BALLS.find((b) => b.id === save.ball) || BALLS[0]);
  applyBall();

  // ---------- the players: one rig, a kit and a head each ----------
  const CLIPS = {};
  for (const f of ['clips-General', 'clips-MovementBasic']) for (const c of kit[f].animations) CLIPS[c.name] = c;
  const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  class Footballer {
    constructor() {
      this.g = new THREE.Group();
      this.rig = skeletonClone(kit.players.scene);
      this.g.add(this.rig);
      this.bones = {};
      this.mats = {};
      this.heads = {};
      this.rig.traverse((o) => {
        if (o.isBone) this.bones[o.name] = o;
        if (!o.isMesh) return;
        o.frustumCulled = false;
        o.castShadow = true;
        const head = /^head_(\w+)/.exec(o.name) || /^head_(\w+)/.exec(o.parent.name);
        if (head) { this.heads[head[1]] = o; o.material.envMapIntensity = 0.5; o.material.metalness = 0; return; }
        o.material = o.material.clone();
        o.material.envMapIntensity = 0.4;
        this.mats[o.material.name] = o.material;
      });
      this.mixer = new THREE.AnimationMixer(this.rig);
      this.actions = {};
      for (const [n, c] of Object.entries(CLIPS)) this.actions[n] = this.mixer.clipAction(c);
      this.pose = null; // a function that bends the bones after the animation
      this.g.visible = false;
      world.add(this.g);
      this.play('Idle_A');
    }
    dress(kit3, head, gloves) {
      this.mats.shirt.color.set(kit3[0]);
      this.mats.shorts.color.set(kit3[1]);
      this.mats.socks.color.set(kit3[2] || kit3[0]);
      const skin = { knight: '#d9a07c', barbarian: '#d59a74', mage: '#d2a582', ranger: '#cf9d7c', rogue: '#d6a788' }[head] || '#d9a07c';
      this.mats.skin.color.set(skin);
      this.mats.glove.color.set(gloves || skin);
      for (const [n, o] of Object.entries(this.heads)) o.visible = n === head;
    }
    play(name, fade = 0.15, once = false, speed = 1) {
      const a = this.actions[name];
      if (!a) return;
      a.timeScale = speed;
      if (this.now === a && !once) return;
      a.reset();
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat);
      a.clampWhenFinished = once;
      if (this.now && this.now !== a && fade) a.crossFadeFrom(this.now, fade, false); else if (this.now && this.now !== a) this.now.stop();
      a.play();
      this.now = a;
    }
    update(dt) {
      if (!this.g.visible) return;
      this.mixer.update(dt);
      if (this.pose) { this.g.updateMatrixWorld(true); this.pose(this); }
    }
    // turn a bone so that it points along a world direction (its own y axis runs along it)
    point(name, x, y, z, k = 1) {
      const b = this.bones[name];
      b.updateWorldMatrix(true, false);
      b.getWorldQuaternion(_q);
      _a.copy(UP).applyQuaternion(_q);
      _b.set(x, y, z).normalize();
      _q2.setFromUnitVectors(_a, _b).multiply(_q);
      b.parent.getWorldQuaternion(_q).invert();
      _q.multiply(_q2);
      b.quaternion.slerp(_q, k);
      b.updateMatrixWorld(true);
    }
    stand(x, z, turn) { this.g.position.set(x, 0, z); this.g.rotation.set(0, turn, 0); this.pose = null; this.g.visible = true; }
  }
  const keeper = new Footballer(), kicker = new Footballer(), wallMen = Array.from({ length: 4 }, () => new Footballer());
  const team = [keeper, kicker, ...wallMen];
  const HIP = 0.45; // the hips' height in the model

  // the keeper's body follows keeperAt(): what you see is what touches the ball
  function poseKeeper(d, t) {
    const k = P.keeperAt(d, t), e = 1 - Math.pow(1 - k.q, 2);
    const vx = k.hands[0] - k.hips[0], vy = k.hands[1] - k.hips[1], tilt = -Math.atan2(vx, Math.max(0.05, vy)) * Math.min(1, e * 1.3);
    const fall = d.fall || 0; // after the dive: lying on the ground
    const hy = lerp(k.hips[1], 0.34, fall), a = lerp(tilt, Math.sign(tilt || 1) * 1.5 * Math.min(1, Math.abs(k.lean) * 1.5), fall);
    keeper.g.rotation.set(0, 0, a);
    const hx = k.hips[0];
    keeper.g.position.set(lerp(0, hx + Math.sin(a) * HIP, e), Math.max(0, lerp(0, hy - Math.cos(a) * HIP, e)), KEEPER_Z);
    if (e > 0.02) {
      keeper.pose = (p) => {
        const s = Math.min(1, e * 1.6), l = Math.abs(k.lean);
        for (const side of ['l', 'r']) {
          const o = side === 'l' ? 0.12 : -0.12; // the gloves side by side
          p.point('upperarm' + side, vx * 0.9 + o * 1.6, vy + 0.15, 0.25, s);
          p.point('lowerarm' + side, vx - o * 0.6, vy, 0.3, s);
          // the push-off leg stays long, the other one bends
          const push = (side === 'l') === (k.lean < 0);
          p.point('upperleg' + side, -vx * 0.8 + (push ? 0.1 : -0.1), -vy - 0.1, push ? 0 : 0.7 * l, s * l);
          p.point('lowerleg' + side, -vx, -vy - 0.1, push ? -0.25 : -0.7 * l, s * l);
        }
      };
    }
  }
  function keeperReady(x = 0) {
    keeper.stand(x, KEEPER_Z, 0);
    keeper.play('Idle_A', 0.2, false, 1.6);
    keeper.pose = (p) => { // on their toes, arms out
      for (const [s, o] of [['l', 1], ['r', -1]]) { p.point('upperarm' + s, o * 0.75, -0.35, 0.45, 0.85); p.point('lowerarm' + s, o * 0.5, 0.35, 0.8, 0.85); }
    };
  }
  // the kick: swing 0 (leg back) .. 1 (follow-through); the ball leaves at 0.5
  function poseKick(sw) {
    kicker.pose = (p) => {
      const f = kicker.g.rotation.y, fx = Math.sin(f), fz = Math.cos(f), a = lerp(-1.15, 1.35, easeInOut(sw)), k = Math.min(1, Math.min(sw * 5, (1.25 - sw) * 4));
      p.point('upperlegr', fx * Math.sin(a), -Math.cos(a), fz * Math.sin(a), k);
      const b = a - (sw < 0.5 ? 1.1 * (1 - sw * 2) : 0);
      p.point('lowerlegr', fx * Math.sin(b), -Math.cos(b), fz * Math.sin(b), k);
      p.point('upperarml', fz * 0.9 + fx * 0.4, 0.2, -fx * 0.9 + fz * 0.4, k * 0.9);
      p.point('upperarmr', -fz * 0.7 - fx * 0.5, -0.3, fx * 0.7 - fz * 0.5, k * 0.9);
    };
  }
  function celebrate(p, happy) {
    p.g.rotation.z = 0;
    p.g.position.y = 0;
    if (happy) {
      p.play('Jump_Full_Short', 0.1, false, 1.3);
      p.pose = (q) => { for (const [s, o] of [['l', 1], ['r', -1]]) { q.point('upperarm' + s, o * 0.35, 1, 0.1, 0.95); q.point('lowerarm' + s, o * 0.2, 1, 0.1, 0.95); } };
    } else { p.pose = null; p.play('Hit_A', 0.1, true, 0.8); }
  }

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | endless | daily
    level: null, run: 0, kick: null, flight: null, wait: '', dive: null, cam: 'menu', score: 0, rng: Math.random, slow: 1,
    mine: [], his: [], misses: 0, goals: 0, saved: 0, row: 0, rival: null, tips: {},
  };
  S.onSwipe = null;
  const wait = (sec) => new Promise((res) => tween(sec, () => {}, res));
  const myKit = () => (KITS.find((k) => k.id === save.kit) || KITS[0]).c;
  const far = (hex, other) => { const a = new THREE.Color(hex), b = new THREE.Color(other); return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b); };
  const HEADS = PLAYERS.map((p) => p.id);

  function dressTeams() {
    const mine = myKit(), r = S.rival || CLUBS[0];
    const theirs = far(r[1], mine[0]) < 0.35 ? [r[2], r[1], r[2]] : [r[1], r[2], r[1]]; // never the same shirt
    S.kits = { mine, theirs };
    S.heads = HEADS.filter((h) => h !== save.player);
  }
  const GLOVES = '#ffe03a', KEEPER_KIT = { mine: ['#ff8a1a', '#1a1a28', '#ff8a1a'], theirs: ['#6bff5a', '#14203a', '#6bff5a'] };

  function beginRun(mode, opt = {}) {
    tweens.length = 0; // stops whatever the last match was still animating: nothing waiting on a tween ever continues
    S.run++;
    S.mode = mode;
    S.level = opt.level || null;
    const L = S.level;
    S.rival = CLUBS[L ? L.rival : (opt.seed || Math.floor(Math.random() * 1e6)) % CLUBS.length];
    S.rng = seeded(opt.seed || Math.floor(Math.random() * 1e9));
    Object.assign(S, { mine: [], his: [], misses: 0, goals: 0, saved: 0, score: 0, kickNo: 0, flight: null, kick: null, wait: '', dive: null, onSwipe: null, slow: 1 });
    S.state = 'play';
    save.stats.games++;
    bump('games', 1);
    saveGame();
    dressTeams();
    setLook(L ? CHAPTERS[L.ch - 1].look : mode === 'daily' ? CHAPTERS[hash('look' + dayStr()) % CHAPTERS.length].look : 'final');
    document.body.classList.add('playing');
    for (const id of ['menu', 'result', 'pause', 'panel', 'intro']) $(id).classList.add('hidden');
    $('hud').classList.remove('hidden');
    showHint(null);
    renderHud();
    loop(S.run);
  }
  const startLevel = (L) => beginRun('level', { level: L });
  const startEndless = () => beginRun('endless');
  const startDaily = () => beginRun('daily', { seed: hash('penalty' + dayStr()) % 1e9 });
  const restart = () => { if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else startEndless(); };

  // ---------- what the next kick is like ----------
  const windFor = (w) => (w ? Math.round((S.rng() < 0.5 ? -1 : 1) * w * (0.6 + S.rng() * 0.4) * 2) / 2 : 0);
  const targetSpot = () => ({ x: (S.rng() < 0.5 ? -1 : 1) * lerp(1.5, 2.95, S.rng()), y: lerp(0.5, 2.05, S.rng()) });
  function nextKick() {
    const L = S.level, n = S.kickNo, r = S.rng;
    const base = { role: 'shoot', x: 0, z: SPOT, wind: 0, wall: 0, keeper: 0, kicker: 0, target: null };
    if (S.mode === 'level') {
      Object.assign(base, { keeper: L.keeper, kicker: L.kicker, wind: windFor(L.wind) });
      if (L.kind === 'save' || (L.kind === 'duel' && S.mine.length > S.his.length)) base.role = 'save';
      if (L.kind === 'target') base.target = targetSpot();
      if (L.kind === 'free') Object.assign(base, { x: Math.round((r() - 0.5) * 12), z: L.dist, wall: L.wall });
      return base;
    }
    if (S.mode === 'daily') {
      const k = DAILY.kinds[n];
      Object.assign(base, { keeper: 1.5 + n * 0.3, wind: windFor(n % 3 === 2 ? 4 : n > 4 ? 2 : 0) });
      if (k === 'target') base.target = targetSpot();
      if (k === 'free') Object.assign(base, { x: Math.round((r() - 0.5) * 12), z: 17 + Math.floor(r() * 6), wall: 2 + Math.floor(r() * 2) });
      return base;
    }
    // endless: the keeper gets better; wind after 5 goals, free kicks after 8, and a golden star every 6th kick gives a life back
    const g = S.goals;
    Object.assign(base, { keeper: Math.min(8, 0.8 + g * 0.22), wind: g >= 5 && r() < 0.6 ? windFor(Math.min(5, 1 + g * 0.18)) : 0 });
    if (g >= 8 && r() < 0.35) Object.assign(base, { x: Math.round((r() - 0.5) * 12), z: 17 + Math.floor(r() * 7), wall: g > 18 ? 4 : 3 });
    if (n % 6 === 5) base.target = targetSpot();
    return base;
  }

  // ---------- one match ----------
  async function loop(run) {
    await intro();
    while (run === S.run) {
      const k = S.kick = nextKick();
      const res = k.role === 'save' ? await keepGoal(k) : await takeKick(k);
      if (run !== S.run) return;
      S.kickNo++;
      score(k, res);
      renderHud();
      await wait(0.25);
      if (ended()) { finish({}); return; }
    }
  }
  function score(k, r) {
    if (k.role === 'save') {
      const ok = r.res !== 'goal';
      S.his.push(!ok);
      if (ok) { S.saved++; if (r.res === 'save') { save.stats.saves++; bump('saves', 1); } }
      return;
    }
    const goal = r.res === 'goal', hit = goal && k.target && r.hit;
    save.stats.kicks++;
    if (goal) {
      S.goals++;
      save.stats.goals++;
      save.stats.row++;
      save.stats.bestRow = Math.max(save.stats.bestRow, save.stats.row);
      bump('goals', 1);
      if (r.corner) { save.stats.corners++; bump('corners', 1); }
      if (r.curl) save.stats.curls++;
    } else save.stats.row = 0;
    S.mine.push(k.target && S.mode === 'level' ? !!hit : goal);
    if (S.mode === 'daily') S.score += r.points;
    if (S.mode === 'endless') {
      S.score = S.goals;
      if (!goal) { S.misses++; } else if (hit && S.misses > 0) { S.misses--; bigText(T('npen_life'), 'good'); }
    }
  }
  const count = (a) => a.filter(Boolean).length;
  function ended() {
    const L = S.level;
    if (S.mode === 'endless') return S.misses >= 3;
    if (S.mode === 'daily') return S.kickNo >= DAILY.kicks;
    if (L.kind === 'duel') {
      const a = count(S.mine), b = count(S.his), ra = Math.max(0, L.kicks - S.mine.length), rb = Math.max(0, L.kicks - S.his.length);
      if (S.mine.length < L.kicks || S.his.length < L.kicks) return a > b + rb || b > a + ra;
      return S.mine.length === S.his.length && a !== b; // sudden death
    }
    const done = L.kind === 'save' ? S.his.length : S.mine.length, got = L.kind === 'save' ? S.saved : count(S.mine);
    return done >= L.kicks || got + L.kicks - done < L.need[0];
  }
  // the card before a match: what to do, and against whom
  async function intro() {
    const L = S.level, el = $('intro');
    placeFor({ role: L && L.kind === 'save' ? 'save' : 'shoot', x: 0, z: SPOT, wall: 0 });
    S.camSnap = true;
    const title = L ? `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}` : S.mode === 'daily' ? '📅 ' + T('npen_daily_t') : '♾️ ' + T('npen_endless_t');
    const what = L ? T('npen_do_' + L.kind, { n: L.kicks, c: S.rival[0] }) : T(S.mode === 'daily' ? 'npen_do_daily' : 'npen_do_endless');
    const note = L && S.level.kind === 'free' ? T('npen_tip_free') : L && L.wind ? T('npen_tip_wind') : L && (L.kind === 'save' || L.kind === 'duel') ? T('npen_tip_save') : T('npen_tip_swipe');
    el.innerHTML = `<small>${title}</small><b>${what}</b><span>${note}</span>`;
    el.classList.remove('hidden');
    sfx.whistle();
    await wait(L && L.tutorial ? 3 : 2.2);
    el.classList.add('hidden');
  }

  // ---------- setting the scene for a kick ----------
  function placeFor(k) {
    S.kick = k;
    S.flight = null;
    S.slow = 1;
    ball.position.set(k.x, BALL, k.z);
    ball.visible = true;
    target.visible = targetRing.visible = endRing.visible = tapRing.visible = false;
    goalNet.scale.set(1, 1, 1);
    for (const w of wallMen) w.g.visible = false;
    const you = k.role === 'shoot', mineKeeps = !you;
    keeper.dress(mineKeeps ? KEEPER_KIT.mine : KEEPER_KIT.theirs, mineKeeps ? save.player : S.heads[(S.level ? S.level.n : 1) % S.heads.length], GLOVES);
    kicker.dress(you ? S.kits.mine : S.kits.theirs, you ? save.player : S.heads[S.kickNo % S.heads.length]);
    keeperReady();
    const d = Math.hypot(k.x, k.z), ux = -k.x / d, uz = -k.z / d; // towards the goal
    k.u = [ux, uz];
    k.start = [k.x - ux * 2.6 + uz * 1.5, k.z - uz * 2.6 - ux * 1.5];
    k.foot = [k.x - ux * 0.62 + uz * 0.3, k.z - uz * 0.62 - ux * 0.3];
    kicker.stand(k.start[0], k.start[1], Math.atan2(k.x - k.start[0], k.z - k.start[1]));
    kicker.play('Idle_B', 0.1);
    k.men = k.wall ? P.wallOf(k.x, k.z, k.wall) : [];
    k.men.forEach((m, i) => {
      const w = wallMen[i];
      w.dress(S.kits.theirs, S.heads[i % S.heads.length]);
      w.stand(m.x, m.z, Math.atan2(k.x - m.x, k.z - m.z));
      w.play('Idle_A', 0.1);
    });
    if (k.target) {
      target.position.set(k.target.x, k.target.y, 0);
      targetRing.position.copy(target.position);
      targetRing.material.opacity = 0.9;
      target.visible = targetRing.visible = true;
    }
    S.cam = k.role === 'save' ? 'save' : 'shoot';
    netMat.opacity = k.role === 'save' ? 0.13 : 1;
    layout();
    renderWind(k.wind || 0);
  }

  // ---------- you shoot ----------
  async function takeKick(k) {
    placeFor(k);
    renderHud();
    const key = k.wall ? 'free' : k.wind ? 'wind' : k.target ? 'target' : 'swipe';
    if (!save.seen[key]) showHint(T('npen_hint_' + key));
    const aim = await askSwipe();
    save.seen[key] = 1;
    showHint(null);
    const s = P.shot({ x: k.x, z: k.z, tx: aim.tx, ty: aim.ty, power: aim.power, curl: aim.curl, wind: k.wind, lift: k.wall ? lerp(2, 0.2, aim.power) : 0 });
    const d = P.decide(s, k.keeper, S.rng);
    const out = P.outcome(s, d, k.men);
    await runUp(k, 0.4);
    const r = await fly(s, d, out, k);
    r.corner = r.res === 'goal' && ((Math.abs(s.tx) > 2.5 && s.ty > 1.55) || Math.abs(s.tx) > 3.05);
    r.curl = r.res === 'goal' && Math.abs(aim.curl) > 0.9;
    r.hit = !!k.target && Math.hypot(s.tx - k.target.x, s.ty - k.target.y) < TARGET_R + BALL * 0.5;
    r.points = r.res === 'goal' ? 100 + (r.corner ? 50 : 0) + (r.curl ? 30 : 0) + (r.hit ? 100 : 0) + (k.wall ? 50 : 0) : r.res === 'post' || r.res === 'bar' ? 10 : 0;
    const good = r.res === 'goal' && (!k.target || r.hit || S.mode !== 'level');
    let text = { goal: r.hit ? 'npen_bull' : r.corner ? 'npen_corner' : r.curl ? 'npen_curl' : 'npen_goal', save: 'npen_saved', post: 'npen_post', bar: 'npen_bar', out: 'npen_wide', wall: 'npen_wallhit' }[r.res];
    if (r.res === 'goal' && !good) text = 'npen_missed_star';
    bigText(T(text) + (S.mode === 'daily' && r.points ? ` +${r.points}` : ''), good ? 'good' : 'bad');
    if (good) { cheer = 1; sfx.crowd(1); celebrate(kicker, true); sfx.goal(); } else { sfx.crowd(0.25); celebrate(kicker, false); sfx.bad(); }
    await wait(1.45);
    return r;
  }
  function askSwipe() {
    S.wait = 'swipe';
    return new Promise((res) => { S.onSwipe = (aim) => { S.onSwipe = null; S.wait = ''; res(aim); }; });
  }
  async function runUp(k, sec) {
    const [x0, z0] = k.start, [x1, z1] = k.foot;
    kicker.play('Running_A', 0.08, false, 1.5);
    await new Promise((res) => tween(sec, (e) => { kicker.g.position.x = lerp(x0, x1, e); kicker.g.position.z = lerp(z0, z1, e); kicker.g.rotation.y = Math.atan2(lerp(x1 - x0, k.u[0], e), lerp(z1 - z0, k.u[1], e)); }, res));
    kicker.play('Idle_B', 0.1);
    poseKick(0);
    await new Promise((res) => tween(0.13, (e) => poseKick(e * 0.5), res));
    tween(0.32, (e) => { if (S.state !== 'menu' && kicker.pose) poseKick(0.5 + e * 0.75); }, () => { if (kicker.pose) kicker.pose = null; });
  }

  // ---------- you keep goal ----------
  async function keepGoal(k) {
    placeFor(k);
    renderHud();
    S.dive = null;
    S.diveAt = -1;
    if (!save.seen.save) showHint(T('npen_hint_save'));
    S.wait = 'dive';
    S.clock = -99; // seconds since the kick
    await wait(0.8 + S.rng() * 0.7);
    await runUp(k, 0.5);
    showHint(null);
    save.seen.save = 1;
    let s = P.botShot(k.kicker, S.rng, { wind: k.wind });
    // a keeper who moves too early is sent the wrong way
    if (S.dive && S.rng() < 0.75) for (let i = 0; i < 12 && Math.sign(s.tx) === Math.sign(S.dive.x); i++) s = P.botShot(k.kicker, S.rng, { wind: k.wind });
    S.clock = 0;
    const none = { at: 99, dur: 1, x: 0, y: 1, reach: 1 };
    const r = await fly(s, () => S.dive || none, null, k);
    S.wait = '';
    const good = r.res !== 'goal';
    bigText(T({ goal: 'npen_conceded', save: 'npen_great_save', post: 'npen_post', bar: 'npen_bar', out: 'npen_wide' }[r.res]), good ? 'good' : 'bad');
    if (r.res === 'save') { cheer = 1; sfx.crowd(1); sfx.goal(); } else { sfx.crowd(0.3); if (!good) sfx.bad(); }
    celebrate(kicker, !good);
    await wait(1.4);
    return r;
  }

  // ---------- the ball in the air ----------
  // out: the result worked out in advance (your shots), or null when the keeper is you: then it is decided as the ball arrives
  function fly(s, d, out, k) {
    sfx.kick(s.power);
    burst(new THREE.Vector3(s.x0, 0.1, s.z0), '#8ad86a', 8, 2);
    return new Promise((res) => {
      S.flight = { s, d, out, k, t: 0, phase: 'air', v: [0, 0, 0], after: 0, res, done: false, delay: lerp(0.02, 0.12, k.kicker / 10) };
    });
  }
  const spin = new THREE.Vector3();
  function updateFlight(dt) {
    const f = S.flight;
    if (!f) return;
    const s = f.s, dive = typeof f.d === 'function' ? f.d() : f.d;
    f.t += dt;
    if (S.clock >= 0 && f.k.role === 'save') S.clock = f.t;
    poseKeeper(dive, f.t);
    const b = ball.position;
    if (f.phase === 'air') {
      const p = P.ballAt(s, f.t), q = P.ballAt(s, f.t + 0.01);
      f.v = [(q[0] - p[0]) * 100, (q[1] - p[1]) * 100, (q[2] - p[2]) * 100];
      b.set(p[0], p[1], p[2]);
      if (Math.random() < 0.8) trail(b, s.power);
      if (f.k.role === 'save' && f.t > f.delay) {
        endRing.visible = true;
        endRing.position.set(s.tx, s.ty, 0.05);
        endRing.material.opacity = 0.95;
        endRing.scale.setScalar(1 + 1.6 * Math.max(0, 1 - f.t / s.T));
      }
      // the wall
      if (f.out && f.out.res === 'wall' && p[2] <= f.k.men[f.out.i].z + 0.45) { hit(f, 'wall'); wallMen[f.out.i].play('Hit_A', 0.05, true, 1.4); f.v = [f.v[0] * -0.2 + rand(-2, 2), rand(1, 3), -f.v[2] * 0.3]; return; }
      if (p[2] <= KEEPER_Z + 0.02 && !f.kept) {
        f.kept = true;
        if (!f.out) f.out = P.outcome(s, dive, null);
        if (f.out.res === 'save') {
          const kp = P.keeperAt(dive, f.t);
          if (f.out.by === 'hands' && s.power < 0.75 && Math.random() < 0.5) { f.caught = true; hit(f, 'save'); return; }
          const side = Math.sign(p[0] - kp.hips[0] || 1);
          f.v = [side * rand(2.5, 5), rand(1.5, 4), rand(2.5, 5)];
          hit(f, 'save');
          return;
        }
      }
      if (p[2] <= 0.02) {
        const r = f.out.res;
        if (r === 'post') { f.v = [-Math.sign(s.tx) * rand(2, 4), f.v[1] * 0.4, -f.v[2] * 0.35]; hit(f, r); } else if (r === 'bar') { f.v = [f.v[0] * 0.4, rand(2, 4), -f.v[2] * 0.25]; hit(f, r); } else hit(f, r);
      }
      spin.set(-f.v[2], 0, f.v[0]);
    } else if (f.caught) {
      const kp = P.keeperAt(dive, f.t);
      b.set(kp.hands[0], Math.max(BALL, lerp(kp.hands[1], 0.5, dive.fall || 0)), KEEPER_Z + 0.35);
    } else {
      // after the hit: gravity, bounces and the net
      f.v[1] -= 9.8 * dt;
      b.x += f.v[0] * dt; b.y += f.v[1] * dt; b.z += f.v[2] * dt;
      if (b.y < BALL) { b.y = BALL; f.v[1] = Math.abs(f.v[1]) * 0.45; f.v[0] *= 0.8; f.v[2] *= 0.8; if (f.v[1] < 0.6) f.v[1] = 0; else if (f.v[1] > 1.5) sfx.bounce(); }
      if (f.out.res === 'goal') {
        const back = -2.05 * (1 - Math.min(0.96, b.y / 2.75)) - 0.05;
        if (b.z < back) { b.z = back; if (f.v[2] < -2) netPunch(-f.v[2]); f.v[2] = Math.abs(f.v[2]) * 0.06; f.v[0] *= 0.35; f.v[1] = Math.min(f.v[1], 0.5); }
        if (Math.abs(b.x) > 3.4) { b.x = Math.sign(b.x) * 3.4; f.v[0] *= -0.2; }
        if (b.y > 2.5) { b.y = 2.5; f.v[1] = -0.5; }
      } else if (b.z < -8) { b.z = -8; f.v[2] *= -0.3; }
      spin.set(f.v[2], 0, -f.v[0]);
    }
    // it rolls the way it moves
    const sp = spin.length();
    if (sp > 0.2) ball.quaternion.premultiply(_q.setFromAxisAngle(_a.copy(spin).normalize(), Math.min(0.6, sp * dt * 2.2)));
  }
  function hit(f, r) {
    f.phase = 'after';
    endRing.visible = false;
    const b = ball.position;
    if (r === 'save') { sfx.glove(); burst(b, '#ffffff', 22, 3); S.slow = 0.45; } else if (r === 'post' || r === 'bar') { sfx.post(); burst(b, '#ffffff', 18, 4); } else if (r === 'wall') { sfx.glove(); burst(b, '#ffffff', 12, 3); } else if (r === 'goal') { S.slow = 0.5; burst(b, f.k.role === 'save' ? '#ff5a6a' : '#ffd34d', 40, 4); }
    if (f.k.target && target.visible) { target.visible = targetRing.visible = false; if (r === 'goal' && Math.hypot(b.x - f.k.target.x, b.y - f.k.target.y) < TARGET_R + 0.2) { burst(target.position, '#ffd34d', 70, 6); sfx.coin(); } }
    tween(0.3, () => {}, () => { S.slow = 1; });
    const dive = typeof f.d === 'function' ? f.d() : f.d;
    if (dive.at < 50) tween(0.35, (e) => { dive.fall = Math.abs(dive.x) > 0.9 ? e : 0; }, null, 0.18);
    if (!f.done) { f.done = true; f.res({ res: r }); }
  }
  function netPunch(v) {
    sfx.net();
    const a = Math.min(0.28, v * 0.015);
    tween(0.7, (e) => goalNet.scale.set(1, 1, 1 + a * Math.sin(e * Math.PI * 3) * (1 - e)));
  }
  function trail(p, power) {
    const c = look.snow ? '#4aa8ff' : power > 0.75 ? '#ffb03a' : '#ffffff';
    const col = trailCol.set(c);
    if (parts.length < MAXP) parts.push({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0.3, vz: 0, life: 0.35, t: 0, r: col.r * 0.5, g: col.g * 0.5, b: col.b * 0.5, calm: true });
  }
  const trailCol = new THREE.Color();

  // ---------- the end of a match ----------
  function finish(o) {
    if (S.state === 'menu' || S.state === 'over') return;
    S.state = 'over';
    S.run++;
    S.wait = '';
    S.onSwipe = null;
    S.slow = 1;
    showHint(null);
    $('intro').classList.add('hidden');
    const L = S.level, lines = [];
    let stars = 0, coins = 0, xp = 0, win = false, isBest = false;
    const a = count(S.mine), b = count(S.his), got = L && L.kind === 'save' ? S.saved : a;
    if (S.mode === 'level') {
      if (!o.quit) {
        if (L.kind === 'duel') { win = a > b; stars = win ? 1 + (a - b >= 2 ? 1 : 0) + (b <= L.need[0] ? 1 : 0) : 0; } else { stars = L.need.filter((n) => got >= n).length; win = stars > 0; }
      }
      if (win) {
        if (L.kind === 'duel') { save.stats.duels++; bump('duels', 1); }
        if (L.kind !== 'duel' && got === L.kicks) save.stats.perfect++;
        const old = save.stars[L.id] || 0, wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          const n = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += n;
          bump('starsEarned', n);
          coins += n * 30;
          lines.push(T('npen_stars_new', { n, c: n * 30 }));
        }
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 50 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('npen_unlocked_ch', { t: T(c.key) })); });
      } else { coins += 5; xp += 15; }
    } else if (S.mode === 'daily') {
      win = !o.quit && S.score > 0;
      if (win) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('npen_daily_bonus', { c: 100 })); }
        if (S.score > save.daily.best) save.daily.best = S.score;
        coins += Math.round(S.score / 25);
        xp += 60;
      }
    } else {
      win = S.goals > 0;
      isBest = S.goals > save.best;
      if (isBest) save.best = S.goals;
      coins += S.goals * 4;
      xp += 15 + S.goals * 5;
    }
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('npen_level_up', { n: up.level, c: up.bonus }));
    for (const q of checkAchievements()) lines.push(T('npen_ach_done', { t: achName(q), c: q[2] }));
    saveGame();
    if (win) { sfx.win(); cheer = 1; } else sfx.lose();

    // the result screen
    const label = $('r-label');
    label.textContent = S.mode === 'level' ? (win ? (L.n === PER ? T('npen_cup_won') : T('npen_win')) : T('npen_lost')) : S.mode === 'daily' ? T('npen_daily_done') : T('npen_over');
    label.className = 'label ' + (win ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' && win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' ? needChips(L, true) : '';
    $('r-score').textContent = S.mode === 'level' ? (L.kind === 'duel' ? `${a} : ${b}` : `${got}/${L.kicks}`) : S.mode === 'daily' ? fmt(S.score) : `⚽ ${S.goals}`;
    $('r-stats').textContent = S.mode === 'level' && L.kind === 'duel' ? `${T('npen_you')} – ${S.rival[0]}` : '';
    $('r-best').textContent = isBest ? '🏆 ' + T('npen_new_best') : S.mode === 'daily' ? T('npen_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'endless' ? T('npen_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && win ? LEVELS[LEVELS.indexOf(L) + 1] : null, canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('npen_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = T('npen_retry');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(win, stars);
    }, 350);
  }
  // hub progress and leaderboards: the longest sudden death, and the points of the Daily Cup
  function reportRun(win, stars) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (win) NP.report({ score: S.score, board: 'neon-penalty-daily', boardName: 'Neon Penalty · ' + T('npen_daily_t'), win: true }); else NP.report({ win: false }); } else if (S.mode === 'level') NP.report({ stars, win, final: true });
      else NP.report(S.goals ? { score: S.goals, win: S.goals >= 10, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('npen_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-penalty-daily', name: 'Neon Penalty · ' + T('npen_daily_t') } : { id: 'neon-penalty', name: 'Neon Penalty' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); restart(); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  // what each star of a match takes; res: show which ones were met
  function needChips(L, res) {
    const a = count(S.mine), b = count(S.his), got = L.kind === 'save' ? S.saved : a;
    const list = L.kind === 'duel' ? [[T('npen_g_win'), a > b], [T('npen_g_two'), a - b >= 2], [T('npen_g_clean', { n: L.need[0] }), a > b && b <= L.need[0]]]
      : L.need.map((n, i) => ['★'.repeat(i + 1) + ' ' + n + (L.kind === 'save' ? ' 🧤' : L.kind === 'target' ? ' 🎯' : ' ⚽'), got >= n]);
    return list.map(([t, ok]) => `<span class="chip ${ok ? 'ok' : res ? 'no' : ''}">${ok ? '✔ ' : res ? '✖ ' : L.kind === 'duel' ? '★ ' : ''}${t}</span>`).join('');
  }
  function dots(list, total, now) {
    let h = '';
    for (let i = 0; i < Math.max(total, list.length + (now ? 1 : 0)); i++) h += `<i class="${i < list.length ? (list[i] ? 'ok' : 'no') : i === list.length && now ? 'now' : ''}"></i>`;
    return h;
  }
  function renderHud() {
    const L = S.level, box = $('board');
    if (S.mode === 'level') {
      $('lvl-name').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}`;
      $('goal').innerHTML = needChips(L, false);
      if (L.kind === 'duel') {
        const mineNow = S.mine.length <= S.his.length;
        box.innerHTML = `<div><b style="--c:${S.kits ? S.kits.mine[0] : '#fff'}">${T('npen_you')}</b><span>${dots(S.mine, L.kicks, mineNow)}</span><em>${count(S.mine)}</em></div>
          <div><b style="--c:${S.kits ? S.kits.theirs[0] : '#fff'}">${S.rival[0]}</b><span>${dots(S.his, L.kicks, !mineNow)}</span><em>${count(S.his)}</em></div>`;
      } else {
        const save2 = L.kind === 'save', list = save2 ? S.his.map((x) => !x) : S.mine;
        box.innerHTML = `<div><b style="--c:${S.kits ? S.kits.mine[0] : '#fff'}">${save2 ? '🧤' : L.kind === 'target' ? '🎯' : '⚽'}</b><span>${dots(list, L.kicks, true)}</span><em>${count(list)}</em></div>`;
      }
      return;
    }
    $('goal').innerHTML = '';
    if (S.mode === 'daily') {
      $('lvl-name').textContent = '📅 ' + T('npen_daily_t');
      box.innerHTML = `<div><b>⚽</b><span>${dots(S.mine, DAILY.kicks, true)}</span><em>${fmt(S.score)}</em></div>`;
      if (save.daily.date === dayStr() && save.daily.best) $('goal').innerHTML = `<span class="chip">${T('npen_daily_best', { n: fmt(save.daily.best) })}</span>`;
    } else {
      $('lvl-name').textContent = '♾️ ' + T('npen_endless_t');
      $('goal').innerHTML = `<span class="chip">${T('npen_best', { n: fmt(save.best) })}</span>`;
      box.innerHTML = `<div><b>⚽</b><em>${S.goals}</em><span class="life">${'❤️'.repeat(Math.max(0, 3 - S.misses))}${'🖤'.repeat(Math.min(3, S.misses))}</span></div>`;
    }
  }
  function renderWind(w) {
    const el = $('wind');
    el.style.display = w ? '' : 'none';
    if (!w) return;
    const right = S.kick && S.kick.role === 'save' ? w < 0 : w > 0; // seen from behind the goal, left and right swap
    el.innerHTML = `💨 <span style="transform:scaleX(${right ? 1 : -1})">➜</span> ${Math.abs(w)}`;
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
  function bigText(text, kind) {
    const el = document.createElement('div');
    el.className = 'big ' + kind;
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }
  function toast(html) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = html;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }
  const _v = new THREE.Vector3();
  function screenOf(x, y, z) {
    _v.set(x, y, z).project(camera);
    return [(_v.x + 1) / 2 * window.innerWidth, (1 - _v.y) / 2 * window.innerHeight];
  }

  // ---------- input: draw the shot with a swipe, or tap where to dive ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function onGoal(x, y, z) { // the point of the goal's plane under a screen point
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, t = (z - o.z) / d.z;
    return t > 0 ? [o.x + d.x * t, o.y + d.y * t] : null;
  }
  const trailCanvas = $('trail'), tctx = trailCanvas.getContext('2d');
  let path = null;
  function drawPath() {
    trailCanvas.width = innerWidth; trailCanvas.height = innerHeight;
    if (!path || path.length < 2) return;
    tctx.lineCap = tctx.lineJoin = 'round';
    for (const [w, c] of [[14, 'rgba(34,230,255,.35)'], [5, 'rgba(255,255,255,.95)']]) {
      tctx.lineWidth = w; tctx.strokeStyle = c;
      tctx.beginPath();
      path.forEach((p, i) => (i ? tctx.lineTo(p.x, p.y) : tctx.moveTo(p.x, p.y)));
      tctx.stroke();
    }
  }
  function swipeToAim(list) {
    const a = list[0], b = list[list.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 45 || b.y > a.y - 25) return null; // too short, or not towards the goal
    const g = onGoal(b.x, b.y, 0);
    if (!g) return null;
    let tx = g[0], ty = g[1];
    if (ty < 0.2) { const c = onGoal(b.x, Math.min(b.y, screenOf(0, 0.3, 0)[1]), 0); ty = 0.25; if (c) tx = c[0]; }
    // how far the line bends away from the straight way
    let bend = 0;
    for (const p of list) { const s = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len; if (Math.abs(s) > Math.abs(bend)) bend = s; }
    const k = S.kick, d = Math.hypot(k.x, k.z), curl = Math.abs(bend) < len * 0.05 ? 0 : clamp(bend / len * d * 0.85, -2.6, 2.6);
    const ms = Math.max(1, b.t - a.t), power = clamp((720 - ms) / 560, 0, 1);
    // the hardest shots are harder to place
    const off = 0.04 + Math.max(0, power - 0.7) * 0.6;
    return { tx: clamp(tx + P.gauss(Math.random) * off, -9, 9), ty: clamp(ty + P.gauss(Math.random) * off * 0.7, BALL, 7), power, curl };
  }
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (S.state !== 'play') return;
    if (S.wait === 'swipe') { path = [{ x: e.clientX, y: e.clientY, t: performance.now() }]; try { el.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic event */ } } else if (S.wait === 'dive') diveTo(e.clientX, e.clientY);
  });
  el.addEventListener('pointermove', (e) => {
    if (!path) return;
    const l = path[path.length - 1];
    if (Math.hypot(e.clientX - l.x, e.clientY - l.y) < 4) return;
    if (path.length === 1) path[0].t = performance.now(); // the clock starts with the movement
    path.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    drawPath();
  });
  const endSwipe = (e) => {
    if (!path) return;
    path.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    const aim = S.state === 'play' && S.onSwipe ? swipeToAim(path) : null;
    path = null;
    setTimeout(drawPath, 250);
    if (aim) S.onSwipe(aim); else if (S.wait === 'swipe') showHint(T('npen_hint_swipe'), 4);
  };
  el.addEventListener('pointerup', endSwipe);
  el.addEventListener('pointercancel', () => { path = null; drawPath(); });
  function diveTo(x, y) {
    if (S.dive) return;
    const g = onGoal(x, y, KEEPER_Z);
    if (!g) return;
    S.dive = P.playerDive(Math.max(0, S.clock), clamp(g[0], -3.6, 3.6), clamp(g[1], 0.2, 2.7)); // a tap before the kick: the dive starts with the kick
    tapRing.visible = true;
    tapRing.position.set(S.dive.x, S.dive.y, KEEPER_Z);
    tapRing.material.opacity = 0.9;
    tween(0.4, (k) => { tapRing.material.opacity = 0.9 * (1 - k); tapRing.scale.setScalar(1 + k * 0.5); }, () => { tapRing.visible = false; });
    sfx.dive();
  }

  // ---------- layout and cameras: behind the ball when you shoot, behind the goal when you keep it ----------
  const rad = THREE.MathUtils.degToRad;
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    document.body.classList.toggle('wide', w / h >= 1.05);
    S.camSnap = true;
  }
  const cam = { p: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 45 }, camNow = { p: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 45 };
  // the vertical angle that shows `half` metres to each side at a distance
  const fovFor = (half, dist) => 2 * Math.atan(half / dist / camera.aspect) * 180 / Math.PI;
  function wantCamera(time) {
    const k = S.kick, f = S.flight;
    cutPlane.constant = S.cam === 'save' ? 3 : 1000;
    if (S.cam === 'save') {
      const back = camera.aspect < 0.8 ? 13 : camera.aspect < 1.3 ? 11 : 9.5;
      cam.p.set(0, 4.9, -back);
      cam.yaw = Math.PI;
      cam.fov = clamp(fovFor(4.15, back), 34, 66);
      cam.pitch = -rad(camera.aspect < 0.8 ? 10 : 15);
    } else if (S.cam === 'shoot' && k) {
      const [ux, uz] = k.u, back = 7 - (f ? 4.6 * easeOut(Math.min(1, f.t / f.s.T / 1.5)) : 0);
      cam.p.set(k.x - ux * back, 3.5, k.z - uz * back);
      const d = Math.hypot(k.x, k.z) + 7;
      cam.fov = clamp(fovFor(4.3, d), 34, 62);
      cam.yaw = Math.atan2(-ux, -uz);
      cam.pitch = -(Math.atan2(3.3, 7) - rad(cam.fov / 2) * (innerHeight < 480 ? 0.56 : 0.72));
      if (cam.pitch > -0.02) cam.pitch = -0.02;
    } else { // the menu: your player by the ball, the goal behind
      const a = Math.sin(time * 0.15) * 0.16;
      const tall = camera.aspect < 0.8;
      cam.p.set(Math.sin(a + 0.1) * 6 + 0.2, 1.5, 11 + Math.cos(a + 0.1) * (tall ? 7.5 : 6));
      cam.yaw = a + 0.1;
      cam.pitch = tall ? -0.02 : 0.0;
      cam.fov = tall ? 52 : 44;
    }
  }
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  function placeCamera(dt, time) {
    wantCamera(time);
    const k = S.camSnap ? 1 : 1 - Math.exp(-dt * 9);
    S.camSnap = false;
    camNow.p.lerp(cam.p, k);
    for (const n of ['yaw', 'pitch', 'fov']) camNow[n] = lerp(camNow[n], cam[n], k);
    camera.position.copy(camNow.p);
    camera.quaternion.setFromEuler(_e.set(camNow.pitch, camNow.yaw, 0));
    camera.fov = camNow.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // ---------- menu ----------
  function showMenu() {
    tweens.length = 0;
    S.run++;
    S.state = 'menu';
    S.onSwipe = null;
    S.wait = '';
    S.flight = S.kick = S.level = null;
    S.slow = 1;
    S.kickNo = 0;
    path = null;
    drawPath();
    showHint(null);
    document.body.classList.remove('playing');
    setLook(CHAPTERS[nextLevel().ch - 1].look);
    S.rival = CLUBS[nextLevel().rival];
    for (const id of ['hud', 'result', 'pause', 'intro']) $(id).classList.add('hidden');
    $('menu').classList.remove('hidden');
    menuScene();
    renderMenu();
    layout();
  }
  // your player by the ball, a keeper in the goal
  function menuScene() {
    dressTeams();
    placeFor({ role: 'shoot', x: 0, z: SPOT, wall: 0, wind: 0 });
    S.cam = 'menu';
    const wide = innerWidth / innerHeight >= 1.05;
    ball.position.set(wide ? 3.15 : 0.75, BALL, wide ? 11.6 : 12.1);
    kicker.stand(wide ? 2.35 : -0.1, wide ? 11.4 : 12, wide ? -0.1 : 0.2);
    kicker.play('Idle_B', 0.1);
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('npen_level_short', { n: li.level });
    $('m-xp').textContent = T('npen_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('npen_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('npen_play');
    $('play-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('npen_match_n', { id: L.id })}`;
    $('endless-btn').textContent = '♾️ ' + T('npen_endless');
    $('endless-btn').title = T('npen_do_endless');
    $('daily-btn').textContent = '📅 ' + T('npen_daily');
    for (const k of ['career', 'quests', 'shop', 'awards', 'board']) $(`nav-${k === 'career' ? 'levels' : k}-t`).textContent = T('npen_nav_' + k);
    const done = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('c-quests-t').textContent = '📋 ' + T('npen_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < questGoal(q)) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('npen_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('npen_gift_t');
    $('c-gift-s').textContent = g.ready ? T('npen_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('npen_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('npen_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('npen_daily_best', { n: fmt(save.daily.best) }) : T('npen_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('npen_credits');
    $('p-title').textContent = T('npen_pause');
    $('p-resume').textContent = T('npen_resume');
    $('p-restart').textContent = T('npen_restart');
    $('p-giveup').textContent = T('npen_give_up');
    $('p-quit').textContent = T('npen_quit');
    for (const [id, key] of [['home-btn', 'npen_home'], ['hub-btn', 'npen_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    $('r-menu').textContent = T('npen_menu');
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

  // ---------- shop pictures: each kit, ball and player, rendered once ----------
  const thumbs = {};
  function thumb(key, make, near = 1, lift = 0) {
    if (thumbs[key]) return thumbs[key];
    const N = 160, sc = new THREE.Scene(), o = make(), box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    sc.environment = scene.environment;
    sc.add(o, new THREE.HemisphereLight('#ffffff', '#8088b0', 1.4));
    const l = new THREE.DirectionalLight('#ffffff', 2); l.position.set(-2, 4, 3); sc.add(l);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    c.y += size * lift;
    cam.position.set(c.x + size * 0.55 * near, c.y + size * 0.25 * near, c.z + size * 1.9 * near);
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

  // a player standing still, for the pictures
  function dummy(kitId, head) {
    const f = new Footballer();
    world.remove(f.g);
    f.dress(KITS.find((k) => k.id === kitId).c, head);
    f.stand(0, 0, 0);
    f.play('Idle_B', 0);
    f.update(0.4);
    f.g.updateMatrixWorld(true);
    return f.g;
  }
  function ballModel(def) {
    const g = ball.clone(), mats = {};
    g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); mats[o.material.name] = o.material; } });
    g.position.set(0, 0, 0);
    g.rotation.set(0.4, 0.3, 0);
    g.scale.setScalar(1);
    paintBall(mats, def);
    return g;
  }
  const SHOP = { kit: KITS, ball: BALLS, player: PLAYERS };
  const shopPic = (type, it) => (type === 'kit' ? thumb('kit' + it.id, () => dummy(it.id, save.player), 0.95)
    : type === 'ball' ? thumb('ball' + it.id, () => ballModel(it), 0.75) : thumb('player' + it.id, () => dummy('blue', it.id), 0.55, 0.15));

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', ch: 0 };
  const KIND_ICON = { shoot: '⚽', target: '🎯', free: '🧱', save: '🧤', duel: '🆚' };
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
      let h = `<h2>🏟️ ${T('npen_nav_career')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${T('npen_rule_' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('npen_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('npen_do_' + L.kind, { n: L.kicks, c: CLUBS[L.rival][0] })}"><span>${open ? L.n : '🔒'} ${KIND_ICON[L.kind]}</span><small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('npen_claimed') : T('npen_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('npen_quests_title')}</h2><h3>${T('npen_daily_q')} <small style="opacity:.6;font-size:12px">${T('npen_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('npen_weekly_q')} <small style="opacity:.6;font-size:12px">${T('npen_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const type = SHOP[panelState.tab] ? panelState.tab : 'kit';
      let h = `<h2>🛍️ ${T('npen_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of Object.keys(SHOP)) h += `<button data-tab="${t}" class="${t === type ? 'on' : ''}">${T('npen_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      for (const it of SHOP[type]) {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        h += `<button class="item ${on ? 'on' : ''}" data-buy="${it.id}"><div class="sw" style="height:92px"><img alt="" src="${shopPic(type, it)}"></div>${it.name || T(`npen_${type}_${it.id}`)}<br><small>${on ? T('npen_in_use') : owned ? T('npen_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const it = SHOP[type].find((x) => x.id === b.dataset.buy);
          if (!save.owned[type].includes(it.id)) {
            if (save.coins < it.price) { toast(T('npen_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(it.id);
            save.stats.bought++;
            toast(T('npen_bought'));
            checkAchievements();
          }
          save[type] = it.id;
          sfx.coin();
          saveGame();
          applyBall();
          menuScene();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      const st = save.stats;
      let h = `<h2>🏆 ${T('npen_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      h += `<div class="statgrid"><div><b>${fmt(st.goals)}</b><small>${T('npen_stat_goals')}</small></div><div><b>${st.kicks ? Math.round(st.goals / st.kicks * 100) : 0}%</b><small>${T('npen_stat_rate')}</small></div>
        <div><b>${fmt(st.saves)}</b><small>${T('npen_stat_saves')}</small></div><div><b>${fmt(save.best)}</b><small>${T('npen_endless_t')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('npen_on'), b = T('npen_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('npen_settings_title')}</h2>${row('sound', T('npen_sound'), st.sound)}${row('music', T('npen_music'), st.music)}
        ${row('quality', T('npen_quality'), st.quality === 'high', T('npen_high'), T('npen_low'))}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('npen_reset')}</button></div>
        <p style="font-size:11px;opacity:.7;text-align:center;margin:10px 6px 0">${T('npen_credits')}</p>`;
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
        if (!confirm(T('npen_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        applyBall();
        closePanel();
        showMenu();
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
    path = null;
    drawPath();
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
    if (S.kickNo > 0 && !confirm(T('npen_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = restart;
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); S.state = 'play'; tweens.length = 0; finish({ quit: true }); };
  $('p-quit').onclick = showMenu;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    if (!$('panel').classList.contains('hidden')) closePanel();
    else if (S.state === 'play') pauseGame();
    else if (S.state === 'paused') resumeGame();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  let now = 0;
  function step(dt) {
    now += dt;
    updateTweens(dt);
    updateFlight(dt * S.slow);
    for (const f of team) f.update(dt * (S.flight ? S.slow : 1));
    updateCrowd(dt, now);
    updateSnow(dt);
    updateParticles(dt);
    for (const r of [targetRing]) if (r.visible) r.scale.setScalar(1 + Math.sin(now * 5) * 0.06);
    if (target.visible) target.rotation.y = Math.sin(now * 2) * 0.5;
    placeCamera(dt, now);
  }
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    // some phones rotate without a resize event: lay out again whenever the window size differs from the canvas
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    if (S.state !== 'paused' && !(DEBUG && S.hold)) step(dt);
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
    window.NPEN_DEBUG = {
      S, P, LEVELS, CHAPTERS, startLevel, startEndless, startDaily, showMenu, openPanel, setLook, saveGame, finish, renderHud, screenOf, step, diveTo, swipeToAim, team, camera, ball, scene, renderer, cam, KEEPER_Z,
      get save() { return save; }, get tweens() { return tweens; },
    };
  }
})();
