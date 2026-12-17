// Neon Bolts & Nuts: the rules. Bolts hold coloured nuts (bottom first); move the top nuts of one colour onto the same colour or onto an empty bolt.
// A bolt is done when it is full of one colour. Steel plates cover bolts until enough bolts are done; a padlocked bolt opens when its colour is done;
// short screws hold fewer nuts and must end empty; rusty nuts hide their colour until they are on top.
// Used by main.js in the browser and by scripts/boltsnuts_sim.js in Node.
(function (root) {
  'use strict';
  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // a state: { C: nuts per colour, n: colours, bolts: [{ cap, u: [colours], h: [rusty], lock: plates count, key: padlock colour or -1 }] }
  const top = (t) => t.u[t.u.length - 1];
  function topRun(t) { let k = 0; const c = top(t); for (let i = t.u.length - 1; i >= 0 && t.u[i] === c; i--) k++; return k; }
  const full = (st, t) => t.cap === st.C && t.u.length === st.C && t.u.every((c) => c === t.u[0]);
  const doneCount = (st) => st.bolts.filter((t) => full(st, t)).length;
  const won = (st) => doneCount(st) === st.n;
  const blocked = (t) => t.lock > 0 || t.key >= 0;
  // how many nuts a move from a to b takes (0: not allowed)
  function canMove(st, a, b) {
    if (a === b) return 0;
    const A = st.bolts[a], B = st.bolts[b];
    if (blocked(A) || blocked(B) || !A.u.length || B.u.length >= B.cap) return 0;
    if (B.u.length && top(B) !== top(A)) return 0;
    if (full(st, A)) return 0;
    return Math.min(topRun(A), B.cap - B.u.length);
  }
  // plates and padlocks that open now
  function release(st) {
    const d = doneCount(st);
    const doneCols = new Set(st.bolts.filter((t) => full(st, t)).map((t) => t.u[0]));
    const opened = [];
    st.bolts.forEach((t, i) => {
      if (t.lock && d >= t.lock) { t.lock = 0; t.h = t.h.map((x, k) => x && k < t.u.length - 1); opened.push(['plate', i]); }
      if (t.key >= 0 && doneCols.has(t.key)) { t.key = -1; t.h = t.h.map((x, k) => x && k < t.u.length - 1); opened.push(['lock', i]); }
    });
    return opened;
  }
  function move(st, a, b) {
    const k = canMove(st, a, b);
    if (!k) return 0;
    const A = st.bolts[a], B = st.bolts[b];
    for (let i = 0; i < k; i++) { B.u.push(A.u.pop()); A.h.pop(); B.h.push(false); }
    if (A.h.length && !blocked(A)) A.h[A.h.length - 1] = false; // the new top shows its colour
    release(st);
    st.moves++;
    return k;
  }
  function clone(st) {
    return { C: st.C, n: st.n, moves: st.moves, par: st.par, bolts: st.bolts.map((t) => ({ cap: t.cap, u: t.u.slice(), h: t.h.slice(), lock: t.lock, key: t.key })) };
  }
  // useful moves only: never a whole one-colour bolt onto an empty one, never off a done bolt
  function moves(st) {
    const out = [];
    for (let a = 0; a < st.bolts.length; a++) {
      const A = st.bolts[a];
      if (!A.u.length || blocked(A)) continue;
      const uniform = A.u.every((c) => c === A.u[0]);
      let emptyTried = false;
      for (let b = 0; b < st.bolts.length; b++) {
        const k = canMove(st, a, b);
        if (!k) continue;
        const B = st.bolts[b];
        if (!B.u.length) {
          if (uniform && A.cap >= B.cap) continue;
          if (emptyTried && B.cap === st.C) continue; // empty bolts of the same size are the same move
          if (B.cap === st.C) emptyTried = true;
        }
        out.push([a, b, k]);
      }
    }
    return out;
  }
  const stuck = (st) => !won(st) && moves(st).length === 0;
  function key(st) {
    return st.bolts.map((t) => t.cap + (t.lock ? 'P' + t.lock : '') + (t.key >= 0 ? 'K' + t.key : '') + ':' + t.u.join('.')).sort().join('|');
  }
  // how far from sorted: colour changes on bolts plus colours spread over several bolts
  function score(st) {
    let h = 0;
    const where = new Map();
    for (const t of st.bolts) {
      for (let i = 1; i < t.u.length; i++) if (t.u[i] !== t.u[i - 1]) h++;
      if (t.cap < st.C) h += t.u.length; // short screws must end empty
      if (blocked(t)) h += 1.5;
      for (const c of new Set(t.u)) where.set(c, (where.get(c) || 0) + 1);
      if (t.u.length) { const b = t.u[0]; for (const c of t.u) if (c !== b) h += 0.5; }
    }
    for (const v of where.values()) h += v - 1;
    return h;
  }
  // best-first search: a short way to sort the nuts (null if none within the node limit)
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
        move(nx, a, b);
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
  // a level: n colours of C nuts shuffled onto n bolts, plus spare bolts. spec.plates: plate counts for loaded bolts (from the back);
  // spec.keys: how many loaded bolts get a padlock; a spare with key: true gets one too. Solvable by solve().
  function build(spec) {
    const C = spec.C || 4;
    for (let tries = 0; tries < 80; tries++) {
      const rng = seeded((spec.seed >>> 0) + tries * 7919);
      const units = [];
      for (let c = 0; c < spec.n; c++) for (let i = 0; i < C; i++) units.push(c);
      shuffle(units, rng);
      const bolts = [];
      for (let t = 0; t < spec.n; t++) bolts.push({ cap: C, u: units.slice(t * C, t * C + C), h: [], lock: 0, key: -1 });
      // no bolt may start sorted or nearly so
      if (bolts.some((t) => topRun(t) >= (spec.n > 3 ? C - 1 : C))) continue;
      // plates over loaded bolts
      (spec.plates || []).forEach((n, k) => { const t = bolts[spec.n - 1 - k]; if (t) t.lock = n; });
      for (const sp of spec.spares || [{ cap: C }, { cap: C }]) bolts.push({ cap: sp.cap || C, u: [], h: [], lock: sp.lock || 0, key: sp.key ? -2 : -1 });
      // padlocks: on loaded bolts from the front, and on spares marked key; the colour must lie on bolts that are free
      const keyed = [];
      for (let k = 0; k < (spec.keys || 0); k++) { const t = bolts[k]; if (t && !t.lock) keyed.push(t); }
      for (const t of bolts) if (t.key === -2) keyed.push(t);
      let ok = true;
      for (const t of keyed) {
        const inBlocked = new Set();
        for (const b of bolts) if (b.lock || b.key !== -1 || keyed.includes(b)) for (const c of b.u) inBlocked.add(c);
        const free = [];
        for (let c = 0; c < spec.n; c++) if (!inBlocked.has(c)) free.push(c);
        if (!free.length) { ok = false; break; }
        t.key = free[Math.floor(rng() * free.length)];
      }
      if (!ok) continue;
      for (const t of bolts) t.h = t.u.map((_, i) => !!spec.hidden && (i < t.u.length - 1 || blocked(t)));
      const st = { C, n: spec.n, moves: 0, bolts };
      const sol = solve(st, spec.limit || 60000);
      if (!sol) continue;
      st.par = sol.length;
      st.solution = sol;
      return st;
    }
    return null;
  }

  const API = { seeded, shuffle, top, topRun, full, doneCount, won, blocked, canMove, move, release, clone, moves, stuck, solve, build, score };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NBN_CORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
