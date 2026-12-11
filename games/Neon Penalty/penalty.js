// Neon Penalty: the ball's flight, the keepers and the bot kickers, without any graphics (also used by scripts/penalty_sim.js in Node).
// Units are metres. The goal's mouth is on z = 0, its middle at x = 0; the field goes towards +z and the net is behind (z < 0).
(function (root) {
  'use strict';
  const GOAL = { w: 3.62, h: 2.62 }; // half width and height inside the posts
  const BALL = 0.2, POST = 0.1, SPOT = 11, KEEPER_Z = 0.35;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  function seeded(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng() * 0.9999)) * Math.cos(6.2832 * rng());

  // ---------- the ball ----------
  // a shot: from {x, z}, aimed at (tx, ty) on the goal's mouth, power 0..1, curl in metres sideways at mid flight, wind in m/s (+ blows to the right)
  function shot(o) {
    const x0 = o.x || 0, z0 = o.z || SPOT, dist = Math.hypot(x0 - o.tx, z0);
    const T = lerp(1.0, 0.5, clamp(o.power, 0, 1)) * Math.pow(dist / SPOT, 0.65) * (o.slow || 1);
    const drift = (o.wind || 0) * 0.22 * Math.pow(dist / SPOT, 0.8) * lerp(1.25, 0.7, clamp(o.power, 0, 1)); // soft shots drift further
    return { x0, z0, tx: o.tx + drift, ty: o.ty, aimX: o.tx, aimY: o.ty, T, curl: o.curl || 0, drift, power: o.power, arc: 0.25 + 0.55 * T + (o.lift || 0) };
  }
  function ballAt(s, t) {
    const k = t / s.T, b = 4 * k * (1 - Math.min(1, k));
    return [s.x0 + (s.tx - s.drift - s.x0) * k + s.curl * b + s.drift * k * k, Math.max(BALL, BALL + (s.ty - BALL) * k + s.arc * b), s.z0 * (1 - k)];
  }
  // where it crosses the goal line: 'in', 'post', 'bar' or 'out'
  function crossing(s) {
    const ax = Math.abs(s.tx), near = BALL + POST;
    if (ax < GOAL.w - BALL * 0.6 && s.ty < GOAL.h - BALL * 0.6) return 'in';
    if (ax < GOAL.w + near && s.ty < GOAL.h + near) return s.ty >= GOAL.h - BALL * 0.6 && ax < GOAL.w - BALL * 0.6 ? 'bar' : 'post';
    return 'out';
  }
  // ---------- the wall on free kicks: n players side by side, d metres from the ball ----------
  function wallOf(x0, z0, n, d = 8) {
    const a = Math.atan2(-x0 * 0.8, -z0), cx = x0 + Math.sin(a) * d, cz = z0 + Math.cos(a) * d, out = [];
    for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 0.78; out.push({ x: cx + Math.cos(a) * off, z: cz - Math.sin(a) * off, a }); }
    return out;
  }
  const WALL_H = 2.2;
  function hitsWall(s, wall) {
    if (!wall || !wall.length) return -1;
    for (let i = 0; i < wall.length; i++) {
      const p = ballAt(s, (1 - wall[i].z / s.z0) * s.T);
      if (Math.abs(p[0] - wall[i].x) < 0.4 + BALL * 0.7 && p[1] < WALL_H + BALL * 0.5) return i;
    }
    return -1;
  }

  // ---------- keepers: level 0 (a beginner) to 10 ----------
  const REACH = 3.35; // how far a full dive takes the hands from the middle
  const KEEPERS = (lv) => ({
    react: lerp(0.46, 0.2, lv / 10), dive: lerp(0.62, 0.4, lv / 10), reach: lerp(2.35, REACH, Math.min(1, lv / 9)), err: lerp(0.95, 0.3, lv / 10), guess: lerp(0.45, 0.12, lv / 10), curlBlind: lerp(0.95, 0.35, lv / 10),
  });
  // the keeper's decision for a shot: when the dive starts and where the hands go
  function decide(s, lv, rng) {
    const K = KEEPERS(lv);
    if (rng() < K.guess) { // guesses a side before the kick
      const side = rng() < 0.5 ? -1 : 1;
      return { at: 0.02, dur: K.dive, x: side * lerp(1.2, K.reach, rng()), y: lerp(0.35, 2.1, rng()), reach: K.reach };
    }
    const seenX = s.tx - s.curl * K.curlBlind, seenY = s.ty;
    return { at: K.react * (0.9 + rng() * 0.2), dur: K.dive, x: seenX + gauss(rng) * K.err * 0.6, y: clamp(seenY + gauss(rng) * K.err * 0.4, 0.2, 2.7), reach: K.reach };
  }
  // the keeper t seconds after the kick: hands [x, y], hips [x, y], lean -1..1 and how far into the dive (0..1)
  function keeperAt(d, t) {
    const far = Math.min(1, Math.abs(d.x) / 1.1), dx = clamp(d.x, -d.reach, d.reach);
    const q = clamp((t - d.at) / (d.dur * lerp(0.55, 1, Math.min(1, Math.abs(dx) / REACH))), 0, 1), e = 1 - Math.pow(1 - q, 2);
    const hx = dx * e, hy = lerp(1.05, clamp(d.y, 0.3, 2.65), e);
    // a long dive lays the body flat behind the hands; a short one only steps and stretches
    const lay = far * e, len = 1.35, sx = Math.sign(dx);
    const bx = hx - sx * len * 0.85 * lay, by = lerp(0.85, Math.max(0.35, hy - len * lerp(0.95, 0.35, lay)), e);
    return { hands: [hx, hy], hips: [bx, by], lean: sx * lay, q };
  }
  function segDist(px, py, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1], l = vx * vx + vy * vy || 1e-6, k = clamp(((px - a[0]) * vx + (py - a[1]) * vy) / l, 0, 1);
    return Math.hypot(px - a[0] - vx * k, py - a[1] - vy * k);
  }
  const GLOVE = 0.3;
  // does the keeper touch the ball? returns false or 'hands' / 'body'
  function saves(s, d) {
    const t = s.T * (1 - KEEPER_Z / s.z0), p = ballAt(s, t), k = keeperAt(d, t);
    if (Math.hypot(p[0] - k.hands[0], p[1] - k.hands[1]) < GLOVE + BALL) return 'hands';
    const feet = [k.hips[0] - (k.hands[0] - k.hips[0]) * 0.5, Math.max(0.1, k.hips[1] - (k.hands[1] - k.hips[1]) * 0.6)];
    return segDist(p[0], p[1], k.hands, k.hips) < 0.24 + BALL || segDist(p[0], p[1], k.hips, feet) < 0.2 + BALL ? 'body' : false;
  }
  // everything that can happen to a shot: 'wall', 'save', 'goal', 'post', 'bar', 'out'
  function outcome(s, d, wall) {
    const w = hitsWall(s, wall);
    if (w >= 0) return { res: 'wall', i: w };
    const c = crossing(s);
    if (c === 'out') return { res: 'out' };
    const by = d ? saves(s, d) : false;
    if (by) return { res: 'save', by };
    return { res: c === 'in' ? 'goal' : c };
  }

  // ---------- bot kickers: level 0 to 10 ----------
  function botShot(lv, rng, opt = {}) {
    const wide = lerp(1.9, 3.4, lv / 10), side = rng() < 0.5 ? -1 : 1, err = lerp(0.42, 0.2, lv / 10);
    let tx = side * lerp(0.3, wide, Math.sqrt(rng())) + gauss(rng) * err * 0.6, ty = lerp(0.3, lerp(1.5, 2.4, lv / 10), rng()) + gauss(rng) * err * 0.35;
    ty = Math.max(BALL, ty);
    return shot({ tx, ty, power: lerp(0.05, 0.85, lv / 10) + rng() * 0.15, curl: lv >= 4 ? side * -1 * rng() * lerp(0.3, 1.3, lv / 10) : 0, wind: opt.wind || 0, slow: lerp(1.3, 1.0, lv / 10) });
  }
  // the player's dive: from a tap at (x, y), t seconds after the kick
  const playerDive = (t, x, y) => ({ at: Math.max(0.0, t), dur: 0.4, x, y, reach: REACH });

  const api = { GOAL, BALL, POST, SPOT, KEEPER_Z, WALL_H, REACH, clamp, lerp, seeded, gauss, shot, ballAt, crossing, wallOf, hitsWall, KEEPERS, decide, keeperAt, saves, outcome, botShot, playerDive };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PEN = api;
})(typeof window !== 'undefined' ? window : globalThis);
