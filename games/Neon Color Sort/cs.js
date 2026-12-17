// Neon Color Sort: the rules. Tubes hold units of colour (bottom first); pour the top colour onto the same colour or into an empty tube.
// A tube is done when it is full of one colour. Locked tubes open after a number of done tubes; small tubes hold fewer units and must end empty.
// Used by main.js in the browser and by scripts/colorsort_sim.js in Node.
(function (root) {
  'use strict';
  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // a state: { C: units per colour, n: colours, tubes: [{ cap, u: [colours], h: [hidden], lock }] }
  const top = (t) => t.u[t.u.length - 1];
  function topRun(t) { let k = 0; const c = top(t); for (let i = t.u.length - 1; i >= 0 && t.u[i] === c; i--) k++; return k; }
  const full = (st, t) => t.cap === st.C && t.u.length === st.C && t.u.every((c) => c === t.u[0]);
  const doneCount = (st) => st.tubes.filter((t) => full(st, t)).length;
  const won = (st) => doneCount(st) === st.n;
  // how many units a pour from a to b moves (0: not allowed)
  function canPour(st, a, b) {
    if (a === b) return 0;
    const A = st.tubes[a], B = st.tubes[b];
    if (A.lock || B.lock || !A.u.length || B.u.length >= B.cap) return 0;
    if (B.u.length && top(B) !== top(A)) return 0;
    if (full(st, A)) return 0;
    return Math.min(topRun(A), B.cap - B.u.length);
  }
  function pour(st, a, b) {
    const k = canPour(st, a, b);
    if (!k) return 0;
    const A = st.tubes[a], B = st.tubes[b];
    for (let i = 0; i < k; i++) { B.u.push(A.u.pop()); A.h.pop(); B.h.push(false); }
    if (A.h.length) A.h[A.h.length - 1] = false; // the new top shows its colour
    const d = doneCount(st);
    for (const t of st.tubes) if (t.lock && d >= t.lock) t.lock = 0;
    st.moves++;
    return k;
  }
  function clone(st) {
    return { C: st.C, n: st.n, moves: st.moves, par: st.par, tubes: st.tubes.map((t) => ({ cap: t.cap, u: t.u.slice(), h: t.h.slice(), lock: t.lock })) };
  }
  // useful pours only: never a whole one-colour tube into an empty one, never out of a done tube
  function moves(st) {
    const out = [];
    for (let a = 0; a < st.tubes.length; a++) {
      const A = st.tubes[a];
      if (!A.u.length || A.lock) continue;
      const uniform = A.u.every((c) => c === A.u[0]);
      let emptyTried = false;
      for (let b = 0; b < st.tubes.length; b++) {
        const k = canPour(st, a, b);
        if (!k) continue;
        const B = st.tubes[b];
        if (!B.u.length) {
          if (uniform && A.cap >= B.cap) continue;
          if (emptyTried && B.cap === st.C) continue; // empty tubes of the same size are the same move
          if (B.cap === st.C) emptyTried = true;
        }
        out.push([a, b, k]);
      }
    }
    return out;
  }
  const stuck = (st) => !won(st) && moves(st).length === 0;
  function key(st) {
    return st.tubes.map((t) => t.cap + (t.lock ? 'L' + t.lock : '') + ':' + t.u.join('.')).sort().join('|');
  }
  // how far from sorted: colour changes inside tubes plus colours spread over several tubes
  function score(st) {
    let h = 0;
    const where = new Map();
    for (const t of st.tubes) {
      for (let i = 1; i < t.u.length; i++) if (t.u[i] !== t.u[i - 1]) h++;
      if (t.cap < st.C) h += t.u.length; // small tubes must end empty
      for (const c of new Set(t.u)) where.set(c, (where.get(c) || 0) + 1);
      if (t.u.length && t.u[0] !== undefined) {
        // a colour on top of a different bottom must move again
        const b = t.u[0];
        for (const c of t.u) if (c !== b) { h += 0.5; }
      }
    }
    for (const v of where.values()) h += v - 1;
    return h;
  }
  // best-first search: a short way to sort the tubes (null if none within the node limit)
  function solve(st0, limit = 60000) {
    const start = clone(st0);
    start.moves = 0;
    if (won(start)) return [];
    const seen = new Set([key(start)]);
    const heap = [];
    const push = (n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const r = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, rr = l + 1; let m = i; if (l < heap.length && heap[l].f < heap[m].f) m = l; if (rr < heap.length && heap[rr].f < heap[m].f) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return r;
    };
    push({ st: start, path: [], f: score(start) });
    let nodes = 0;
    while (heap.length && nodes < limit) {
      const cur = pop();
      nodes++;
      for (const [a, b] of moves(cur.st)) {
        const nx = clone(cur.st);
        pour(nx, a, b);
        const k = key(nx);
        if (seen.has(k)) continue;
        seen.add(k);
        const path = cur.path.concat([[a, b]]);
        if (won(nx)) return path;
        push({ st: nx, path, f: score(nx) * 1.6 + path.length * 0.4 });
      }
    }
    return null;
  }
  // a level: n colours of C units shuffled into n tubes, plus spare tubes (some small or locked); solvable by solve()
  function build(spec) {
    const C = spec.C || 4;
    for (let tries = 0; tries < 60; tries++) {
      const rng = seeded((spec.seed >>> 0) + tries * 7919);
      const units = [];
      for (let c = 0; c < spec.n; c++) for (let i = 0; i < C; i++) units.push(c);
      shuffle(units, rng);
      const tubes = [];
      for (let t = 0; t < spec.n; t++) tubes.push({ cap: C, u: units.slice(t * C, t * C + C), h: [], lock: 0 });
      // no tube may start sorted or nearly so
      if (tubes.some((t) => topRun(t) >= (spec.n > 3 ? C - 1 : C))) continue;
      for (const sp of spec.spares || [{ cap: C }, { cap: C }]) tubes.push({ cap: sp.cap || C, u: [], h: [], lock: sp.lock || 0 });
      for (const t of tubes) t.h = t.u.map((_, i) => !!spec.hidden && i < t.u.length - 1);
      const st = { C, n: spec.n, moves: 0, tubes };
      const sol = solve(st, spec.limit || 60000);
      if (!sol) continue;
      st.par = sol.length;
      st.solution = sol;
      return st;
    }
    return null;
  }

  const API = { seeded, shuffle, top, topRun, full, doneCount, won, canPour, pour, clone, moves, stuck, solve, build, score };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NCS_CORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
