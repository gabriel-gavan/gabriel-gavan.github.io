// Neon Bubble Pop: a 3D bubble shooter. Aim, bounce off the walls and pop groups of three; whatever no longer hangs from the top falls.
// 160 levels in 8 worlds (clear the board, free the critters, beat the UFO boss), an endless mode and a Daily Puzzle.
// 3D models by Kenney (CC0) and crystals by iPoly3D (CC0), lighting from Poly Haven, packed into models/ by scripts/pack_models.py. The rules are in bubble.js.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let THREE, GLTFLoader, RGBELoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment, skeletonClone, BufferGeometryUtils;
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
      import('three/addons/utils/BufferGeometryUtils.js'),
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
    BufferGeometryUtils = mods[9];
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NBUB_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nbub_loading');

  // ---------- constants ----------
  const B = window.BUB;
  const { COLS, R, H, W, LAUNCH_Y, clamp, seeded } = B;
  const { WORLDS, LEVELS, PER } = window.NBUB_LEVELS;
  const CHAPTERS = WORLDS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, k) => a + (b - a) * k;
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);

  // the six orb colours; each has its own gem inside, so the colours can be told apart by shape too
  const ORB_COLS = ['#ff3d5e', '#ffc21a', '#2ee07a', '#2a8cff', '#b45cff', '#ff8a2a'];
  const GEMS = ['crystal_3', 'crystal_12', 'crystal_21', 'crystal_26', 'crystal_7', 'crystal_9'];
  // the shop: launchers, and the look of the bubbles' glass
  const LAUNCHERS = [
    { id: 'cannon', model: 'cannon', price: 0 }, { id: 'wheels', model: 'cannon-mobile', price: 300 }, { id: 'tower', model: 'weapon-cannon', price: 600 },
    { id: 'turret', model: 'weapon-turret', price: 1000 }, { id: 'ballista', model: 'weapon-ballista', price: 1500 }, { id: 'catapult', model: 'weapon-catapult', price: 2000 },
    { id: 'laser', model: 'turret_single', price: 2800 }, { id: 'twin', model: 'turret_double', price: 3600 },
  ];
  const GLASS = [
    { id: 'clear', tint: '#ffffff', rim: '#bfe8ff', price: 0 }, { id: 'pearl', tint: '#fff3fb', rim: '#ffb8ea', price: 400 }, { id: 'gold', tint: '#fff1c0', rim: '#ffd34d', price: 900 },
    { id: 'neon', tint: '#d8fbff', rim: '#22e6ff', price: 1500, glow: 0.6 }, { id: 'galaxy', tint: '#e4d8ff', rim: '#8a5cff', price: 2400, glow: 0.8 },
  ];
  // boosters: one use each, bought in the shop or won from quests
  const BOOSTS = [{ id: 'bomb', price: 120 }, { id: 'rainbow', price: 100 }, { id: 'aim', price: 80 }];

  // ---------- save ----------
  const SAVE_KEY = 'neonBubblePopSave';
  const STAT_KEYS = ['popped', 'dropped', 'freed', 'bosses', 'bombs', 'shots', 'games', 'wins', 'levels', 'starsEarned', 'daily', 'bought', 'bestDrop', 'bestCombo', 'endless'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, best: 0, stars: {}, scores: {}, launcher: 'cannon', glass: 'clear',
      owned: { launcher: ['cannon'], glass: ['clear'] }, boosts: { bomb: 1, rainbow: 1, aim: 2 },
      quests: { date: '', list: [] }, weekly: { week: '', list: [] }, gift: { last: '', streak: 0 }, ach: {}, seen: {},
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), daily: { date: '', best: 0, done: false },
      settings: { sound: true, music: true, quality: isTouch ? 'low' : 'high', guide: true },
    };
  }
  let save = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && raw.v === 1) {
      const f = freshSave();
      save = Object.assign({}, f, raw);
      for (const k of ['stats', 'settings', 'owned', 'boosts']) save[k] = Object.assign(f[k], raw[k] || {});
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
    { id: 'popped', stat: 'popped', n: [60, 150, 300], key: 'nbub_q_popped' },
    { id: 'dropped', stat: 'dropped', n: [30, 80, 150], key: 'nbub_q_dropped' },
    { id: 'freed', stat: 'freed', n: [4, 10, 18], key: 'nbub_q_freed' },
    { id: 'wins', stat: 'wins', n: [2, 4, 6], key: 'nbub_q_wins' },
    { id: 'stars', stat: 'starsEarned', n: [3, 6, 9], key: 'nbub_q_stars' },
    { id: 'bombs', stat: 'bombs', n: [2, 4, 7], key: 'nbub_q_bombs' },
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
    for (const e of done) toast('✅ ' + T('nbub_quest_done', { t: questText(e.q) }));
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
    ['first', (s) => s.wins >= 1, 30], ['pop500', (s) => s.popped >= 500, 100], ['pop5000', (s) => s.popped >= 5000, 400], ['pop25000', (s) => s.popped >= 25000, 1000],
    ['drop20', (s) => s.bestDrop >= 20, 200], ['combo5', (s) => s.bestCombo >= 5, 150], ['freed50', (s) => s.freed >= 50, 200], ['freed250', (s) => s.freed >= 250, 500],
    ['boss1', (s) => s.bosses >= 1, 150], ['boss10', (s) => s.bosses >= 10, 500], ['bomb25', (s) => s.bombs >= 25, 150], ['endless5k', () => save.best >= 5000, 300],
    ...WORLDS.map((w) => ['w' + w.id, () => chapterDone(w.id), 100 + 50 * w.id, w]),
    ['stars240', () => totalStars() >= 240, 400], ['stars480', () => totalStars() >= LEVELS.length * 3, 2000],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T(a[3].key) + ' ✓' : T('nbub_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nbub_ach_chapter_d') : T('nbub_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](save.stats)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nbub_ach_done', { t: achName(a), c: a[2] }));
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
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 80 });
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
      if (window.NBUB_KIT) return resolve(window.NBUB_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NBUB_KIT ? resolve(window.NBUB_KIT) : reject(new Error('kit-data')));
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
    const files = ['orbs', 'launchers', 'bosses'];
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
    const prog = [[64, 67, 71, 76], [60, 64, 67, 72], [62, 65, 69, 74], [59, 62, 67, 71]], tune = [0, 2, 1, 3, 2, 1, 3, 1];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, ch = prog[bar], s = step % 8, t = nextT - ctx.currentTime;
        if (s !== 3 && s !== 6) tone(mtof(ch[tune[(s + bar) % 8]]), 0.22, 'sine', 0.06, t, null, musicBus);
        if (s % 4 === 2) for (const m of ch.slice(1)) tone(mtof(m), 0.12, 'triangle', 0.018, t, null, musicBus);
        if (s === 0 || s === 4) tone(mtof(ch[0] - (s ? 17 : 24)), 0.3, 'triangle', 0.08, t, null, musicBus);
        step++;
        nextT += 0.19;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    return {
      init,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.28 : 0; if (on) startMusic(); else stopMusic(); },
      shoot() { tone(260, 0.12, 'sine', 0.35, 0, 520); swish(0.25, 0.08, 1500); },
      bounce() { tone(520, 0.05, 'triangle', 0.1, 0, 380); },
      stick() { tone(190, 0.07, 'sine', 0.22, 0, 120); swish(0.1, 0.04, 900); },
      // pops climb in pitch, one after another
      pop(i) { const f = mtof(76 + Math.min(14, i) * 1); tone(f, 0.09, 'sine', 0.16, 0, f * 1.6); swish(0.08, 0.03, 3000); },
      drop(n) { for (let k = 0; k < Math.min(6, 1 + n / 3); k++) tone(mtof(84 - k * 3), 0.12, 'triangle', 0.08, k * 0.06); },
      bomb() { tone(90, 0.4, 'sawtooth', 0.25, 0, 30); swish(0.5, 0.35, 380); },
      freed() { [0, 4, 7, 12].forEach((s, i) => tone(mtof(79 + s), 0.14, 'square', 0.05, i * 0.05)); },
      boss() { tone(320, 0.5, 'sawtooth', 0.08, 0, 110); tone(330, 0.5, 'sine', 0.12, 0, 120); },
      hit() { tone(140, 0.18, 'square', 0.12, 0, 70); swish(0.25, 0.1, 600); },
      bossDown() { [12, 7, 4, 0, -5].forEach((s, i) => tone(mtof(60 + s), 0.3, 'sawtooth', 0.07, i * 0.09)); swish(0.5, 0.6, 500); },
      warn() { for (const d of [0, 0.22]) tone(880, 0.15, 'square', 0.06, d, 660); },
      ceiling() { tone(110, 0.35, 'triangle', 0.3, 0, 70); swish(0.3, 0.25, 300); },
      swap() { tone(660, 0.06, 'triangle', 0.1); tone(880, 0.06, 'triangle', 0.1, 0.05); },
      boost() { [0, 7, 12, 19].forEach((s, i) => tone(mtof(72 + s), 0.12, 'triangle', 0.1, i * 0.04)); },
      start() { [0, 4, 7].forEach((s, i) => tone(mtof(72 + s), 0.16, 'triangle', 0.1, i * 0.08)); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(mtof(67 + s), 0.32, 'triangle', 0.15, i * 0.09)); },
      lose() { [7, 4, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.35, 'triangle', 0.12, i * 0.14)); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- the board: it lies on the ground, the top row far from the camera and the launcher near it ----------
  // board coordinates (bx, by) from bubble.js: x across, y up the board (0 at the top, negative towards the launcher)
  const BZ = (by) => -by - 7; // to world z
  const OY = R; // orbs float this high
  const world = new THREE.Group();
  scene.add(world);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#5aa84a', roughness: 1, envMapIntensity: 0.2 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  world.add(ground);
  const BOARD_TOP = BZ(0), BOARD_END = BZ(LAUNCH_Y) + 1.4, BOARD_LEN = BOARD_END - BOARD_TOP + 0.6;
  // a dark glass plate under the orbs, so that every colour reads on every world
  const plate = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.3, BOARD_LEN), new THREE.MeshStandardMaterial({ color: '#0c0a24', roughness: 0.25, metalness: 0.2, transparent: true, opacity: 0.86, envMapIntensity: 0.8 }));
  plate.position.set(0, -0.16, (BOARD_TOP + BOARD_END) / 2 - 0.3);
  plate.receiveShadow = true;
  world.add(plate);
  const glowMat = (c, i = 2.2) => new THREE.MeshStandardMaterial({ color: '#000000', emissive: c, emissiveIntensity: i, toneMapped: false });
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, BOARD_LEN), glowMat('#22e6ff')), railR = railL.clone();
  railR.material = glowMat('#ff4fd8');
  railL.position.set(-W / 2 - 0.2, 0.06, plate.position.z);
  railR.position.set(W / 2 + 0.2, 0.06, plate.position.z);
  world.add(railL, railR);
  // the ceiling: a glowing bar that comes down with the board
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(W + 0.56, 0.4, 0.22), glowMat('#ffd34d', 1.6));
  world.add(ceiling);
  // the dead line: orbs must not reach it
  const deadTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 16;
    const g = c.getContext('2d');
    for (let x = 0; x < 256; x += 32) { g.fillStyle = '#ff3d5e'; g.fillRect(x, 3, 20, 10); }
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(4, 1);
    return t;
  })();
  const deadLine = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.16), new THREE.MeshBasicMaterial({ map: deadTex, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }));
  deadLine.rotation.x = -Math.PI / 2;
  world.add(deadLine);

  // ---------- orbs: a glass bubble with a gem inside, drawn as instances ----------
  const MAXO = 320;
  const shellGeo = new THREE.SphereGeometry(0.47, 26, 18);
  const shellMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0.05, transparent: true, depthWrite: false, envMapIntensity: 1.8 });
  const rim = { value: new THREE.Color('#bfe8ff') }, rimGlow = { value: 0 };
  shellMat.onBeforeCompile = (sh) => { // clear in the middle, bright at the edge, like a soap bubble
    sh.uniforms.rimCol = rim;
    sh.uniforms.rimGlow = rimGlow;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimCol; uniform float rimGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2);
        diffuseColor.a = mix(0.1, 0.9, fres);
        totalEmissiveRadiance += (rimCol * (0.35 + rimGlow) + vColor.rgb * 0.5) * fres;`);
  };
  shellMat.vertexColors = false;
  const shells = new THREE.InstancedMesh(shellGeo, shellMat, MAXO);
  shells.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXO * 3), 3);
  shells.frustumCulled = false;
  shells.renderOrder = 3;
  world.add(shells);
  // the gems: the crystals pack is one model with 28 crystals inside
  const crystals = {};
  kit.orbs.scene.traverse((o) => { if (/^crystal_\d+$/.test(o.name)) crystals[o.name] = o; });
  const props0 = {};
  for (const c of kit.orbs.scene.children) props0[c.name.replace(/\(Clone\)$/, '')] = c;
  function fitGeo(src, size) { // one geometry, centred and scaled to fit a box of this size
    const parts = bakeGeometry(src), geo = BufferGeometryUtils.mergeGeometries(parts.map((p) => { const g = p.g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; }));
    geo.computeBoundingBox();
    const b = geo.boundingBox, s = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    geo.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    geo.scale(s, s, s);
    geo.computeVertexNormals();
    return geo;
  }
  const gemMats = ORB_COLS.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.1, flatShading: true, envMapIntensity: 1.3 }));
  const gems = GEMS.map((name, k) => {
    const m = new THREE.InstancedMesh(fitGeo(crystals[name] || Object.values(crystals)[k], 0.64), gemMats[k], MAXO);
    m.frustumCulled = false;
    m.castShadow = true;
    world.add(m);
    return m;
  });
  // specials keep their own models: bombs, rainbow jewels, stones and the critters
  const SPECIAL = { bomb: ['bomb', 0.62], rainbow: ['jewel', 0.5], stone: ['detail-rocks', 0.98], critter: [null, 0.74] };
  const CRITTERS = ['character-oobi', 'character-oodi', 'character-ooli', 'character-oopi', 'character-oozi'];
  function specialModel(kind, critter) {
    const name = kind === 'critter' ? CRITTERS[(critter - 1) % 5] : SPECIAL[kind][0];
    const o = modelCopy(props0[name], SPECIAL[kind][1], { cloneMat: kind === 'rainbow' });
    const h = o.userData.height;
    o.children[0].position.y -= h / 2; // centre it on the orb
    if (kind === 'rainbow') o.traverse((m) => { if (m.isMesh) { m.material.emissive = new THREE.Color('#ffffff'); m.material.emissiveIntensity = 0.4; } });
    return o;
  }

  // every orb on screen: { cell, x, z, y, s, spin, mesh, col, shellCol, alive }
  const vis = [];
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
  function orbVis(cell, x, z) {
    const v = { cell, x, z, y: OY, s: 1, spin: Math.random() * 6, mesh: null, alive: true };
    const kind = cell.critter ? 'critter' : cell.k === 'orb' ? null : cell.k;
    if (kind && kind !== 'boss') { v.mesh = specialModel(kind, cell.critter); world.add(v.mesh); }
    vis.push(v);
    return v;
  }
  function killVis(v) { v.alive = false; if (v.mesh) { world.remove(v.mesh); v.mesh = null; } }
  function drawOrbs(t) {
    const n = new Array(6).fill(0);
    let ns = 0;
    const hue = (t * 0.25) % 1;
    for (let i = vis.length - 1; i >= 0; i--) if (!vis[i].alive) vis.splice(i, 1);
    for (const v of vis) {
      const cell = v.cell, s = v.s;
      if (s <= 0.01) { if (v.mesh) v.mesh.visible = false; continue; }
      _p.set(v.x, v.y + Math.sin(t * 2 + v.spin) * 0.03, v.z);
      if (cell.k !== 'stone') { // the glass
        _m.compose(_p, _q.identity(), _s.setScalar(s));
        shells.setMatrixAt(ns, _m);
        if (cell.k === 'rainbow') _c.setHSL((hue + v.spin * 0.1) % 1, 0.9, 0.6);
        else if (cell.k === 'bomb') _c.set('#ff7a3a');
        else _c.set(ORB_COLS[cell.col] || '#ffffff').lerp(glassTint, cell.critter ? 0.1 : 0.3);
        shells.setColorAt(ns++, _c);
      }
      if (cell.k === 'orb' && !cell.critter) {
        _e.set(0.4, t * 0.6 + v.spin, 0.2);
        _m.compose(_p, _q.setFromEuler(_e), _s.setScalar(s));
        gems[cell.col].setMatrixAt(n[cell.col]++, _m);
      } else if (v.mesh) {
        v.mesh.visible = true;
        v.mesh.position.copy(_p);
        v.mesh.scale.setScalar(s);
        if (cell.critter) v.mesh.rotation.set(-0.75, Math.sin(t * 1.5 + v.spin) * 0.5, 0); else v.mesh.rotation.y = t * 0.8 + v.spin;
      }
    }
    shells.count = ns;
    shells.instanceMatrix.needsUpdate = true;
    if (shells.instanceColor) shells.instanceColor.needsUpdate = true;
    gems.forEach((g, k) => { g.count = n[k]; g.instanceMatrix.needsUpdate = true; });
  }
  const glassTint = new THREE.Color('#ffffff');
  function applyGlass() {
    const g = GLASS.find((x) => x.id === save.glass) || GLASS[0];
    glassTint.set(g.tint);
    rim.value.set(g.rim);
    rimGlow.value = g.glow || 0;
  }
  applyGlass();

  // ---------- the launcher ----------
  const launchers = {};
  for (const c of kit.launchers.scene.children) launchers[c.name.replace(/\(Clone\)$/, '')] = c;
  const launcher = new THREE.Group();
  launcher.position.set(0, 0, BZ(LAUNCH_Y));
  world.add(launcher);
  let gun = null;
  function applyLauncher() {
    if (gun) launcher.remove(gun);
    const def = LAUNCHERS.find((x) => x.id === save.launcher) || LAUNCHERS[0];
    gun = modelCopy(launchers[def.model], 1.9);
    gun.rotation.y = LAUNCH_TURN[def.model] || 0; // every model points its barrel at the top of the board
    launcher.add(gun);
  }
  const LAUNCH_TURN = { cannon: Math.PI, 'cannon-mobile': Math.PI, 'weapon-cannon': Math.PI, 'weapon-turret': Math.PI, 'weapon-ballista': Math.PI, 'weapon-catapult': Math.PI, turret_single: Math.PI, turret_double: Math.PI };
  applyLauncher();
  // the aim guide: dots along the path
  const DOTS = 70;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, toneMapped: false }), DOTS);
  dots.frustumCulled = false;
  dots.count = 0;
  world.add(dots);
  function showGuide(pts, maxLen, col) {
    dots.material.color.set(col || '#ffffff');
    let n = 0, d = 0.5, total = 0;
    for (let i = 1; i < pts.length && n < DOTS; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], len = Math.hypot(x1 - x0, y1 - y0);
      while (d < len && n < DOTS && total + d < maxLen) {
        const k = d / len;
        _m.makeTranslation(lerp(x0, x1, k), OY, BZ(lerp(y0, y1, k)));
        dots.setMatrixAt(n++, _m);
        d += 0.55;
      }
      total += len;
      d -= len;
      if (total > maxLen) break;
    }
    dots.count = n;
    dots.instanceMatrix.needsUpdate = true;
  }

  // ---------- moving blocks and the boss ----------
  const blockMeshes = [];
  function buildBlocks(G) {
    for (const m of blockMeshes) world.remove(m);
    blockMeshes.length = 0;
    for (const b of G.blocks) {
      const m = modelCopy(props0['block-moving-blue'], b.w);
      m.position.set(B.blockX(b, G.shots), 0, BZ(b.y));
      world.add(m);
      blockMeshes.push(m);
    }
  }
  const bosses = {};
  for (const c of kit.bosses.scene.children) bosses[c.name.replace(/\(Clone\)$/, '')] = c;
  let ufo = null, beam = null;
  function buildBoss(G) {
    if (ufo) { world.remove(ufo); ufo = null; }
    if (!G.boss) return;
    ufo = modelCopy(bosses['enemy-ufo-' + 'abcd'[G.boss.kind % 4]], 3.4, { cloneMat: true });
    beam = modelCopy(bosses['enemy-ufo-beam'], 2.2, { shadow: false, cloneMat: true });
    beam.traverse((o) => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = 0; o.material.emissive = new THREE.Color('#7affd0'); o.material.emissiveIntensity = 1.5; } });
    ufo.add(beam);
    beam.position.y = -beam.userData.height;
    world.add(ufo);
    placeBoss(G);
  }
  function placeBoss(G) {
    if (!ufo) return;
    const cells = B.bossCells(G), x = cells.reduce((a, [r, c]) => a + B.cellX(G, r, c), 0) / cells.length, y = cells.reduce((a, [r]) => a + B.cellY(G, r), 0) / cells.length;
    ufo.userData.home = [x, BZ(y)];
  }

  // ---------- looks and the scenery of the 8 worlds ----------
  const LOOKS = {
    meadow: { bg: '#9fd8ff', ground: '#5aa84a', hemiSky: '#f4fbff', hemiGround: '#6a9a5a', hemi: 0.95, sun: '#fff0d0', sunI: 2.1, exp: 0.95, a: '#ffffff', acc: 0 },
    pirate: { bg: '#8fd6f4', ground: '#2c9ad0', hemiSky: '#f0fbff', hemiGround: '#d8c08a', hemi: 0.95, sun: '#fff2d8', sunI: 2.2, exp: 0.95, a: '#ffffff', acc: 0, sand: true },
    city: { bg: '#141a44', ground: '#2a2e40', hemiSky: '#a8b4ff', hemiGround: '#2a2a4a', hemi: 0.7, sun: '#d8e0ff', sunI: 1.3, exp: 1, a: '#22e6ff', b: '#ff4fd8', acc: 160 },
    snow: { bg: '#cfe0f0', ground: '#f0f6fa', hemiSky: '#ffffff', hemiGround: '#a8b8d0', hemi: 0.9, sun: '#f4f8ff', sunI: 1.5, exp: 0.86, a: '#8ac8ff', acc: 30, snow: true },
    cave: { bg: '#130c26', ground: '#2a2240', hemiSky: '#a890ff', hemiGround: '#2a1a3a', hemi: 0.6, sun: '#c8b8ff', sunI: 1.1, exp: 1.05, a: '#22e6ff', b: '#b45cff', acc: 220 },
    castle: { bg: '#f0a070', ground: '#6a8a4a', hemiSky: '#ffd8b0', hemiGround: '#5a4a3a', hemi: 0.75, sun: '#ffb070', sunI: 2.2, exp: 0.92, a: '#ff7a3a', b: '#ffd23a', acc: 60 },
    farm: { bg: '#2c2050', ground: '#3e6a3a', hemiSky: '#b8a8ff', hemiGround: '#2a3a2a', hemi: 0.7, sun: '#d8d0ff', sunI: 1.4, exp: 1, a: '#7affd0', b: '#ff4fd8', acc: 160 },
    space: { bg: '#05030f', ground: '#2a1a4a', hemiSky: '#9a8aff', hemiGround: '#1a1030', hemi: 0.65, sun: '#e0d8ff', sunI: 1.5, exp: 1.05, a: '#22e6ff', b: '#ff4fd8', acc: 220, stars: true },
  };
  // [model, size] lists: big pieces go behind the top of the board, small ones on both sides
  const SCENES = {
    meadow: { back: [['tile-tree-quad', 7], ['detail-tree-large', 4], ['tree', 4], ['tree-pine', 4.5], ['tile-tree', 5]], side: [['flowers', 1.4], ['flowers-tall', 1.4], ['mushrooms', 1.3], ['tree', 3], ['detail-rocks-large', 2], ['fence-straight', 2.2]] },
    pirate: { back: [['ship-pirate-large', 9], ['ship-pirate-medium', 7], ['tower-complete-small', 5], ['ship-wreck', 7]], side: [['palm-detailed-bend', 4], ['palm-straight', 4], ['patch-sand', 4], ['barrel', 1.2], ['chest', 1.4], ['rocks-sand-a', 2.4], ['flag-pirate-high', 2]] },
    city: { back: [['building-skyscraper-a', 7], ['building-skyscraper-b', 7], ['building-skyscraper-c', 7], ['building-skyscraper-e', 7], ['building-c', 6]], side: [['building-type-a', 5], ['building-type-c', 5], ['taxi', 2.2], ['tree', 2.6]] },
    snow: { back: [['snow-tile-tree-quad', 7], ['snow-detail-tree-large', 4.5], ['tree-pine-snow', 5], ['snow-wood-structure-high', 5]], side: [['tree-snow', 3], ['snow-detail-rocks-large', 2.2], ['snow-detail-crystal-large', 2], ['tree-pine-snow', 3]] },
    cave: { back: [['tower-round-crystals', 6], ['detail-crystal-large', 5], ['tile-crystal', 6], ['rock_crystalsLargeA', 6]], side: [['detail-crystal-large', 2.5], ['rock_crystals', 2.4], ['detail-rocks-large', 2.5], ['mushrooms', 1.4], ['rocks', 2]] },
    castle: { back: [['castle-gate', 8], ['castle-wall', 8], ['tower-complete-large', 6], ['tower-watch', 5], ['castle-window', 8]], side: [['flag-high-pennant', 2.4], ['tree', 3], ['crate', 1.3], ['barrel', 1.2], ['tower-complete-small', 3.5]] },
    farm: { back: [['tile-tree-quad', 7], ['wood-structure-high', 5], ['tile-rock', 6], ['detail-tree-large', 4.5]], side: [['crate', 1.3], ['fence-straight', 2.2], ['flowers', 1.4], ['barrel', 1.2], ['tree', 3]] },
    space: { back: [['hangar_roundGlass', 7], ['satelliteDish_large', 6], ['rocket_baseA', 3], ['rock_largeA', 6], ['meteor_detailed', 5]], side: [['rover', 2.4], ['alien', 1.4], ['astronautA', 1.4], ['craft_racer', 3], ['craft_speederA', 3], ['rock_crystals', 2.4]] },
  };
  const sceneGroups = {}, props = {};
  let look = LOOKS.meadow, lookName = 'meadow';
  function setLook(name) {
    lookName = LOOKS[name] ? name : 'meadow';
    look = LOOKS[lookName];
    scene.background.set(look.bg);
    scene.fog.color.set(look.bg);
    ground.material.color.set(look.ground);
    hemi.color.set(look.hemiSky);
    hemi.groundColor.set(look.hemiGround);
    hemi.intensity = look.hemi;
    sun.color.set(look.sun);
    sun.intensity = look.sunI;
    accentA.color.set(look.a);
    accentB.color.set(look.b || look.a);
    accentA.intensity = accentB.intensity = look.acc;
    renderer.toneMappingExposure = look.exp;
    for (const [k, g] of Object.entries(sceneGroups)) g.visible = k === lookName;
    snow.visible = !!look.snow;
    starfield.visible = !!look.stars;
  }
  // scenery is placed by a seeded scatter, away from the board and the camera
  function buildScene(name) {
    const def = SCENES[name], g = new THREE.Group(), rng = seeded(B.SHAPES.length * 77 + name.length * 131 + name.charCodeAt(0)), used = [];
    const free = (x, z, r) => used.every(([a, b, s]) => Math.hypot(a - x, b - z) > (s + r) * 0.55);
    const put = (model, size, x, z) => {
      if (!props[model]) return;
      const o = modelCopy(props[model], size, { shadow: false });
      o.position.set(x, -0.25, z);
      o.rotation.y = (rng() - 0.5) * 1.2 + (z < BOARD_TOP - 6 ? 0 : x < 0 ? Math.PI / 2 : -Math.PI / 2);
      g.add(o);
      used.push([x, z, size]);
    };
    // behind the board: a row of big pieces, and a second one further back
    for (let row = 0; row < 2; row++) for (let i = 0; i < 6; i++) {
      const [m, s] = def.back[(i + row * 2) % def.back.length], x = -20 + i * 8 + (rng() - 0.5) * 3, z = BOARD_TOP - 6 - row * 9 - rng() * 3;
      if (free(x, z, s)) put(m, s * (row ? 1.25 : 1), x, z);
    }
    // the two sides
    for (let i = 0; i < 26; i++) {
      const [m, s] = def.side[i % def.side.length], side = i % 2 ? 1 : -1, x = side * (W / 2 + 1.6 + s / 2 + rng() * 9), z = BOARD_TOP - 3 + rng() * (BOARD_LEN + 6);
      if (free(x, z, s)) put(m, s, x, z);
    }
    world.add(g);
    return g;
  }
  function loadScenes() {
    loadGlb('props').then((gl) => {
      for (const c of gl.scene.children) {
        c.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = 0.6; });
        props[c.name.replace(/\(Clone\)$/, '')] = c;
      }
      for (const name of Object.keys(SCENES)) sceneGroups[name] = buildScene(name);
      setLook(lookName);
    }).catch((e) => console.warn('scenes', e));
  }
  // falling snow, and stars for the space world
  const snow = (() => {
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(-20, 20); pos[i * 3 + 1] = rand(0, 16); pos[i * 3 + 2] = rand(-24, 14); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pt = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.12, transparent: true, opacity: 0.9, depthWrite: false }));
    pt.frustumCulled = false;
    pt.visible = false;
    scene.add(pt);
    return pt;
  })();
  function updateSnow(dt) {
    if (!snow.visible) return;
    const a = snow.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (1.1 + (i % 5) * 0.16); if (y < 0) y += 16; a.setY(i, y); }
    a.needsUpdate = true;
  }
  const starfield = (() => {
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), e = rand(0.05, 1.4), d = 160; pos[i * 3] = Math.cos(a) * Math.cos(e) * d; pos[i * 3 + 1] = Math.sin(e) * d; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * d - 40; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pt = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.8, sizeAttenuation: true, fog: false }));
    pt.visible = false;
    scene.add(pt);
    return pt;
  })();

  // ---------- game state ----------
  const S = {
    state: 'menu', // menu | play | over | paused
    mode: 'level', // level | endless | daily
    level: null, run: 0, G: null, cur: null, next: null, curV: null, nextV: null, left: 0, aim: 0, aimNow: 0, aiming: false, shot: null, busy: false,
    longAim: false, endlessN: 0, danger: false, cam: 'menu', kind: 'clear', shake: 0,
  };
  const wait = (sec) => new Promise((res) => tween(sec, () => {}, res));
  const visOf = new Map();
  const boardPos = (r, c) => [B.cellX(S.G, r, c), BZ(B.cellY(S.G, r))];
  const MUZZLE = 1.15;

  function clearBoard() {
    for (const v of vis) killVis(v);
    vis.length = 0;
    visOf.clear();
    S.curV = S.nextV = null;
  }
  // every cell of the board gets its orb on screen; orbs glide to where their cell now is
  function syncBoard(snap, from) {
    B.each(S.G, (cell, r, c) => {
      const [x, z] = boardPos(r, c);
      let v = visOf.get(cell);
      if (!v) {
        v = orbVis(cell, from ? from[0] : x, from ? from[1] : z);
        visOf.set(cell, v);
        if (!snap) { v.s = 0; v.grow = true; }
      }
      v.tx = x; v.tz = z;
      if (snap) { v.x = x; v.z = z; }
    });
    const G = S.G;
    ceiling.position.set(0, 0.06, BZ(-G.top) - 0.12);
    deadLine.position.set(0, 0.02, BZ(B.cellY(G, B.deadRow(G)) + H / 2));
    if (G.blocks.length !== blockMeshes.length) buildBlocks(G);
    G.blocks.forEach((b, i) => { blockMeshes[i].userData.tx = B.blockX(b, G.shots); if (snap) blockMeshes[i].position.x = blockMeshes[i].userData.tx; });
  }
  const fakeCell = (shot) => (shot.kind === 'orb' ? { k: 'orb', col: shot.col } : { k: shot.kind });
  function aimDir(a) { return [Math.sin(a), Math.cos(a)]; }
  // the orb in the launcher and the next one beside it
  function setLoaded() {
    if (S.curV) killVis(S.curV);
    if (S.nextV) killVis(S.nextV);
    S.curV = S.nextV = null;
    if (S.cur) { S.curV = orbVis(fakeCell(S.cur), 0, BZ(LAUNCH_Y)); S.curV.s = 0; S.curV.grow = true; S.curV.ui = 'cur'; }
    if (S.next) { S.nextV = orbVis(fakeCell(S.next), NEXT_X, NEXT_Z); S.nextV.s = 0; S.nextV.grow = true; S.nextV.ui = 'next'; S.nextV.max = 0.78; }
  }
  const NEXT_X = -2.5, NEXT_Z = BZ(LAUNCH_Y) + 0.7;
  // an orb colour that is still on the board, so that no shot is wasted on a colour that has gone
  function fixColour(shot) {
    if (!shot || shot.kind !== 'orb') return shot;
    const cols = B.colours(S.G);
    if (cols.length && !cols.includes(shot.col)) shot.col = cols[Math.floor(S.G.rng() * cols.length)];
    return shot;
  }

  // ---------- starting a game ----------
  function endlessSpec(seed) { return { rows: 6, colours: 4, shape: 'full', seed, clump: 0.35 }; }
  function beginRun(mode, opt = {}) {
    tweens.length = 0;
    S.run++;
    S.mode = mode;
    S.level = opt.level || null;
    const L = S.level, seed = opt.seed || Math.floor(Math.random() * 1e9);
    const spec = L ? Object.assign({}, L.spec) : endlessSpec(seed % 1e6);
    S.kind = L ? L.kind : 'clear';
    S.G = B.create(spec);
    S.G.rng = seeded(mode === 'daily' ? seed : (spec.seed || 1) * 7 + Math.floor(Math.random() * 1e6)); // the launcher's colours differ from game to game; the daily's are the same for everyone
    S.left = L ? L.shots : Infinity;
    Object.assign(S, { aim: 0, aimNow: 0, aiming: false, shot: null, busy: true, longAim: false, endlessN: 0, danger: false, shake: 0 });
    S.state = 'play';
    save.stats.games++;
    saveGame();
    setLook(L && L.ch ? CHAPTERS[L.ch - 1].look : mode === 'daily' ? CHAPTERS[hash('look' + dayStr()) % CHAPTERS.length].look : 'space');
    clearBoard();
    buildBlocks(S.G);
    buildBoss(S.G);
    syncBoard(true);
    S.cur = fixColour(B.nextShot(S.G));
    S.next = B.nextShot(S.G);
    setLoaded();
    S.cam = 'play';
    document.body.classList.add('playing');
    for (const id of ['menu', 'result', 'pause', 'panel', 'intro']) $(id).classList.add('hidden');
    $('hud').classList.remove('hidden');
    showHint(null);
    renderHud();
    layout();
    intro(S.run);
  }
  const startLevel = (L) => beginRun(L.id === 'daily' ? 'daily' : 'level', { level: L });
  const startEndless = () => beginRun('endless');
  function startDaily() { const seed = hash('bubble' + dayStr()) % 1e6; beginRun('daily', { level: window.NBUB_LEVELS.daily(seed), seed }); }
  const restart = () => { if (S.mode === 'level') startLevel(S.level); else if (S.mode === 'daily') startDaily(); else startEndless(); };

  // the card before a level: what to do, and the world's new thing
  async function intro(run) {
    const L = S.level, el = $('intro');
    const title = S.mode === 'level' ? `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}` : S.mode === 'daily' ? '📅 ' + T('nbub_daily_t') : '♾️ ' + T('nbub_endless_t');
    const what = S.mode === 'level' ? T('nbub_do_' + L.kind, { n: L.shots, c: S.G.critters }) : T(S.mode === 'daily' ? 'nbub_do_daily' : 'nbub_do_endless', { n: L ? L.shots : 0 });
    const note = S.mode === 'level' && L.n <= 2 && L.ch > 1 ? T('nbub_rule_' + L.ch) : S.kind === 'boss' ? T('nbub_tip_boss') : S.kind === 'free' ? T('nbub_tip_free') : T('nbub_tip_aim');
    el.innerHTML = `<small>${title}</small><b>${what}</b><span>${note}</span>`;
    el.classList.remove('hidden');
    sfx.start();
    await wait(L && L.tutorial ? 2.6 : 1.8);
    if (run !== S.run) return;
    el.classList.add('hidden');
    S.busy = false;
    if (!save.seen.aim) showHint(T(isTouch ? 'nbub_hint_touch' : 'nbub_hint_mouse'));
  }

  // ---------- a shot ----------
  function fire() {
    if (S.state !== 'play' || S.busy || !S.cur || !S.curV) return;
    const G = S.G, t = B.trace(G, S.aim, 0, LAUNCH_Y);
    S.busy = true;
    S.aiming = false;
    if (S.mode !== 'endless') S.left--;
    save.stats.shots++;
    if (!save.seen.aim) { save.seen.aim = 1; showHint(null); }
    const pts = t.pts.slice();
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    S.shot = { v: S.curV, shot: S.cur, t, pts, len, d: 0, seg: 1 };
    S.curV.ui = null; // it is on the board now, no longer in the launcher
    S.curV.max = 0;
    S.curV = null;
    dots.count = 0;
    sfx.shoot();
    kickBack = 1;
    renderHud();
  }
  let kickBack = 0;
  function updateShot(dt) {
    const f = S.shot;
    if (!f) return;
    f.d += dt * 26;
    let d = f.d, i = 1;
    for (; i < f.pts.length; i++) {
      const l = Math.hypot(f.pts[i][0] - f.pts[i - 1][0], f.pts[i][1] - f.pts[i - 1][1]);
      if (d <= l) { const k = l ? d / l : 1; f.v.x = lerp(f.pts[i - 1][0], f.pts[i][0], k); f.v.z = BZ(lerp(f.pts[i - 1][1], f.pts[i][1], k)); break; }
      d -= l;
    }
    if (i > f.seg && i < f.pts.length) { f.seg = i; sfx.bounce(); }
    f.v.tx = f.v.x; f.v.tz = f.v.z;
    if (f.d >= f.len) { const [x, y] = f.pts[f.pts.length - 1]; f.v.x = x; f.v.z = BZ(y); S.shot = null; land(f); }
  }
  async function land(f) {
    const G = S.G, run = S.run, v = f.v;
    if (!f.t.cell) { // it bounced back down: the shot is gone
      G.shots++;
      v.fall = { vx: rand(-1, 1), vy: 3, vz: 6 };
      sfx.bad();
      await wait(0.3);
      if (run === S.run) afterShot(null);
      return;
    }
    const [r, c] = f.t.cell, before = new Map();
    B.each(G, (cell, rr, cc) => before.set(rr + ',' + cc, cell));
    const ev = B.place(G, r, c, f.shot);
    const placed = G.cells[r] && G.cells[r][c];
    const [px, pz] = boardPos(r, c);
    v.tx = px; v.tz = pz;
    if (placed) { visOf.set(placed, v); v.cell = placed; }
    sfx.stick();
    if (ev.rainbowCol != null && placed) { v.cell = placed; burst(_p.set(px, OY, pz), ORB_COLS[ev.rainbowCol], 20, 3); }
    // pops: one after another from where the orb landed
    const popVis = (a, b, cell) => visOf.get(cell) || (a === r && b === c ? v : null);
    const order = [...ev.blast.map(([a, b]) => [a, b, before.get(a + ',' + b), true]), ...ev.pop.map(([a, b, cell]) => [a, b, cell, false])];
    order.sort((p, q) => Math.hypot(p[0] - r, p[1] - c) - Math.hypot(q[0] - r, q[1] - c));
    order.forEach(([a, b, cell, blast], i) => {
      const pv = popVis(a, b, cell);
      if (!pv) return;
      visOf.delete(cell);
      pv.tx = pv.x; pv.tz = pv.z;
      tween(0.09, (k) => { pv.s = 1 + k * 0.35; }, () => {
        if (S.run !== run) return;
        const col = pv.cell.k === 'orb' ? ORB_COLS[pv.cell.col] : pv.cell.k === 'bomb' ? '#ff8a2a' : pv.cell.k === 'stone' ? '#b0a898' : '#ffffff';
        burst(_p.set(pv.x, OY, pv.z), col, blast ? 26 : 12, blast ? 5 : 3.2);
        if (pv.cell.critter) freeCritter(pv);
        if (blast) { sfx.bomb(); S.shake = Math.max(S.shake, 0.35); } else sfx.pop(i);
        killVis(pv);
      }, Math.min(0.5, i * 0.035));
    });
    // drops: everything no longer hanging falls towards you
    ev.drop.forEach(([, , cell], i) => {
      const dv = visOf.get(cell) || (cell === placed ? v : null);
      if (!dv) return;
      visOf.delete(cell);
      const go = () => { dv.fall = { vx: rand(-1.2, 1.2), vy: rand(2.5, 4.5), vz: rand(4, 7) }; if (dv.cell.critter) freeCritter(dv); };
      if (i) tween(0.01, () => {}, go, 0.12 + Math.min(0.4, i * 0.015)); else go();
    });
    if (ev.drop.length) tween(0.01, () => {}, () => sfx.drop(ev.drop.length), 0.15);
    // points, a combo, the boss
    const nPop = ev.pop.length + ev.blast.length;
    if (ev.points) floatText('+' + fmt(ev.points), px, pz, ev.drop.length >= 6 || ev.freed ? 'gold' : '');
    if (ev.drop.length >= 8) bigText(T('nbub_avalanche'), 'good');
    else if (ev.combo >= 3 && nPop) bigText(T('nbub_combo', { n: ev.combo }), 'good');
    if (ev.boss && G.boss) hurtBoss(ev.boss);
    // stats and quests
    const st = save.stats;
    st.popped += nPop; st.dropped += ev.drop.length; st.freed += ev.freed; st.bombs += ev.blast.length;
    st.bestDrop = Math.max(st.bestDrop, ev.drop.length);
    st.bestCombo = Math.max(st.bestCombo, ev.combo);
    if (nPop) bump('popped', nPop);
    if (ev.drop.length) bump('dropped', ev.drop.length);
    if (ev.freed) bump('freed', ev.freed);
    if (ev.blast.length) bump('bombs', ev.blast.length);
    renderHud();
    await wait(nPop || ev.drop.length ? 0.32 : 0.12);
    if (run === S.run) afterShot(ev);
  }
  // a critter set free hops up and flies away
  function freeCritter(v) {
    const o = v.mesh;
    if (!o) return;
    v.mesh = null;
    const y0 = o.position.y, x0 = o.position.x, z0 = o.position.z, s0 = o.scale.x;
    burst(o.position, '#ffd34d', 18, 3);
    sfx.freed();
    floatText('🐣 +250', x0, z0, 'gold');
    tween(1.1, (k) => { o.position.set(x0 + Math.sin(k * 9) * 0.3, y0 + k * 5 + Math.sin(k * Math.PI) * 1.2, z0 - k * 2); o.rotation.y += 0.25; o.scale.setScalar(s0 * (1.2 - k * 0.6)); }, () => world.remove(o));
  }
  async function afterShot(ev) {
    const G = S.G, run = S.run;
    let attack = [];
    if (S.mode === 'endless') {
      // a new row comes down every few shots, sooner as the score grows; an almost empty board gets two rows
      S.endlessN++;
      const every = Math.max(4, 8 - Math.floor(G.score / 4000)), nCol = Math.min(6, 4 + Math.floor(G.score / 6000));
      const fill = () => Math.floor(G.rng() * nCol);
      if (S.endlessN % every === 0) { B.dropCeiling(G, fill); sfx.ceiling(); S.shake = 0.25; }
      if (B.count(G) < 14) { B.dropCeiling(G, fill); B.dropCeiling(G, fill); sfx.ceiling(); }
    } else {
      const te = B.turnEnd(G);
      if (te.ceiling) { sfx.ceiling(); S.shake = 0.3; floatText(T('nbub_ceiling'), 0, BZ(-G.top) + 0.8, 'bad'); }
      attack = te.attack;
    }
    if (attack.length && ufo) { // the boss fires orbs at the board
      sfx.boss();
      beamFlash();
      syncBoard(false, ufo.userData.home);
    } else syncBoard(false);
    renderHud();
    const res = S.mode === 'endless' ? (B.lost(G) ? 'lose' : null) : B.result(G, S.kind, S.left);
    if (res) { await endGame(res); return; }
    if (attack.length) await wait(0.35);
    if (run !== S.run) return;
    S.cur = fixColour(S.next);
    S.next = B.nextShot(G);
    setLoaded();
    // a warning when the orbs come close to the line
    const danger = B.lowestRow(G) >= B.deadRow(G) - 2;
    if (danger && !S.danger) { sfx.warn(); showHint(T('nbub_hint_danger'), 3); }
    S.danger = danger;
    if (S.mode === 'level' && S.left === 3) toast('⚠️ ' + T('nbub_three_left'));
    if (S.mode === 'level' && S.level.tutorial && G.shots === 3 && !save.seen.swap) { save.seen.swap = 1; showHint(T('nbub_hint_swap'), 5); }
    S.busy = false;
  }
  function swapShots() {
    if (S.state !== 'play' || S.busy || !S.next) return;
    [S.cur, S.next] = [S.next, S.cur];
    const a = S.curV, b = S.nextV;
    S.curV = b; S.nextV = a;
    if (b) { b.ui = 'cur'; b.max = 1; }
    if (a) { a.ui = 'next'; a.max = 0.78; }
    sfx.swap();
  }
  async function endGame(res) {
    const G = S.G, run = S.run;
    S.busy = true;
    dots.count = 0;
    if (res === 'win') {
      const bonus = S.mode === 'endless' ? 0 : B.winBonus(G, S.left);
      G.score += bonus;
      bigText(T(S.kind === 'boss' ? 'nbub_boss_down' : S.kind === 'free' ? 'nbub_all_free' : 'nbub_cleared'), 'good');
      if (S.kind === 'boss' && ufo) killBoss();
      // what is left falls, for points
      let i = 0;
      B.each(G, (cell, r, c) => {
        if (cell.k === 'boss') return;
        const v = visOf.get(cell);
        G.cells[r][c] = null;
        if (!v) return;
        visOf.delete(cell);
        tween(0.01, () => {}, () => { v.fall = { vx: rand(-1, 1), vy: rand(2, 4), vz: rand(4, 7) }; if (cell.critter) freeCritter(v); }, 0.25 + (i++) * 0.03);
      });
      if (bonus) tween(0.01, () => {}, () => { floatText(T('nbub_bonus', { n: fmt(bonus) }), 0, BZ(LAUNCH_Y) - 4, 'gold'); sfx.coin(); }, 0.6);
      await wait(1.6);
    } else {
      bigText(T(B.lost(G) ? 'nbub_too_low' : 'nbub_no_shots'), 'bad');
      if (B.lost(G)) { for (const v of vis) if (!v.ui && v.cell.k !== 'boss') v.flash = 1; sfx.warn(); }
      await wait(1.4);
    }
    if (run === S.run) finish({ win: res === 'win' });
  }

  // ---------- the boss ----------
  function hurtBoss(n) {
    const b = S.G.boss;
    sfx.hit();
    floatText(`-${n}`, ufo ? ufo.position.x : 0, ufo ? ufo.position.z + 1 : 0, 'bad');
    if (ufo) { ufo.userData.hurt = 1; burst(ufo.position, '#ff5a6a', 16, 3); }
    renderHud();
    if (b.hp <= 0) save.stats.bosses++;
  }
  function beamFlash() {
    if (!beam) return;
    tween(0.5, (k) => beam.traverse((o) => { if (o.isMesh) o.material.opacity = Math.sin(k * Math.PI) * 0.7; }));
  }
  function killBoss() {
    const u = ufo, y0 = u.position.y;
    ufo = null;
    sfx.bossDown();
    burst(u.position, '#ffd34d', 60, 6);
    tween(1.4, (k) => { u.position.y = y0 + k * k * 14; u.rotation.y += 0.3; u.rotation.z = Math.sin(k * 20) * 0.3 * (1 - k); }, () => world.remove(u));
  }
  function updateBoss(dt, t) {
    if (!ufo) return;
    const [x, z] = ufo.userData.home, hurt = ufo.userData.hurt || 0;
    ufo.position.set(x + Math.sin(t * 1.3) * 0.25 + (hurt ? Math.sin(t * 60) * 0.15 * hurt : 0), 1.3 + Math.sin(t * 2) * 0.15, z + 0.4);
    ufo.rotation.y += dt * 0.6;
    ufo.userData.hurt = Math.max(0, hurt - dt * 2);
  }

  // ---------- the orbs move ----------
  function updateBoard(dt, t) {
    const k = 1 - Math.exp(-dt * 12);
    for (const v of vis) {
      if (v.fall) {
        const f = v.fall;
        f.vy -= 22 * dt;
        v.x += f.vx * dt; v.y += f.vy * dt; v.z += f.vz * dt;
        if (v.y < OY && f.vy < 0) { v.y = OY; f.vy = -f.vy * 0.45; f.n = (f.n || 0) + 1; }
        f.t = (f.t || 0) + dt;
        if (f.t > 0.45) v.s -= dt * 2.2;
        if (v.s <= 0 || Math.abs(v.x) > W / 2 - 0.2 && f.t > 1) killVis(v);
        continue;
      }
      if (v.ui === 'cur') { const [dx, dz] = aimDir(S.aimNow); v.tx = dx * MUZZLE; v.tz = BZ(LAUNCH_Y) - dz * MUZZLE; }
      if (v.ui === 'next') { v.tx = NEXT_X; v.tz = NEXT_Z; }
      if (v.tx != null && v !== (S.shot && S.shot.v)) { v.x += (v.tx - v.x) * k; v.z += (v.tz - v.z) * k; }
      if (v.grow) { v.s = Math.min(v.max || 1, v.s + dt * 5); if (v.s >= (v.max || 1)) v.grow = false; } else if (v.max && v.s > v.max) v.s = Math.max(v.max, v.s - dt * 3);
      else if (v.ui === 'cur' && v.s < 1) v.s = Math.min(1, v.s + dt * 3);
      if (v.flash) { v.flash = Math.max(0, v.flash - dt * 0.6); v.y = OY + Math.abs(Math.sin(t * 18)) * 0.15 * v.flash; }
    }
    for (const m of blockMeshes) m.position.x += (m.userData.tx - m.position.x) * (1 - Math.exp(-dt * 4));
    // the launcher turns with the aim and kicks back on a shot
    S.aimNow += (S.aim - S.aimNow) * (1 - Math.exp(-dt * 18));
    launcher.rotation.y = -S.aimNow;
    kickBack = Math.max(0, kickBack - dt * 5);
    if (gun) gun.position.z = kickBack * 0.25;
    // the dead line glows when the orbs come near
    deadLine.material.opacity = S.danger ? 0.55 + Math.sin(t * 9) * 0.4 : 0.6;
    // the aim guide
    if (S.state === 'play' && !S.busy && S.curV) {
      const tr = B.trace(S.G, S.aim, 0, LAUNCH_Y), first = tr.pts.length > 2 ? Math.hypot(tr.pts[1][0] - tr.pts[0][0], tr.pts[1][1] - tr.pts[0][1]) : 99;
      showGuide(tr.pts, S.longAim ? 80 : Math.min(first + 3.5, 30), S.cur.kind === 'orb' ? ORB_COLS[S.cur.col] : '#ffffff');
    } else if (S.state !== 'paused') dots.count = 0;
  }

  // ---------- the end of a game ----------
  function finish(o) {
    if (S.state === 'menu' || S.state === 'over') return;
    S.state = 'over';
    S.run++;
    S.busy = true;
    S.aiming = false;
    dots.count = 0;
    showHint(null);
    $('intro').classList.add('hidden');
    const L = S.level, G = S.G, lines = [], score = G.score;
    let stars = 0, coins = 0, xp = 0, win = !!o.win && !o.quit, isBest = false;
    if (S.mode === 'level') {
      if (win) {
        stars = 1 + (score >= L.stars[0] ? 1 : 0) + (score >= L.stars[1] ? 1 : 0);
        save.stats.wins++;
        bump('wins', 1);
        const old = save.stars[L.id] || 0, wasOpen = CHAPTERS.map((c) => chapterOpen(c.id));
        if (stars > old) {
          const n = stars - old;
          save.stars[L.id] = stars;
          save.stats.starsEarned += n;
          bump('starsEarned', n);
          coins += n * 30;
          lines.push(T('nbub_stars_new', { n, c: n * 30 }));
        }
        isBest = score > (save.scores[L.id] || 0);
        if (isBest) save.scores[L.id] = score;
        save.stats.levels++;
        coins += 20 + stars * 10;
        xp += 50 + stars * 20;
        CHAPTERS.forEach((c, i) => { if (!wasOpen[i] && chapterOpen(c.id)) lines.push('🔓 ' + T('nbub_unlocked_ch', { t: T(c.key) })); });
      } else { coins += 5; xp += 15; }
    } else if (S.mode === 'daily') {
      if (!o.quit && score > 0) {
        if (win) { save.stats.wins++; bump('wins', 1); }
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; save.stats.daily++; coins += 100; lines.push(T('nbub_daily_bonus', { c: 100 })); }
        isBest = score > save.daily.best;
        if (isBest) save.daily.best = score;
        coins += Math.round(score / 60);
        xp += 60;
      }
    } else {
      isBest = score > save.best;
      if (isBest) save.best = score;
      save.stats.endless = Math.max(save.stats.endless, score);
      coins += Math.round(score / 80);
      xp += 15 + Math.round(score / 150);
    }
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nbub_level_up', { n: up.level, c: up.bonus }));
    for (const q of checkAchievements()) lines.push(T('nbub_ach_done', { t: achName(q), c: q[2] }));
    saveGame();
    if (win || (S.mode === 'endless' && isBest && score)) sfx.win(); else sfx.lose();

    // the result screen
    const label = $('r-label');
    label.textContent = S.mode === 'level' ? (win ? (L.n === PER ? T('nbub_world_done') : T('nbub_win')) : T('nbub_lost')) : S.mode === 'daily' ? T('nbub_daily_done') : T('nbub_over');
    label.className = 'label ' + (win || S.mode !== 'level' ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' && win ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' ? starChips(L, score, true) : '';
    $('r-score').textContent = fmt(score);
    $('r-stats').textContent = T('nbub_r_stats', { p: fmt(G.popped), d: fmt(G.dropped) }) + (G.critters ? ` · 🐣 ${G.freed}/${G.critters}` : '');
    $('r-best').textContent = isBest && score ? '🏆 ' + T('nbub_new_best') : S.mode === 'daily' ? T('nbub_daily_best', { n: fmt(save.daily.best) }) : S.mode === 'endless' ? T('nbub_best', { n: fmt(save.best) }) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && win ? LEVELS[LEVELS.indexOf(L) + 1] : null, canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nbub_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = T('nbub_retry');
    $('r-board').style.display = S.mode !== 'level' && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(win, stars, score, o.quit);
    }, 350);
  }
  // hub progress and leaderboards: the endless score, and the points of the Daily Puzzle
  function reportRun(win, stars, score, quit) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (score > 0 && !quit) NP.report({ score, board: 'neon-bubble-pop-daily', boardName: 'Neon Bubble Pop · ' + T('nbub_daily_t'), win: true }); else NP.report({ win: false }); } else if (S.mode === 'level') NP.report({ stars, win, final: true });
      else NP.report(score && !quit ? { score, win: score >= 3000, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nbub_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-bubble-pop-daily', name: 'Neon Bubble Pop · ' + T('nbub_daily_t') } : { id: 'neon-bubble-pop', name: 'Neon Bubble Pop' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); restart(); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- HUD ----------
  // the score each star takes; res: show which ones were met
  function starChips(L, score, res) {
    return L.stars.map((n, i) => { const ok = score >= n; return `<span class="chip ${ok ? 'ok' : res ? 'no' : ''}">${'★'.repeat(i + 2)} ${fmt(n)}</span>`; }).join('');
  }
  function renderHud() {
    const L = S.level, G = S.G;
    if (!G) return;
    $('lvl-name').textContent = S.mode === 'level' ? `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${L.id}` : S.mode === 'daily' ? '📅 ' + T('nbub_daily_t') : '♾️ ' + T('nbub_endless_t');
    $('score').textContent = fmt(G.score);
    $('score-t').textContent = T('nbub_score');
    $('shots').style.display = S.mode === 'endless' ? 'none' : '';
    $('shots').innerHTML = `<b class="${S.left <= 3 ? 'low' : ''}">${S.left}</b><small>${T('nbub_shots')}</small>`;
    let task = '';
    if (S.kind === 'free') task = `🐣 ${G.freed}/${G.critters}`;
    else if (S.kind === 'boss' && G.boss) task = `<span class="bossbar"><i style="width:${G.boss.hp / G.boss.max * 100}%"></i></span> ${G.boss.hp}`;
    else if (S.mode !== 'endless') task = `🔵 ${B.count(G, (c) => c.k !== 'boss')}`;
    $('task').innerHTML = task;
    $('task').style.display = task ? '' : 'none';
    $('goal').innerHTML = S.mode === 'level' ? starChips(L, G.score, false) : S.mode === 'daily' && save.daily.date === dayStr() && save.daily.best ? `<span class="chip">${T('nbub_daily_best', { n: fmt(save.daily.best) })}</span>` : S.mode === 'endless' ? `<span class="chip">${T('nbub_best', { n: fmt(save.best) })}</span>` : '';
    for (const b of BOOSTS) { const n = save.boosts[b.id] || 0, el = $('b-' + b.id); el.querySelector('em').textContent = n || '+'; el.classList.toggle('empty', !n); el.classList.toggle('on', b.id === 'aim' && S.longAim); }
  }
  function useBoost(id) {
    if (S.state !== 'play' || S.busy || !S.cur) return;
    if (!save.boosts[id]) { toast(T('nbub_boost_none')); sfx.bad(); return; }
    if (id === 'aim') { if (S.longAim) return; S.longAim = true; } else {
      if (S.cur.kind === id) return;
      if (S.cur.kind === 'orb') S.next = S.cur; // the orb waits its turn
      S.cur = { kind: id };
      setLoaded();
    }
    save.boosts[id]--;
    saveGame();
    sfx.boost();
    renderHud();
  }
  for (const b of BOOSTS) $('b-' + b.id).onclick = (e) => { e.stopPropagation(); sfx.init(); useBoost(b.id); };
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
    for (const old of document.querySelectorAll('.big')) old.remove();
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
  // points that float up from the board
  function floatText(text, x, z, kind) {
    const [sx, sy] = screenOf(x, 1, z), el = document.createElement('div');
    el.className = 'float ' + (kind || '');
    el.textContent = text;
    el.style.left = sx + 'px';
    el.style.top = sy + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }
  const _v = new THREE.Vector3();
  function screenOf(x, y, z) {
    _v.set(x, y, z).project(camera);
    return [(_v.x + 1) / 2 * window.innerWidth, (1 - _v.y) / 2 * window.innerHeight];
  }

  // ---------- input: aim with the mouse or a finger, let go to shoot; tap the next orb to swap ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function boardAt(x, y) { // the board point under a screen point
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, t = (OY - o.y) / d.y;
    return t > 0 ? [o.x + d.x * t, -(o.z + d.z * t) - 7] : null;
  }
  function aimAt(x, y) {
    const p = boardAt(x, y);
    if (!p) return false;
    const dy = Math.max(0.35, p[1] - LAUNCH_Y);
    S.aim = clamp(Math.atan2(p[0], dy), -1.38, 1.38);
    return p[1] > LAUNCH_Y + 0.9;
  }
  const nearNext = (x, y) => { const [sx, sy] = screenOf(NEXT_X, OY, NEXT_Z), [cx, cy] = screenOf(NEXT_X + 0.9, OY, NEXT_Z); return Math.hypot(x - sx, y - sy) < Math.max(30, Math.hypot(cx - sx, cy - sy) * 1.3); };
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    sfx.init();
    if (S.state !== 'play') return;
    if (nearNext(e.clientX, e.clientY)) { swapShots(); return; }
    if (e.button === 2) { swapShots(); return; }
    S.aiming = true;
    aimAt(e.clientX, e.clientY);
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic event */ }
  });
  el.addEventListener('pointermove', (e) => { if (S.state === 'play' && (S.aiming || e.pointerType === 'mouse')) aimAt(e.clientX, e.clientY); });
  el.addEventListener('pointerup', (e) => {
    if (!S.aiming) return;
    S.aiming = false;
    if (aimAt(e.clientX, e.clientY)) fire(); // let go below the launcher to cancel
  });
  el.addEventListener('pointercancel', () => { S.aiming = false; });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (S.state !== 'play') return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') S.aim = clamp(S.aim - 0.035, -1.38, 1.38);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') S.aim = clamp(S.aim + 0.035, -1.38, 1.38);
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') { e.preventDefault(); fire(); } else if (e.code === 'KeyX' || e.code === 'ArrowDown' || e.code === 'KeyS') swapShots();
  });

  // ---------- layout and camera: high behind the launcher, the whole board in view ----------
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    document.body.classList.toggle('wide', w / h >= 1.05);
    fitCamera();
    S.camSnap = true;
  }
  // the board's corners must fit between the HUD at the top and the bottom edge: the camera backs off until they do
  const fit = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40 };
  const CORNERS = [[-W / 2 - 0.4, BOARD_TOP - 0.6], [W / 2 + 0.4, BOARD_TOP - 0.6], [-W / 2 - 0.4, BOARD_END + 0.2], [W / 2 + 0.4, BOARD_END + 0.2]];
  function fitCamera() {
    const tall = camera.aspect < 0.8, h = innerHeight;
    const pitch = THREE.MathUtils.degToRad(tall ? 76 : camera.aspect < 1.3 ? 64 : 57);
    // room for the HUD: a band at the top (and at the bottom on phones, for the boosters)
    const top = 1 - 2 * Math.min(0.3, (tall ? 112 : 84) / h), bottom = -1 + 2 * Math.min(0.2, (tall ? 70 : 20) / h);
    camera.fov = fit.fov = tall ? 50 : 40;
    camera.updateProjectionMatrix();
    let zc = (BOARD_TOP + BOARD_END) / 2, lo = 4, hi = 120;
    const place = (d) => {
      camera.position.set(0, Math.sin(pitch) * d, zc + Math.cos(pitch) * d);
      camera.lookAt(0, 0, zc);
      camera.updateMatrixWorld();
    };
    const span = () => {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const [x, z] of CORNERS) { _v.set(x, 0, z).project(camera); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); }
      return { x0, x1, y0, y1 };
    };
    for (let pass = 0; pass < 3; pass++) {
      lo = 4; hi = 120;
      for (let i = 0; i < 30; i++) {
        const d = (lo + hi) / 2;
        place(d);
        const s = span();
        if (s.x0 < -0.97 || s.x1 > 0.97 || s.y1 - s.y0 > top - bottom) lo = d; else hi = d;
      }
      place(hi);
      // centre the board in the free band: move the look point along the board
      const s = span(), shift = ((s.y1 + s.y0) / 2 - (top + bottom) / 2);
      zc -= shift * (BOARD_END - BOARD_TOP) / Math.max(0.2, s.y1 - s.y0) * 0.9;
    }
    place(hi);
    fit.p.copy(camera.position);
    fit.q.copy(camera.quaternion);
  }
  const camNow = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40 }, _cq = new THREE.Quaternion(), _cp = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function placeCamera(dt, time) {
    if (S.cam === 'menu') { // a slow swing round the board, a little higher
      const a = Math.sin(time * 0.12) * 0.22;
      _cp.copy(fit.p).sub(_v.set(0, 0, (BOARD_TOP + BOARD_END) / 2));
      _cp.applyAxisAngle(_up, a).multiplyScalar(1.05).add(_v);
      camera.position.copy(_cp);
      camera.lookAt(_v.x, 0, _v.z - 1);
      _cq.copy(camera.quaternion);
    } else { _cp.copy(fit.p); _cq.copy(fit.q); }
    const k = S.camSnap ? 1 : 1 - Math.exp(-dt * 4);
    S.camSnap = false;
    camNow.p.lerp(_cp, k);
    camNow.q.slerp(_cq, k);
    camera.position.copy(camNow.p);
    if (S.shake > 0) { camera.position.x += (Math.random() - 0.5) * S.shake * 0.5; camera.position.y += (Math.random() - 0.5) * S.shake * 0.5; S.shake = Math.max(0, S.shake - dt * 1.2); }
    camera.quaternion.copy(camNow.q);
    camera.fov = fit.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // ---------- menu ----------
  function showMenu() {
    tweens.length = 0;
    S.run++;
    S.state = 'menu';
    S.busy = true;
    S.aiming = false;
    S.shot = null;
    S.level = null;
    S.shake = 0;
    showHint(null);
    document.body.classList.remove('playing');
    for (const id of ['hud', 'result', 'pause', 'intro']) $(id).classList.add('hidden');
    $('menu').classList.remove('hidden');
    menuScene();
    renderMenu();
    layout();
  }
  // the next level's board, waiting
  function menuScene() {
    const L = nextLevel();
    setLook(CHAPTERS[L.ch - 1].look);
    S.G = B.create(Object.assign({}, L.spec));
    S.kind = L.kind;
    clearBoard();
    buildBlocks(S.G);
    buildBoss(S.G);
    syncBoard(true);
    S.cur = B.nextShot(S.G);
    S.next = B.nextShot(S.G);
    setLoaded();
    applyLauncher();
    applyGlass();
    S.aim = 0;
    S.cam = 'menu';
    dots.count = 0;
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nbub_level_short', { n: li.level });
    $('m-xp').textContent = T('nbub_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nbub_tagline');
    const L = nextLevel();
    $('play-t').textContent = T('nbub_play');
    $('play-s').textContent = `${CHAPTERS[L.ch - 1].icon} ${T(CHAPTERS[L.ch - 1].key)} · ${T('nbub_level_n', { id: L.id })}`;
    $('endless-btn').textContent = '♾️ ' + T('nbub_endless');
    $('endless-btn').title = T('nbub_do_endless');
    $('daily-btn').textContent = '📅 ' + T('nbub_daily');
    for (const k of ['levels', 'quests', 'shop', 'awards', 'board']) $(`nav-${k}-t`).textContent = T('nbub_nav_' + k);
    const done = save.quests.list.filter((q) => q.p >= questGoal(q)).length;
    $('c-quests-t').textContent = '📋 ' + T('nbub_quests_t');
    $('c-quests-s').textContent = save.quests.list[0] ? questText(save.quests.list.find((q) => q.p < questGoal(q)) || save.quests.list[0]) : '';
    $('c-quests-n').textContent = T('nbub_quests_s', { done, all: 3 });
    setDot($('c-quests'), unclaimed() > 0);
    setDot($('nav-quests'), unclaimed() > 0);
    const g = giftInfo();
    $('c-gift-t').textContent = '🎁 ' + T('nbub_gift_t');
    $('c-gift-s').textContent = g.ready ? T('nbub_gift_s', { d: Math.min(7, g.streak), c: g.coins }) : T('nbub_gift_claimed');
    setDot($('c-gift'), g.ready);
    $('c-daily-t').textContent = '📅 ' + T('nbub_daily_t');
    $('c-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nbub_daily_best', { n: fmt(save.daily.best) }) : T('nbub_daily_s');
    setDot($('c-daily'), save.daily.date !== dayStr() || !save.daily.done);
    $('credits').textContent = T('nbub_credits');
    $('p-title').textContent = T('nbub_pause');
    $('p-resume').textContent = T('nbub_resume');
    $('p-restart').textContent = T('nbub_restart');
    $('p-giveup').textContent = T('nbub_give_up');
    $('p-quit').textContent = T('nbub_quit');
    for (const [id, key] of [['home-btn', 'nbub_home'], ['hub-btn', 'nbub_all_games']]) { $(id).title = T(key); $(id).setAttribute('aria-label', T(key)); }
    for (const b of BOOSTS) $('b-' + b.id).title = T('nbub_boost_' + b.id);
    $('r-menu').textContent = T('nbub_menu');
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

  // ---------- shop pictures: rendered once ----------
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

  // the shop's pictures: a launcher, a bubble in each glass, the boosters
  const SHOP = { launcher: LAUNCHERS, glass: GLASS, boost: BOOSTS };
  function glassModel(def) {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: def.tint, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.4, emissive: def.rim, emissiveIntensity: 0.35 + (def.glow || 0) * 0.8 });
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.47, 32, 20), m));
    const k = (GLASS.indexOf(def) + 3) % 6, gem = new THREE.Mesh(gems[k].geometry, gemMats[k]);
    gem.rotation.set(0.4, 0.6, 0.2);
    g.add(gem);
    return g;
  }
  function boostModel(id) {
    const o = id === 'bomb' ? specialModel('bomb') : id === 'rainbow' ? specialModel('rainbow') : modelCopy(props0.star, 0.8, { shadow: false });
    o.rotation.set(0.2, 0.5, 0);
    return o;
  }
  const shopPic = (type, it) => (type === 'launcher' ? thumb('l' + it.id, () => { const o = modelCopy(launchers[it.model], 1.9); o.rotation.y = (LAUNCH_TURN[it.model] || 0) + 0.7; return o; }, 0.85)
    : type === 'glass' ? thumb('g' + it.id, () => glassModel(it), 0.7) : thumb('b' + it.id, () => boostModel(it.id), 0.75));

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', ch: 0 };
  const KIND_ICON = { clear: '🔵', free: '🐣', boss: '🛸' };
  function openPanel(kind, opt = {}) {
    sfx.init();
    sfx.click();
    panelState = Object.assign({ kind, tab: panelState.kind === kind ? panelState.tab : '', ch: panelState.ch }, opt);
    $('panel').classList.remove('hidden');
    renderPanel();
  }
  function closePanel() { $('panel').classList.add('hidden'); if (S.state === 'menu') renderMenu(); }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      if (!panelState.ch) panelState.ch = nextLevel().ch;
      const ch = panelState.ch;
      let h = `<h2>🗺️ ${T('nbub_nav_levels')}</h2><div class="chap">`;
      for (const c of CHAPTERS) h += `<button data-ch="${c.id}" class="${c.id === ch ? 'on' : ''} ${chapterOpen(c.id) ? '' : 'locked'}">${c.icon} ${T(c.key)}<br><small>${chapterStars(c.id)}/${PER * 3} ⭐</small></button>`;
      h += `</div><p class="sub">${T('nbub_rule_' + ch)}</p>`;
      if (!chapterOpen(ch)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nbub_chapter_locked', { n: CHAPTERS[ch - 1].needStars })}</p>`;
      const nx = nextLevel();
      h += '<div class="levels">';
      for (const L of LEVELS.filter((x) => x.ch === ch)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        h += `<button class="lv ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}" title="${T('nbub_do_' + L.kind, { n: L.shots, c: L.spec.critters })}"><span>${open ? L.n : '🔒'} ${KIND_ICON[L.kind]}</span><small>${'★'.repeat(st)}${'☆'.repeat(open ? 3 - st : 0)}</small></button>`;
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
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < questGoal(q) || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nbub_claimed') : T('nbub_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nbub_quests_title')}</h2><h3>${T('nbub_daily_q')} <small style="opacity:.6;font-size:12px">${T('nbub_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nbub_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nbub_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const type = SHOP[panelState.tab] ? panelState.tab : 'launcher';
      let h = `<h2>🛍️ ${T('nbub_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of Object.keys(SHOP)) h += `<button data-tab="${t}" class="${t === type ? 'on' : ''}">${T('nbub_tab_' + t)}</button>`;
      h += '</div>';
      if (type === 'boost') h += `<p class="sub">${T('nbub_boost_s')}</p>`;
      h += '<div class="grid">';
      for (const it of SHOP[type]) {
        const pic = `<div class="sw" style="height:92px"><img alt="" src="${shopPic(type, it)}"></div>`;
        if (type === 'boost') {
          h += `<button class="item" data-buy="${it.id}">${pic}${T('nbub_boost_' + it.id)} · ×${save.boosts[it.id] || 0}<br><small><span class="coin"></span> ${fmt(it.price)}</small></button>`;
          continue;
        }
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        h += `<button class="item ${on ? 'on' : ''}" data-buy="${it.id}">${pic}${T(`nbub_${type}_${it.id}`)}<br><small>${on ? T('nbub_in_use') : owned ? T('nbub_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const it = SHOP[type].find((x) => x.id === b.dataset.buy);
          if (type === 'boost') { // boosters can be bought again and again
            if (save.coins < it.price) { toast(T('nbub_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.boosts[it.id] = (save.boosts[it.id] || 0) + 1;
            save.stats.bought++;
            toast(T('nbub_bought'));
            checkAchievements();
          } else {
            if (!save.owned[type].includes(it.id)) {
              if (save.coins < it.price) { toast(T('nbub_not_enough')); sfx.bad(); return; }
              save.coins -= it.price;
              save.owned[type].push(it.id);
              save.stats.bought++;
              toast(T('nbub_bought'));
              checkAchievements();
            }
            save[type] = it.id;
          }
          sfx.coin();
          saveGame();
          applyLauncher();
          applyGlass();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      const st = save.stats;
      let h = `<h2>🏆 ${T('nbub_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      h += `<div class="statgrid"><div><b>${fmt(st.popped)}</b><small>${T('nbub_stat_popped')}</small></div><div><b>${fmt(st.dropped)}</b><small>${T('nbub_stat_dropped')}</small></div>
        <div><b>${fmt(st.freed)}</b><small>${T('nbub_stat_freed')}</small></div><div><b>${fmt(save.best)}</b><small>${T('nbub_endless_t')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nbub_on'), b = T('nbub_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nbub_settings_title')}</h2>${row('sound', T('nbub_sound'), st.sound)}${row('music', T('nbub_music'), st.music)}
        ${row('quality', T('nbub_quality'), st.quality === 'high', T('nbub_high'), T('nbub_low'))}
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nbub_reset')}</button></div>
        <p style="font-size:11px;opacity:.7;text-align:center;margin:10px 6px 0">${T('nbub_credits')}</p>`;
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
        if (!confirm(T('nbub_reset_confirm'))) return;
        save = freshSave();
        saveGame();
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
    S.aiming = false;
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
    if (S.G && S.G.shots > 0 && !confirm(T('nbub_home_confirm'))) return;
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
    updateShot(dt);
    updateBoard(dt, now);
    updateBoss(dt, now);
    drawOrbs(now);
    updateSnow(dt);
    updateParticles(dt);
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
    window.NBUB_DEBUG = {
      S, B, LEVELS, CHAPTERS, startLevel, startEndless, startDaily, showMenu, openPanel, setLook, saveGame, finish, renderHud, screenOf, step, fire, swapShots, useBoost, aimAt, camera, scene, renderer, vis, world,
      get save() { return save; }, get tweens() { return tweens; },
    };
  }
})();
