/* Prism Guard — update.js : simulation, collisions, scoring */
(function () {
  'use strict';
  var G = window.G;
  var TAU = Math.PI * 2;

  G.halfArc = function () {
    var st = G.st;
    return 0.48 * (st.overdrive > 0 ? 1.85 : 1);
  };
  G.mult = function () {
    return 1 + Math.min(9, Math.floor(G.st.combo / 3));
  };

  function buzz(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }

  /* ---------------- scoring / charge ---------------- */
  G.addScore = function (base, x, y, color) {
    var st = G.st;
    var pts = Math.round(base * G.mult());
    st.score += pts;
    if (x !== undefined) G.addFloat(x, y, '+' + pts, color || '#eafcff');
    return pts;
  };

  G.addCharge = function (v) {
    var st = G.st;
    if (st.overdrive > 0) return;
    st.charge = G.clamp(st.charge + v, 0, 100);
    if (st.charge >= 100) {
      st.charge = 0;
      st.overdrive = 6.0;
      st.odFlash = 0.7;
      st.shake = Math.max(st.shake, 9);
      G.addRing(G.C.x, G.C.y, G.S * 0.85, 3, '#ffcf5c', G.S * 1.5);
      G.addFloat(G.C.x, G.C.y - G.S * 0.16, G.t('overdrive'), '#ffcf5c', Math.max(18, G.S * 0.07));
      SND.overdrive();
      buzz([15, 40, 15, 40, 25]);
    }
  };

  G.bumpCombo = function () {
    var st = G.st;
    st.combo++;
    st.comboT = 0;
    if (st.combo > st.bestCombo) st.bestCombo = st.combo;
    if (st.combo % 5 === 0) SND.charge();
  };

  /* ---------------- damage to the core ---------------- */
  G.hurtCore = function (dmg, x, y) {
    var st = G.st;
    if (st.invuln > 0 || st.mode !== 'play') return;
    st.hp -= dmg;
    st.invuln = 1.5;
    st.shake = Math.max(st.shake, 22);
    st.flash = 0.55;
    st.slowmo = 0.42;
    st.hitstop = 0.05;
    st.combo = 0;
    st.comboT = 0;
    st.charge = Math.max(0, st.charge - 20);
    G.burst(x || G.C.x, y || G.C.y, '#ff3fa4', 26, { spd: 260, size: 3.2, life: 0.8 });
    G.burst(G.C.x, G.C.y, '#ff8ac4', 18, { spd: 180, size: 2.6, life: 0.9 });
    SND.hit();
    buzz([45, 60, 45]);
    G.updateHearts();
    if (st.hp <= 0) { st.hp = 0; G.gameOver(); }
  };

  /* ---------------- enemy damage / death ---------------- */
  G.damageEnemy = function (e, dmg, opts) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.16;
    if (e.hp > 0) {
      G.burst(e.x, e.y, '#ffffff', 5, { spd: 140, size: 2, life: 0.3 });
      SND.block(0);
      return;
    }
    G.killEnemy(e, opts);
  };

  G.killEnemy = function (e, opts) {
    if (e.dead) return;
    var st = G.st;
    e.dead = true;
    st.kills++;
    var isBoss = e.type === 'boss';
    var col = e.type === 'zipper' ? '#ffcf5c' : e.type === 'bomber' ? '#ff8a3d' : e.type === 'splitter' ? '#c9a6ff' : '#ff3fa4';
    G.shatter(e.x, e.y, e.r, col, isBoss ? 40 : Math.round(10 + e.r * 0.5));
    G.addScore(isBoss ? 400 : 45, e.x, e.y - e.r, isBoss ? '#ffcf5c' : '#eafcff');
    G.addCharge(isBoss ? 40 : 5);
    st.shake = Math.max(st.shake, isBoss ? 26 : 5);
    if (isBoss) {
      SND.kill();
      G.addRing(e.x, e.y, G.S * 0.9, 4, '#ff3fa4', G.S * 1.2);
      buzz([30, 50, 30, 50, 60]);
      st.boss = null;
      // clear the screen of minions
      for (var i = 0; i < st.enemies.length; i++) {
        var o = st.enemies[i];
        if (!o.dead && o !== e) { o.hp = 0; G.killEnemy(o, { silent: true }); }
      }
    } else {
      SND.shatter();
      if (e.type === 'bomber') G.addRing(e.x, e.y, e.r * 3.2, 1, '#ff8a3d', G.S * 0.9);
    }
  };

  /* ---------------- shield crossing test ---------------- */
  function crosses(px, py, nx, ny) {
    var c = G.C, R = G.cfg.shieldR;
    var p1 = Math.hypot(px - c.x, py - c.y);
    var p2 = Math.hypot(nx - c.x, ny - c.y);
    if (p1 === p2) return null;
    if ((p1 - R) * (p2 - R) > 0) return null;
    var t = (p1 - R) / (p1 - p2);
    if (t < -0.001 || t > 1.001) return null;
    t = G.clamp(t, 0, 1);
    var ix = px + (nx - px) * t, iy = py + (ny - py) * t;
    var a = Math.atan2(iy - c.y, ix - c.x);
    if (Math.abs(G.angDiff(a, G.st.shieldAngle)) > G.halfArc()) return null;
    return { a: a, x: ix, y: iy, t: t };
  }

  function perfectHit(a) {
    return Math.abs(G.angDiff(a, G.st.shieldAngle)) < G.halfArc() * 0.34;
  }

  /* ---------------- bullet reflection ---------------- */
  function reflect(b, hit) {
    var st = G.st;
    var c = G.C;
    var nx = (hit.x - c.x) / Math.max(1e-4, Math.hypot(hit.x - c.x, hit.y - c.y));
    var ny = (hit.y - c.y) / Math.max(1e-4, Math.hypot(hit.x - c.x, hit.y - c.y));
    var dot = b.vx * nx + b.vy * ny;
    var vx = b.vx - 2 * dot * nx;
    var vy = b.vy - 2 * dot * ny;

    // gentle aim assist toward the nearest enemy in front of the ricochet
    var best = null, bestScore = 1e9;
    for (var i = 0; i < st.enemies.length; i++) {
      var e = st.enemies[i];
      if (e.dead) continue;
      var dx = e.x - hit.x, dy = e.y - hit.y;
      var d = Math.hypot(dx, dy);
      if (d < 1 || d > G.S * 1.2) continue;
      var ang = Math.atan2(dy, dx);
      var off = Math.abs(G.angDiff(ang, Math.atan2(vy, vx)));
      if (off > 0.42) continue;
      var sc = off * 2 + d / G.S;
      if (sc < bestScore) { bestScore = sc; best = ang; }
    }
    if (best !== null) {
      var cur = Math.atan2(vy, vx);
      var nd = G.angDiff(best, cur);
      var turn = G.clamp(nd, -0.18, 0.18);
      var sp = Math.hypot(vx, vy);
      var na = cur + turn;
      vx = Math.cos(na) * sp;
      vy = Math.sin(na) * sp;
    }
    var boost = 1.25;
    b.vx = vx * boost;
    b.vy = vy * boost;
    b.friendly = true;
    b.life = 3.4;
    b.trail.length = 0;

    var perf = perfectHit(hit.a);
    st.blocks++;
    G.bumpCombo();
    if (perf) {
      st.perfects++;
      G.addScore(25, hit.x, hit.y - 8, '#ffcf5c');
      G.addCharge(9);
      SND.perfect();
      G.addRing(hit.x, hit.y, G.S * 0.34, 1, '#ffcf5c', G.S * 1.6);
      G.burst(hit.x, hit.y, '#ffcf5c', 10, { spd: 200, size: 2.4, life: 0.5 });
    } else {
      G.addScore(10, hit.x, hit.y - 8, '#5ef2ff');
      G.addCharge(5.5);
      SND.block(st.combo);
    }
    G.burst(hit.x, hit.y, '#5ef2ff', 8, { spd: 170, size: 2.2, life: 0.42 });
    st.shake = Math.max(st.shake, perf ? 5 : 2.5);
    if (st.overdrive > 0) {
      G.addRing(hit.x, hit.y, G.S * 0.42, 2, '#ffcf5c', G.S * 1.5);
    }
    buzz(perf ? 18 : 8);
  }

  /* ---------------- enemies ---------------- */
  function updateEnemies(dt) {
    var st = G.st, c = G.C, cfg = G.cfg, base = cfg.baseSpeed;
    for (var i = st.enemies.length - 1; i >= 0; i--) {
      var e = st.enemies[i];
      if (e.dead) { st.enemies.splice(i, 1); continue; }
      e.t += dt;
      e.spawnT = Math.min(1, e.spawnT + dt * 3);
      if (e.flash > 0) e.flash -= dt;
      e.rot += e.rotSpd * dt;
      var px = e.x, py = e.y;
      var toC = Math.atan2(c.y - e.y, c.x - e.x);

      if (e.type === 'turret') {
        if (e.mode === 'enter') {
          var tx = c.x + Math.cos(e.orbitA) * e.orbitR;
          var ty = c.y + Math.sin(e.orbitA) * e.orbitR;
          var dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
          var sp = base * 0.46 * e.speedMul;
          if (d < 8) { e.mode = 'orbit'; }
          else { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; }
        } else {
          e.orbitA += e.orbitDir * 0.32 * dt;
          var ox = c.x + Math.cos(e.orbitA) * e.orbitR;
          var oy = c.y + Math.sin(e.orbitA) * e.orbitR;
          e.x = G.lerp(e.x, ox, G.smooth(dt, 8));
          e.y = G.lerp(e.y, oy, G.smooth(dt, 8));
          e.fireT -= dt;
          if (e.fireT <= 0) {
            e.fireT = Math.max(1.35, 2.5 - st.wave * 0.05) * G.rand(0.85, 1.15);
            G.fire(e.x, e.y, toC + G.rand(-0.06, 0.06), base * 0.30 * Math.min(1.35, e.speedMul));
            G.burst(e.x + Math.cos(toC) * e.r, e.y + Math.sin(toC) * e.r, '#ff3fa4', 4, { spd: 90, size: 1.8, life: 0.3 });
          }
        }
      } else if (e.type === 'zipper') {
        if (e.mode === 'wait') {
          if (e.t > 0.85) {
            e.mode = 'dash';
            e.aimA = toC;
            e.vx = Math.cos(e.aimA) * base * 1.15 * e.speedMul;
            e.vy = Math.sin(e.aimA) * base * 1.15 * e.speedMul;
            G.burst(e.x, e.y, '#ffcf5c', 6, { spd: 120, size: 2, life: 0.3 });
          }
        } else {
          e.x += e.vx * dt; e.y += e.vy * dt;
        }
      } else if (e.type === 'boss') {
        var bR = Math.min(G.H * 0.30, G.S * 0.42);
        if (e.mode === 'enter') {
          var bx = c.x + Math.cos(-Math.PI / 2) * bR;
          var by = c.y + Math.sin(-Math.PI / 2) * bR;
          var bdx = bx - e.x, bdy = by - e.y, bd = Math.hypot(bdx, bdy);
          var bsp = base * 0.55;
          if (bd < 14) { e.mode = 'orbit'; e.sway = 0; }
          else { e.x += bdx / bd * bsp * dt; e.y += bdy / bd * bsp * dt; }
        } else {
          e.sway = (e.sway || 0) + dt * 0.55;
          var bang = -Math.PI / 2 + Math.sin(e.sway) * 0.55;
          var bx2 = c.x + Math.cos(bang) * bR;
          var by2 = c.y + Math.sin(bang) * bR;
          e.x = G.lerp(e.x, bx2, G.smooth(dt, 5));
          e.y = G.lerp(e.y, by2, G.smooth(dt, 5));
          e.fireT -= dt;
          if (e.fireT <= 0) {
            e.fireT = 1.45;
            e.phase = ((e.phase || 0) + 1) % 4;
            var bs = base * 0.26;
            if (e.phase === 0) {
              for (var k = -1; k <= 1; k++) G.fire(e.x, e.y, toC + k * 0.22, bs);
            } else if (e.phase === 1) {
              for (var m = 0; m < 9; m++) {
                if (m === 4) continue;
                G.fire(e.x, e.y, e.rot * 0.4 + m * TAU / 9, bs * 0.72);
              }
            } else if (e.phase === 2) {
              for (var q = 0; q < 2; q++) G.fire(e.x, e.y, toC + G.rand(-0.45, 0.45), bs * 1.05);
              G.spawnEnemy('drifter');
            } else {
              for (var w = 0; w < 5; w++) G.fire(e.x, e.y, toC + (w - 2) * 0.12, bs * 0.9);
            }
            G.burst(e.x, e.y, '#ff4fa3', 8, { spd: 150, size: 2.2, life: 0.4 });
            SND.block(0);
          }
        }
      } else {
        // drifter / splitter / bomber: dive at the core
        if (e.mode === 'knock') {
          e.knockT -= dt;
          e.x += e.vx * dt; e.y += e.vy * dt;
          e.vx *= 0.92; e.vy *= 0.92;
          if (e.knockT <= 0) e.mode = 'enter';
        } else {
          var spd = e.type === 'bomber' ? base * 0.20 : e.type === 'splitter' ? base * 0.225 : base * 0.26;
          spd *= e.speedMul;
          var ang = toC;
          if (e.type === 'bomber') {
            e.fireT -= dt;
            if (e.fireT <= 0) {
              e.fireT = 2.6;
              for (var s = -1; s <= 1; s++) G.fire(e.x, e.y, toC + s * 0.2, base * 0.24);
            }
          }
          e.x += Math.cos(ang) * spd * dt;
          e.y += Math.sin(ang) * spd * dt;
        }
      }

      // ---- shield crossing (bodies) ----
      if (e.type !== 'boss') {
        var hit = crosses(px, py, e.x, e.y);
        if (hit) {
          var perf = perfectHit(hit.a);
          if (e.type === 'bomber') {
            e.hp -= 1;
            e.flash = 0.2;
            var nx2 = (e.x - c.x) / Math.max(1e-4, Math.hypot(e.x - c.x, e.y - c.y));
            var ny2 = (e.y - c.y) / Math.max(1e-4, Math.hypot(e.x - c.x, e.y - c.y));
            e.vx = nx2 * G.S * 0.5; e.vy = ny2 * G.S * 0.5;
            e.knockT = 0.42; e.mode = 'knock';
            e.x = hit.x + nx2 * 4; e.y = hit.y + ny2 * 4;
            G.burst(hit.x, hit.y, '#ff8a3d', 12, { spd: 200, size: 2.6, life: 0.5 });
            SND.block(st.combo);
            G.bumpCombo();
            G.addScore(10, hit.x, hit.y, '#ff8a3d');
            G.addCharge(4);
            st.shake = Math.max(st.shake, 3);
            if (e.hp <= 0) G.killEnemy(e);
          } else {
            st.blocks++;
            G.bumpCombo();
            if (perf) { st.perfects++; G.addCharge(9); G.addScore(25, hit.x, hit.y - 8, '#ffcf5c'); SND.perfect(); G.addRing(hit.x, hit.y, G.S * 0.32, 1, '#ffcf5c', G.S * 1.6); }
            else { G.addCharge(6); G.addScore(10, hit.x, hit.y - 8, '#5ef2ff'); SND.block(st.combo); }
            st.shake = Math.max(st.shake, perf ? 6 : 3);
            G.burst(hit.x, hit.y, '#5ef2ff', 12, { spd: 210, size: 2.4, life: 0.5 });
            buzz(10);
            if (e.type === 'splitter') {
              var sa = Math.random() * TAU;
              for (var sp2 = 0; sp2 < 2; sp2++) {
                var child = G.makeEnemy('drifter', st.wave);
                child.x = e.x + Math.cos(sa + sp2 * Math.PI) * e.r * 0.7;
                child.y = e.y + Math.sin(sa + sp2 * Math.PI) * e.r * 0.7;
                child.spawnT = 1;
                st.enemies.push(child);
              }
            }
            e.dead = true;
            st.kills++;
            G.shatter(e.x, e.y, e.r, '#c9a6ff', 12);
            if (st.overdrive > 0) G.addRing(hit.x, hit.y, G.S * 0.42, 2, '#ffcf5c', G.S * 1.5);
          }
          continue;
        }
      }

      // ---- reached the core ----
      var dc = Math.hypot(e.x - c.x, e.y - c.y);
      if (dc < cfg.coreR + e.r * 0.55) {
        if (e.type === 'boss') {
          G.hurtCore(1, e.x, e.y);
          e.x = px; e.y = py;
        } else {
          e.dead = true;
          G.burst(e.x, e.y, '#ff3fa4', 16, { spd: 220, size: 3, life: 0.6 });
          G.hurtCore(e.contactDmg, e.x, e.y);
        }
        continue;
      }
      // off-screen cleanup for dashers that flew past
      if (e.x < -G.W * 0.6 || e.x > G.W * 1.6 || e.y < -G.H * 0.6 || e.y > G.H * 1.6) {
        if (e.type === 'zipper') { e.dead = true; }
      }
    }
  }

  /* ---------------- bullets ---------------- */
  function updateBullets(dt) {
    var st = G.st, c = G.C;
    for (var i = st.bullets.length - 1; i >= 0; i--) {
      var b = st.bullets[i];
      var px = b.x, py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      b.trail.push({ x: px, y: py });
      if (b.trail.length > 5) b.trail.shift();

      if (!b.friendly) {
        var hit = crosses(px, py, b.x, b.y);
        if (hit) { reflect(b, hit); continue; }
        var dc0 = Math.hypot(b.x - c.x, b.y - c.y);
        if (dc0 < G.cfg.coreR + b.r * 1.2) {
          st.bullets.splice(i, 1);
          G.burst(b.x, b.y, '#ff4fa3', 14, { spd: 220, size: 3, life: 0.6 });
          G.hurtCore(1, b.x, b.y);
          continue;
        }
      } else {
        // friendly: damage enemies
        var hitSomething = false;
        for (var j = 0; j < st.enemies.length; j++) {
          var e = st.enemies[j];
          if (e.dead) continue;
          var rr = e.r * 0.95 + b.r;
          if ((b.x - e.x) * (b.x - e.x) + (b.y - e.y) * (b.y - e.y) < rr * rr) {
            G.damageEnemy(e, b.dmg);
            hitSomething = true;
            break;
          }
        }
        if (hitSomething) {
          G.burst(b.x, b.y, '#5ef2ff', 6, { spd: 140, size: 2, life: 0.3 });
          st.bullets.splice(i, 1);
          continue;
        }
      }

      if (b.life <= 0 || b.x < -80 || b.x > G.W + 80 || b.y < -80 || b.y > G.H + 80) {
        if (b.friendly && b.life <= 0) G.burst(b.x, b.y, '#5ef2ff', 4, { spd: 80, size: 1.6, life: 0.25 });
        st.bullets.splice(i, 1);
      }
    }
  }

  /* ---------------- rings ---------------- */
  function updateRings(dt) {
    var st = G.st;
    for (var i = st.rings.length - 1; i >= 0; i--) {
      var r = st.rings[i];
      r.r += r.speed * dt;
      if (r.dmg > 0) {
        for (var j = 0; j < st.enemies.length; j++) {
          var e = st.enemies[j];
          if (e.dead || r.hit.indexOf(e) >= 0) continue;
          var d = Math.hypot(e.x - r.x, e.y - r.y);
          if (d < r.r + e.r && d > r.r - e.r * 1.6) {
            r.hit.push(e);
            G.damageEnemy(e, r.dmg);
          }
        }
      }
      if (r.r >= r.maxR) st.rings.splice(i, 1);
    }
  }

  /* ---------------- particles / floats ---------------- */
  function updateParticles(dt) {
    var st = G.st;
    for (var i = st.parts.length - 1; i >= 0; i--) {
      var p = st.parts[i];
      p.life -= dt;
      if (p.life <= 0) { st.parts.splice(i, 1); continue; }
      var drag = 1 - Math.min(0.98, p.drag * dt);
      p.vx *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (var j = st.floats.length - 1; j >= 0; j--) {
      var f = st.floats[j];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 1 - 2.4 * dt;
      if (f.life <= 0) st.floats.splice(j, 1);
    }
  }

  /* ---------------- waves ---------------- */
  function startWave(n) {
    var st = G.st;
    st.wave = n;
    st.wavePhase = 'spawning';
    st.phaseT = 0;
    st.spawnQ = G.buildWave(n);
    st.spawnT = 0;
    var isBoss = n % 5 === 0;
    G.banner((isBoss ? G.t('bossIn') : G.t('waveIn') + ' ' + n));
    if (isBoss) SND.boss(); else SND.waveStart(n);
    G.updateHUD();
    if (n === 1) st.hintT = 6.5;
  }

  G.startWave = startWave;

  function updateWaves(dt) {
    var st = G.st;
    if (st.wavePhase === 'spawning') {
      st.spawnT += dt;
      while (st.spawnQ.length && st.spawnQ[0].at <= st.spawnT) {
        var item = st.spawnQ.shift();
        G.spawnEnemy(item.type);
      }
      var alive = 0;
      for (var i = 0; i < st.enemies.length; i++) if (!st.enemies[i].dead) alive++;
      if (!st.spawnQ.length && alive === 0) {
        st.wavePhase = 'clearing';
        st.phaseT = 0;
        var bonus = 100 + st.wave * 25;
        st.score += bonus;
        G.addFloat(G.C.x, G.C.y - G.S * 0.13, '+' + bonus, '#ffcf5c', Math.max(16, G.S * 0.055));
        G.banner(G.t('cleared'));
        G.addCharge(12);
        SND.waveStart(0);
      }
    } else if (st.wavePhase === 'clearing') {
      st.phaseT += dt;
      if (st.phaseT > 1.2) startWave(st.wave + 1);
    }
  }

  /* ---------------- main update ---------------- */
  G.update = function (dtRaw) {
    var st = G.st;
    if (!st) return;
    var dt = Math.min(dtRaw, 0.05);
    st.t += dt;

    if (st.hitstop > 0) { st.hitstop -= dt; return; }
    if (st.slowmo > 0) { st.slowmo -= dt; dt *= 0.34; }

    // shield easing
    var d = G.angDiff(st.shieldTarget, st.shieldAngle);
    var step = d * G.smooth(dt, 24);
    var maxStep = 16 * dt;
    st.shieldAngle += G.clamp(step, -maxStep, maxStep);

    if (st.invuln > 0) st.invuln -= dt;
    if (st.overdrive > 0) {
      st.overdrive -= dt;
      if (st.overdrive <= 0) { st.overdrive = 0; G.updateHUD(); }
    }
    if (st.odFlash > 0) st.odFlash -= dt;
    if (st.flash > 0) st.flash -= dt * 1.6;
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 46);
    if (st.hintT > 0) st.hintT -= dt;

    // combo decay
    if (st.combo > 0) {
      st.comboT += dt;
      if (st.comboT > 9) { st.combo = 0; st.comboT = 0; }
    }

    updateWaves(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updateRings(dt);
    updateParticles(dt);
  };
})();
