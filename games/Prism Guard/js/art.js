/* Prism Guard — art.js : palette, light model, pre-rendered sprites, entity painting
   Light model: warm key light from the upper-left, cool fill from the lower-right. */
(function () {
  'use strict';
  var ART = window.ART = {};

  var P = ART.P = {
    bg0: '#06081a',
    bgDeep: '#03040c',
    ink: '#eaf6ff',
    // warm side
    gold: '#ffcf5c',
    amber: '#ffa63d',
    ember: '#ff6a2b',
    cream: '#fff4d8',
    // cool side
    cyan: '#63f0ff',
    ice: '#d9fbff',
    azure: '#2bb6ff',
    violet: '#7b5cff',
    magenta: '#ff4fa3',
    plum: '#2a1b4d',
    teal: '#0d5f74'
  };
  var LIGHT = ART.LIGHT = { x: -0.62, y: -0.78 };   // upper-left key
  var SHADOW = { x: 0.62, y: 0.78 };

  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  ART.rgba = hexA;

  /* ---------- cached gradients (local space) ---------- */
  var gcache = {};
  var gid = 0;
  function grad(ctx, key, make) {
    if (!ctx.__gid) ctx.__gid = 'c' + (++gid);
    var k = ctx.__gid + '|' + key;
    if (!gcache[k]) gcache[k] = make(ctx);
    return gcache[k];
  }

  /* ---------- glow sprites ---------- */
  var glowCache = {};
  ART.glowSprite = function (color) {
    if (glowCache[color]) return glowCache[color];
    var s = 128, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, hexA(color, 1));
    grd.addColorStop(0.10, hexA(color, 0.72));
    grd.addColorStop(0.26, hexA(color, 0.30));
    grd.addColorStop(0.52, hexA(color, 0.09));
    grd.addColorStop(1, hexA(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    glowCache[color] = c;
    return c;
  };

  ART.glow = function (ctx, x, y, r, color, alpha) {
    if (r <= 0 || alpha <= 0) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(ART.glowSprite(color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  /* ---------- background (baked full size: nebula + light pool + stars) ---------- */
  var bgCanvas = null;
  ART.bg = null;
  ART.stars = [];

  ART.buildBackground = function (W, H, cx, cy) {
    var c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(W));
    c.height = Math.max(2, Math.round(H));
    var g = c.getContext('2d');
    var w = c.width, h = c.height;
    cx = cx === undefined ? w / 2 : cx;
    cy = cy === undefined ? h / 2 : cy;

    var base = g.createLinearGradient(0, 0, w * 0.5, h);
    base.addColorStop(0, '#0c1128');
    base.addColorStop(0.42, '#080c1e');
    base.addColorStop(1, '#04050f');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    g.globalCompositeOperation = 'lighter';
    // warm key haze, upper-left
    var warm = g.createRadialGradient(w * 0.14, h * 0.06, 0, w * 0.14, h * 0.06, Math.max(w, h) * 0.9);
    warm.addColorStop(0, 'rgba(255,150,70,0.16)');
    warm.addColorStop(0.32, 'rgba(255,110,50,0.055)');
    warm.addColorStop(1, 'rgba(255,90,40,0)');
    g.fillStyle = warm;
    g.fillRect(0, 0, w, h);

    // cool fill, lower-right
    var cool = g.createRadialGradient(w * 0.88, h * 0.92, 0, w * 0.88, h * 0.92, Math.max(w, h) * 0.95);
    cool.addColorStop(0, 'rgba(43,182,255,0.13)');
    cool.addColorStop(0.42, 'rgba(70,90,255,0.05)');
    cool.addColorStop(1, 'rgba(60,90,255,0)');
    g.fillStyle = cool;
    g.fillRect(0, 0, w, h);

    // soft violet clouds
    var blobs = [
      [w * 0.68, h * 0.26, Math.max(w, h) * 0.42, '#6b32c8', 0.16],
      [w * 0.24, h * 0.78, Math.max(w, h) * 0.38, '#1f6f9c', 0.13],
      [w * 0.86, h * 0.64, Math.max(w, h) * 0.30, '#b03b70', 0.09]
    ];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      var grd = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      grd.addColorStop(0, hexA(b[3], b[4]));
      grd.addColorStop(0.5, hexA(b[3], b[4] * 0.3));
      grd.addColorStop(1, hexA(b[3], 0));
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }

    // light pool under the crystal
    var pool = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.62);
    pool.addColorStop(0, 'rgba(255,170,90,0.16)');
    pool.addColorStop(0.35, 'rgba(255,140,60,0.06)');
    pool.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, w, h);

    g.globalCompositeOperation = 'source-over';

    // baked stars
    var n = Math.max(70, Math.min(320, Math.round((W * H) / 5200)));
    for (var s2 = 0; s2 < n; s2++) {
      var layer = Math.random() < 0.6 ? 0 : (Math.random() < 0.72 ? 1 : 2);
      var rr = (layer === 0 ? 0.7 : layer === 1 ? 1.1 : 1.8) * (0.8 + Math.random() * 0.6);
      var a = (0.18 + Math.random() * 0.55) * (layer === 0 ? 0.7 : 1);
      g.globalAlpha = a;
      g.fillStyle = Math.random() < 0.24 ? '#ffd9a0' : (layer === 2 ? '#eaf9ff' : '#a9d8ff');
      g.fillRect(Math.random() * w, Math.random() * h, rr, rr);
    }
    g.globalAlpha = 1;

    // vignette baked in
    var vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.max(w, h) * 0.76);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.62, 'rgba(2,3,10,0.22)');
    vg.addColorStop(1, 'rgba(1,2,7,0.78)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);

    bgCanvas = c;
    ART.bg = c;

    // twinkling subset
    var stars = [];
    var tw = Math.max(18, Math.min(46, Math.round(n * 0.16)));
    for (var k = 0; k < tw; k++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.0 + Math.random() * 1.3,
        a: 0.25 + Math.random() * 0.5,
        ph: Math.random() * 6.283,
        sp: 0.6 + Math.random() * 1.6,
        warm: Math.random() < 0.3
      });
    }
    ART.stars = stars;
  };

  ART.drawBackground = function (ctx, W, H, t) {
    if (!bgCanvas) ART.buildBackground(W, H);
    ctx.drawImage(bgCanvas, 0, 0);
    var stars = ART.stars;
    if (!stars.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = s.warm ? '#ffd9a0' : '#dff4ff';
      var r = s.r * (0.8 + tw * 0.5);
      ctx.fillRect(s.x, s.y, r, r);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  /* ---------- arena: orbit track and star chart ---------- */
  ART.drawArena = function (ctx, cx, cy, S, t, shieldR, hot) {
    var rings = [
      [shieldR, hot ? 0.26 : 0.16, 24],
      [S * 0.46, 0.085, 40],
      [S * 0.64, 0.055, 56]
    ];
    for (var i = 0; i < rings.length; i++) {
      var R = rings[i][0], a = rings[i][1], ticks = rings[i][2];
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.lineWidth = i === 0 ? 1.2 : 0.9;
      ctx.strokeStyle = i === 0
        ? (hot ? 'rgba(255,207,92,' + a + ')' : 'rgba(120,235,255,' + a + ')')
        : 'rgba(130,180,255,' + a + ')';
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (i === 0 ? 0.045 : -0.022));
      var step = Math.PI * 2 / ticks;
      for (var k = 0; k < ticks; k++) {
        if (i > 0 && k % 2) continue;
        var ang = k * step;
        var long = k % 6 === 0;
        var r1 = R - (long ? 6 : 3);
        var r2 = R + (long ? 6 : 3);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.lineWidth = long ? 1.1 : 0.7;
        ctx.strokeStyle = i === 0
          ? (hot ? 'rgba(255,220,140,.22)' : 'rgba(150,240,255,.18)')
          : 'rgba(130,180,255,.09)';
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  /* ---------- shared lighting helpers ---------- */
  function litGrad(ctx, key, r, warmHex, midHex, darkHex) {
    return grad(ctx, key, function (c) {
      var g = c.createLinearGradient(-r * 0.9, -r * 0.95, r * 0.85, r * 0.9);
      g.addColorStop(0, warmHex);
      g.addColorStop(0.42, midHex);
      g.addColorStop(1, darkHex);
      return g;
    });
  }

  function rimLight(ctx, r, warmA, coolA) {
    // warm arc on the lit (upper-left) side
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.94, Math.PI * 1.02, Math.PI * 1.68);
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.strokeStyle = 'rgba(255,214,150,' + warmA + ')';
    ctx.stroke();
    // cool bounce on the shadow side
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.94, -Math.PI * 0.18, Math.PI * 0.42);
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.strokeStyle = 'rgba(120,235,255,' + coolA + ')';
    ctx.stroke();
  }

  function specular(ctx, r, a) {
    ART.glow(ctx, -r * 0.34, -r * 0.38, r * 0.75, '#fff6e0', a);
  }

  /* ---------- crystal core ---------- */
  var CORE_SEED = [1, 0.94, 1.05, 0.96, 1.03, 0.91];

  ART.drawCrystal = function (ctx, x, y, r, t, hpRatio, opts) {
    opts = opts || {};
    var rot = t * 0.30 + (opts.rot || 0);
    var pulse = 1 + 0.035 * Math.sin(t * 2.3) + 0.018 * Math.sin(t * 5.1);
    var R = r * pulse;
    var n = 6, i, a;

    // bloom (absolute)
    ART.glow(ctx, x, y, R * 3.6, P.amber, 0.18 + 0.05 * Math.sin(t * 2.3));
    ART.glow(ctx, x, y, R * 2.0, P.cyan, 0.20);
    ART.glow(ctx, x, y, R * 1.2, P.cream, 0.34);

    ctx.save();
    ctx.translate(x, y);

    // body
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      a = rot + i * Math.PI * 2 / n;
      var rr = R * CORE_SEED[i];
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    var g = grad(ctx, 'core' + Math.round(r), function (c) {
      var gg = c.createLinearGradient(-R * 0.95, -R * 0.95, R * 0.9, R * 0.95);
      gg.addColorStop(0, '#fffdf4');
      gg.addColorStop(0.20, '#ffeda8');
      gg.addColorStop(0.48, '#ffb454');
      gg.addColorStop(0.76, '#e0651f');
      gg.addColorStop(1, '#6b1f3e');
      return gg;
    });
    ctx.fillStyle = g;
    ctx.fill();

    // facets
    var lightAng = Math.atan2(-0.78, -0.62);
    for (i = 0; i < n; i++) {
      var a1 = rot + i * Math.PI * 2 / n;
      var a2 = rot + (i + 1) * Math.PI * 2 / n;
      var mid = (a1 + a2) / 2;
      var lit = Math.cos(mid - lightAng) > 0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a1) * R * CORE_SEED[i], Math.sin(a1) * R * CORE_SEED[i]);
      ctx.lineTo(Math.cos(a2) * R * CORE_SEED[(i + 1) % n], Math.sin(a2) * R * CORE_SEED[(i + 1) % n]);
      ctx.closePath();
      ctx.fillStyle = lit ? 'rgba(255,255,238,.24)' : 'rgba(70,14,60,.28)';
      ctx.fill();
    }

    // inner facet ring gives the gem depth
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      a = rot + 0.22 + i * Math.PI * 2 / n;
      var ir = R * 0.56;
      var ix = Math.cos(a) * ir, iy = Math.sin(a) * ir;
      if (i === 0) ctx.moveTo(ix, iy); else ctx.lineTo(ix, iy);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.fill();
    ctx.lineWidth = Math.max(0.9, r * 0.03);
    ctx.strokeStyle = 'rgba(255,250,225,.35)';
    ctx.stroke();

    // shadow wedge on the dark side
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (i = 0; i < n; i++) {
      a = rot + i * Math.PI * 2 / n;
      if (Math.cos(a - lightAng) < -0.1) {
        ctx.lineTo(Math.cos(a) * R * CORE_SEED[i], Math.sin(a) * R * CORE_SEED[i]);
      }
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(40,4,44,.18)';
    ctx.fill();

    // inner star
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (i = 0; i < 12; i++) {
      a = -rot * 1.5 + i * Math.PI / 6;
      var sr = (i % 2 ? R * 0.19 : R * 0.58) * pulse;
      var sx = Math.cos(a) * sr, sy = Math.sin(a) * sr;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,252,232,.6)';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // rim
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      a = rot + i * Math.PI * 2 / n;
      var rx = Math.cos(a) * R * CORE_SEED[i], ry = Math.sin(a) * R * CORE_SEED[i];
      if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.strokeStyle = 'rgba(255,248,220,.9)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, R * 0.99, -Math.PI * 0.9, -Math.PI * 0.2);
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    ctx.strokeStyle = 'rgba(110,240,255,.8)';
    ctx.stroke();

    // specular
    ART.glow(ctx, -R * 0.28, -R * 0.32, R * 0.75, '#fffaf0', 0.6);

    // cracks
    if (hpRatio < 0.999) {
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.strokeStyle = 'rgba(40,6,26,.8)';
      var cracks = hpRatio < 0.34 ? 3 : hpRatio < 0.67 ? 2 : 1;
      for (var c2 = 0; c2 < cracks; c2++) {
        var ca = rot * 0.5 + c2 * 2.1 + 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ca) * R * 0.9, Math.sin(ca) * R * 0.9);
        ctx.lineTo(Math.cos(ca + 0.35) * R * 0.45, Math.sin(ca + 0.35) * R * 0.45);
        ctx.lineTo(Math.cos(ca - 0.2) * R * 0.15, Math.sin(ca - 0.2) * R * 0.15);
        ctx.stroke();
      }
    }

    // motes
    if (!opts.noMotes) {
      for (var m = 0; m < 3; m++) {
        var ma = -t * (0.7 + m * 0.22) + m * 2.1;
        var mr = R * (1.72 + m * 0.13);
        var mx = Math.cos(ma) * mr, my = Math.sin(ma) * mr * 0.92;
        ART.glow(ctx, mx, my, R * 0.62, m === 1 ? P.cyan : P.amber, 0.6);
        ctx.fillStyle = '#fffdf6';
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(1, r * 0.055), 0, 6.283);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  /* ---------- shield ---------- */
  ART.drawShield = function (ctx, x, y, R, angle, halfArc, thick, t, color, charged) {
    var a0 = angle - halfArc, a1 = angle + halfArc;

    ctx.beginPath();
    ctx.arc(x, y, R, a0, a1);
    ctx.lineWidth = thick * 3.4;
    ctx.strokeStyle = hexA(color, 0.09);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, R, a0, a1);
    ctx.lineWidth = thick * 1.6;
    ctx.strokeStyle = hexA(color, 0.26);
    ctx.stroke();

    // body: icy white core with a warm leading edge
    ctx.beginPath();
    ctx.arc(x, y, R, a0, a1);
    ctx.lineWidth = thick;
    ctx.strokeStyle = hexA(color, 0.80);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, R - thick * 0.30, a0, a1);
    ctx.lineWidth = Math.max(1, thick * 0.20);
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, R + thick * 0.34, a0, a1);
    ctx.lineWidth = Math.max(1.1, thick * 0.22);
    ctx.strokeStyle = charged ? 'rgba(255,236,180,.95)' : 'rgba(210,250,255,.9)';
    ctx.stroke();

    // warm inner edge (light from the crystal)
    ctx.beginPath();
    ctx.arc(x, y, R - thick * 0.62, a0, a1);
    ctx.lineWidth = Math.max(1, thick * 0.16);
    ctx.strokeStyle = 'rgba(255,196,120,.55)';
    ctx.stroke();

    // hex shimmer
    var cells = Math.max(5, Math.round(halfArc * 9));
    for (var i = 0; i <= cells; i++) {
      var f = i / cells;
      var a = a0 + (a1 - a0) * f;
      var hx = x + Math.cos(a) * R, hy = y + Math.sin(a) * R;
      var s = thick * 0.30 * (0.65 + 0.35 * Math.sin(t * 6 + i * 1.3));
      var alpha = 0.16 + 0.20 * Math.abs(Math.sin(t * 3.2 + i * 0.9));
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(a + Math.PI / 2 + t * 0.6);
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var ka = k * Math.PI / 3;
        var kx = Math.cos(ka) * s, ky = Math.sin(ka) * s;
        if (k === 0) ctx.moveTo(kx, ky); else ctx.lineTo(kx, ky);
      }
      ctx.closePath();
      ctx.strokeStyle = charged ? 'rgba(255,240,190,' + alpha + ')' : 'rgba(235,255,255,' + alpha + ')';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    for (var e = 0; e < 2; e++) {
      var ea = e ? a1 : a0;
      var ex = x + Math.cos(ea) * R, ey = y + Math.sin(ea) * R;
      ART.glow(ctx, ex, ey, thick * 2.6, color, 0.6);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, Math.max(1.4, thick * 0.19), 0, 6.283);
      ctx.fill();
    }
    ART.glow(ctx, x + Math.cos(angle) * R, y + Math.sin(angle) * R, thick * 2.2, charged ? P.gold : color, 0.38);
  };

  /* ---------- enemies ---------- */
  ART.drawEnemy = function (ctx, e, t) {
    var r = e.r;
    // contact shadow, grounding the sprite
    ART.glow(ctx, e.x + r * 0.35, e.y + r * 0.45, r * 1.7, '#000000', 0.30);
    ctx.save();
    ctx.translate(e.x, e.y);
    switch (e.type) {
      case 'splitter': drawSplitter(ctx, e, r, t); break;
      case 'turret': drawTurret(ctx, e, r, t); break;
      case 'zipper': drawZipper(ctx, e, r, t); break;
      case 'bomber': drawBomber(ctx, e, r, t); break;
      case 'boss': drawBoss(ctx, e, r, t); break;
      default: drawDrifter(ctx, e, r, t);
    }
    ctx.restore();
  };

  function shapePath(ctx, r, shape, rot) {
    var n = shape.length;
    ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var a = rot + i * Math.PI * 2 / n;
      var rr = r * shape[i];
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawDrifter(ctx, e, r, t) {
    var rot = e.rot;
    ART.glow(ctx, 0, 0, r * 2.3, P.magenta, 0.16);
    shapePath(ctx, r, e.shape, rot);
    var key = 'drift' + Math.round(r);
    ctx.fillStyle = litGrad(ctx, key, r, '#8f5f6e', '#3d2547', '#120a1e');
    ctx.fill();

    // facets
    ctx.lineWidth = Math.max(0.8, r * 0.06);
    for (var i = 0; i < e.shape.length; i += 2) {
      var a = rot + i * Math.PI * 2 / e.shape.length;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * e.shape[i], Math.sin(a) * r * e.shape[i]);
      ctx.strokeStyle = 'rgba(255,150,190,.18)';
      ctx.stroke();
    }
    // molten vein
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.12);
    ctx.lineTo(-r * 0.05, r * 0.14);
    ctx.lineTo(r * 0.40, -r * 0.18);
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.strokeStyle = 'rgba(255,110,60,.9)';
    ctx.stroke();
    ART.glow(ctx, r * 0.15, 0, r * 0.9, P.ember, 0.45 + 0.10 * Math.sin(t * 5 + e.seed));

    shapePath(ctx, r, e.shape, rot);
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.strokeStyle = 'rgba(255,120,170,.45)';
    ctx.stroke();
    rimLight(ctx, r, 0.55, 0.35);
    specular(ctx, r, 0.20);
  }

  function drawSplitter(ctx, e, r, t) {
    ART.glow(ctx, 0, 0, r * 2.5, P.violet, 0.20);
    var petals = 6;
    for (var i = 0; i < petals; i++) {
      var a = e.rot + i * Math.PI * 2 / petals;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.18);
      ctx.quadraticCurveTo(r * 0.55, -r * 0.85, r * 1.0, 0);
      ctx.quadraticCurveTo(r * 0.55, r * 0.85, 0, r * 0.18);
      ctx.closePath();
      var g = grad(ctx, 'spl' + Math.round(r) + '_' + (i % 2), function (c) {
        var gg = c.createLinearGradient(-r * 0.2, -r * 0.6, r, r * 0.4);
        gg.addColorStop(0, '#b98cff');
        gg.addColorStop(0.45, '#5b3aa8');
        gg.addColorStop(1, '#1b1036');
        return gg;
      });
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,160,255,.45)';
      ctx.lineWidth = Math.max(0.8, r * 0.045);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, 6.283);
    var cg = grad(ctx, 'splc' + Math.round(r), function (c) {
      var gg = c.createRadialGradient(-r * 0.12, -r * 0.14, 0, 0, 0, r * 0.4);
      gg.addColorStop(0, '#fff8e8');
      gg.addColorStop(0.5, '#e6c9ff');
      gg.addColorStop(1, '#8b5cff');
      return gg;
    });
    ctx.fillStyle = cg;
    ctx.fill();
    ART.glow(ctx, 0, 0, r * 0.8, '#d9c2ff', 0.5);
    rimLight(ctx, r * 0.98, 0.45, 0.30);
  }

  function drawTurret(ctx, e, r, t) {
    ART.glow(ctx, 0, 0, r * 2.6, P.magenta, 0.18);
    var rot = e.rot;
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      var px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.lineWidth = Math.max(1.6, r * 0.15);
    ctx.strokeStyle = 'rgba(255,90,150,.8)';
    ctx.stroke();
    ctx.beginPath();
    for (var j = 0; j < 6; j++) {
      var a2 = j * Math.PI / 3;
      var px2 = Math.cos(a2) * r * 0.98, py2 = Math.sin(a2) * r * 0.98;
      if (j === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.closePath();
    ctx.fillStyle = grad(ctx, 'tur' + Math.round(r), function (c) {
      var gg = c.createLinearGradient(-r, -r, r, r);
      gg.addColorStop(0, '#6a3a52');
      gg.addColorStop(0.5, '#2a1428');
      gg.addColorStop(1, '#0d0512');
      return gg;
    });
    ctx.fill();
    // pods
    for (var p = 0; p < 3; p++) {
      var pa = p * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(pa) * r * 0.84, Math.sin(pa) * r * 0.84, r * 0.15, 0, 6.283);
      ctx.fillStyle = '#ffd0a8';
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(-rot * 1.6);
    ctx.beginPath();
    for (var k = 0; k < 3; k++) {
      var ka = k * Math.PI * 2 / 3;
      var kx = Math.cos(ka) * r * 0.55, ky = Math.sin(ka) * r * 0.55;
      if (k === 0) ctx.moveTo(kx, ky); else ctx.lineTo(kx, ky);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(28,8,26,.92)';
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.055);
    ctx.strokeStyle = 'rgba(255,150,190,.5)';
    ctx.stroke();
    ctx.restore();

    var blink = 0.7 + 0.3 * Math.sin(t * 3 + e.seed);
    ART.glow(ctx, 0, 0, r * 1.1, P.ember, 0.55 * blink);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, 6.283);
    ctx.fillStyle = '#fff6ea';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.10, 0, 6.283);
    ctx.fillStyle = '#7a0f2c';
    ctx.fill();
    rimLight(ctx, r, 0.50, 0.40);
  }

  function drawZipper(ctx, e, r, t) {
    var dir = Math.atan2(e.vy, e.vx);
    ctx.save();
    ctx.rotate(dir);
    ART.glow(ctx, 0, 0, r * 2.2, P.amber, 0.25);
    ctx.beginPath();
    ctx.moveTo(r * 1.3, 0);
    ctx.lineTo(-r * 0.55, -r * 0.7);
    ctx.lineTo(-r * 0.16, 0);
    ctx.lineTo(-r * 0.55, r * 0.7);
    ctx.closePath();
    ctx.fillStyle = grad(ctx, 'zip' + Math.round(r), function (c) {
      var gg = c.createLinearGradient(r * 1.2, 0, -r * 0.6, 0);
      gg.addColorStop(0, '#fffdf2');
      gg.addColorStop(0.35, '#ffd479');
      gg.addColorStop(0.75, '#e07a1f');
      gg.addColorStop(1, '#5c2308');
      return gg;
    });
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, r * 0.05);
    ctx.strokeStyle = 'rgba(255,240,200,.7)';
    ctx.stroke();
    ctx.restore();
  }

  function drawBomber(ctx, e, r, t) {
    ART.glow(ctx, 0, 0, r * 2.6, P.ember, 0.22);
    var spikes = 8;
    ctx.save();
    ctx.rotate(e.rot);
    for (var i = 0; i < spikes; i++) {
      var a = i * Math.PI * 2 / spikes;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.17) * r * 0.82, Math.sin(a - 0.17) * r * 0.82);
      ctx.lineTo(Math.cos(a) * r * 1.34, Math.sin(a) * r * 1.34);
      ctx.lineTo(Math.cos(a + 0.17) * r * 0.82, Math.sin(a + 0.17) * r * 0.82);
      ctx.closePath();
      ctx.fillStyle = grad(ctx, 'bmbspike' + Math.round(r), function (c) {
        var gg = c.createLinearGradient(-r, -r, r, r);
        gg.addColorStop(0, '#ffb06a');
        gg.addColorStop(0.5, '#b4520f');
        gg.addColorStop(1, '#3d1204');
        return gg;
      });
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, 6.283);
    ctx.fillStyle = grad(ctx, 'bmb' + Math.round(r), function (c) {
      var gg = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 0.95);
      gg.addColorStop(0, '#fff1cf');
      gg.addColorStop(0.30, '#ffb05a');
      gg.addColorStop(0.65, '#c0510d');
      gg.addColorStop(1, '#2c0b02');
      return gg;
    });
    ctx.fill();
    var p = 0.55 + 0.45 * Math.sin(t * 7 + e.seed);
    ART.glow(ctx, 0, 0, r * 1.15, P.gold, 0.45 * p);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.30 * (0.85 + 0.15 * p), 0, 6.283);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    rimLight(ctx, r * 0.92, 0.45, 0.35);
  }

  function drawBoss(ctx, e, r, t) {
    var hp = e.hp / e.maxHp;
    ART.glow(ctx, 0, 0, r * 2.1, P.violet, 0.20);
    ART.glow(ctx, 0, 0, r * 1.0, P.magenta, 0.22);

    for (var arm = 0; arm < 3; arm++) {
      ctx.save();
      ctx.rotate(e.rot * 0.6 + arm * Math.PI * 2 / 3);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.28);
      ctx.quadraticCurveTo(r * 0.9, -r * 1.15, r * 1.02, -r * 0.1);
      ctx.quadraticCurveTo(r * 0.7, r * 0.25, 0, r * 0.28);
      ctx.closePath();
      var ag = grad(ctx, 'bossarm' + Math.round(r), function (c) {
        var gg = c.createLinearGradient(0, -r, r, 0);
        gg.addColorStop(0, 'rgba(190,150,255,.9)');
        gg.addColorStop(0.45, 'rgba(90,50,170,.9)');
        gg.addColorStop(1, 'rgba(18,10,38,.95)');
        return gg;
      });
      ctx.fillStyle = ag;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,170,.55)';
      ctx.lineWidth = Math.max(1, r * 0.025);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(-e.rot * 0.9);
    ctx.beginPath();
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      var rr = r * (i % 2 ? 0.64 : 0.76);
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = grad(ctx, 'bossring' + Math.round(r), function (c) {
      var gg = c.createLinearGradient(-r, -r, r, r);
      gg.addColorStop(0, '#4a2a6e');
      gg.addColorStop(0.5, '#180d2c');
      gg.addColorStop(1, '#08030f');
      return gg;
    });
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, r * 0.045);
    ctx.strokeStyle = 'rgba(210,170,255,.7)';
    ctx.stroke();
    ctx.restore();

    var pulse = 0.82 + 0.18 * Math.sin(t * 3.4);
    var g = grad(ctx, 'bosseye' + Math.round(r), function (c) {
      var gg = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.6);
      gg.addColorStop(0, '#ffffff');
      gg.addColorStop(0.30, '#ffd0a0');
      gg.addColorStop(0.55, '#ff4fa3');
      gg.addColorStop(1, 'rgba(50,4,30,.9)');
      return gg;
    });
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52 * pulse, 0, 6.283);
    ctx.fillStyle = g;
    ctx.fill();
    ART.glow(ctx, 0, 0, r * 1.5, P.magenta, 0.42 * pulse);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.19, 0, 6.283);
    ctx.fillStyle = '#12020c';
    ctx.fill();

    if (hp < 0.66) {
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.lineWidth = Math.max(1, r * 0.028);
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.2);
      ctx.lineTo(-r * 0.2, r * 0.1);
      ctx.lineTo(-r * 0.35, r * 0.5);
      ctx.stroke();
    }
    rimLight(ctx, r * 0.78, 0.40, 0.30);
  }

  /* ---------- bullet ---------- */
  ART.drawBullet = function (ctx, b, t) {
    var col = b.friendly ? P.ice : P.magenta;
    var hot = b.friendly ? '#ffffff' : '#fff0f6';
    var trail = b.trail || [];
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < trail.length; i++) {
      var f = i / trail.length;
      ctx.globalAlpha = 0.05 + f * 0.20;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, b.r * (0.4 + f * 0.85), 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ART.glow(ctx, b.x, b.y, b.r * 6.0, b.friendly ? P.cyan : P.ember, b.friendly ? 0.50 : 0.40);
    ART.glow(ctx, b.x, b.y, b.r * 2.6, col, 0.65);
    ctx.fillStyle = hot;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = ART.rgba(b.friendly ? P.cyan : P.magenta, 0.85);
    ctx.lineWidth = Math.max(1, b.r * 0.5);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 1.5, 0, 6.283);
    ctx.stroke();
  };

  /* ---------- crest ---------- */
  ART.drawCrest = function (canvas, t) {
    var g = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    g.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h / 2, R = w * 0.20;
    ART.drawShield(g, cx, cy, R * 1.95, -Math.PI / 2 + Math.sin(t * 0.7) * 0.5, 0.60, R * 0.24, t, P.cyan, false);
    ART.drawCrystal(g, cx, cy, R, t, 1, { noMotes: false });
  };
})();
