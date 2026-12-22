/* Prism Guard — state.js : utils, config, shared state, i18n */
(function () {
  'use strict';
  var G = window.G = {};
  var TAU = Math.PI * 2;

  /* ---------- utils ---------- */
  G.TAU = TAU;
  G.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.rand = function (a, b) { return a + Math.random() * (b - a); };
  G.randi = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
  G.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  G.angDiff = function (a, b) {
    var d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  G.dist = function (ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); };
  G.smooth = function (dt, rate) { return 1 - Math.exp(-dt * rate); };

  /* ---------- i18n ---------- */
  G.STR = {
    ar: {
      score: 'النقاط', best: 'الأفضل', bestWave: 'أعلى موجة', wave: 'الموجة',
      title: 'حارس البلورة', title2: 'PRISM GUARD',
      tagline: 'لف الدرع، وارجع كل طلقة على صاحبها.',
      play: 'العب', again: 'العب تاني', resume: 'كمّل', restart: 'من الأول',
      paused: 'متوقف', over: 'انتهت اللعبة', newBest: 'أحسن نتيجة!',
      how1: 'اسحب بإيد واحدة لتدوير الدرع حول البلورة.',
      how2: 'الطلقات المرتدة تقتل الأعداء. الصدّ من منتصف الدرع يعطي «مثالي».',
      how3: '3 قلوب. كل 5 موجات زعيم. الشحنة الكاملة تفتح الطوارئ.',
      surge: 'شحنة الطوارئ', boss: 'الزعيم', hint: 'اسحب صباعك لف الدرع', sound: 'الصوت',
      waveIn: 'الموجة', perfect: 'مثالي', overdrive: 'طوارئ!', cleared: 'خلصت!',
      bossIn: 'الزعيم جاي'
    },
    en: {
      score: 'Score', best: 'Best', bestWave: 'Best wave', wave: 'Wave',
      title: 'Prism Guard', title2: 'حارس البلورة',
      tagline: 'Spin the shield. Bounce every shot back.',
      play: 'Play', again: 'Play again', resume: 'Resume', restart: 'Restart',
      paused: 'Paused', over: 'Game Over', newBest: 'New best!',
      how1: 'Drag with one thumb to spin the shield around the crystal.',
      how2: 'Reflected shots kill. Block near the middle of the shield for a PERFECT.',
      how3: '3 hearts. A boss every 5 waves. A full charge opens Overdrive.',
      surge: 'SURGE', boss: 'BOSS', hint: 'Drag to spin the shield', sound: 'Sound',
      waveIn: 'Wave', perfect: 'PERFECT', overdrive: 'OVERDRIVE', cleared: 'CLEARED',
      bossIn: 'BOSS INCOMING'
    }
  };

  G.STR.ar.board = '🏆 لوحة الصدارة';
  G.STR.ar.all_games = 'كل الألعاب';

  /* Hub change: 'en' means the hub's language (12 languages through /js/game-i18n.js and lang/*.json, keys pg_*);
     the developer's own Arabic stays one tap away on the language button. */
  G.lang = 'en';
  G.t = function (k) {
    if (G.lang === 'ar') return G.STR.ar[k] !== undefined ? G.STR.ar[k] : (G.STR.en[k] !== undefined ? G.STR.en[k] : k);
    if (k === 'title' || k === 'title2') return G.STR.en[k];  // the name stays Prism Guard, with the Arabic name under it
    var key = 'pg_' + k;
    var s = window.GI18N ? GI18N.t(key) : '';
    if (!s || s === key) s = (window.PG_EN || {})[key] || G.STR.en[k] || k;
    return s;
  };
  // the hub language's own name and short code, for the language buttons
  G.hubLangName = function () {
    var s = window.GI18N ? GI18N.t('pg_lang_name') : '';
    return s && s !== 'pg_lang_name' ? s : 'English';
  };
  G.hubLangCode = function () {
    return ((window.GI18N && GI18N.lang) || 'en').slice(0, 2).toUpperCase();
  };

  /* ---------- layout / config ---------- */
  G.W = 0; G.H = 0; G.S = 1; G.C = { x: 0, y: 0 };
  G.cfg = { shieldR: 100, coreR: 20, band: 10, orbitR: 150, refDist: 200, baseSpeed: 0 };
  G.DPR = 1;

  /* ---------- game state ---------- */
  G.st = null;
  G.newState = function () {
    return {
      mode: 'menu', t: 0, dt: 0,
      score: 0, best: 0, bestWave: 0,
      wave: 0, wavePhase: 'idle', phaseT: 0,
      hp: 3, maxHp: 3,
      combo: 0, comboT: 0, bestCombo: 0,
      charge: 0, overdrive: 0, odFlash: 0,
      shieldAngle: -Math.PI / 2, shieldTarget: -Math.PI / 2,
      shake: 0, hitstop: 0, slowmo: 0, invuln: 0,
      enemies: [], bullets: [], parts: [], floats: [], rings: [],
      spawnQ: [], spawnT: 0,
      boss: null,
      kills: 0, blocks: 0, perfects: 0,
      flash: 0, tint: 0,
      hintT: 0,
      paused: false
    };
  };

  /* ---------- save ---------- */
  var KEY = 'prismguard.v1';
  G.loadSave = function () {
    var s = { best: 0, bestWave: 0, lang: 'en', muted: false };
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          s.best = +o.best || 0;
          s.bestWave = +o.bestWave || 0;
          s.lang = o.lang === 'ar' ? 'ar' : 'en';
          s.muted = !!o.muted;
        }
      }
    } catch (e) { /* private mode */ }
    return s;
  };
  G.save = function () {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        best: G.st ? G.st.best : 0,
        bestWave: G.st ? G.st.bestWave : 0,
        lang: G.lang,
        muted: !!window.SND.muted
      }));
    } catch (e) { /* ignore */ }
  };

  /* ---------- resize ---------- */
  G.resize = function () {
    var canvas = document.getElementById('game');
    var W = Math.max(280, Math.round(window.innerWidth));
    var H = Math.max(320, Math.round(window.innerHeight));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    G.W = W; G.H = H; G.DPR = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.ctx = ctx;

    var S = Math.min(W, H);
    G.S = S;
    G.C.x = W / 2;
    G.C.y = H * (W < H ? 0.52 : 0.5);
    G.cfg.shieldR = S * 0.265;
    G.cfg.coreR = Math.max(17, S * 0.058);
    G.cfg.band = Math.max(10, S * 0.026);
    G.cfg.orbitR = S * 0.42;
    G.cfg.refDist = S * 0.55;
    G.cfg.baseSpeed = G.cfg.refDist;

    if (window.ART) ART.buildBackground(W, H, G.C.x, G.C.y);
  };

  /* ---------- enemy size helpers ---------- */
  G.radiusFor = function (type) {
    var S = G.S;
    switch (type) {
      case 'drifter': return Math.max(11, S * 0.042);
      case 'splitter': return Math.max(15, S * 0.054);
      case 'turret': return Math.max(13, S * 0.047);
      case 'zipper': return Math.max(11, S * 0.039);
      case 'bomber': return Math.max(15, S * 0.056);
      case 'boss': return Math.max(34, S * 0.145);
      default: return Math.max(11, S * 0.042);
    }
  };
})();
