// Nebular Hyper-Lane: a lane runner submitted by Navula LLC (companion to their Android game NEBULAR: Dreadnought Battles).
// Hub changes: texts in 12 languages, a timeout no longer counts as a win, fleet power goes to the hub's best score and leaderboard.
(async () => {
  // ---------- text: the hub's translations when available, English otherwise ----------
  const EN = window.NEB_EN || {};
  if (window.GI18N && GI18N.ready) await Promise.race([GI18N.ready, new Promise((r) => setTimeout(r, 2500))]);
  function T(k, vars) {
    let s = window.GI18N ? GI18N.t(k) : '';
    if (!s || s === k) s = EN[k] != null ? EN[k] : k;
    if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]);
    return s;
  }
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
  document.querySelectorAll('[data-t-aria]').forEach((el) => { el.setAttribute('aria-label', T(el.dataset.tAria)); });
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  // best fleet power on this device
  const BEST_KEY = 'neb_best';
  let best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (_) { /* storage blocked */ }
  const bestEl = document.getElementById('bestLine');
  function showBest() {
    const s = best > 0 ? T('neb_best', { n: fmt(best) }) : '';
    bestEl.textContent = s;
    document.getElementById('bestEnd').textContent = s;
  }
  showBest();

  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const hSquad = document.getElementById('hSquad');
  const hHull = document.getElementById('hHull');
  const hDist = document.getElementById('hDist');
  const ultiBtn = document.getElementById('ultiBtn');
  const startScreen = document.getElementById('startScreen');
  const endScreen = document.getElementById('endScreen');
  const endBadge = document.getElementById('endBadge');
  const endTitle = document.getElementById('endTitle');
  const endSub = document.getElementById('endSub');
  const sSquad = document.getElementById('sSquad');
  const sGates = document.getElementById('sGates');
  const sScore = document.getElementById('sScore');

  let W = 540, H = 960;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(320, Math.round(rect.width));
    H = Math.max(480, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Lightweight WebAudio procedural sci-fi SFX (zero external audio files!)
  let actx = null;
  function tone(freq, dur, type = 'sine', gain = 0.06, slide = 0) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, actx.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), actx.currentTime + dur);
      g.gain.setValueAtTime(gain, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + dur);
    } catch (_) {}
  }

  // Stars background
  const stars = Array.from({ length: 90 }, () => ({
    x: Math.random(), y: Math.random(), s: 0.8 + Math.random() * 2.2, v: 0.15 + Math.random() * 0.45
  }));

  // 3D perspective lane projection: z in [0..1] (0 = horizon, 1 = player)
  function proj(laneX, z) {
    const horizonY = H * 0.24;
    const playerY = H * 0.84;
    const pz = Math.pow(Math.max(0.001, z), 1.65);
    const y = horizonY + (playerY - horizonY) * pz;
    const halfTop = W * 0.13;
    const halfBot = W * 0.46;
    const halfW = halfTop + (halfBot - halfTop) * pz;
    const x = W * 0.5 + laneX * halfW;
    const scale = 0.24 + 0.76 * pz;
    return { x, y, scale, halfW };
  }

  let state = 'menu'; // menu | play | over
  let playerX = 0; // -0.78..+0.78
  let targetX = 0;
  let squad = 12;
  let hull = 100;
  let dualCannon = 0;
  let ultiCharge = 0;
  let beamTimer = 0;
  let elapsed = 0;
  const RUN_DUR = 28.0; // 24s lane run + 4s Leviathan boss showdown
  let gatesFlipped = 0;
  let shots = [];
  let entities = [];
  let particles = [];
  let floats = [];
  let boss = null;
  let fireAcc = 0;
  let spawnAcc = 0;
  let shake = 0;
  let keys = { left: false, right: false };

  function addParticles(x, y, col, n = 12) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 190;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.45 + Math.random() * 0.35, col, r: 2 + Math.random() * 3 });
    }
  }
  function addFloat(x, y, text, col) {
    floats.push({ x, y, text, col, life: 0.9 });
  }

  function spawnWave() {
    const r = Math.random();
    if (r < 0.48) {
      // Paired math gates: left and right lanes
      const goodLeft = Math.random() < 0.5;
      const leftType = goodLeft ? (Math.random() < 0.35 ? 'x2' : '+20%') : '-4';
      const rightType = !goodLeft ? (Math.random() < 0.35 ? 'x2' : '+25%') : '-5';
      entities.push({ kind: 'gate', x: -0.46, z: 0.04, label: leftType, hp: leftType.startsWith('-') ? 4 : 0, flipped: !leftType.startsWith('-'), hit: false });
      entities.push({ kind: 'gate', x: 0.46, z: 0.04, label: rightType, hp: rightType.startsWith('-') ? 4 : 0, flipped: !rightType.startsWith('-'), hit: false });
    } else if (r < 0.80) {
      // Red laser barrier in 1 or 2 lanes + cargo pod in safe lane
      const lanes = [-0.56, 0, 0.56];
      const safe = Math.floor(Math.random() * 3);
      lanes.forEach((lx, idx) => {
        if (idx === safe) {
          entities.push({ kind: 'pod', x: lx, z: 0.04, hp: 3, hit: false });
        } else {
          entities.push({ kind: 'hazard', x: lx, z: 0.04, hit: false });
        }
      });
    } else {
      // Enemy interceptor drone squad
      const lx = [-0.5, 0, 0.5][Math.floor(Math.random() * 3)];
      entities.push({ kind: 'drone', x: lx, z: 0.04, hp: 5, hit: false });
    }
  }

  function startGame() {
    state = 'play';
    playerX = 0; targetX = 0;
    squad = 12; hull = 100; dualCannon = 0; ultiCharge = 35; beamTimer = 0;
    elapsed = 0; gatesFlipped = 0;
    shots = []; entities = []; particles = []; floats = [];
    boss = null; fireAcc = 0; spawnAcc = 0.6; shake = 0;
    startScreen.style.display = 'none';
    endScreen.style.display = 'none';
    hud.style.display = 'flex';
    ultiBtn.style.display = 'none';
    tone(320, 0.16, 'triangle', 0.08, 280);
  }

  // how: 'win' (boss destroyed), 'dead' (hull gone) or 'escaped' (the boss outlasted the run)
  function finishGame(how) {
    if (state !== 'play') return; // once per run
    const won = how === 'win';
    state = 'over';
    hud.style.display = 'none';
    ultiBtn.style.display = 'none';
    const key = won ? 'win' : how === 'dead' ? 'lose' : 'esc';
    endBadge.textContent = T('neb_' + key + '_badge');
    endTitle.textContent = T('neb_' + key + '_title');
    endSub.textContent = T('neb_' + key + '_sub', { n: Math.max(0, Math.round(hull)) });
    const power = Math.round(squad * 95 + gatesFlipped * 320 + (won ? 2500 + hull * 20 : 400));
    sSquad.textContent = String(Math.max(1, Math.round(squad)));
    sGates.textContent = String(gatesFlipped);
    sScore.textContent = fmt(power);
    const isBest = power > best;
    if (isBest) { best = power; try { localStorage.setItem(BEST_KEY, String(best)); } catch (_) { /* storage blocked */ } }
    document.getElementById('newBest').style.display = isBest ? 'inline-block' : 'none';
    showBest();
    endScreen.style.display = 'flex';
    tone(won ? 520 : 180, 0.35, 'sawtooth', 0.07, won ? 360 : -90);
    // the hub's best score, stars and leaderboard (only on the site)
    const NP = window.NeonProgress;
    document.getElementById('boardBtn').style.display = NP && NP.openBoard ? '' : 'none';
    if (NP && NP.report) {
      try { NP.report({ score: power, win: won, stars: won ? (hull >= 50 ? 3 : 2) : 0, final: true }); } catch (_) { /* the hub is optional */ }
    }
  }
  document.getElementById('boardBtn').addEventListener('click', () => {
    const NP = window.NeonProgress;
    if (NP && NP.openBoard) NP.openBoard({ id: 'nebular-hyper-lane', name: 'Nebular Hyper-Lane' }, 'day');
  });

  function fireUlti() {
    if (state !== 'play' || ultiCharge < 100) return;
    ultiCharge = 0;
    beamTimer = 1.65;
    shake = 12;
    ultiBtn.style.display = 'none';
    tone(140, 0.55, 'sawtooth', 0.11, 520);
  }

  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('retryBtn').addEventListener('click', startGame);
  ultiBtn.addEventListener('click', fireUlti);

  // Pointer drag + Keyboard controls
  let dragging = false;
  function updatePointer(clientX) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    targetX = Math.max(-0.78, Math.min(0.78, nx * 1.12));
  }
  canvas.addEventListener('pointerdown', e => { dragging = true; updatePointer(e.clientX); });
  window.addEventListener('pointermove', e => { if (dragging && state === 'play') updatePointer(e.clientX); });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    if (e.key === ' ' && state === 'play') fireUlti();
  });
  window.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });

  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    stars.forEach(st => {
      st.y += st.v * dt * (state === 'play' ? 1.5 : 0.4);
      if (st.y > 1) { st.y = 0; st.x = Math.random(); }
    });
    if (shake > 0) shake = Math.max(0, shake - dt * 28);

    if (state !== 'play') return;

    elapsed += dt;
    if (keys.left) targetX = Math.max(-0.78, targetX - dt * 2.2);
    if (keys.right) targetX = Math.min(0.78, targetX + dt * 2.2);
    playerX += (targetX - playerX) * Math.min(1, dt * 14);
    if (dualCannon > 0) dualCannon = Math.max(0, dualCannon - dt);

    // Spawn waves until 21s, then spawn Void Leviathan Mk.1 boss!
    if (elapsed < 21.0) {
      spawnAcc -= dt;
      if (spawnAcc <= 0) {
        spawnWave();
        spawnAcc = 1.45;
      }
    } else if (!boss) {
      boss = { x: 0, z: 0.28, hp: 85 + squad * 1.4, maxHp: 85 + squad * 1.4, dir: 1 };
      ultiCharge = 100;
      addFloat(W * 0.5, H * 0.36, T('neb_f_warning'), '#f87171');
      tone(110, 0.4, 'sawtooth', 0.09, -40);
    }

    if (ultiCharge >= 100) ultiBtn.style.display = 'block';

    // Auto-fire cyan plasma bolts
    fireAcc -= dt;
    const fireInterval = dualCannon > 0 ? 0.09 : 0.15;
    if (fireAcc <= 0) {
      fireAcc = fireInterval;
      if (dualCannon > 0) {
        shots.push({ x: playerX - 0.08, z: 0.92, dmg: 1.4 });
        shots.push({ x: playerX + 0.08, z: 0.92, dmg: 1.4 });
      } else {
        shots.push({ x: playerX, z: 0.92, dmg: 1.2 });
      }
      tone(760, 0.04, 'square', 0.02, -260);
    }

    // Move shots toward horizon
    shots.forEach(s => { s.z -= dt * 1.45; });
    shots = shots.filter(s => s.z > 0.05);

    // Move entities toward player
    const speed = 0.34;
    entities.forEach(e => { e.z += dt * speed; });

    // Orbital Beam active damage
    if (beamTimer > 0) {
      beamTimer -= dt;
      entities.forEach(e => {
        if (!e.hit && Math.abs(e.x - playerX) < 0.38) {
          if (e.kind === 'hazard' || e.kind === 'drone') {
            e.hit = true;
            const p = proj(e.x, e.z);
            addParticles(p.x, p.y, '#facc15', 14);
          } else if (e.kind === 'gate' && !e.flipped) {
            e.flipped = true; e.label = '+30%'; gatesFlipped++;
          }
        }
      });
      if (boss && Math.abs(boss.x - playerX) < 0.42) {
        boss.hp -= dt * 65;
        if (Math.random() < 0.4) {
          const bp = proj(boss.x, boss.z);
          addParticles(bp.x, bp.y, '#38bdf8', 5);
        }
      }
    }

    // Bullet collisions
    shots.forEach(s => {
      if (s.dead) return;
      for (const e of entities) {
        if (e.hit) continue;
        if (Math.abs(s.z - e.z) < 0.08 && Math.abs(s.x - e.x) < 0.28) {
          if (e.kind === 'gate' && !e.flipped) {
            s.dead = true;
            e.hp -= s.dmg;
            const p = proj(e.x, e.z);
            addParticles(p.x, p.y, '#38bdf8', 4);
            if (e.hp <= 0) {
              e.flipped = true;
              e.label = Math.random() < 0.4 ? 'x2' : '+25%';
              gatesFlipped++;
              ultiCharge = Math.min(100, ultiCharge + 18);
              addFloat(p.x, p.y - 16, T('neb_f_flipped'), '#38bdf8');
              tone(640, 0.1, 'triangle', 0.06, 220);
            }
            break;
          } else if (e.kind === 'pod' || e.kind === 'drone') {
            s.dead = true;
            e.hp -= s.dmg;
            const p = proj(e.x, e.z);
            addParticles(p.x, p.y, '#facc15', 5);
            if (e.hp <= 0) {
              e.hit = true;
              ultiCharge = Math.min(100, ultiCharge + 22);
              if (e.kind === 'pod') {
                dualCannon = 5.5;
                addFloat(p.x, p.y, T('neb_f_dual'), '#facc15');
              } else {
                squad += 4;
                addFloat(p.x, p.y, T('neb_f_wingmen', { n: 4 }), '#34d399');
              }
              tone(540, 0.12, 'triangle', 0.06, 260);
            }
            break;
          }
        }
      }
      if (!s.dead && boss && Math.abs(s.z - boss.z) < 0.12 && Math.abs(s.x - boss.x) < 0.34) {
        s.dead = true;
        boss.hp -= s.dmg * (1 + squad * 0.035);
        const bp = proj(boss.x, boss.z);
        addParticles(bp.x, bp.y, '#38bdf8', 4);
      }
    });
    shots = shots.filter(s => !s.dead);

    // Player collisions at z ~ 0.96
    entities.forEach(e => {
      if (e.hit || e.z < 0.90 || e.z > 1.04) return;
      if (Math.abs(e.x - playerX) < 0.33) {
        e.hit = true;
        const p = proj(e.x, 0.96);
        if (e.kind === 'gate') {
          if (e.label === 'x2') { squad = Math.min(240, squad * 2); addFloat(p.x, p.y - 22, T('neb_f_x2'), '#facc15'); gatesFlipped++; tone(720, 0.14, 'triangle', 0.08, 300); }
          else if (e.label.startsWith('+')) { const pct = parseInt(e.label, 10) || 20; squad = Math.min(240, Math.round(squad * (1 + pct / 100)) + 2); addFloat(p.x, p.y - 22, T('neb_f_boost', { g: e.label }), '#38bdf8'); gatesFlipped++; tone(620, 0.12, 'triangle', 0.07, 200); }
          else { squad = Math.max(4, squad - 5); hull = Math.max(10, hull - 15); shake = 8; addFloat(p.x, p.y - 22, T('neb_f_red', { g: e.label }), '#f87171'); tone(160, 0.15, 'sawtooth', 0.08, -70); }
          addParticles(p.x, p.y, e.flipped ? '#38bdf8' : '#ef4444', 14);
        } else if (e.kind === 'hazard' || e.kind === 'drone') {
          hull = Math.max(0, hull - 24);
          squad = Math.max(4, squad - 4);
          shake = 12;
          addParticles(p.x, p.y, '#ef4444', 18);
          addFloat(p.x, p.y - 20, T('neb_f_hull', { n: 24 }), '#f87171');
          tone(120, 0.22, 'sawtooth', 0.09, -60);
          if (hull <= 0) { finishGame('dead'); return; }
        } else if (e.kind === 'pod') {
          dualCannon = 5.0;
          addFloat(p.x, p.y - 20, T('neb_f_dual'), '#facc15');
        }
      }
    });
    entities = entities.filter(e => !e.hit && e.z < 1.15);

    // Boss logic
    if (boss) {
      boss.x += boss.dir * dt * 0.45;
      if (boss.x > 0.48) boss.dir = -1;
      if (boss.x < -0.48) boss.dir = 1;
      boss.z = Math.min(0.72, boss.z + dt * 0.03);
      if (boss.hp <= 0) {
        const bp = proj(boss.x, boss.z);
        addParticles(bp.x, bp.y, '#facc15', 36);
        finishGame('win');
        return;
      }
      if (elapsed > RUN_DUR + 4) {
        finishGame('escaped');
        return;
      }
    }

    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    floats.forEach(f => { f.y -= dt * 48; f.life -= dt; });
    floats = floats.filter(f => f.life > 0);

    hSquad.textContent = String(Math.round(squad));
    hHull.textContent = Math.max(0, Math.round(hull)) + '%';
    hDist.textContent = Math.min(100, Math.round((elapsed / RUN_DUR) * 100)) + '%';
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    // Deep nebula space background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(0.32, '#0b1838');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Nebula glow + Orbital Starbase silhouette at horizon
    const neb = ctx.createRadialGradient(W * 0.5, H * 0.22, 10, W * 0.5, H * 0.22, W * 0.55);
    neb.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
    neb.addColorStop(0.55, 'rgba(99, 102, 241, 0.09)');
    neb.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H * 0.55);

    // Stars
    stars.forEach(st => {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.fillRect(st.x * W, st.y * H, st.s, st.s);
    });

    // Distant Orbital Starbase Citadel ring on horizon
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.19, W * 0.16, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(W * 0.5 - 16, H * 0.11, 32, H * 0.09);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(W * 0.5 - 4, H * 0.125, 8, 22);

    // 3D Hyper-Lane Track Trapezoid
    const tl = proj(-1, 0.02), tr = proj(1, 0.02);
    const bl = proj(-1, 1.08), br = proj(1, 1.08);
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y); ctx.lineTo(br.x, br.y); ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    const laneGrad = ctx.createLinearGradient(0, tl.y, 0, bl.y);
    laneGrad.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
    laneGrad.addColorStop(1, 'rgba(30, 41, 59, 0.92)');
    ctx.fillStyle = laneGrad;
    ctx.fill();

    // Glowing cyan/red side rails + lane dividers + moving horizon grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(bl.x, bl.y); ctx.moveTo(tr.x, tr.y); ctx.lineTo(br.x, br.y); ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1.5;
    [-0.33, 0.33].forEach(lx => {
      const a = proj(lx, 0.02), b = proj(lx, 1.08);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });

    const scroll = (elapsed * 1.8) % 1;
    for (let i = 0; i < 10; i++) {
      const z = ((i + scroll) / 10);
      const l = proj(-1, z), r = proj(1, z);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.08 + z * 0.22})`;
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(r.x, r.y); ctx.stroke();
    }

    // Draw entities sorted back-to-front (small z -> large z)
    const sorted = [...entities].sort((a, b) => a.z - b.z);
    sorted.forEach(e => {
      const p = proj(e.x, e.z);
      const gw = p.halfW * 0.84;
      const gh = 54 * p.scale;
      if (e.kind === 'gate') {
        const isGold = e.label === 'x2';
        const col = !e.flipped ? '#ef4444' : (isGold ? '#facc15' : '#38bdf8');
        ctx.fillStyle = !e.flipped ? 'rgba(239, 68, 68, 0.28)' : (isGold ? 'rgba(250, 204, 21, 0.28)' : 'rgba(56, 189, 248, 0.28)');
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.5, 3 * p.scale);
        ctx.fillRect(p.x - gw * 0.5, p.y - gh, gw, gh);
        ctx.strokeRect(p.x - gw * 0.5, p.y - gh, gw, gh);
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.max(10, Math.round(24 * p.scale))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(e.label, p.x, p.y - gh * 0.36);
      } else if (e.kind === 'hazard') {
        const hw = p.halfW * 0.62, hh = 28 * p.scale;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.52)';
        ctx.strokeStyle = '#ff4d4d';
        ctx.lineWidth = 2.5;
        ctx.fillRect(p.x - hw * 0.5, p.y - hh, hw, hh);
        ctx.strokeRect(p.x - hw * 0.5, p.y - hh, hw, hh);
      } else if (e.kind === 'pod') {
        const r = 18 * p.scale;
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.rect(p.x - r, p.y - r * 1.6, r * 2, r * 1.6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#020617';
        ctx.font = `900 ${Math.max(9, Math.round(13 * p.scale))}px system-ui`;
        ctx.textAlign = 'center';
        ctx.fillText('2X', p.x, p.y - r * 0.5);
      } else if (e.kind === 'drone') {
        const r = 20 * p.scale;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r * 1.8); ctx.lineTo(p.x + r, p.y - r * 0.4); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x - r, p.y - r * 0.4);
        ctx.closePath(); ctx.fill();
      }
    });

    // Boss: Void Leviathan Mk.1
    if (boss) {
      const bp = proj(boss.x, boss.z);
      const bw = 96 * bp.scale, bh = 52 * bp.scale;
      ctx.fillStyle = '#1e1b4b';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bp.x, bp.y - bh * 1.3);
      ctx.lineTo(bp.x + bw, bp.y - bh * 0.3);
      ctx.lineTo(bp.x + bw * 0.65, bp.y);
      ctx.lineTo(bp.x - bw * 0.65, bp.y);
      ctx.lineTo(bp.x - bw, bp.y - bh * 0.3);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Glowing crimson core
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.arc(bp.x, bp.y - bh * 0.55, 11 * bp.scale, 0, Math.PI * 2); ctx.fill();
      // Boss HP bar
      const pct = Math.max(0, boss.hp / boss.maxHp);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(bp.x - 60, bp.y - bh * 1.65, 120, 10);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(bp.x - 59, bp.y - bh * 1.65 + 1, 118 * pct, 8);
    }

    // Orbital Beam Ultimate
    if (beamTimer > 0) {
      const pp = proj(playerX, 0.96);
      const bg2 = ctx.createLinearGradient(pp.x - 32, 0, pp.x + 32, 0);
      bg2.addColorStop(0, 'rgba(56, 189, 248, 0)');
      bg2.addColorStop(0.5, 'rgba(250, 204, 21, 0.92)');
      bg2.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = bg2;
      ctx.fillRect(pp.x - 36, H * 0.12, 72, pp.y - H * 0.12);
    }

    // Plasma bolts
    shots.forEach(s => {
      const p = proj(s.x, s.z);
      ctx.fillStyle = dualCannon > 0 ? '#facc15' : '#38bdf8';
      ctx.fillRect(p.x - 2.5 * p.scale, p.y - 16 * p.scale, 5 * p.scale, 16 * p.scale);
    });

    // Player Dreadnought Wing (flagship + escorts scaling with squad!)
    const pp = proj(playerX, 0.96);
    const escorts = Math.min(4, Math.floor(squad / 12));
    for (let i = -escorts; i <= escorts; i++) {
      if (i === 0) continue;
      const ex = pp.x + i * 20;
      const ey = pp.y + Math.abs(i) * 7;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(ex, ey - 14); ctx.lineTo(ex + 7, ey + 5); ctx.lineTo(ex - 7, ey + 5); ctx.closePath(); ctx.fill();
    }
    // Main Dreadnought flagship
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y - 38);
    ctx.lineTo(pp.x + 24, pp.y + 8);
    ctx.lineTo(pp.x + 10, pp.y + 16);
    ctx.lineTo(pp.x - 10, pp.y + 16);
    ctx.lineTo(pp.x - 24, pp.y + 8);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Engine glow
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(pp.x - 9, pp.y + 17, 5, 0, Math.PI * 2); ctx.arc(pp.x + 9, pp.y + 17, 5, 0, Math.PI * 2); ctx.fill();

    // Particles & floating text
    particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    floats.forEach(f => {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.col;
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  requestAnimationFrame(loop);
})();
