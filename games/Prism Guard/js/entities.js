/* Prism Guard — entities.js : spawning, particles, waves */
(function () {
  'use strict';
  var G = window.G;
  var TAU = Math.PI * 2;

  /* ---------- spawn position just outside the screen ---------- */
  G.spawnPos = function (pad) {
    pad = pad || 46;
    var a = Math.random() * TAU;
    var dx = Math.cos(a), dy = Math.sin(a);
    var hw = G.W / 2 + pad, hh = G.H / 2 + pad;
    var tx = Math.abs(dx) > 1e-4 ? hw / Math.abs(dx) : 1e9;
    var ty = Math.abs(dy) > 1e-4 ? hh / Math.abs(dy) : 1e9;
    var t = Math.min(tx, ty);
    return { x: G.C.x + dx * t, y: G.C.y + dy * t, a: a };
  };

  function shapeFor(n, lo, hi) {
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(G.rand(lo, hi));
    return arr;
  }

  /* ---------- enemies ---------- */
  G.makeEnemy = function (type, n) {
    var p = G.spawnPos(46);
    var r = G.radiusFor(type);
    var wave = n || 1;
    var speedMul = Math.min(1.9, 1 + (wave - 1) * 0.032);
    var e = {
      type: type, x: p.x, y: p.y, vx: 0, vy: 0,
      r: r, rot: Math.random() * TAU, rotSpd: G.rand(-0.6, 0.6),
      hp: 1, maxHp: 1, seed: Math.random() * 10,
      shape: shapeFor(9, 0.74, 1.14),
      mode: 'enter', t: 0, spawnT: 0, flash: 0, dead: false,
      speedMul: speedMul, wave: wave,
      orbitR: G.cfg.orbitR * G.rand(0.92, 1.1),
      orbitA: p.a, orbitDir: Math.random() < 0.5 ? -1 : 1,
      fireT: G.rand(1.0, 2.0), chargeT: 0, aimA: 0,
      contactDmg: 1, hpMul: 1
    };
    switch (type) {
      case 'drifter': e.hp = e.maxHp = 1; break;
      case 'splitter': e.hp = e.maxHp = 1; e.rotSpd = G.rand(-0.9, 0.9); break;
      case 'turret':
        e.hp = e.maxHp = 2;
        e.rotSpd = G.rand(0.5, 1.0) * (Math.random() < 0.5 ? -1 : 1);
        e.fireT = G.rand(1.2, 2.4);
        break;
      case 'zipper': e.hp = e.maxHp = 1; e.mode = 'wait'; e.t = -G.rand(0.2, 0.7); break;
      case 'bomber': e.hp = e.maxHp = 3; e.fireT = G.rand(1.6, 2.6); break;
      case 'boss':
        e.hp = e.maxHp = Math.round(14 + wave * 1.8);
        e.rotSpd = 0.35;
        e.fireT = 1.4;
        e.contactDmg = 1;
        break;
    }
    return e;
  };

  G.spawnEnemy = function (type) {
    var st = G.st;
    var e = G.makeEnemy(type, st.wave);
    st.enemies.push(e);
    if (type === 'boss') st.boss = e;
    // spawn flash
    G.burst(e.x, e.y, type === 'boss' ? '#ff3fa4' : '#8b5cff', type === 'boss' ? 22 : 7, { spd: 90, size: 2.4 });
    return e;
  };

  /* ---------- bullets ---------- */
  G.fire = function (x, y, angle, speed, opts) {
    opts = opts || {};
    var st = G.st;
    var b = {
      x: x, y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: opts.r || Math.max(3.2, G.S * 0.0092),
      friendly: !!opts.friendly,
      life: opts.life || 6,
      trail: [],
      dmg: opts.dmg || 1,
      color: opts.friendly ? '#5ef2ff' : '#ff3fa4'
    };
    st.bullets.push(b);
    return b;
  };

  /* ---------- particles ---------- */
  var MAXP = 280;
  G.addPart = function (p) {
    var st = G.st;
    if (st.parts.length >= MAXP) st.parts.shift();
    st.parts.push(p);
  };

  G.burst = function (x, y, color, count, opts) {
    opts = opts || {};
    var spd = opts.spd || 150;
    var size = opts.size || 2.6;
    for (var i = 0; i < count; i++) {
      var a = opts.angle !== undefined ? opts.angle + G.rand(-0.9, 0.9) : Math.random() * TAU;
      var s = spd * G.rand(0.35, 1.15);
      G.addPart({
        kind: opts.shard ? 'shard' : 'spark',
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        r: size * G.rand(0.6, 1.4),
        life: (opts.life || 0.6) * G.rand(0.7, 1.3),
        maxLife: opts.life || 0.6,
        color: color,
        rot: Math.random() * TAU,
        vr: G.rand(-9, 9),
        drag: opts.drag !== undefined ? opts.drag : 2.6,
        glow: opts.glow !== false
      });
    }
  };

  G.shatter = function (x, y, r, color, count) {
    var n = count || 10;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var s = G.rand(60, 230);
      G.addPart({
        kind: 'shard',
        x: x + Math.cos(a) * r * 0.4, y: y + Math.sin(a) * r * 0.4,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        r: G.rand(2, r * 0.42),
        life: G.rand(0.5, 1.1), maxLife: 1.1,
        color: color,
        rot: Math.random() * TAU, vr: G.rand(-10, 10),
        drag: 1.6, glow: true
      });
    }
    G.burst(x, y, '#ffffff', 6, { spd: 220, size: 2.2, life: 0.35 });
  };

  /* ---------- floating score text ---------- */
  G.addFloat = function (x, y, text, color, size) {
    var st = G.st;
    st.floats.push({ x: x, y: y, vy: -46, life: 1.05, maxLife: 1.05, text: text, color: color || '#eafcff', size: size || Math.max(12, G.S * 0.038) });
    if (st.floats.length > 26) st.floats.shift();
  };

  /* ---------- shock rings ---------- */
  G.addRing = function (x, y, maxR, dmg, color, speed) {
    var st = G.st;
    st.rings.push({
      x: x, y: y, r: G.cfg.coreR * 1.1, maxR: maxR,
      speed: speed || (G.S * 1.15), life: 1, dmg: dmg || 0,
      color: color || '#5ef2ff', hit: []
    });
  };

  /* ---------- wave composition ---------- */
  G.buildWave = function (n) {
    var q = [];
    if (n % 5 === 0) {
      q.push({ type: 'boss', at: 0.9 });
      var extra = 2 + Math.floor(n / 5);
      for (var i = 0; i < extra; i++) q.push({ type: i % 3 === 2 ? 'turret' : 'drifter', at: 2.4 + i * 1.15 });
      return q;
    }
    var count = Math.min(30, 3 + Math.round(n * 1.3));
    var pool = ['drifter', 'drifter'];
    if (n >= 3) pool.push('turret');
    if (n >= 4) pool.push('splitter');
    if (n >= 6) pool.push('zipper');
    if (n >= 7) pool.push('bomber');
    if (n >= 9) { pool.push('turret'); pool.push('zipper'); }
    if (n >= 12) { pool.push('bomber'); pool.push('splitter'); }

    var at = 0.55, made = 0;
    while (made < count) {
      var type = pool[Math.floor(Math.random() * pool.length)];
      q.push({ type: type, at: at });
      made++;
      if (Math.random() < 0.2 && made < count && (type === 'drifter' || type === 'splitter')) {
        q.push({ type: type, at: at + 0.2 });
        made++;
      }
      at += G.rand(0.40, 0.95) * (n > 10 ? 0.85 : 1) * (n <= 2 ? 1.25 : 1);
    }
    return q;
  };
})();
