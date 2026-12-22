/* Prism Guard — ui.js : DOM, input, game flow, boot */
(function () {
  'use strict';
  var G = window.G;

  var el = {};
  function $(id) { return document.getElementById(id); }

  function cache() {
    el.canvas = $('game');
    el.hud = $('hud');
    el.hearts = $('hearts');
    el.score = $('score');
    el.waveNum = $('waveNum');
    el.comboPill = $('comboPill');
    el.comboNum = $('comboNum');
    el.bestNum = $('bestNum');
    el.chargeWrap = $('chargeWrap');
    el.chargeBar = $('chargeBar');
    el.bossWrap = $('bossWrap');
    el.bossBar = $('bossBar');
    el.banner = $('banner');
    el.hint = $('hint');
    el.startScreen = $('startScreen');
    el.pauseScreen = $('pauseScreen');
    el.overScreen = $('overScreen');
    el.startBest = $('startBest');
    el.startBestWave = $('startBestWave');
    el.overScore = $('overScore');
    el.overBest = $('overBest');
    el.overWave = $('overWave');
    el.newBest = $('newBest');
    el.btnLang = $('btnLang');
    el.btnSound = $('btnSound');
    el.btnLang2 = $('btnLang2');
    el.btnSound2 = $('btnSound2');
    el.crest = $('crestCanvas');
  }

  /* ---------------- i18n ---------------- */
  G.applyLang = function (lang) {
    G.lang = lang;
    var hub = (window.GI18N && GI18N.lang) || 'en';
    document.documentElement.lang = lang === 'ar' ? 'ar' : (hub === 'pt-br' ? 'pt-BR' : hub);
    // only the game's own panels switch direction: the hub's about text below stays left to right
    document.getElementById('app').dir = lang === 'ar' ? 'rtl' : 'ltr';
    // data-pg, not data-i18n: the hub's game-i18n.js fills data-i18n elements from its own dictionary
    var nodes = document.querySelectorAll('[data-pg]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-pg');
      nodes[i].textContent = G.t(k);
    }
    el.btnLang.textContent = lang === 'ar' ? G.hubLangCode() : 'ع';
    if (el.btnLang2) el.btnLang2.textContent = lang === 'ar' ? G.hubLangName() : 'العربية';
    G.save();
  };

  /* ---------------- HUD ---------------- */
  var lastHud = {};
  G.updateHearts = function () {
    var st = G.st;
    var kids = el.hearts.children;
    for (var i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('dead', i >= st.hp);
    }
  };

  G.updateHUD = function () {
    var st = G.st;
    if (!st) return;
    if (lastHud.score !== st.score) { el.score.textContent = st.score.toLocaleString('en-US'); lastHud.score = st.score; }
    if (lastHud.wave !== st.wave) { el.waveNum.textContent = st.wave; lastHud.wave = st.wave; }
    if (lastHud.combo !== st.combo) {
      el.comboNum.textContent = Math.max(1, G.mult());
      el.comboPill.classList.toggle('on', st.combo >= 3);
      lastHud.combo = st.combo;
    }
    var ch = Math.round(st.charge);
    if (lastHud.charge !== ch) {
      el.chargeBar.style.width = ch + '%';
      el.chargeWrap.classList.toggle('full', ch >= 99);
      lastHud.charge = ch;
    }
    if (lastHud.od !== (st.overdrive > 0)) {
      el.chargeWrap.classList.toggle('full', st.overdrive > 0 || ch >= 99);
      lastHud.od = st.overdrive > 0;
    }
    var bossOn = !!(st.boss && !st.boss.dead);
    if (lastHud.boss !== bossOn) {
      el.bossWrap.classList.toggle('on', bossOn);
      lastHud.boss = bossOn;
    }
    if (bossOn) {
      var pct = Math.max(0, st.boss.hp / st.boss.maxHp) * 100;
      if (lastHud.bossHp !== Math.round(pct)) { el.bossBar.style.width = pct + '%'; lastHud.bossHp = Math.round(pct); }
    }
    if (lastHud.best !== st.best) { el.bestNum.textContent = st.best; lastHud.best = st.best; }
  };

  G.banner = function (text) {
    el.banner.textContent = text;
    el.banner.classList.remove('show');
    void el.banner.offsetWidth;
    el.banner.classList.add('show');
  };

  /* ---------------- flow ---------------- */
  function hideScreens() {
    el.startScreen.classList.remove('show');
    el.pauseScreen.classList.remove('show');
    el.overScreen.classList.remove('show');
  }

  function startGame() {
    var save = G.loadSave();
    var st = G.newState();
    st.best = save.best;
    st.bestWave = save.bestWave;
    G.st = st;
    lastHud = {};
    el.hearts.innerHTML = '';
    for (var i = 0; i < st.maxHp; i++) {
      var d = document.createElement('div');
      d.className = 'heart';
      el.hearts.appendChild(d);
    }
    G.updateHearts();
    G.updateHUD();
    hideScreens();
    el.hud.classList.add('on');
    st.mode = 'play';
    el.hint.classList.add('on');
    G.startWave(1);
    SND.init();
    SND.ui();
    G.save();
  }

  function gameOver() {
    var st = G.st;
    if (st.mode !== 'play') return;
    st.mode = 'over';
    st.overT = 0;
    st.shake = 30;
    G.burst(G.C.x, G.C.y, '#ff3fa4', 40, { spd: 320, size: 3.4, life: 1.0 });
    G.burst(G.C.x, G.C.y, '#eafcff', 20, { spd: 200, size: 2.4, life: 0.9 });
    SND.over();
    if (navigator.vibrate) { try { navigator.vibrate([60, 80, 120]); } catch (e) {} }

    var isBest = st.score > st.best;
    if (isBest) st.best = st.score;
    if (st.wave > st.bestWave) st.bestWave = st.wave;
    G.save();

    // hub: best score, stars (waves 5 / 10 / 15 reached) and the prism-guard leaderboard; an ad break at the end screen
    var NP = window.NeonProgress;
    if (NP && NP.report) {
      try {
        NP.report({ score: st.score, win: st.wave > 5, stars: st.wave >= 15 ? 3 : st.wave >= 10 ? 2 : st.wave >= 5 ? 1 : 0, final: true });
      } catch (e) { /* the hub is optional */ }
    }

    setTimeout(function () {
      try { if (window.NeonAds && NeonAds.breakPoint) NeonAds.breakPoint(); } catch (e) { /* ads are optional */ }
      el.overScore.textContent = st.score.toLocaleString('en-US');
      el.overBest.textContent = st.best.toLocaleString('en-US');
      el.overWave.textContent = st.bestWave;
      el.newBest.classList.toggle('on', isBest);
      el.startBest.textContent = st.best.toLocaleString('en-US');
      el.startBestWave.textContent = st.bestWave;
      el.overScreen.classList.add('show');
    }, 900);
  }

  function pauseGame() {
    var st = G.st;
    if (!st || st.mode !== 'play') return;
    st.mode = 'paused';
    el.pauseScreen.classList.add('show');
    SND.ui();
  }

  function resumeGame() {
    var st = G.st;
    if (!st || st.mode !== 'paused') return;
    st.mode = 'play';
    el.pauseScreen.classList.remove('show');
    SND.init();
    SND.ui();
  }

  G.gameOver = gameOver;

  /* ---------------- input ---------------- */
  var dragging = false, lastX = 0, lastY = 0, moved = 0;
  var SENS = 0.018;

  function pointAngle(x, y) {
    return Math.atan2(y - G.C.y, x - G.C.x);
  }

  function onDown(ev) {
    SND.init();
    var st = G.st;
    if (!st || st.mode !== 'play') return;
    dragging = true;
    lastX = ev.clientX; lastY = ev.clientY; moved = 0;
    if (ev.pointerType === 'mouse') {
      st.shieldTarget = pointAngle(ev.clientX, ev.clientY);
    }
    if (el.hint.classList.contains('on')) el.hint.classList.remove('on');
    if (ev.cancelable) ev.preventDefault();
  }

  function onMove(ev) {
    var st = G.st;
    if (!st || st.mode !== 'play') return;
    if (ev.pointerType === 'mouse') {
      st.shieldTarget = pointAngle(ev.clientX, ev.clientY);
      return;
    }
    if (!dragging) return;
    var dx = ev.clientX - lastX;
    var dy = ev.clientY - lastY;
    lastX = ev.clientX; lastY = ev.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    st.shieldTarget += dx * SENS;
    if (ev.cancelable) ev.preventDefault();
  }

  function onUp() {
    dragging = false;
  }

  function onKey(ev) {
    var st = G.st;
    if (!st) return;
    if (ev.key === 'Escape' || ev.key === 'p' || ev.key === 'P') {
      if (st.mode === 'play') pauseGame(); else if (st.mode === 'paused') resumeGame();
      return;
    }
    if (st.mode !== 'play') {
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (st.mode === 'menu' || st.mode === 'over') { startGame(); ev.preventDefault(); }
        else if (st.mode === 'paused') { resumeGame(); ev.preventDefault(); }
      }
      return;
    }
    var step = 0.13;
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') { st.shieldTarget -= step; ev.preventDefault(); }
    if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') { st.shieldTarget += step; ev.preventDefault(); }
  }

  /* ---------------- boot ---------------- */
  function boot() {
    cache();
    var save = G.loadSave();
    SND.muted = save.muted;
    el.btnSound.classList.toggle('off', SND.muted);

    G.st = G.newState();
    G.st.best = save.best;
    G.st.bestWave = save.bestWave;
    el.startBest.textContent = save.best.toLocaleString('en-US');
    el.startBestWave.textContent = save.bestWave;
    el.bestNum.textContent = save.best;
    el.hearts.innerHTML = '';
    for (var i = 0; i < G.st.maxHp; i++) {
      var d = document.createElement('div');
      d.className = 'heart';
      el.hearts.appendChild(d);
    }
    G.updateHearts();

    G.applyLang(save.lang);
    G.resize();

    window.addEventListener('resize', function () { G.resize(); });
    window.addEventListener('orientationchange', function () { setTimeout(G.resize, 220); });

    el.canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);

    $('btnPlay').addEventListener('click', function () { startGame(); });
    $('btnAgain').addEventListener('click', function () { startGame(); });
    $('btnResume').addEventListener('click', function () { resumeGame(); });
    $('btnRestart').addEventListener('click', function () { startGame(); });
    $('btnPause').addEventListener('click', function () {
      var st = G.st;
      if (st.mode === 'play') pauseGame();
      else if (st.mode === 'paused') resumeGame();
    });
    if ($('btnLang2')) $('btnLang2').addEventListener('click', function () {
      G.applyLang(G.lang === 'ar' ? 'en' : 'ar');
      SND.init(); SND.ui();
    });
    if ($('btnSound2')) $('btnSound2').addEventListener('click', function () {
      SND.init();
      SND.setMuted(!SND.muted);
      $('btnSound2').classList.toggle('off', SND.muted);
      el.btnSound.classList.toggle('off', SND.muted);
      if (!SND.muted) SND.ui();
      G.save();
    });
    el.btnLang.addEventListener('click', function () {
      G.applyLang(G.lang === 'ar' ? 'en' : 'ar');
      SND.init(); SND.ui();
    });
    el.btnSound.addEventListener('click', function () {
      SND.init();
      SND.setMuted(!SND.muted);
      el.btnSound.classList.toggle('off', SND.muted);
      if ($('btnSound2')) $('btnSound2').classList.toggle('off', SND.muted);
      if (!SND.muted) SND.ui();
      G.save();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G.st.mode === 'play') pauseGame();
    });
    window.addEventListener('blur', function () {
      if (G.st.mode === 'play') pauseGame();
    });

    // Hub change: no service worker here. Its cache-first copies would also have frozen the hub's own scripts on this page.

    // hub leaderboard (only on the site, where /js/neon-progress.js loads)
    function openBoard() {
      var NP = window.NeonProgress;
      if (NP && NP.openBoard) NP.openBoard({ id: 'prism-guard', name: 'Prism Guard' }, 'day');
    }
    ['btnBoard1', 'btnBoard2'].forEach(function (id) {
      var b = $(id);
      if (!b) return;
      b.addEventListener('click', function () { SND.init(); SND.ui(); openBoard(); });
      if (!(window.NeonProgress && NeonProgress.openBoard)) b.style.display = 'none';
    });
    // the hub's translations arrive after boot: draw the texts again once they are here
    if (window.GI18N && GI18N.ready) GI18N.ready.then(function () { G.applyLang(G.lang); });

    var crestCtx = el.crest.getContext('2d');

    var last = 0;
    function frame(ts) {
      requestAnimationFrame(frame);
      if (!last) last = ts;
      var dt = (ts - last) / 1000;
      last = ts;
      if (dt > 0.25) dt = 0.016;
      var st = G.st;

      if (st.mode === 'play') {
        G.update(dt);
        G.updateHUD();
      } else if (st.mode === 'over') {
        st.t += dt;
        G.update(dt * 0.0);
        // let particles settle after death
        for (var p = st.parts.length - 1; p >= 0; p--) {
          var pt = st.parts[p];
          pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
          pt.vx *= 1 - Math.min(0.9, pt.drag * dt); pt.vy *= 1 - Math.min(0.9, pt.drag * dt);
          if (pt.life <= 0) st.parts.splice(p, 1);
        }
        if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 40);
      } else if (st.mode === 'menu') {
        st.t += dt;
      }

      if (el.startScreen.classList.contains('show')) {
        ART.drawCrest(el.crest, st.t);
      }

      if (el.hint.classList.contains('on') && (st.mode !== 'play' || st.hintT <= 0)) {
        el.hint.classList.remove('on');
      }

      G.render(G.ctx);
    }
    requestAnimationFrame(frame);

    /* dev hooks for automated testing only (?dev=1) */
    if (/[?&]dev=1/.test(location.search)) {
      window.__aegis = {
        G: G,
        state: function () { return G.st; },
        start: startGame,
        wave: function (n) {
          var st = G.st;
          if (st.mode !== 'play') startGame();
          st.enemies.length = 0; st.bullets.length = 0; st.spawnQ.length = 0;
          st.boss = null;
          st.wavePhase = 'spawning'; st.phaseT = 0;
          G.startWave(n);
        },
        spawn: function (type) { return G.spawnEnemy(type); },
        god: function (on) { G.st.invuln = on ? 1e9 : 0; },
        aim: function (deg) { G.st.shieldTarget = deg * Math.PI / 180; },
        pose: function () { pose(); },
        clearEnemies: function () { G.st.enemies.length = 0; G.st.bullets.length = 0; G.st.spawnQ.length = 0; },
        place: placeAt,
        shot: shotAt
      };
    }
  }

  function shotAt(deg, distMul) {
    var a = deg * Math.PI / 180;
    var d = G.cfg.orbitR * (distMul || 1.2);
    G.fire(G.C.x + Math.cos(a) * d, G.C.y + Math.sin(a) * d, a + Math.PI, G.cfg.baseSpeed * 0.3);
  }

  function placeAt(type, deg, distMul) {
    var e = G.spawnEnemy(type);
    var a = deg * Math.PI / 180;
    var d = G.cfg.orbitR * (distMul || 1.3);
    e.x = G.C.x + Math.cos(a) * d;
    e.y = G.C.y + Math.sin(a) * d;
    e.spawnT = 1;
    if (type === 'turret') { e.mode = 'orbit'; e.orbitA = a; }
    if (type === 'zipper') { e.mode = 'dash'; e.vx = 0; e.vy = 0; e.t = 1; }
    if (type === 'boss') { e.mode = 'orbit'; e.sway = 0; }
    return e;
  }

  function pose() {
    var st = G.st;
    st.mode = 'play';
    st.wave = 7; st.score = 18450; st.combo = 9; st.charge = 64; st.hp = 2;
    st.enemies.length = 0; st.bullets.length = 0; st.parts.length = 0; st.floats.length = 0; st.rings.length = 0;
    st.spawnQ.length = 0; st.wavePhase = 'spawning';
    G.st.shieldAngle = st.shieldTarget = -Math.PI / 2 + 0.35;
    placeAt('drifter', -55, 1.25);
    placeAt('turret', 205, 1.05);
    placeAt('splitter', 118, 1.22);
    placeAt('zipper', -145, 1.18);
    placeAt('bomber', 30, 1.22);
    for (var i = 0; i < 3; i++) shotAt(-40 + i * 14, 1.25);
    G.burst(G.C.x + 40, G.C.y - 90, '#5ef2ff', 14, { spd: 160, size: 2.4, life: 0.6 });
    G.updateHearts(); G.updateHUD();
    el.startScreen.classList.remove('show');
    st.hintT = 0;
    el.hint.classList.remove('on');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
