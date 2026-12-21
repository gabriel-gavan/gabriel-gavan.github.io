// Neon Darts: the rules (written for this game). Works in the page (window.NDR_DARTS) and in Node (module.exports).
// Board coordinates are metres on the board's face: x to the right, y up, the bull at 0,0. All boards are scaled so the
// double ring's outer edge is the regulation 170 mm from the centre, so one set of radii scores every board.
(function (root) {
  'use strict';
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]; // clockwise from the top
  const R = { bull: 0.00635, outer: 0.0159, tIn: 0.099, tOut: 0.107, dIn: 0.162, dOut: 0.170, board: 0.2255 };
  // the target board (Target mode): the score bands, innermost first, and their outer edges in metres
  const TARGET = { bands: [100, 75, 50, 25], edges: [0.0562, 0.106, 0.1649, 0.2] };

  // where a dart at x,y scores
  function score(x, y) {
    const r = Math.hypot(x, y);
    if (r <= R.bull) return { n: 25, m: 2, v: 50, label: 'BULL' };
    if (r <= R.outer) return { n: 25, m: 1, v: 25, label: '25' };
    if (r > R.dOut) return { n: 0, m: 0, v: 0, label: 'MISS', off: r > R.board };
    let a = Math.atan2(x, y) * 180 / Math.PI; // clockwise from the top
    a = (a + 9 + 360) % 360;
    const n = ORDER[Math.floor(a / 18) % 20];
    const m = r >= R.dIn ? 2 : r >= R.tIn && r <= R.tOut ? 3 : 1;
    return { n, m, v: n * m, label: (m === 3 ? 'T' : m === 2 ? 'D' : 'S') + n };
  }
  function scoreTarget(x, y) {
    const r = Math.hypot(x, y);
    for (let i = 0; i < TARGET.edges.length; i++) if (r <= TARGET.edges[i]) return { v: TARGET.bands[i], label: String(TARGET.bands[i]) };
    return { v: 0, label: 'MISS', off: r > 0.21 };
  }
  // the middle of a bed, to aim at: 'T20', 'D16', 'S5' (the big single), 'S5o' (the small outer single), '25', 'BULL'
  function aimPoint(label) {
    if (label === 'BULL') return { x: 0, y: 0 };
    if (label === '25') return { x: 0, y: (R.bull + R.outer) / 2 };
    const m = /^([TDS])(\d+)(o?)$/.exec(label);
    const n = +m[2], i = ORDER.indexOf(n), a = i * 18 * Math.PI / 180;
    const r = m[1] === 'T' ? (R.tIn + R.tOut) / 2 : m[1] === 'D' ? (R.dIn + R.dOut) / 2 : m[3] ? (R.tOut + R.dIn) / 2 : (R.outer + R.tIn) / 2 + 0.01;
    return { x: r * Math.sin(a), y: r * Math.cos(a) };
  }
  function valueOf(label) {
    if (label === 'BULL') return 50;
    if (label === '25') return 25;
    const m = /^([TDS])(\d+)/.exec(label);
    return +m[2] * (m[1] === 'T' ? 3 : m[1] === 'D' ? 2 : 1);
  }
  const isDouble = (label) => label === 'BULL' || /^D/.test(label);

  // ---------- checkouts: the best way to finish a score with the darts left ----------
  // doubles players like to finish on (higher is better), and how much a route's earlier darts are worth
  const DOUBLE_PREF = { 20: 10, 16: 10, 8: 8, 18: 7, 12: 7, 10: 8, 4: 6, 2: 5, 6: 5, 14: 6, 9: 4, 19: 5, 17: 5, 15: 5, 13: 4, 11: 4, 7: 4, 5: 3, 3: 3, 1: 2, 25: 6 };
  const SETUP = [];
  for (let n = 20; n >= 1; n--) SETUP.push('T' + n);
  SETUP.push('BULL', '25');
  for (let n = 20; n >= 1; n--) SETUP.push('S' + n);
  const FINISH_D = [];
  for (let n = 1; n <= 20; n++) FINISH_D.push('D' + n);
  FINISH_D.push('BULL');
  function routeValue(route) {
    const last = route[route.length - 1];
    const dn = last === 'BULL' ? 25 : +last.slice(1);
    let v = DOUBLE_PREF[dn] || 0;
    for (const d of route.slice(0, -1)) v += d === 'T20' || d === 'T19' ? 3 : /^T/.test(d) ? 1 : /^S/.test(d) ? 1.2 : d === '25' ? -0.5 : -1;
    return v - route.length * 20; // fewer darts first
  }
  const coCache = new Map();
  function checkout(rem, darts, doubleOut = true) {
    const key = rem + ':' + darts + ':' + doubleOut;
    if (coCache.has(key)) return coCache.get(key);
    let best = null, bestV = -1e9;
    const ends = doubleOut ? FINISH_D : [...FINISH_D, ...SETUP];
    const consider = (route) => { const v = routeValue(route) + (doubleOut ? 0 : 0); if (v > bestV) { bestV = v; best = route; } };
    for (const e of ends) if (valueOf(e) === rem) consider([e]);
    if (!best && darts >= 2) for (const a of SETUP) { const r1 = rem - valueOf(a); if (r1 <= 0) continue; for (const e of ends) if (valueOf(e) === r1) consider([a, e]); }
    if (!best && darts >= 3) for (const a of SETUP) for (const b of SETUP) { const r2 = rem - valueOf(a) - valueOf(b); if (r2 <= 0) continue; for (const e of ends) if (valueOf(e) === r2) consider([a, b, e]); }
    if (!doubleOut && best) best = best.map((d) => d); // straight out: any bed may finish
    coCache.set(key, best);
    return best;
  }
  // leaves that are good to have after this visit (a double you like, two-dart finishes)
  function leaveValue(left, doubleOut) {
    if (left < 0) return -100;
    if (!doubleOut) return left === 0 ? 100 : left <= 60 ? 20 - left / 10 : -left / 100;
    if (left === 0) return 100;
    if (left === 1) return -50;
    if (left <= 40 && left % 2 === 0) return 30 + (DOUBLE_PREF[left / 2] || 0) * 2;
    if (left === 50) return 20;
    if (checkout(left, 2, true)) return 10;
    if (checkout(left, 3, true)) return 4 - left / 100;
    return -left / 100;
  }

  // ---------- the computer player ----------
  // how far its darts land from where it aims (standard deviation in metres per axis) and its name for the level
  const AI = { 1: 0.050, 2: 0.036, 3: 0.026, 4: 0.019, 5: 0.0135, 6: 0.0092 };
  function aiSigma(level) {
    const lo = Math.floor(level), hi = Math.ceil(level), k = level - lo;
    return AI[lo] + (AI[hi] - AI[lo]) * k;
  }
  // what the computer aims at, given its score left, darts left in the visit and the rules
  function aiTarget(rem, dartsLeft, doubleOut, level) {
    const co = checkout(rem, dartsLeft, doubleOut);
    if (co) return co[0];
    if (rem > 170 || !doubleOut && rem > 180) return level <= 2 && rem > 230 ? 'T20' : 'T20';
    // can't finish in this visit: set up a good leave with a single-ish dart
    let best = 'T20', bv = -1e9;
    for (const d of SETUP) {
      const v = leaveValue(rem - valueOf(d), doubleOut) - (/^T/.test(d) && level < 4 ? 3 : 0);
      if (v > bv) { bv = v; best = d; }
    }
    return best;
  }
  function gauss(rng) { let u = 0, v = 0; while (!u) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function scatter(p, sigma, rng = Math.random) { return { x: p.x + gauss(rng) * sigma, y: p.y + gauss(rng) * sigma }; }

  // ---------- X01 scoring for one dart ----------
  // returns { rem, bust, done } after a dart of value v (label for the double check) from rem
  function applyX01(rem, hit, doubleOut) {
    const left = rem - hit.v;
    if (left < 0 || (doubleOut && left === 1)) return { rem, bust: true };
    if (left === 0) {
      if (doubleOut && !(hit.m === 2)) return { rem, bust: true };
      return { rem: 0, done: true };
    }
    return { rem: left };
  }
  // the smallest number of darts that can finish rem
  function minDarts(rem, doubleOut = true) {
    for (let d = 1; d <= 3; d++) if (checkout(rem, d, doubleOut)) return d;
    return 3 + Math.ceil((rem - 170) / 180);
  }
  const BOGEY = [169, 168, 166, 165, 163, 162, 159];

  const API = { ORDER, R, TARGET, score, scoreTarget, aimPoint, valueOf, isDouble, checkout, aiTarget, aiSigma, scatter, gauss, applyX01, minDarts, leaveValue, BOGEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NDR_DARTS = API;
})(typeof self !== 'undefined' ? self : this);
