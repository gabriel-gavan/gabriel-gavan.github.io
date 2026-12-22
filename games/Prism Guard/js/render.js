/* Prism Guard — render.js : every pixel of the game field */
(function () {
  'use strict';
  var G = window.G;
  var ART = window.ART;
  var P = ART.P;
  var TAU = Math.PI * 2;
  var vignette = null, vigKey = '';

  function font(size, weight) {
    return (weight || 800) + ' ' + Math.round(size) + 'px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", Arial, sans-serif';
  }

  function makeVignette(W, H) {
    var key = W + 'x' + H;
    if (key === vigKey && vignette) return vignette;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.78);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.65, 'rgba(2,3,10,0.28)');
    grd.addColorStop(1, 'rgba(1,2,7,0.82)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    vignette = c; vigKey = key;
    return c;
  }

  G.render = function (ctx) {
    var st = G.st;
    var W = G.W, H = G.H, t = st.t;
    var shake = st.shake;
    ctx.setTransform(G.DPR, 0, 0, G.DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    if (shake > 0.2) {
      var sx = (Math.random() - 0.5) * shake;
      var sy = (Math.random() - 0.5) * shake;
      ctx.translate(sx, sy);
    }

    ART.drawBackground(ctx, W, H, t);

    var c = G.C, cfg = G.cfg;

    /* ---- arena chart ---- */
    if (st.mode !== 'menu') ART.drawArena(ctx, c.x, c.y, G.S, t, cfg.shieldR, st.overdrive > 0);

    /* ---- danger tint when low ---- */
    if (st.hp <= 1 && st.mode === 'play') {
      var dg = ctx.createRadialGradient(c.x, c.y, cfg.shieldR * 1.2, c.x, c.y, Math.max(W, H) * 0.7);
      var pulse = 0.10 + 0.06 * Math.sin(t * 4.2);
      dg.addColorStop(0, 'rgba(255,63,164,0)');
      dg.addColorStop(1, 'rgba(255,20,90,' + pulse.toFixed(3) + ')');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, W, H);
    }

    /* ---- zipper telegraphs ---- */
    for (var i = 0; i < st.enemies.length; i++) {
      var e = st.enemies[i];
      if (e.type === 'zipper' && e.mode === 'wait' && e.t > 0.25) {
        var a = Math.atan2(c.y - e.y, c.x - e.x);
        var k = G.clamp((e.t - 0.25) / 0.6, 0, 1);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(c.x, c.y);
        ctx.setLineDash([9, 9]);
        ctx.lineDashOffset = -t * 40;
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(255,207,92,' + (0.16 + k * 0.5).toFixed(2) + ')';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
      }
    }

    /* ---- shock rings ---- */
    for (var r = 0; r < st.rings.length; r++) {
      var rg = st.rings[r];
      var f = 1 - rg.r / rg.maxR;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, TAU);
      ctx.lineWidth = Math.max(1.4, 9 * f);
      ctx.strokeStyle = ART.rgba(rg.color, 0.42 * f);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, TAU);
      ctx.lineWidth = Math.max(1, 2.4 * f);
      ctx.strokeStyle = ART.rgba(rg.color, 0.9 * f);
      ctx.stroke();
    }

    /* ---- particles behind ---- */
    drawParts(ctx, st, false);

    /* ---- enemies ---- */
    for (var j = 0; j < st.enemies.length; j++) {
      var en = st.enemies[j];
      if (en.dead) continue;
      var alpha = Math.min(1, en.spawnT);
      if (en.mode === 'wait' && en.type === 'zipper') {
        alpha *= 0.85 + 0.15 * Math.sin(t * 18);
      }
      ctx.globalAlpha = alpha;
      ART.drawEnemy(ctx, en, t);
      if (en.flash > 0) {
        ART.glow(ctx, en.x, en.y, en.r * 2.4, '#ffffff', en.flash * 4);
      }
      ctx.globalAlpha = 1;
      // small hp pips for tanky enemies
      if ((en.type === 'turret' || en.type === 'bomber') && en.maxHp > 1) {
        var wpx = en.r * 1.7, hpw = wpx * (en.hp / en.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(en.x - wpx / 2, en.y - en.r - 9, wpx, 3);
        ctx.fillStyle = en.type === 'bomber' ? '#ff8a3d' : '#ff3fa4';
        ctx.fillRect(en.x - wpx / 2, en.y - en.r - 9, hpw, 3);
      }
    }

    /* ---- bullets ---- */
    for (var b = 0; b < st.bullets.length; b++) {
      ART.drawBullet(ctx, st.bullets[b], t);
    }

    /* ---- core ---- */
    var inv = st.invuln > 0 ? (0.55 + 0.45 * Math.sin(t * 34)) : 1;
    ctx.globalAlpha = inv;
    ART.drawCrystal(ctx, c.x, c.y, cfg.coreR, t, st.hp / st.maxHp);
    ctx.globalAlpha = 1;

    /* ---- shield ---- */
    if (st.mode !== 'menu') {
      var col = st.overdrive > 0 ? P.gold : P.cyan;
      ART.drawShield(ctx, c.x, c.y, cfg.shieldR, st.shieldAngle, G.halfArc(), Math.max(7, G.S * 0.019), t, col, st.overdrive > 0);
      // block flash at the shield centre
      if (st.odFlash > 0) {
        ART.glow(ctx, c.x, c.y, G.S * 0.7, '#ffcf5c', st.odFlash * 0.5);
      }
    }

    /* ---- particles front ---- */
    drawParts(ctx, st, true);

    /* ---- floating text ---- */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'ltr';
    for (var fl = 0; fl < st.floats.length; fl++) {
      var f2 = st.floats[fl];
      var life = f2.life / f2.maxLife;
      ctx.globalAlpha = Math.min(1, life * 1.6);
      ctx.font = font(f2.size, 800);
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillText(f2.text, f2.x + 1, f2.y + 2);
      ctx.fillStyle = f2.color;
      ctx.fillText(f2.text, f2.x, f2.y);
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    /* ---- flash ---- */
    if (st.flash > 0) {
      ctx.fillStyle = 'rgba(255,63,164,' + (st.flash * 0.5).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  };

  function drawParts(ctx, st, front) {
    var parts = st.parts;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var isFront = p.kind === 'shard';
      if (isFront !== front) continue;
      var lf = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = lf;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.r, -p.r * 0.5);
        ctx.lineTo(p.r, 0);
        ctx.lineTo(-p.r * 0.6, p.r * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      } else {
        ART.glow(ctx, p.x, p.y, p.r * 4.5, p.color, 0.5 * lf);
        ctx.globalAlpha = lf;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, p.r * lf), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
})();
