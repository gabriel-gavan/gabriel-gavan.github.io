// Neon Air Hockey: air hockey against 8 computer opponents (or a friend on the same device) on three real tables in a
// cyberpunk nightclub. The puck, the mallets, the walls, the goals and the extras (bumpers, two pucks, small goals, a fast
// puck, sliding goal guards) are a 2D physics model in table units; the 3D models show it.
// 3D models (Sketchfab, CC BY 4.0, credited in CREDITS.txt and the settings panel): "Air Hockey Arcade .glb (v0.9)" by
// LordSamueliSolo, "Air Hockey" by DIWAD, "Air Hockey Table" by Cosimo, "Air Hockey Items" by drlecter,
// "Chopper's Night - Cyberpunk Nightclub" by LeandroRiquelme, "Claw Machine" by Victoria Reinhold and "Rusty Japanese
// Arcade" by Toni Garcia Vilche; fitted by scripts/nah_models_blender.py and packed by scripts/pack_models.py nah.
(async function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  try { document.documentElement.lang = localStorage.getItem('site-lang') || 'en'; } catch (e) { /* storage is optional */ }
  let THREE, GLTFLoader, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, RoomEnvironment;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/environments/RoomEnvironment.js'),
    ]);
    THREE = mods[0];
    ({ GLTFLoader } = mods[1]);
    ({ EffectComposer } = mods[2]);
    ({ RenderPass } = mods[3]);
    ({ UnrealBloomPass } = mods[4]);
    ({ OutputPass } = mods[5]);
    ({ RoomEnvironment } = mods[6]);
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D engine. Check your internet connection and reload.';
    return;
  }

  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NAH_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  $('loading-t').textContent = T('nah_loading');

  // ---------- constants ----------
  const { OPPONENTS, LEVELS, PER, starsFor, starRule, DAILY, seeded, hash } = window.NAH_LEVELS;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const DEBUG = /[?&]debug(&|=|$)/.test(location.search);

  // Table units: the playfield runs from z = -1 (the opponent's goal) to z = +1 (yours) and from x = -W to +W.
  // Each table model is scaled by k (metres per table unit) so the tables look their real size in the hall.
  const TABLES = [
    { id: 'arena', node: 'table_lady', W: 0.497, goal: 0.22, corner: 0.066, k: 1.0, decal: false },
    { id: 'night', node: 'table_diwad', W: 0.533, goal: 0.21, corner: 0.03, k: 1.2, decal: true, decalCol: '#5ad8ff' },
    { id: 'glow', node: 'table_cosimo', W: 0.462, goal: 0.174, corner: 0.02, k: 1.3, decal: true, decalCol: '#ff5a8a' },
  ];
  const PR = 0.042, MR = 0.068;      // puck and mallet radius
  const TABLE_Z = 4.6;               // where the table stands in the club (metres)
  const KMH = 3.6;                   // m/s to km/h

  // the shop: mallet colours and puck glows
  const MALLETS = [
    { id: 'red', col: '#ff3a4a', price: 0, model: 'red' }, { id: 'blue', col: '#2a6aff', price: 0, model: 'blue' },
    { id: 'cyan', col: '#2ad8ff', price: 300 }, { id: 'lime', col: '#7aff3a', price: 500 }, { id: 'violet', col: '#9a5aff', price: 800 },
    { id: 'gold', col: '#ffc21a', price: 1200, metal: 0.8 }, { id: 'pink', col: '#ff4ab8', price: 1600 }, { id: 'chrome', col: '#e8eef8', price: 2400, metal: 1 },
  ];
  const PUCKS = [
    { id: 'none', col: '#ffffff', price: 0, trail: false }, { id: 'cyan', col: '#3ad8ff', price: 250, trail: true }, { id: 'pink', col: '#ff3a9a', price: 400, trail: true },
    { id: 'lime', col: '#8aff3a', price: 700, trail: true }, { id: 'fire', col: '#ff7a1a', price: 1000, trail: true }, { id: 'gold', col: '#ffd34d', price: 1400, trail: true },
    { id: 'rainbow', col: '#ffffff', price: 2000, trail: true, rainbow: true },
  ];

  // ---------- save ----------
  const SAVE_KEY = 'neonAirHockeySave';
  const STAT_KEYS = ['matches', 'wins', 'goals', 'against', 'hits', 'levels', 'starsEarned', 'daily', 'bought', 'shutouts', 'comebacks', 'hattricks',
    'fastest', 'duo', 'quick', 'fast30'];
  function freshSave() {
    return {
      v: 1, coins: 0, xp: 0, stars: {}, mallet: 'red', puck: 'none', table: 'arena', quickOp: 3,
      owned: { mallet: ['red', 'blue'], puck: ['none'] },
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
  if (!TABLES.some((t) => t.id === save.table)) save.table = 'arena';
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
  const QUEST_POOL = [
    { id: 'goals', stat: 'goals', n: [5, 10, 18], key: 'nah_q_goals' },
    { id: 'wins', stat: 'wins', n: [1, 2, 4], key: 'nah_q_wins' },
    { id: 'hits', stat: 'hits', n: [60, 120, 220], key: 'nah_q_hits' },
    { id: 'matches', stat: 'matches', n: [2, 3, 5], key: 'nah_q_matches' },
    { id: 'stars', stat: 'starsEarned', n: [2, 4, 8], key: 'nah_q_stars' },
    { id: 'fast', stat: 'fast30', n: [3, 6, 12], key: 'nah_q_fast' },
    { id: 'shutout', stat: 'shutouts', n: [1, 1, 2], key: 'nah_q_shutout' },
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
    if (save.weekly.week !== w) save.weekly = { week: w, list: pickQuests('w' + w, 4) };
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
        q.p += amount;
        if (q.p >= q.n) { q.p = q.n; done.push({ q, week }); }
      }
    }
    for (const e of done) toast('✅ ' + T('nah_quest_done', { t: questText(e.q) }));
  }
  function claimQuest(q, week) {
    if (q.claimed || q.p < q.n) return;
    q.claimed = true;
    save.coins += questCoins(q, week);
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
    save.coins += g.coins;
    saveGame();
    sfx.coin();
    toast(`🎁 +${g.coins} <span class="coin"></span>`);
    renderMenu();
  }

  const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const opStars = (op) => LEVELS.filter((L) => L.op === op).reduce((a, L) => a + (save.stars[L.id] || 0), 0);
  const opOpen = (op) => op === 1 || (opOpen(op - 1) && opStars(op - 1) >= OPPONENTS[op - 1].needStars && !!save.stars[`${op - 1}-${PER}`]);
  const opDone = (op) => LEVELS.filter((L) => L.op === op).every((L) => save.stars[L.id]);
  function levelOpen(L) {
    if (!opOpen(L.op)) return false;
    return L.n === 1 || !!save.stars[`${L.op}-${L.n - 1}`];
  }
  function nextLevel() {
    for (const L of LEVELS) if (levelOpen(L) && !save.stars[L.id]) return L;
    for (const L of LEVELS) if (levelOpen(L) && save.stars[L.id] < 3) return L;
    return LEVELS[LEVELS.length - 1];
  }
  const highestOpen = () => OPPONENTS.filter((o) => opOpen(o.id)).length;

  const ACH = [
    ['win', (s) => s.wins >= 1, 30], ['shutout', (s) => s.shutouts >= 1, 150], ['comeback', (s) => s.comebacks >= 1, 250],
    ['hattrick', (s) => s.hattricks >= 1, 100], ['fast40', (s) => s.fastest >= 14, 100], ['fast60', (s) => s.fastest >= 18, 300],
    ['goals100', (s) => s.goals >= 100, 200], ['goals500', (s) => s.goals >= 500, 600], ['hits1000', (s) => s.hits >= 1000, 300],
    ['wins25', (s) => s.wins >= 25, 300], ['duo', (s) => s.duo >= 1, 50],
    ...OPPONENTS.map((o) => ['op' + o.id, () => opDone(o.id), 100 + 50 * o.id, o]),
    ['stars60', () => totalStars() >= 60, 300], ['stars120', () => totalStars() >= LEVELS.length * 3, 1500],
    ['daily', (s) => s.daily >= 1, 50], ['daily7', (s) => s.daily >= 7, 250], ['shop', (s) => s.bought >= 1, 50],
    ['level10', () => levelInfo().level >= 10, 300],
  ];
  const achName = (a) => (a[3] ? T('nah_ach_beat', { n: a[3].name }) : T('nah_ach_' + a[0]));
  const achDesc = (a) => (a[3] ? T('nah_ach_beat_d') : T('nah_ach_' + a[0] + '_d'));
  function checkAchievements() {
    const got = [];
    const st = Object.assign({}, save.stats);
    for (const a of ACH) {
      if (save.ach[a[0]] || !a[1](st)) continue;
      save.ach[a[0]] = dayStr();
      save.coins += a[2];
      got.push(a);
      toast(T('nah_ach_done', { t: achName(a), c: a[2] }));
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
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#06040e');
  scene.fog = new THREE.Fog('#06040e', 16, 42);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.03, 120);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio(),
    { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.45, 0.4, 2.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const hemi = new THREE.HemisphereLight('#b8c0ff', '#2a1a30', 0.35);
  scene.add(hemi);
  // a white spot over the table, and the club's neon colours around it
  const spot = new THREE.SpotLight('#fff4f0', 7, 9, 0.62, 0.55, 1.3);
  spot.position.set(0, 3.4, TABLE_Z + 0.2);
  spot.target.position.set(0, 0.7, TABLE_Z);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.camera.near = 1;
  spot.shadow.camera.far = 6;
  scene.add(spot, spot.target);
  const neonA = new THREE.PointLight('#ff3a9a', 8, 9, 1.6);
  const neonB = new THREE.PointLight('#3ad8ff', 8, 9, 1.6);
  neonA.position.set(-2.2, 2.2, TABLE_Z - 1.2);
  neonB.position.set(2.2, 2.2, TABLE_Z + 0.8);
  scene.add(neonA, neonB);
  const goalLight = new THREE.PointLight('#ffffff', 0, 3, 1.5);
  scene.add(goalLight);

  // ---------- 3D models ----------
  const gltfLoader = new GLTFLoader();
  let kitData = null;
  function loadKitData() {
    if (kitData) return kitData;
    kitData = new Promise((resolve, reject) => {
      if (window.NAH_KIT) return resolve(window.NAH_KIT);
      const s = document.createElement('script');
      s.src = 'models/kit-data.js';
      s.onload = () => (window.NAH_KIT ? resolve(window.NAH_KIT) : reject(new Error('kit-data')));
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
  const kit = {}, hall = {};
  try {
    const [k, h] = await Promise.all([loadGlb('kit'), loadGlb('hall')]);
    for (const c of k.scene.children) kit[c.name.replace(/_\d+$/, '')] = c;
    for (const c of h.scene.children) hall[c.name.replace(/_\d+$/, '')] = c;
    // the tables' and items' own names are kept (body, over, mallet_red...)
    for (const c of k.scene.children) kit[c.name] = c;
  } catch (err) {
    console.error(err);
    $('loading-t').textContent = 'Could not load the 3D models.';
    return;
  }
  const findIn = (root, prefix) => { let f = null; root.traverse((o) => { if (!f && o.name && o.name.startsWith(prefix)) f = o; }); return f; };

  // ---------- the hall: "Chopper's Night" nightclub, with the claw machine and the arcade cabinet beside the table ----------
  const club = hall.club;
  club.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { m.envMapIntensity = 0.35; if (m.emissiveMap) m.emissiveIntensity = 1.6; }
  });
  scene.add(club);
  function placeProp(root, x, z, rotY) {
    root.position.set(x, 0, z);
    root.rotation.y = rotY;
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const m = o.material; if (m) m.envMapIntensity = 0.5; } });
    scene.add(root);
  }
  placeProp(hall.claw, -2.35, TABLE_Z - 0.9, 0.55);
  placeProp(hall.arcade, 2.4, TABLE_Z - 0.9, -0.55);

  // ---------- textures made in code ----------
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  // neon lines for the plain playfields: the centre line, the centre circle and the goal creases
  function decalTex(col, W) {
    return canvasTex(512, Math.round(512 / W), (g, w, h) => {
      g.strokeStyle = col;
      g.shadowColor = col;
      g.shadowBlur = 14;
      g.lineWidth = 6;
      g.globalAlpha = 0.9;
      g.beginPath(); g.moveTo(10, h / 2); g.lineTo(w - 10, h / 2); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, w * 0.22, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 10, 0, Math.PI * 2); g.fillStyle = col; g.fill();
      g.lineWidth = 5;
      for (const y of [0, h]) { g.beginPath(); g.arc(w / 2, y, w * 0.3, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = 0.45;
      g.lineWidth = 4;
      for (const y of [h * 0.25, h * 0.75]) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
    });
  }
  // a mallet texture turned to grey, so the shop colours can tint it
  function greyMap(map) {
    const img = map && map.image;
    if (!img || !img.width) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const l = Math.min(255, (0.5 * p[i] + 0.35 * p[i + 1] + 0.15 * p[i + 2]) * 2.2 + 30);
      p[i] = p[i + 1] = p[i + 2] = l;
    }
    g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = map.flipY;
    return t;
  }
  const sparkTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });

  // ---------- the table: one of the three models, in a group that is in table units ----------
  const tableRoot = new THREE.Group();
  scene.add(tableRoot);
  let TB = TABLES[0];
  const tableModels = {};
  for (const t of TABLES) {
    const root = kit[t.node];
    const box = new THREE.Box3().setFromObject(root);
    const over = [], overMats = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      let inOver = false;
      for (let p = o; p; p = p.parent) if (p.name && p.name.startsWith('over')) inOver = true;
      if (inOver) {
        o.material = o.material.clone();
        overMats.push(o.material);
        over.push(o);
      }
      const m = o.material;
      if (m.metalness > 0.2) m.metalness = 0.2; // a shiny exported table glares under the spot
      if (m.emissiveMap && !m.userData.boost) { m.userData.boost = true; m.emissiveIntensity = Math.min(1.2, Math.max(1, m.emissiveIntensity || 1)); } // some exports carry a strength of 10, which blows out with bloom
    });
    let decal = null;
    if (t.decal) {
      decal = new THREE.Mesh(new THREE.PlaneGeometry(t.W * 2, 2), new THREE.MeshBasicMaterial({ map: decalTex(t.decalCol, t.W), transparent: true, opacity: 0.85,
        depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      decal.rotation.x = -Math.PI / 2;
      decal.position.y = 0.006;
      decal.renderOrder = 1;
    }
    tableModels[t.id] = { root, floor: -box.min.y, over, overMats, decal };
  }
  let overFade = 1;
  function useTable(id) {
    TB = TABLES.find((t) => t.id === id) || TABLES[0];
    for (const t of TABLES) {
      const m = tableModels[t.id];
      if (t === TB) { tableRoot.add(m.root); if (m.decal) tableRoot.add(m.decal); } else { tableRoot.remove(m.root); if (m.decal) tableRoot.remove(m.decal); }
    }
    tableRoot.scale.setScalar(TB.k);
    tableRoot.position.set(0, tableModels[TB.id].floor * TB.k, TABLE_Z);
    spot.target.position.set(0, tableRoot.position.y, TABLE_Z);
    setOverFade(overFade, true);
    buildExtras();
  }
  // the scoreboard arches over the tables: faded while you play, so they do not hide the far end
  function setOverFade(f, force) {
    if (!force && Math.abs(f - overFade) < 0.004) return;
    overFade = f;
    const m = tableModels[TB.id];
    for (const mat of m.overMats) {
      mat.transparent = f < 0.99;
      mat.opacity = f;
      mat.depthWrite = f > 0.6;
    }
    for (const o of m.over) o.visible = f > 0.02;
  }

  // ---------- mallets and pucks ----------
  const malletSrc = { red: findIn(kit.items, 'mallet_red'), blue: findIn(kit.items, 'mallet_blue') };
  const puckSrc = findIn(kit.items, 'puck');
  let greyMallet = null;
  function malletMesh(skin) {
    // the shop's colours tint a grey copy of the blue mallet's texture
    const src = malletSrc[skin.model || 'blue'];
    const g = new THREE.Group();
    const m = src.clone(true);
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1);
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.material = o.material.clone();
      if (!skin.model) {
        if (!greyMallet) greyMallet = greyMap(o.material.map);
        if (greyMallet) o.material.map = greyMallet;
        o.material.color.set(skin.col);
        o.material.metalness = skin.metal != null ? skin.metal : 0.35;
        o.material.roughness = skin.metal ? 0.25 : 0.4;
      }
    });
    g.add(m);
    // a neon ring at the base, in the player's colour
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: skin.ring || skin.col, toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);
    g.userData.ring = ring;
    g.scale.setScalar(MR);
    return g;
  }
  function puckMesh(skin) {
    const g = new THREE.Group();
    const m = puckSrc.clone(true);
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); } });
    g.add(m);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 40), new THREE.MeshBasicMaterial({ color: skin.col, toneMapped: false, transparent: true, opacity: skin.trail ? 1 : 0.35 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.17;
    g.add(ring);
    g.userData.ring = ring;
    g.scale.setScalar(PR);
    return g;
  }
  const malletObjs = [null, null];
  const puckObjs = [];
  function applyMallets() {
    const mine = MALLETS.find((m) => m.id === save.mallet) || MALLETS[0];
    const opCol = S.opp ? S.opp.col : '#ffd34d';
    const theirs = S.mode === 'duo' ? { col: mine.id === 'cyan' ? '#ff4ab8' : '#2ad8ff' } : { col: opCol };
    for (let i = 0; i < 2; i++) {
      if (malletObjs[i]) tableRoot.remove(malletObjs[i]);
      malletObjs[i] = malletMesh(i === 0 ? mine : theirs);
      tableRoot.add(malletObjs[i]);
    }
  }
  function applyPucks() {
    const skin = PUCKS.find((p) => p.id === save.puck) || PUCKS[0];
    for (const o of puckObjs) tableRoot.remove(o);
    puckObjs.length = 0;
    for (let i = 0; i < 2; i++) { const o = puckMesh(skin); o.visible = false; tableRoot.add(o); puckObjs.push(o); }
  }

  // ---------- the extras: bumpers on the centre line and guards sliding across the goals ----------
  const extraGroup = new THREE.Group();
  tableRoot.add(extraGroup);
  const bumperMat = new THREE.MeshStandardMaterial({ color: '#1a0a2a', emissive: '#ff3aa8', emissiveIntensity: 2.2, roughness: 0.3 });
  const guardMat = new THREE.MeshStandardMaterial({ color: '#0a1a2a', emissive: '#3ad8ff', emissiveIntensity: 2.2, roughness: 0.3 });
  const bumperGeo = new THREE.CylinderGeometry(1, 1, 1, 28);
  const guardGeo = new THREE.BoxGeometry(1, 1, 1);
  function buildExtras() {
    while (extraGroup.children.length) extraGroup.remove(extraGroup.children[0]);
    for (const b of P.bumpers) {
      const m = new THREE.Mesh(bumperGeo, bumperMat);
      m.scale.set(b.r, 0.05, b.r);
      m.position.set(b.x, 0.025, b.z);
      m.castShadow = true;
      extraGroup.add(m);
      b.mesh = m;
    }
    for (const g of P.guards) {
      const m = new THREE.Mesh(guardGeo, guardMat);
      m.scale.set(g.half * 2, 0.04, 0.024);
      m.position.set(g.x, 0.02, g.z);
      extraGroup.add(m);
      g.mesh = m;
    }
  }

  // ---------- particles ----------
  const MAXP = 1600;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.05, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  const tmpV = new THREE.Vector3();
  // particles live in world space; positions given in table units are converted
  function burst(x, z, color, n = 14, speed = 1.2, up = [0.6, 2], life = [0.4, 0.9]) {
    tmpV.set(x, 0.03, z);
    tableRoot.localToWorld(tmpV);
    const c = new THREE.Color(color);
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      parts.push({ x: tmpV.x, y: tmpV.y, z: tmpV.z, vx: Math.cos(a) * speed * u, vy: rand(up[0], up[1]), vz: Math.sin(a) * speed * u, life: rand(life[0], life[1]), t: 0,
        r: Math.min(1, c.r * 1.5), g: Math.min(1, c.g * 1.5), b: Math.min(1, c.b * 1.5), floor: tableRoot.position.y + 0.005 });
    }
  }
  function trail(x, z, color) {
    if (parts.length >= MAXP) return;
    tmpV.set(x, 0.012, z);
    tableRoot.localToWorld(tmpV);
    const c = new THREE.Color(color);
    parts.push({ x: tmpV.x, y: tmpV.y, z: tmpV.z, vx: 0, vy: 0.02, vz: 0, life: 0.28, t: 0, r: c.r, g: c.g, b: c.b, floor: -10 });
  }
  function updateParticles(dt) {
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      if (p.floor > -5) p.vy -= 5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; }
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

  // ---------- sound ----------
  const sfx = (() => {
    let ctx = null, master, musicBus, timer = null, step = 0, nextT = 0, air = null;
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
      musicBus.gain.value = save.settings.music ? 0.2 : 0;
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
      g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus || master);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    function noise(vol = 0.12, dur = 0.07, freq = 2400, q = 0.8, delay = 0, type = 'bandpass') {
      if (!ctx) return;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
      src.connect(f).connect(g).connect(master);
      src.start(ctx.currentTime + delay);
    }
    // the table's air: a soft hiss while a match runs
    function airOn(on) {
      if (!ctx) return;
      if (on && !air) {
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = buf; src.loop = true; f.type = 'highpass'; f.frequency.value = 5000; g.gain.value = 0.012;
        src.connect(f).connect(g).connect(master);
        src.start();
        air = { src, g };
      } else if (!on && air) {
        const a = air; air = null;
        a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        setTimeout(() => { try { a.src.stop(); } catch (e) { /* stopped */ } }, 500);
      }
    }
    // an arcade groove: a driving bass, hats and stabs
    const bass = [38, 0, 38, 0, 45, 0, 38, 43, 38, 0, 38, 0, 48, 0, 45, 43];
    const stabs = [[62, 65, 69], [60, 64, 67], [58, 62, 65], [60, 64, 67]];
    function schedule() {
      while (nextT < ctx.currentTime + 0.3) {
        const s = step % 16, bar = Math.floor(step / 16) % 4;
        const t = nextT - ctx.currentTime;
        if (bass[s]) tone(mtof(bass[s]), 0.12, 'sawtooth', 0.05, t, mtof(bass[s]) * 0.97, musicBus);
        if (s % 4 === 0) tone(110, 0.12, 'sine', 0.06, t, 45, musicBus);
        if (s % 2 === 1) tone(9000, 0.015, 'square', 0.004, t, null, musicBus);
        if (s === 4 || s === 12) for (const m of stabs[bar]) tone(mtof(m), 0.09, 'square', 0.008, t, null, musicBus);
        step++;
        nextT += 0.115;
      }
    }
    function startMusic() { if (!ctx || timer) return; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    function stopMusic() { clearInterval(timer); timer = null; }
    let lastHit = 0, lastWall = 0;
    return {
      init, airOn,
      setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; },
      setMusic(on) { if (!musicBus) return; musicBus.gain.value = on ? 0.2 : 0; if (on) startMusic(); else stopMusic(); },
      // the mallet hitting the puck: a hard plastic knock, louder with speed
      hit(v) {
        const now = performance.now();
        if (now - lastHit < 40) return;
        lastHit = now;
        const vol = Math.min(0.4, 0.06 + v * 0.07);
        noise(vol, 0.05, 1800 + v * 300, 3);
        tone(rand(380, 460) + v * 30, 0.06, 'triangle', vol * 0.7);
      },
      wall(v) {
        const now = performance.now();
        if (now - lastWall < 35 || v < 0.3) return;
        lastWall = now;
        const vol = Math.min(0.3, 0.03 + v * 0.05);
        noise(vol, 0.04, 2600, 4);
        tone(rand(700, 900), 0.04, 'square', vol * 0.25);
      },
      bumper() { tone(880, 0.12, 'square', 0.06, 0, 1320); tone(1320, 0.1, 'triangle', 0.06, 0.04); },
      goal(mine) {
        if (mine) { [0, 4, 7, 12, 16].forEach((s, i) => tone(mtof(64 + s), 0.25, 'square', 0.07, i * 0.07)); noise(0.12, 0.6, 3000, 0.4, 0.2, 'highpass'); }
        else { tone(220, 0.5, 'sawtooth', 0.12, 0, 110); tone(165, 0.5, 'sawtooth', 0.08, 0.1, 82); }
        noise(0.25, 0.25, 400, 0.6, 0, 'lowpass');
      },
      clack() { noise(0.3, 0.12, 300, 0.8, 0, 'lowpass'); tone(90, 0.15, 'sine', 0.2, 0, 50); },
      beep(hi) { tone(hi ? 1320 : 880, 0.12, 'square', 0.06); },
      buzzer() { tone(160, 0.7, 'sawtooth', 0.12); tone(163, 0.7, 'sawtooth', 0.1); },
      coin() { tone(1046, 0.08, 'square', 0.08); tone(1568, 0.15, 'square', 0.08, 0.07); },
      win() { [0, 2, 4, 7, 9, 12, 16, 19].forEach((s, i) => tone(mtof(64 + s), 0.3, 'triangle', 0.15, i * 0.08)); },
      lose() { [7, 3, 0, -5].forEach((s, i) => tone(mtof(64 + s), 0.4, 'triangle', 0.12, i * 0.15)); },
      bad() { tone(170, 0.14, 'sawtooth', 0.08, 0, 120); },
      click() { tone(700, 0.05, 'triangle', 0.08); },
    };
  })();

  // ---------- physics: the puck, the mallets, the rails, the goals and the extras (table units) ----------
  const P = { W: 0.5, goal: 0.22, corner: 0.05, maxV: 4.2, fric: 0.16, pucks: [], mallets: [], bumpers: [], guards: [], t: 0 };
  function setupPhysics(extras) {
    P.W = TB.W;
    P.goal = TB.goal * (extras.includes('small') ? 0.68 : 1);
    P.corner = TB.corner;
    P.maxV = extras.includes('fast') ? 5.4 : 4.2;
    P.fric = extras.includes('fast') ? 0.08 : 0.16;
    P.bumpers = extras.includes('bumpers') ? [{ x: -P.W * 0.56, z: 0, r: 0.05 }, { x: P.W * 0.56, z: 0, r: 0.05 }] : [];
    P.guards = extras.includes('guards') ? [-1, 1].map((s) => ({ z: s * 0.972, half: P.goal * 0.42, x: 0, amp: P.goal * 0.62, spd: 1.3, ph: s > 0 ? 0 : Math.PI, vx: 0 })) : [];
    P.mallets = [0, 1].map((i) => ({ x: 0, z: i === 0 ? 0.78 : -0.78, vx: 0, vz: 0, tx: 0, tz: i === 0 ? 0.78 : -0.78, side: i === 0 ? 1 : -1, vmax: 9, acc: 0 }));
    const n = extras.includes('multi') ? 2 : 1;
    P.pucks = [];
    for (let i = 0; i < n; i++) P.pucks.push({ x: 0, z: 0, vx: 0, vz: 0, alive: false, still: 0, id: i });
    P.t = 0;
    buildExtras();
  }
  // put a puck on the table in front of the one who serves (side +1 = you, -1 = the opponent)
  function servePuck(pk, side) {
    pk.x = (P.pucks.length > 1 ? (pk.id ? 0.18 : -0.18) : 0) * (side > 0 ? 1 : -1);
    pk.z = side * 0.42;
    pk.vx = pk.vz = 0;
    pk.alive = true;
    pk.still = 0;
    pk.hist = [];
    burst(pk.x, pk.z, '#ffffff', 10, 0.5, [0.2, 0.6]);
  }
  // one physics step of h seconds
  const E_WALL = 0.88, E_MALLET = 0.9;
  function stepPhysics(h, events) {
    P.t += h;
    for (const g of P.guards) {
      const x = g.amp * Math.sin(P.t * g.spd + g.ph);
      g.vx = (x - g.x) / h;
      g.x = x;
    }
    // the mallets move towards their targets: the player's as fast as the pointer, the computer's with its speed and grip
    for (const m of P.mallets) {
      const lo = m.side > 0 ? MR * 0.5 : -1 + MR, hi = m.side > 0 ? 1 - MR : -MR * 0.5;
      const tx = clamp(m.tx, -P.W + MR, P.W - MR), tz = clamp(m.tz, lo, hi);
      let vx, vz;
      if (m.acc) {
        // steer: the speed it wants, reached with a limited acceleration
        let dx = tx - m.x, dz = tz - m.z;
        const d = Math.hypot(dx, dz);
        const want = Math.min(m.vmax, d / 0.06);
        const wx = d > 1e-6 ? dx / d * want : 0, wz = d > 1e-6 ? dz / d * want : 0;
        let ax = wx - m.vx, az = wz - m.vz;
        const a = Math.hypot(ax, az), amax = m.acc * h;
        if (a > amax) { ax *= amax / a; az *= amax / a; }
        vx = m.vx + ax; vz = m.vz + az;
      } else {
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), s = Math.min(1, m.vmax * h / Math.max(d, 1e-9));
        vx = dx * s / h; vz = dz * s / h;
      }
      let nx = clamp(m.x + vx * h, -P.W + MR, P.W - MR), nz = clamp(m.z + vz * h, lo, hi);
      for (const b of P.bumpers) {
        const dx = nx - b.x, dz = nz - b.z, d = Math.hypot(dx, dz), min = b.r + MR;
        if (d < min && d > 1e-6) { nx = b.x + dx / d * min; nz = b.z + dz / d * min; }
      }
      m.vx = (nx - m.x) / h; m.vz = (nz - m.z) / h;
      m.x = nx; m.z = nz;
    }
    for (const pk of P.pucks) {
      if (!pk.alive) continue;
      const f = Math.exp(-P.fric * h);
      pk.vx *= f; pk.vz *= f;
      pk.x += pk.vx * h; pk.z += pk.vz * h;
      const W = P.W - PR, inMouth = Math.abs(pk.x) < P.goal - PR * 0.15;
      // the side rails
      if (pk.x < -W) { pk.x = -W; if (pk.vx < 0) { events.wall = Math.max(events.wall, -pk.vx); pk.vx = -pk.vx * E_WALL; } }
      if (pk.x > W) { pk.x = W; if (pk.vx > 0) { events.wall = Math.max(events.wall, pk.vx); pk.vx = -pk.vx * E_WALL; } }
      // the end rails, with the goal slot in the middle
      for (const s of [-1, 1]) {
        if (pk.z * s > 1 - PR && !inMouth && Math.abs(pk.z) < 1 + PR * 0.2) {
          pk.z = s * (1 - PR);
          if (pk.vz * s > 0) { events.wall = Math.max(events.wall, Math.abs(pk.vz)); pk.vz = -pk.vz * E_WALL; }
        }
        // inside the slot: its side walls
        if (pk.z * s > 1 - PR * 0.2 && Math.abs(pk.x) > P.goal - PR) {
          pk.x = Math.sign(pk.x) * (P.goal - PR);
          pk.vx = -pk.vx * 0.5;
        }
        // the goal posts
        for (const gx of [-P.goal, P.goal]) collidePoint(pk, gx, s, events);
        if (pk.z * s > 1 + PR * 1.1) { events.goals.push({ pk, side: s }); pk.alive = false; }
      }
      if (!pk.alive) continue;
      // the rounded corners
      if (P.corner > 0.005) {
        const c = P.corner;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const cx = sx * (P.W - c), cz = sz * (1 - c);
          if (pk.x * sx > P.W - c && pk.z * sz > 1 - c) {
            const dx = pk.x - cx, dz = pk.z - cz, d = Math.hypot(dx, dz), max = c - PR;
            if (d > max && max > 0) {
              const nx = dx / d, nz = dz / d;
              pk.x = cx + nx * max; pk.z = cz + nz * max;
              const vn = pk.vx * nx + pk.vz * nz;
              if (vn > 0) { pk.vx -= (1 + E_WALL) * vn * nx; pk.vz -= (1 + E_WALL) * vn * nz; events.wall = Math.max(events.wall, vn); }
            }
          }
        }
      }
      for (const b of P.bumpers) {
        const dx = pk.x - b.x, dz = pk.z - b.z, d = Math.hypot(dx, dz), min = b.r + PR;
        if (d < min && d > 1e-6) {
          const nx = dx / d, nz = dz / d;
          pk.x = b.x + nx * min; pk.z = b.z + nz * min;
          const vn = pk.vx * nx + pk.vz * nz;
          if (vn < 0) { pk.vx -= 2.05 * vn * nx; pk.vz -= 2.05 * vn * nz; events.bumper = true; }
        }
      }
      for (const g of P.guards) {
        const cx = clamp(pk.x, g.x - g.half, g.x + g.half), dx = pk.x - cx, dz = pk.z - g.z, d = Math.hypot(dx, dz), min = PR + 0.012;
        if (d < min) {
          const nx = d > 1e-6 ? dx / d : 0, nz = d > 1e-6 ? dz / d : -Math.sign(g.z);
          pk.x = cx + nx * min; pk.z = g.z + nz * min;
          const rvx = pk.vx - g.vx, vn = rvx * nx + pk.vz * nz;
          if (vn < 0) { pk.vx -= (1 + E_WALL) * vn * nx; pk.vz -= (1 + E_WALL) * vn * nz; events.wall = Math.max(events.wall, -vn); }
        }
      }
      for (const m of P.mallets) {
        const dx = pk.x - m.x, dz = pk.z - m.z, d = Math.hypot(dx, dz), min = PR + MR;
        if (d < min) {
          const nx = d > 1e-6 ? dx / d : 0, nz = d > 1e-6 ? dz / d : -m.side;
          pk.x = m.x + nx * min; pk.z = m.z + nz * min;
          const rvx = pk.vx - m.vx, rvz = pk.vz - m.vz, vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            pk.vx -= (1 + E_MALLET) * vn * nx; pk.vz -= (1 + E_MALLET) * vn * nz;
            events.hits.push({ m, v: -vn, pk });
          }
          // a puck pinned against a rail: keep it inside and push the mallet back instead
          if (Math.abs(pk.x) > W || Math.abs(pk.z) > 1 - PR && !inMouth) {
            pk.x = clamp(pk.x, -W, W);
            if (!inMouth) pk.z = clamp(pk.z, -1 + PR, 1 - PR);
            const ex = m.x - pk.x, ez = m.z - pk.z, e = Math.hypot(ex, ez) || 1;
            m.x = pk.x + ex / e * min; m.z = pk.z + ez / e * min;
          }
        }
      }
      // two pucks bump each other
      if (P.pucks.length > 1 && pk.id === 0 && P.pucks[1].alive) {
        const q = P.pucks[1], dx = q.x - pk.x, dz = q.z - pk.z, d = Math.hypot(dx, dz);
        if (d < 2 * PR && d > 1e-6) {
          const nx = dx / d, nz = dz / d, o = (2 * PR - d) / 2;
          pk.x -= nx * o; pk.z -= nz * o; q.x += nx * o; q.z += nz * o;
          const vn = (q.vx - pk.vx) * nx + (q.vz - pk.vz) * nz;
          if (vn < 0) { pk.vx += vn * nx; pk.vz += vn * nz; q.vx -= vn * nx; q.vz -= vn * nz; events.wall = Math.max(events.wall, -vn); }
        }
      }
      const sp = Math.hypot(pk.vx, pk.vz);
      if (sp > P.maxV) { pk.vx *= P.maxV / sp; pk.vz *= P.maxV / sp; }
    }
  }
  function collidePoint(pk, px, s, events) {
    const pz = s * 1, dx = pk.x - px, dz = pk.z - pz, d = Math.hypot(dx, dz);
    if (d < PR && d > 1e-6) {
      const nx = dx / d, nz = dz / d;
      pk.x = px + nx * PR; pk.z = pz + nz * PR;
      const vn = pk.vx * nx + pk.vz * nz;
      if (vn < 0) { pk.vx -= (1 + E_WALL) * vn * nx; pk.vz -= (1 + E_WALL) * vn * nz; events.wall = Math.max(events.wall, -vn); events.post = true; }
    }
  }

  // ---------- the computer player ----------
  // prm: speed (table units/s), acc (grip), react (s it sees late), err (aim and position error), aggr (how often it attacks),
  // bank (how often it banks the shot off a rail)
  function aiParams(skill) {
    const s = clamp(skill, 0, 1.15);
    return { skill: s, speed: 1.5 + 3.9 * s, acc: 9 + 46 * s, react: 0.26 - 0.2 * Math.min(1, s), err: 0.13 * (1 - Math.min(1, s)) + 0.012, aggr: 0.3 + 0.62 * Math.min(1, s),
      bank: s > 0.4 ? (s - 0.4) * 0.6 : 0, think: 0.16 - 0.1 * Math.min(1, s), power: 0.2 + 0.18 * s };
  }
  // where a puck would cross the line z = zl (own frame, moving towards -z), folded between the side rails
  function crossX(x, z, vx, vz, zl) {
    if (vz >= -0.02) return x;
    const t = (zl - z) / vz;
    const W = P.W - PR, span = 4 * W;
    let xx = (x + vx * t + W) % span;
    if (xx < 0) xx += span;
    return xx > 2 * W ? 3 * W - xx : xx - W;
  }
  // think for one mallet. side -1 defends z = -1 (the computer), +1 defends z = +1 (a bot playing for you in tests).
  // Everything is worked out in the mallet's own frame, where its goal is at z = -1.
  function aiThink(m, prm, dt) {
    m.ai = m.ai || { t: 0, err: 0, aim: 0, mode: 'home', lastStrike: 0, wait: 0 };
    const A = m.ai;
    A.t -= dt;
    A.lastStrike += dt;
    const f = -m.side;
    if (A.t > 0) return;
    A.t = prm.think * rand(0.7, 1.3);
    // the puck it worries about: the alive one closest to its goal, seen a moment late
    let best = null, bestScore = 1e9;
    for (const pk of P.pucks) {
      if (!pk.alive) continue;
      const seen = seenPuck(pk, prm.react);
      const zz = seen.z * f, sc = zz + (seen.vz * f < 0 ? -0.5 : 0);
      if (sc < bestScore) { bestScore = sc; best = seen; }
    }
    const homeZ = -1 + 0.17 + prm.skill * 0.04;
    if (!best) { m.tx = 0; m.tz = homeZ * f; return; }
    const px = best.x, pz = best.z * f, pvx = best.vx, pvz = best.vz * f;
    const mx = m.x, mz = m.z * f;
    const speed = Math.hypot(pvx, pvz);
    A.err = (Math.random() * 2 - 1) * prm.err;
    let tx, tz;
    const inHalf = pz < 0.0;
    const coming = pvz < -0.35;
    // attack when the puck is on its side and slow, or coming but still far enough to line up
    const canAttack = inHalf && (speed < 1.1 + prm.skill * 1.6 || (!coming && pz < -0.1)) && pz > -1 + PR + 0.02;
    if (canAttack && (Math.random() < prm.aggr || speed < 0.4 || pz > -0.45)) {
      const la = 0.05 + 0.12 * (1 - prm.skill);
      let ax = clamp(px + pvx * la, -P.W + PR, P.W - PR), az = clamp(pz + pvz * la, -1 + PR, -0.02);
      if (A.mode !== 'attack') {
        A.mode = 'attack';
        // pick a spot in the other goal, or a bank off a rail
        A.aim = (Math.random() * 2 - 1) * P.goal * 0.65;
        if (Math.random() < prm.bank) A.aim = (Math.random() < 0.5 ? -1 : 1) * (2 * P.W - Math.abs(A.aim)) * (ax > 0 ? -1 : 1);
      }
      let dx = A.aim - ax, dz = 1 - az;
      const dl = Math.hypot(dx, dz);
      dx /= dl; dz /= dl;
      const off = PR + MR + 0.025;
      const rx = mx - ax, rz = mz - az;
      const along = rx * dx + rz * dz, lat = Math.abs(rx * dz - rz * dx);
      if (along < -off * 0.55 && lat < MR * 0.9 + prm.err * 0.5) {
        // lined up: strike through the puck
        const reach = prm.power;
        tx = ax + dx * reach; tz = az + dz * reach;
        A.lastStrike = 0;
      } else if (along > -0.02 || mz > az) {
        // in front of the puck or level with it: go round it, never through it towards its own goal
        const sx = Math.sign(mx - ax) || (ax > 0 ? -1 : 1);
        tx = ax + sx * (off + 0.05);
        tz = az - off * 0.9;
      } else {
        tx = ax - dx * off; tz = az - dz * off;
      }
      tx += A.err * 0.4;
    } else {
      A.mode = 'defend';
      // stand between the puck and its goal, where the puck will cross its line
      let gx = coming ? crossX(px, pz, pvx, pvz, homeZ) : px * 0.45;
      gx = clamp(gx, -P.goal * 1.25, P.goal * 1.25);
      tx = gx + A.err;
      tz = homeZ + (coming ? 0 : 0.04);
      // block a slow puck coming its way a bit further out
      if (coming && speed < 2 && pz < -0.15) tz = Math.max(homeZ, pz - 0.25);
    }
    m.tx = tx;
    m.tz = tz * f;
  }
  // the puck as the computer sees it: from a short history
  function seenPuck(pk, delay) {
    const h = pk.hist;
    if (!h || !h.length) return pk;
    const t = P.t - delay;
    for (let i = h.length - 1; i >= 0; i--) if (h[i].t <= t) return h[i];
    return h[0];
  }
  function recordHistory() {
    for (const pk of P.pucks) {
      if (!pk.alive) continue;
      pk.hist = pk.hist || [];
      pk.hist.push({ t: P.t, x: pk.x, z: pk.z, vx: pk.vx, vz: pk.vz });
      while (pk.hist.length > 2 && pk.hist[0].t < P.t - 0.5) pk.hist.shift();
    }
  }

  // ---------- the match ----------
  const S = {
    state: 'menu', mode: 'quick', level: null, rule: 'first', target: 7, secs: 0, timeLeft: 0, extras: [], score: [0, 0], phase: 'serve', phaseT: 0,
    golden: false, opp: null, prm: null, run: 0, serveSide: 1, streak: [0, 0], maxBehind: 0, hits: 0, fastest: 0, shotsFast: 0, goalsRow: 0, hatTrick: false,
    bot: null,
  };
  function beginMatch(mode, opt = {}) {
    sfx.init();
    S.mode = mode;
    S.level = opt.level || null;
    let L = S.level;
    if (mode === 'daily') L = DAILY(dayStr());
    if (mode === 'quick') {
      const op = OPPONENTS[clamp(save.quickOp, 1, 8) - 1];
      L = { op: op.id, rule: 'first', target: 7, secs: 0, extras: [], skill: op.skill + 0.1 };
    }
    if (mode === 'duo') L = { op: 0, rule: 'first', target: opt.target || 7, secs: 0, extras: opt.extras || [] };
    S.L = L;
    S.rule = L.rule;
    S.target = L.target;
    S.secs = L.secs;
    S.timeLeft = L.secs;
    S.extras = L.extras.slice();
    S.opp = L.op ? OPPONENTS[L.op - 1] : null;
    S.prm = L.op ? aiParams(L.skill) : null;
    S.score = [0, 0];
    S.golden = false;
    S.maxBehind = 0;
    S.hits = 0;
    S.fastest = 0;
    S.shotsFast = 0;
    S.goalsRow = 0;
    S.hatTrick = false;
    S.run++;
    S.state = 'play';
    S.paused = false;
    useTable(save.table);
    setupPhysics(S.extras);
    applyMallets();
    applyPucks();
    for (const m of P.mallets) { m.vmax = 9; m.acc = 0; m.ai = null; }
    if (S.prm) { P.mallets[1].vmax = S.prm.speed; P.mallets[1].acc = S.prm.acc; }
    S.serveSide = Math.random() < 0.5 ? 1 : -1;
    if (L.tutorial) S.serveSide = 1;
    for (const pk of P.pucks) servePuck(pk, P.pucks.length > 1 ? (pk.id ? -1 : 1) : S.serveSide);
    S.phase = 'ready';
    S.phaseT = 1.0;
    pointer.has = false;
    keys.clear();
    document.body.classList.add('playing');
    $('menu').classList.add('hidden');
    $('result').classList.add('hidden');
    $('panel').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden');
    renderHud();
    showHint(L.tutorial ? (isTouch ? T('nah_tut_touch') : T('nah_tut_mouse')) : mode === 'duo' ? (isTouch ? T('nah_tut_duo_touch') : T('nah_tut_duo_keys')) : extrasHint());
    if (L.tutorial || mode === 'duo' || S.extras.length) setTimeout(() => { if (S.state === 'play') showHint(null); }, 5200);
    bigText(T('nah_ready'), 'ready');
    sfx.beep(false);
    sfx.airOn(true);
    camBlend = 0;
  }
  const startLevel = (L) => beginMatch('level', { level: L });
  const startQuick = () => beginMatch('quick');
  const startDuo = () => beginMatch('duo');
  const startDaily = () => beginMatch('daily');
  function extrasHint() {
    if (!S.extras.length) return null;
    return S.extras.map((x) => '✨ ' + T('nah_x_' + x + '_d')).join('<br>');
  }
  function ruleText(L) {
    return L.rule === 'timed' ? T('nah_rule_timed', { n: L.secs }) : T('nah_rule_first', { n: L.target });
  }
  function levelTitle(L) {
    const ex = L.extras.map((x) => T('nah_x_' + x)).join(' + ');
    return ruleText(L) + (ex ? ' · ' + ex : '');
  }
  const meName = () => (S.mode === 'duo' ? T('nah_p1') : T('nah_you'));
  const opName = () => (S.mode === 'duo' ? T('nah_p2') : S.opp ? S.opp.name : '');

  // a goal: side +1 means the puck went into your goal (the opponent scores)
  function onGoal(g) {
    const scorer = g.side > 0 ? 1 : 0;
    S.score[scorer]++;
    sfx.goal(scorer === 0 || S.mode === 'duo');
    const col = scorer === 0 ? '#5ad8ff' : '#ff5a8a';
    burst(g.pk.x, g.side * 1.02, col, 60, 1.8, [1, 3], [0.6, 1.2]);
    tmpV.set(0, 0.2, g.side);
    tableRoot.localToWorld(tmpV);
    goalLight.position.copy(tmpV);
    goalLight.color.set(col);
    goalLight.intensity = 6;
    shake = 0.35;
    if (scorer === 0) { S.goalsRow++; if (S.goalsRow === 3) { S.hatTrick = true; } } else S.goalsRow = 0;
    S.maxBehind = Math.max(S.maxBehind, S.score[1] - S.score[0]);
    const who = S.mode === 'duo' ? (scorer === 0 ? T('nah_p1') : T('nah_p2')) : scorer === 0 ? T('nah_you') : S.opp.name;
    bigText(S.goalsRow === 3 && scorer === 0 && S.mode !== 'duo' ? T('nah_hattrick') : T('nah_goal'), scorer === 0 ? 'goal' : 'against');
    toastLine(T('nah_goal_by', { n: who }));
    renderHud();
    // the end of the match?
    const done = S.golden || (S.rule === 'first' && S.score[scorer] >= S.target);
    if (done) { S.phase = 'end'; S.phaseT = 1.6; return; }
    // the one who let it in serves
    g.pk.serveSide = g.side;
    S.phase = 'goal';
    S.phaseT = 1.3;
  }
  function liveTick(dt) {
    if (S.rule === 'timed' && !S.golden && S.phase === 'live') {
      const before = Math.ceil(S.timeLeft);
      S.timeLeft = Math.max(0, S.timeLeft - dt);
      if (Math.ceil(S.timeLeft) !== before && S.timeLeft <= 5 && S.timeLeft > 0) sfx.beep(true);
      if (S.timeLeft <= 0) {
        sfx.buzzer();
        if (S.score[0] === S.score[1]) { S.golden = true; bigText(T('nah_golden'), 'ready'); toastLine(T('nah_golden_d')); }
        else { S.phase = 'end'; S.phaseT = 1.2; for (const pk of P.pucks) pk.alive = false; return; }
      }
    }
  }
  // the fixed-step simulation of one frame
  const STEP = 1 / 600;
  let simAcc = 0;
  function simulate(dt) {
    simAcc = Math.min(0.1, simAcc + dt);
    const n = Math.floor(simAcc / STEP);
    simAcc -= n * STEP;
    const ev = { wall: 0, hits: [], goals: [], bumper: false, post: false };
    for (let i = 0; i < n; i++) {
      if (i % 6 === 0) {
        recordHistory();
        if (S.prm) aiThink(P.mallets[1], S.prm, STEP * 6);
        if (S.bot) aiThink(P.mallets[0], S.bot, STEP * 6);
      }
      stepPhysics(STEP, ev);
    }
    for (const h of ev.hits) {
      const sp = Math.hypot(h.pk.vx, h.pk.vz);
      sfx.hit(sp);
      burst(h.pk.x, h.pk.z, h.m.side > 0 ? '#5ad8ff' : (S.opp ? S.opp.col : '#ff5a8a'), 6, 0.5, [0.2, 0.8], [0.2, 0.4]);
      if (h.m.side > 0) {
        S.hits++;
        const kmh = sp * TB.k * KMH;
        if (kmh > S.fastest) S.fastest = kmh;
        if (kmh >= 12) S.shotsFast++;
      }
    }
    if (ev.wall) sfx.wall(ev.wall);
    if (ev.bumper) { sfx.bumper(); }
    for (const g of ev.goals) onGoal(g);
    // a puck that sits still too long gets a little push from the air
    for (const pk of P.pucks) {
      if (!pk.alive) continue;
      if (Math.hypot(pk.vx, pk.vz) < 0.03) pk.still += dt; else pk.still = 0;
      if (pk.still > 5) { pk.vx += rand(-0.3, 0.3); pk.vz += -Math.sign(pk.z || 1) * 0.35; pk.still = 0; }
    }
  }
  function matchFrame(dt) {
    if (S.phase === 'ready') {
      S.phaseT -= dt;
      if (S.phaseT <= 0) { S.phase = 'live'; bigText(T('nah_go'), 'go'); sfx.beep(true); }
      moveMallets(dt);
      simulate(dt);
      return;
    }
    if (S.phase === 'live') {
      moveMallets(dt);
      simulate(dt);
      liveTick(dt);
      if (S.phase === 'live' && P.pucks.every((p) => !p.alive) && S.phaseT <= 0) { S.phase = 'goal'; S.phaseT = 0.5; }
      return;
    }
    if (S.phase === 'goal') {
      moveMallets(dt);
      simulate(dt);
      S.phaseT -= dt;
      if (S.phaseT <= 0) {
        for (const pk of P.pucks) if (!pk.alive) servePuck(pk, pk.serveSide || S.serveSide);
        S.phase = 'live';
      }
      return;
    }
    if (S.phase === 'end') {
      moveMallets(dt);
      S.phaseT -= dt;
      if (S.phaseT <= 0) finish(false);
    }
  }

  // ---------- input: the pointer on the table, the keyboard, a second player ----------
  const pointer = { has: false, x: 0, z: 0, id: null };
  const duoPointers = new Map(); // pointerId -> mallet index
  const keys = new Set();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hitP = new THREE.Vector3();
  function tablePoint(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    plane.set(new THREE.Vector3(0, 1, 0), -(tableRoot.position.y + 0.02 * TB.k));
    if (!ray.ray.intersectPlane(plane, hitP)) return null;
    tableRoot.worldToLocal(hitP);
    return { x: hitP.x, z: hitP.z };
  }
  const cv = renderer.domElement;
  function onPointer(e) {
    if (S.state !== 'play') return;
    const p = tablePoint(e);
    if (!p) return;
    if (S.mode === 'duo') {
      let idx = duoPointers.get(e.pointerId);
      if (idx == null) {
        if (e.pointerType === 'mouse') idx = 0;
        else idx = p.z > 0 ? 0 : 1;
        duoPointers.set(e.pointerId, idx);
      }
      const m = P.mallets[idx];
      // a finger covers the mallet: put it a little ahead of the finger, towards the other end
      const off = e.pointerType === 'touch' ? 0.07 : 0;
      m.tx = p.x; m.tz = p.z - off * m.side;
      m.driven = true;
      return;
    }
    if (e.pointerType === 'mouse' || e.buttons || e.type === 'pointerdown' || pointer.id === e.pointerId) {
      const off = e.pointerType === 'touch' ? 0.07 : 0;
      pointer.has = true;
      pointer.x = p.x;
      pointer.z = p.z - off;
      pointer.id = e.pointerId;
    }
  }
  cv.addEventListener('pointerdown', (e) => { sfx.init(); onPointer(e); });
  cv.addEventListener('pointermove', onPointer);
  const endPointer = (e) => { duoPointers.delete(e.pointerId); if (pointer.id === e.pointerId && e.pointerType !== 'mouse') pointer.id = null; };
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'escape' || k === 'p') { if (S.state === 'play') pauseGame(); else if (S.state === 'paused') resumeGame(); return; }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(k)) { keys.add(k); if (S.state === 'play') e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  // screen directions in table units, from the camera: keys move the mallet the way they point on screen
  const scrR = new THREE.Vector3(), scrU = new THREE.Vector3();
  function screenAxes() {
    const inv = new THREE.Matrix4().copy(tableRoot.matrixWorld).invert();
    scrR.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(inv);
    scrU.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inv);
    scrR.y = 0; scrU.y = 0;
    scrR.normalize(); scrU.normalize();
    // looking down at a slant, "up" on screen is the far end
    if (scrU.lengthSq() < 0.1) scrU.set(0, 0, -1);
  }
  function keyMove(m, up, down, left, right, dt) {
    let sx = 0, sy = 0;
    if (keys.has(right)) sx++;
    if (keys.has(left)) sx--;
    if (keys.has(up)) sy++;
    if (keys.has(down)) sy--;
    if (!sx && !sy) return false;
    const sp = 2.6 * dt;
    const dx = scrR.x * sx + scrU.x * sy, dz = scrR.z * sx + scrU.z * sy, l = Math.hypot(dx, dz) || 1;
    m.tx = clamp((m.keyX != null ? m.keyX : m.x) + dx / l * sp, -P.W + MR, P.W - MR);
    m.tz = clamp((m.keyZ != null ? m.keyZ : m.z) + dz / l * sp, m.side > 0 ? MR * 0.5 : -1 + MR, m.side > 0 ? 1 - MR : -MR * 0.5);
    m.keyX = m.tx; m.keyZ = m.tz;
    return true;
  }
  function moveMallets(dt) {
    if (S.bot) return;
    screenAxes();
    const me = P.mallets[0];
    if (S.mode === 'duo') {
      const k1 = keyMove(me, 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', dt);
      const k2 = keyMove(P.mallets[1], 'w', 's', 'a', 'd', dt);
      if (!k1) me.keyX = me.keyZ = null;
      if (!k2) P.mallets[1].keyX = P.mallets[1].keyZ = null;
      return;
    }
    const k = keyMove(me, 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', dt) || keyMove(me, 'w', 's', 'a', 'd', dt);
    if (k) { pointer.has = false; return; }
    me.keyX = me.keyZ = null;
    if (pointer.has) { me.tx = pointer.x; me.tz = pointer.z; }
  }

  // ---------- the camera ----------
  let camBlend = 0, shake = 0, menuT = 0;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camUp = new THREE.Vector3(0, 1, 0);
  const curPos = new THREE.Vector3(0, 1.75, TABLE_Z + 2.25), curLook = new THREE.Vector3(0, 0.8, TABLE_Z), curUp = new THREE.Vector3(0, 1, 0);
  function layout() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  // where the camera wants to be, in world space
  function cameraGoal(t) {
    const asp = camera.aspect;
    if (S.state === 'menu' || !S.mode) {
      // the menu: a slow swing in front of the table
      const a = Math.sin(t * 0.12) * 0.5, r = asp < 0.8 ? 2.3 : 2.25;
      camPos.set(Math.sin(a) * r, 2.35 + (asp < 0.8 ? 1.0 : 0), TABLE_Z + Math.cos(a) * r);
      camLook.set(0, tableRoot.position.y - 0.15, TABLE_Z - (asp < 0.8 ? 0.1 : 0.35));
      camUp.set(0, 1, 0);
      camera.fov = 50;
      return 1;
    }
    if (S.mode === 'duo') {
      // straight down, the long side across a wide screen (you on the right) or up and down on a tall one (you at the bottom)
      const wide = asp >= 1;
      const ex = wide ? 1.2 : P.W + 0.14, ey = wide ? P.W + 0.16 : 1.2;
      camera.fov = 45;
      const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), th = tv * asp;
      const H = Math.max(ey / tv, ex / th) * 1.12 + 0.1;
      tmpV.set(0, H, 0.0001);
      camPos.copy(tableRoot.localToWorld(tmpV.clone()));
      camLook.copy(tableRoot.localToWorld(tmpV.set(0, 0, 0)));
      if (wide) camUp.set(1, 0, 0); else camUp.set(0, 0, -1);
      return 0;
    }
    // you play from your end: steeper on tall screens so the whole table fits
    const a = clamp((asp - 0.5) / 1.2, 0, 1);
    camera.fov = lerp(58, 46, a);
    tmpV.set(0, lerp(2.55, 1.12, a), lerp(1.05, 2.02, a));
    camPos.copy(tableRoot.localToWorld(tmpV.clone()));
    tmpV.set(0, 0, lerp(-0.06, -0.3, a));
    camLook.copy(tableRoot.localToWorld(tmpV.clone()));
    camUp.set(0, 1, 0);
    return 0;
  }
  function placeCamera(dt, t) {
    const fade = cameraGoal(t);
    camBlend = Math.min(1, camBlend + dt * 1.6);
    const k = S.state === 'menu' ? 1 - Math.pow(0.02, dt) : camBlend < 1 ? 1 - Math.pow(0.001, dt) : 1;
    curPos.lerp(camPos, k);
    curLook.lerp(camLook, k);
    curUp.lerp(camUp, k).normalize();
    camera.position.copy(curPos);
    // the club's entrance block starts at z ≈ 7: a longer table would put the camera inside it
    const zMax = 6.8;
    if (camera.position.z > zMax) { camera.position.y += (camera.position.z - zMax) * 0.7; camera.position.z = zMax; }
    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      camera.position.x += (Math.random() - 0.5) * shake * 0.04;
      camera.position.y += (Math.random() - 0.5) * shake * 0.04;
    }
    camera.up.copy(curUp);
    camera.lookAt(curLook);
    camera.updateProjectionMatrix();
    setOverFade(lerp(overFade, fade, Math.min(1, dt * 4)));
  }

  // ---------- drawing the physics ----------
  function syncMeshes(t) {
    const skin = PUCKS.find((p) => p.id === save.puck) || PUCKS[0];
    P.pucks.forEach((pk, i) => {
      const o = puckObjs[i];
      if (!o) return;
      o.visible = pk.alive || (S.state === 'menu' && i === 0);
      o.position.set(pk.x, 0, pk.z);
      const sp = Math.hypot(pk.vx, pk.vz);
      o.rotation.y += sp * 0.02;
      if (skin.trail && pk.alive && sp > 0.8) {
        const col = skin.rainbow ? `hsl(${(t * 300 + i * 120) % 360},100%,60%)` : skin.col;
        trail(pk.x, pk.z, col);
        if (sp > 2.5) trail(pk.x - pk.vx * 0.004, pk.z - pk.vz * 0.004, col);
      }
      if (skin.rainbow) o.userData.ring.material.color.setHSL((t * 0.5) % 1, 1, 0.6);
    });
    for (let i = 2; i < puckObjs.length; i++) puckObjs[i].visible = false;
    P.mallets.forEach((m, i) => { if (malletObjs[i]) malletObjs[i].position.set(m.x, 0, m.z); });
    for (const g of P.guards) if (g.mesh) g.mesh.position.x = g.x;
    for (const b of P.bumpers) if (b.mesh) b.mesh.material.emissiveIntensity = 2 + Math.sin(t * 6) * 0.4;
  }

  // ---------- HUD ----------
  function renderHud() {
    $('sb-me').textContent = S.score[0];
    $('sb-op').textContent = S.score[1];
    $('sb-me-n').textContent = meName();
    $('sb-op-n').textContent = (S.opp && S.mode !== 'duo' ? S.opp.icon + ' ' : '') + opName();
    $('sb-op-box').style.setProperty('--c', S.mode === 'duo' ? '#ff5a8a' : S.opp ? S.opp.col : '#ff5a8a');
    $('sb-rule').textContent = S.golden ? T('nah_golden') : S.rule === 'timed' ? T('nah_most_goals') : T('nah_first_to', { n: S.target });
    $('sb-time').textContent = S.rule === 'timed' && !S.golden ? clockText(S.timeLeft) : '';
    $('sb-time').classList.toggle('low', S.rule === 'timed' && S.timeLeft <= 10);
    const name = S.mode === 'level' ? `${S.opp.icon} ${S.opp.name} · ${S.level.n}/${PER}` : S.mode === 'daily' ? '📅 ' + T('nah_daily') : S.mode === 'duo' ? '👥 ' + T('nah_duo') : '⚡ ' + T('nah_quick');
    $('lvl-name').textContent = name;
    $('extras').innerHTML = S.extras.map((x) => `<span class="chip">${T('nah_x_' + x)}</span>`).join('');
    document.body.classList.toggle('duo', S.mode === 'duo');
    // two players on a wide screen: Player 1 plays from the right, so their score is on the right
    document.body.classList.toggle('wide', camera.aspect >= 1);
  }
  const clockText = (s) => { const c = Math.ceil(s); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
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
  function toastLine(text) {
    const el = $('ticker');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  // ---------- the end of a match ----------
  function finish(gaveUp) {
    if (S.state !== 'play' && S.state !== 'paused') return;
    S.state = 'over';
    sfx.airOn(false);
    showHint(null);
    const [me, op] = S.score;
    const win = !gaveUp && me > op;
    let stars = 0, coins = 0, xp = 0;
    const lines = [];
    const st = save.stats;
    if (S.mode !== 'duo') {
      st.matches++; bump('matches', 1);
      st.goals += me; bump('goals', me);
      st.against += op;
      st.hits += S.hits; bump('hits', S.hits);
      st.fast30 += S.shotsFast; bump('fast30', S.shotsFast);
      const fastest = Math.round(S.fastest);
      if (fastest > st.fastest) { st.fastest = fastest; if (fastest >= 20) lines.push('💨 ' + T('nah_new_fastest', { n: fastest })); }
      coins += me * 6 + Math.floor(S.hits / 6);
      xp += me * 12 + S.hits;
      if (win) {
        st.wins++; bump('wins', 1);
        coins += 20; xp += 40;
        if (op === 0) { st.shutouts++; bump('shutouts', 1); lines.push('🧱 ' + T('nah_shutout')); }
        if (S.maxBehind >= 3) { st.comebacks++; lines.push('🔥 ' + T('nah_comeback')); }
        if (S.hatTrick) st.hattricks++;
      }
    } else if (!gaveUp) { st.duo++; xp += 20; }
    if (S.mode === 'level') {
      const L = S.level;
      if (win) {
        stars = starsFor(L, me, op);
        const old = save.stars[L.id] || 0;
        const wasOpen = OPPONENTS.map((o) => opOpen(o.id));
        if (stars > old) {
          const ns = stars - old;
          save.stars[L.id] = stars;
          st.starsEarned += ns;
          bump('starsEarned', ns);
          coins += ns * 30;
          lines.push(T('nah_stars_new', { n: ns, c: ns * 30 }));
        }
        st.levels++;
        coins += stars * 10;
        xp += stars * 20;
        OPPONENTS.forEach((o, i) => { if (!wasOpen[i] && opOpen(o.id)) lines.push('🔓 ' + T('nah_unlocked_op', { n: o.name })); });
      }
    } else if (S.mode === 'daily') {
      if (!gaveUp) {
        const today = dayStr();
        if (save.daily.date !== today) save.daily = { date: today, best: 0, done: false };
        if (!save.daily.done) { save.daily.done = true; st.daily++; coins += 100; lines.push(T('nah_daily_bonus', { c: 100 })); }
        if (dailyScore() > save.daily.best) save.daily.best = dailyScore();
      }
    } else if (S.mode === 'quick' && win) st.quick++;
    save.coins += coins;
    const up = addXp(xp);
    if (up) lines.push(T('nah_level_up', { n: up.level, c: up.bonus }));
    const ach = checkAchievements();
    for (const a of ach) lines.push(T('nah_ach_done', { t: achName(a), c: a[2] }));
    saveGame();
    if (win || S.mode === 'duo') sfx.win(); else sfx.lose();

    const label = $('r-label');
    if (S.mode === 'duo') label.textContent = gaveUp ? T('nah_over') : T('nah_wins', { n: me > op ? T('nah_p1') : T('nah_p2') });
    else label.textContent = gaveUp ? T('nah_over') : S.mode === 'daily' ? T('nah_daily_done') : win ? T('nah_win') : T('nah_lose');
    label.className = 'label ' + (win || S.mode === 'duo' ? 'win' : 'lose');
    $('stars').style.display = S.mode === 'level' ? 'flex' : 'none';
    $('stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.25 + i * 0.22}s">★</span>`).join('');
    $('r-goals').innerHTML = S.mode === 'level' ? starChips(S.level, me, op) : '';
    $('r-score').innerHTML = `<span class="me">${me}</span><i>–</i><span class="op">${op}</span>`;
    $('r-names').textContent = `${meName()} · ${opName()}`;
    $('r-stats').textContent = S.mode === 'duo' ? '' : [T('nah_hits_n', { n: S.hits }), T('nah_fastest_n', { n: Math.round(S.fastest) })].join(' · ');
    $('r-best').textContent = S.mode === 'daily' ? (gaveUp ? '' : T('nah_daily_score', { n: fmt(dailyScore()) }) + (save.daily.best ? ' · ' + T('nah_daily_best', { n: fmt(save.daily.best) }) : '')) : '';
    $('r-coins').textContent = '+' + fmt(coins + (up ? up.bonus : 0));
    $('r-xp').textContent = '+' + fmt(xp);
    $('rewards').style.display = S.mode === 'duo' ? 'none' : '';
    $('r-lines').innerHTML = lines.join('<br>');
    const nx = S.mode === 'level' && win ? LEVELS[LEVELS.indexOf(S.level) + 1] : null;
    const canNext = nx && levelOpen(nx);
    $('r-next').textContent = T('nah_next');
    $('r-next').style.display = canNext ? '' : 'none';
    $('r-next').onclick = () => { sfx.click(); if (canNext) startLevel(nx); };
    $('r-again').textContent = S.mode === 'level' && !win ? T('nah_retry') : T('nah_rematch');
    $('r-board').style.display = (S.mode === 'quick' || S.mode === 'daily') && window.NeonProgress ? '' : 'none';
    setTimeout(() => {
      if (S.state !== 'over') return;
      $('hud').classList.add('hidden');
      $('result').classList.remove('hidden');
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      reportRun(win, stars, gaveUp);
    }, 500);
  }
  function starChips(L, me, op) {
    const r = starRule(L);
    if (L.rule === 'timed') return r.map((n, i) => `<span class="chip ${me - op >= n ? 'ok' : 'no'}">${'★'.repeat(i + 1)} ${T('nah_star_margin', { n })}</span>`).join('');
    return r.map((n, i) => `<span class="chip ${me > op && op <= n ? 'ok' : 'no'}">${'★'.repeat(i + 1)} ${i === 0 ? T('nah_star_win') : T('nah_star_max', { n })}</span>`).join('');
  }
  // the Daily Blitz score: 100 per goal, -50 per goal against, +300 for a win, at least 1
  const dailyScore = () => Math.max(1, S.score[0] * 100 - S.score[1] * 50 + (S.score[0] > S.score[1] ? 300 : 0));
  // hub progress and leaderboards: your number of wins against the computer, and the Daily Blitz score
  function reportRun(win, stars, gaveUp) {
    const NP = window.NeonProgress;
    if (!NP || !NP.report) return;
    try {
      if (S.mode === 'daily') { if (!gaveUp) NP.report({ score: dailyScore(), board: 'neon-air-hockey-daily', boardName: 'Neon Air Hockey · ' + T('nah_daily'), win: true }); else NP.report({ win: false }); }
      else if (S.mode === 'level') NP.report(win ? { stars, win: true, score: save.stats.wins, final: false } : { win: false, final: true });
      else if (S.mode === 'quick') NP.report(win ? { score: save.stats.wins, win: true, final: true } : { win: false, final: true });
    } catch (e) { /* the hub is optional */ }
  }
  function openBoard(daily) {
    const NP = window.NeonProgress;
    if (!NP || !NP.openBoard) { toast(T('nah_board_unavailable')); return; }
    NP.openBoard(daily ? { id: 'neon-air-hockey-daily', name: 'Neon Air Hockey · ' + T('nah_daily') } : { id: 'neon-air-hockey', name: 'Neon Air Hockey' }, 'day');
  }
  $('r-board').onclick = () => openBoard(S.mode === 'daily');
  $('r-again').onclick = () => { sfx.click(); if (S.mode === 'level') startLevel(S.level); else beginMatch(S.mode); };
  $('r-menu').onclick = () => { sfx.click(); showMenu(); };

  // ---------- menu ----------
  function showMenu() {
    S.state = 'menu';
    S.mode = null;
    S.run++;
    S.bot = null;
    sfx.airOn(false);
    document.body.classList.remove('playing', 'duo');
    useTable(save.table);
    setupPhysics([]);
    S.opp = OPPONENTS[nextLevel().op - 1];
    applyMallets();
    applyPucks();
    // the menu table: a puck in the middle, the two mallets at their ends
    P.pucks[0].alive = false;
    P.pucks[0].x = 0.05; P.pucks[0].z = 0.1;
    P.mallets[0].x = 0.12; P.mallets[0].z = 0.72;
    P.mallets[1].x = -0.1; P.mallets[1].z = -0.7;
    $('hud').classList.add('hidden');
    $('result').classList.add('hidden');
    $('pause').classList.add('hidden');
    showHint(null);
    $('menu').classList.remove('hidden');
    renderMenu();
  }
  function renderMenu() {
    refreshQuests();
    const li = levelInfo();
    $('m-level').textContent = T('nah_level_short', { n: li.level });
    $('m-xp').textContent = T('nah_xp', { a: fmt(li.xp), b: fmt(li.need) });
    $('m-xpbar').style.width = (li.xp / li.need * 100).toFixed(1) + '%';
    $('m-stars').textContent = `${totalStars()}/${LEVELS.length * 3}`;
    $('m-coins').textContent = fmt(save.coins);
    $('m-tagline').textContent = T('nah_tagline');
    const L = nextLevel(), O = OPPONENTS[L.op - 1];
    $('play-t').textContent = T('nah_play');
    $('play-s').textContent = `${O.icon} ${O.name} · ${L.n}/${PER}`;
    $('m-tower-t').textContent = T('nah_tour');
    // the prize tower: the 8 opponents, the champion at the top
    const tower = $('tower');
    tower.innerHTML = OPPONENTS.slice().reverse().map((o) => {
      const open = opOpen(o.id), done = opDone(o.id), here = o.id === L.op;
      return `<button class="rung ${open ? '' : 'locked'} ${done ? 'done' : ''} ${here ? 'here' : ''}" data-op="${o.id}" style="--c:${o.col}" title="${T('nah_op' + o.id + '_d')}">
        <span class="av">${open ? o.icon : '🔒'}</span><b>${o.name}</b><small>${opStars(o.id)}/${PER * 3}★</small></button>`;
    }).join('');
    tower.querySelectorAll('[data-op]').forEach((b) => {
      b.onclick = () => {
        const id = +b.dataset.op;
        if (!opOpen(id)) { sfx.init(); sfx.bad(); toast('🔒 ' + T('nah_op_locked', { n: OPPONENTS[id - 1].needStars, p: OPPONENTS[id - 2].name })); return; }
        openPanel('levels', { op: id });
      };
    });
    $('tok-quick-t').textContent = T('nah_quick');
    $('tok-quick-s').textContent = T('nah_quick_s', { n: OPPONENTS[clamp(save.quickOp, 1, 8) - 1].name });
    $('tok-duo-t').textContent = T('nah_duo');
    $('tok-duo-s').textContent = T('nah_duo_s');
    $('tok-daily-t').textContent = T('nah_daily');
    const dl = DAILY(dayStr());
    $('tok-daily-s').textContent = save.daily.date === dayStr() && save.daily.best ? T('nah_daily_best', { n: fmt(save.daily.best) }) : `${OPPONENTS[dl.op - 1].icon} ${OPPONENTS[dl.op - 1].name}`;
    setDot($('tok-daily'), save.daily.date !== dayStr() || !save.daily.done);
    // the table picker
    $('tp-label').textContent = T('nah_table');
    $('tp-name').textContent = T('nah_table_' + TB.id);
    $('tp-desc').textContent = T('nah_table_' + TB.id + '_d');
    $('tp-dots').innerHTML = TABLES.map((t) => `<i class="${t.id === TB.id ? 'on' : ''}"></i>`).join('');
    const g = giftInfo();
    const nodes = [['key-quests', 'nah_nav_quests'], ['key-gift', 'nah_gift_t'], ['key-shop', 'nah_nav_shop'], ['key-awards', 'nah_nav_awards'],
      ['key-board', 'nah_nav_board'], ['key-settings', 'nah_nav_settings']];
    for (const [id, key] of nodes) $(id).querySelector('b').textContent = T(key);
    setDot($('key-quests'), unclaimed() > 0);
    setDot($('key-gift'), g.ready);
    $('credits').textContent = T('nah_credits');
    $('p-title').textContent = T('nah_pause');
    $('p-resume').textContent = T('nah_resume');
    $('p-restart').textContent = T('nah_restart');
    $('p-giveup').textContent = T('nah_give_up');
    $('p-quit').textContent = T('nah_quit');
    for (const [id, key] of [['home-btn', 'nah_home'], ['hub-btn', 'nah_all_games'], ['pause-btn', 'nah_pause'], ['tp-prev', 'nah_table_prev'], ['tp-next', 'nah_table_next']]) {
      $(id).title = T(key); $(id).setAttribute('aria-label', T(key));
    }
    $('r-menu').textContent = T('nah_menu');
  }
  function setDot(el, on) {
    let d = el.querySelector('.dot');
    if (on && !d) { d = document.createElement('span'); d.className = 'dot'; el.appendChild(d); }
    if (!on && d) d.remove();
  }
  function pickTable(dir) {
    sfx.init();
    sfx.click();
    const i = TABLES.findIndex((t) => t.id === save.table);
    save.table = TABLES[(i + dir + TABLES.length) % TABLES.length].id;
    saveGame();
    useTable(save.table);
    applyMallets();
    applyPucks();
    renderMenu();
  }
  $('tp-prev').onclick = () => pickTable(-1);
  $('tp-next').onclick = () => pickTable(1);
  $('play').onclick = () => { sfx.init(); sfx.click(); startLevel(nextLevel()); };
  $('tok-quick').onclick = () => openPanel('quick');
  $('tok-duo').onclick = () => openPanel('duo');
  $('tok-daily').onclick = () => { sfx.init(); sfx.click(); startDaily(); };
  $('key-gift').onclick = () => { sfx.init(); if (giftInfo().ready) claimGift(); else { sfx.bad(); toast(T('nah_gift_claimed')); } };
  $('key-quests').onclick = () => openPanel('quests');
  $('key-shop').onclick = () => openPanel('shop');
  $('key-awards').onclick = () => openPanel('awards');
  $('key-board').onclick = () => openBoard(false);
  $('key-settings').onclick = () => openPanel('settings');

  // ---------- panels ----------
  let panelState = { kind: '', tab: '', op: 0 };
  let duoSet = { target: 7, extras: [] };
  function openPanel(kind, opt = {}) {
    sfx.init();
    sfx.click();
    panelState = Object.assign({ kind, tab: panelState.kind === kind ? panelState.tab : '', op: panelState.op }, opt);
    $('panel').classList.remove('hidden');
    renderPanel();
  }
  function closePanel() { $('panel').classList.add('hidden'); renderMenu(); }
  $('panel-x').onclick = closePanel;
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });
  const X_ICON = { bumpers: '🔴', multi: '⚪⚪', small: '🥅', fast: '💨', guards: '🚧' };
  function renderPanel() {
    const body = $('panel-body'), k = panelState.kind;
    if (k === 'levels') {
      const op = panelState.op || nextLevel().op, O = OPPONENTS[op - 1];
      let h = `<h2>${O.icon} ${O.name}</h2><p class="sub">${T('nah_op' + op + '_d')}</p><div class="chap">`;
      for (const o of OPPONENTS) h += `<button data-op="${o.id}" class="${o.id === op ? 'on' : ''} ${opOpen(o.id) ? '' : 'locked'}" style="--c:${o.col}">${opOpen(o.id) ? o.icon : '🔒'}<small>${opStars(o.id)}★</small></button>`;
      h += '</div>';
      if (!opOpen(op)) h += `<p style="text-align:center;opacity:.8">🔒 ${T('nah_op_locked', { n: O.needStars, p: OPPONENTS[op - 2].name })}</p>`;
      const nx = nextLevel();
      h += '<div class="matches">';
      for (const L of LEVELS.filter((x) => x.op === op)) {
        const st = save.stars[L.id] || 0, open = levelOpen(L);
        const icons = L.extras.map((x) => X_ICON[x]).join(' ') || (L.rule === 'timed' ? '⏱️' : '🏒');
        h += `<button class="match ${L === nx ? 'next' : ''} ${open ? '' : 'locked'}" data-lv="${L.id}"><span class="n">${open ? L.n : '🔒'}</span>
          <span class="grow"><b>${levelTitle(L)}</b><small>${starChips(L, 99, -1).replace(/chip ok/g, 'chip')}</small></span><span class="ic">${icons}</span><span class="st">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span></button>`;
      }
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-op]').forEach((b) => { b.onclick = () => { panelState.op = +b.dataset.op; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-lv]').forEach((b) => {
        b.onclick = () => {
          const L = LEVELS.find((x) => x.id === b.dataset.lv);
          if (!levelOpen(L)) { sfx.bad(); return; }
          $('panel').classList.add('hidden');
          sfx.click();
          startLevel(L);
        };
      });
    } else if (k === 'quick') {
      const top = highestOpen();
      let h = `<h2>⚡ ${T('nah_quick')}</h2><p class="sub">${T('nah_quick_d')}</p><div class="opgrid">`;
      for (const o of OPPONENTS) {
        const open = o.id <= top;
        h += `<button class="opc ${o.id === save.quickOp ? 'on' : ''} ${open ? '' : 'locked'}" data-qop="${o.id}" style="--c:${o.col}"><span>${open ? o.icon : '🔒'}</span><b>${o.name}</b><small>${'●'.repeat(Math.ceil(o.id / 2))}${'○'.repeat(4 - Math.ceil(o.id / 2))}</small></button>`;
      }
      h += `</div><div class="set" style="justify-content:center"><button class="btn venom" id="quick-go">${T('nah_start')}</button></div>`;
      body.innerHTML = h;
      body.querySelectorAll('[data-qop]').forEach((b) => {
        b.onclick = () => {
          const id = +b.dataset.qop;
          if (id > top) { sfx.bad(); toast('🔒 ' + T('nah_quick_locked')); return; }
          save.quickOp = id; saveGame(); sfx.click(); renderPanel();
        };
      });
      $('quick-go').onclick = () => { $('panel').classList.add('hidden'); startQuick(); };
    } else if (k === 'duo') {
      let h = `<h2>👥 ${T('nah_duo')}</h2><p class="sub">${isTouch ? T('nah_duo_d_touch') : T('nah_duo_d_keys')}</p><h3>${T('nah_duo_goals')}</h3><div class="tabs">`;
      for (const n of [3, 5, 7, 10]) h += `<button data-dg="${n}" class="${duoSet.target === n ? 'on' : ''}">${T('nah_rule_first', { n })}</button>`;
      h += `</div><h3>${T('nah_duo_extras')}</h3><div class="tabs">`;
      for (const x of ['bumpers', 'multi', 'small', 'fast', 'guards']) h += `<button data-dx="${x}" class="${duoSet.extras.includes(x) ? 'on' : ''}">${X_ICON[x]} ${T('nah_x_' + x)}</button>`;
      h += `</div><div class="set" style="justify-content:center"><button class="btn venom" id="duo-go">${T('nah_start')}</button></div>`;
      body.innerHTML = h;
      body.querySelectorAll('[data-dg]').forEach((b) => { b.onclick = () => { duoSet.target = +b.dataset.dg; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-dx]').forEach((b) => {
        b.onclick = () => {
          const x = b.dataset.dx;
          duoSet.extras = duoSet.extras.includes(x) ? duoSet.extras.filter((y) => y !== x) : duoSet.extras.concat(x);
          sfx.click(); renderPanel();
        };
      });
      $('duo-go').onclick = () => { $('panel').classList.add('hidden'); beginMatch('duo', { target: duoSet.target, extras: duoSet.extras }); };
    } else if (k === 'quests') {
      refreshQuests();
      const rows = (list, week) => list.map((q, i) => `<div class="row"><div class="grow">${questText(q)}<small>${fmt(Math.min(q.p, q.n))}/${fmt(q.n)} · +${questCoins(q, week)} <span class="coin"></span></small><div class="bar"><i style="width:${Math.min(100, q.p / q.n * 100)}%"></i></div></div>
        <button class="mini ${q.claimed ? 'done' : ''}" data-q="${week ? 'w' : 'd'}${i}" ${q.p < q.n || q.claimed ? 'disabled' : ''}>${q.claimed ? T('nah_claimed') : T('nah_claim')}</button></div>`).join('');
      body.innerHTML = `<h2>📋 ${T('nah_quests_title')}</h2><h3>${T('nah_daily_q')} <small style="opacity:.6;font-size:12px">${T('nah_new_quests')}</small></h3>${rows(save.quests.list, false)}
        <h3>${T('nah_weekly_q')} <small style="opacity:.6;font-size:12px">${T('nah_weekly_reset')}</small></h3>${rows(save.weekly.list, true)}`;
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
      const tab2 = panelState.tab || 'mallets';
      let h = `<h2>🛍️ ${T('nah_shop_title')} · <span class="coin"></span> ${fmt(save.coins)}</h2><div class="tabs">`;
      for (const t of ['mallets', 'pucks']) h += `<button data-tab="${t}" class="${t === tab2 ? 'on' : ''}">${T('nah_tab_' + t)}</button>`;
      h += '</div><div class="grid">';
      const item = (type, it, name, sw) => {
        const owned = save.owned[type].includes(it.id), on = save[type] === it.id;
        return `<button class="item ${on ? 'on' : ''}" data-buy="${type}:${it.id}">${sw}${name}<br><small>${on ? T('nah_in_use') : owned ? T('nah_use') : `<span class="coin"></span> ${fmt(it.price)}`}</small></button>`;
      };
      if (tab2 === 'mallets') for (const m of MALLETS) h += item('mallet', m, T('nah_mallet_' + m.id), `<div class="sw mallet" style="--c:${m.col}"></div>`);
      if (tab2 === 'pucks') for (const p of PUCKS) h += item('puck', p, T('nah_puck_' + p.id), `<div class="sw puck ${p.rainbow ? 'rainbow' : ''}" style="--c:${p.col}"></div>`);
      body.innerHTML = h + '</div>';
      body.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panelState.tab = b.dataset.tab; sfx.click(); renderPanel(); }; });
      body.querySelectorAll('[data-buy]').forEach((b) => {
        b.onclick = () => {
          const [type, id] = b.dataset.buy.split(':');
          const it = (type === 'mallet' ? MALLETS : PUCKS).find((x) => x.id === id);
          if (!save.owned[type].includes(id)) {
            if (save.coins < it.price) { toast(T('nah_not_enough')); sfx.bad(); return; }
            save.coins -= it.price;
            save.owned[type].push(id);
            save.stats.bought++;
            toast(T('nah_bought'));
            checkAchievements();
          }
          save[type] = id;
          sfx.coin();
          saveGame();
          applyMallets();
          applyPucks();
          renderPanel();
        };
      });
    } else if (k === 'awards') {
      let h = `<h2>🏆 ${T('nah_awards_title')} · ${Object.keys(save.ach).length}/${ACH.length}</h2>`;
      const st = save.stats;
      h += `<div class="statgrid"><div><b>${fmt(st.wins)}</b><small>${T('nah_stat_wins')}</small></div><div><b>${fmt(st.goals)}</b><small>${T('nah_stat_goals')}</small></div>
        <div><b>${fmt(st.shutouts)}</b><small>${T('nah_stat_shutouts')}</small></div><div><b>${fmt(st.fastest)}</b><small>${T('nah_stat_fastest')}</small></div></div>`;
      for (const a of ACH) {
        const got = !!save.ach[a[0]];
        h += `<div class="row" style="${got ? '' : 'opacity:.55'}"><span style="font-size:24px">${got ? '🏆' : '🔒'}</span><div class="grow"><b>${achName(a)}</b><small>${achDesc(a)}</small></div><small>+${a[2]} <span class="coin"></span></small></div>`;
      }
      body.innerHTML = h;
    } else if (k === 'settings') {
      const st = save.settings;
      const row = (key, label, on, a = T('nah_on'), b = T('nah_off')) => `<div class="set">${label}<button class="toggle ${on ? 'on' : ''}" data-set="${key}">${on ? a : b}</button></div>`;
      body.innerHTML = `<h2>⚙ ${T('nah_settings_title')}</h2>${row('sound', T('nah_sound'), st.sound)}${row('music', T('nah_music'), st.music)}
        ${row('quality', T('nah_quality'), st.quality === 'high', T('nah_high'), T('nah_low'))}
        <p class="credits-full">${T('nah_credits_full')}</p>
        <div class="set" style="justify-content:center"><button class="mini" style="background:#ff5c7a" id="reset-btn">${T('nah_reset')}</button></div>`;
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
        if (!confirm(T('nah_reset_confirm'))) return;
        save = freshSave();
        saveGame();
        useTable(save.table);
        applyMallets();
        applyPucks();
        closePanel();
      };
    }
  }
  function applyQuality() {
    const low = save.settings.quality === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    renderer.shadowMap.enabled = !low;
    spot.castShadow = !low;
    bloom.enabled = !low;
    layout();
  }

  // ---------- pause ----------
  function pauseGame() {
    if (S.state !== 'play') return;
    S.state = 'paused';
    sfx.airOn(false);
    $('pause').classList.remove('hidden');
  }
  function resumeGame() {
    if (S.state !== 'paused') return;
    S.state = 'play';
    sfx.airOn(true);
    $('pause').classList.add('hidden');
    clock.getDelta();
  }
  $('pause-btn').onclick = pauseGame;
  $('home-btn').onclick = () => {
    if (S.state !== 'play') return;
    if ((S.score[0] || S.score[1]) && !confirm(T('nah_home_confirm'))) return;
    showMenu();
  };
  $('p-resume').onclick = resumeGame;
  $('p-restart').onclick = () => { $('pause').classList.add('hidden'); S.state = 'over'; if (S.mode === 'level') startLevel(S.level); else beginMatch(S.mode, S.mode === 'duo' ? duoSet : {}); };
  $('p-giveup').onclick = () => { $('pause').classList.add('hidden'); finish(true); };
  $('p-quit').onclick = () => { $('pause').classList.add('hidden'); showMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- main loop ----------
  const clock = new THREE.Clock();
  let hudTick = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta()) * (DEBUG && window.NAH_TURBO ? window.NAH_TURBO : 1), t = clock.elapsedTime;
    if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) layout();
    if (S.state === 'play') {
      matchFrame(dt);
      hudTick += dt;
      if (hudTick > 0.2) { hudTick = 0; if (S.rule === 'timed') renderHud(); }
    } else if (S.state === 'menu') {
      menuT += dt;
      // the menu table: the computer's mallet sways, the puck turns slowly
      P.mallets[1].x = Math.sin(menuT * 0.9) * 0.18;
      P.pucks[0].vx = 0;
      if (puckObjs[0]) puckObjs[0].rotation.y = menuT * 0.5;
    }
    goalLight.intensity = Math.max(0, goalLight.intensity - dt * 10);
    syncMeshes(t);
    updateParticles(dt);
    placeCamera(dt, t);
    // low quality: no bloom, so no post-processing at all
    if (save.settings.quality === 'low') renderer.render(scene, camera); else composer.render();
  }

  // ---------- start ----------
  applyQuality();
  window.addEventListener('resize', layout);
  refreshQuests();
  showMenu();
  $('loading').remove();
  frame();
  // a link from the hub's daily card opens the Daily Blitz
  if (/[?&]daily(&|=|$)/.test(location.search)) setTimeout(startDaily, 300);

  if (DEBUG) {
    window.NAH_DEBUG = {
      S, P, save, LEVELS, OPPONENTS, TABLES, scene, camera, bloom, renderer, startLevel, startQuick, startDuo, startDaily, beginMatch, showMenu, openPanel, saveGame, finish,
      useTable, aiParams, stepPhysics, tableRoot, renderMenu, pickTable, matchFrame, simulate,
      // computer against computer without drawing, for tuning: returns the goals of each side after `secs` of play
      sim(skillMe, skillOp, secs = 60, extras = []) {
        const keep = { state: S.state, prm: S.prm, bot: S.bot };
        setupPhysics(extras);
        S.prm = aiParams(skillOp); S.bot = aiParams(skillMe);
        P.mallets[0].vmax = S.bot.speed; P.mallets[0].acc = S.bot.acc;
        P.mallets[1].vmax = S.prm.speed; P.mallets[1].acc = S.prm.acc;
        const goals = [0, 0];
        let side = 1;
        for (const pk of P.pucks) servePuck(pk, side);
        let hits = 0;
        for (let t = 0; t < secs; t += STEP) {
          if (Math.round(t / STEP) % 6 === 0) { recordHistory(); aiThink(P.mallets[1], S.prm, STEP * 6); aiThink(P.mallets[0], S.bot, STEP * 6); }
          const ev = { wall: 0, hits: [], goals: [], bumper: false, post: false };
          stepPhysics(STEP, ev);
          hits += ev.hits.length;
          for (const g of ev.goals) { goals[g.side > 0 ? 1 : 0]++; servePuck(g.pk, g.side); }
          for (const pk of P.pucks) { if (Math.hypot(pk.vx, pk.vz) < 0.03) pk.still += STEP; else pk.still = 0; if (pk.still > 5) { pk.vz += -Math.sign(pk.z || 1) * 0.35; pk.still = 0; } }
        }
        S.state = keep.state; S.prm = keep.prm; S.bot = keep.bot;
        parts.length = 0;
        if (S.state === 'menu') showMenu();
        return { goals, hits };
      },
      // run the match for `secs` of game time without drawing (for tests on slow machines)
      ff(secs) { for (let t = 0; t < secs && S.state === 'play'; t += 1 / 60) matchFrame(1 / 60); return S.score.join('-') + ' ' + S.state; },
      // let a bot play your mallet in a real match (for tests)
      autoplay(skill) { S.bot = skill == null ? null : aiParams(skill); if (S.bot) { P.mallets[0].vmax = S.bot.speed; P.mallets[0].acc = S.bot.acc; } },
    };
  }
})();
