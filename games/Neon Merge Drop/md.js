// Neon Merge Drop: the rules, shared by the game (window.NMD_CORE) and the balancing script (scripts/merge_drop_sim.js).
// The board stands upright: cols x rows cells, row 0 at the bottom; cell i = r * cols + c.
// A cell holds null, a number block { id, k: 'n', v }, a crate { id, k: 'c' } or a wall { k: 'w' } (part of the machine, never moves).
// A dropped block falls (with gravity: g = -1 down, +1 up) to the last free cell of its column. Every block that lands or
// moves touches its neighbours: all equal numbers next to it merge into it (one neighbour doubles it, two make x4, three x8),
// crates next to a merge break, the rest falls again, and so on until nothing moves.
(function () {
  'use strict';
  let nextId = 1;
  const tile = (k, v) => (k === 'w' ? { k: 'w' } : { id: nextId++, k, v });

  function create(cols, rows, opts = {}) {
    const st = { cols, rows, g: -1, cells: new Array(cols * rows).fill(null) };
    for (const w of opts.walls || []) st.cells[w.r * cols + w.c] = tile('w');
    for (const t of opts.start || []) st.cells[t.r * cols + t.c] = tile(t.k || 'n', t.v);
    return st;
  }
  const clone = (st) => ({ cols: st.cols, rows: st.rows, g: st.g, cells: st.cells.map((t) => (t ? { ...t } : null)) });
  const rc = (st, i) => ({ r: Math.floor(i / st.cols), c: i % st.cols });
  function neighbours(st, i) {
    const { r, c } = rc(st, i), out = [];
    if (r > 0) out.push(i - st.cols);
    if (r < st.rows - 1) out.push(i + st.cols);
    if (c > 0) out.push(i - 1);
    if (c < st.cols - 1) out.push(i + 1);
    return out;
  }
  // where a block dropped into column c comes to rest (-1 when the column is full)
  function landing(st, c) {
    const down = st.g < 0;
    let r = down ? st.rows - 1 : 0;
    const step = down ? -1 : 1;
    if (st.cells[r * st.cols + c]) return -1;
    while (true) {
      const nr = r + step;
      if (nr < 0 || nr >= st.rows || st.cells[nr * st.cols + c]) break;
      r = nr;
    }
    return r * st.cols + c;
  }
  const canDrop = (st, c) => landing(st, c) >= 0;
  const openCols = (st) => { const out = []; for (let c = 0; c < st.cols; c++) if (canDrop(st, c)) out.push(c); return out; };

  // everything that can fall falls (walls split a column into parts); returns the moves { id, from, to }
  function settle(st) {
    const moves = [];
    const down = st.g < 0;
    for (let c = 0; c < st.cols; c++) {
      let dest = down ? 0 : st.rows - 1;
      const step = down ? 1 : -1;
      for (let r = dest; r >= 0 && r < st.rows; r += step) {
        const i = r * st.cols + c, t = st.cells[i];
        if (!t) continue;
        if (t.k === 'w') { dest = r + step; continue; }
        const j = dest * st.cols + c;
        if (j !== i) { st.cells[j] = t; st.cells[i] = null; moves.push({ id: t.id, from: i, to: j }); }
        dest += step;
      }
    }
    return moves;
  }

  // merges and falls after blocks land at the cells in `active`; returns the steps for the animation and the points
  function resolve(st, active) {
    const steps = [];
    let score = 0, merges = 0, crates = 0, chain = 0, top = 0;
    let act = new Set(active.map((i) => st.cells[i] && st.cells[i].id).filter(Boolean));
    for (let guard = 0; guard < 200; guard++) {
      // the first active block with equal neighbours merges them in
      let done = false;
      const where = new Map();
      st.cells.forEach((t, i) => { if (t && t.id) where.set(t.id, i); });
      // bigger values first, so a chain builds where the player expects it
      const order = [...act].filter((id) => where.has(id)).sort((a, b) => st.cells[where.get(b)].v - st.cells[where.get(a)].v || where.get(a) - where.get(b));
      for (const id of order) {
        const i = where.get(id), t = st.cells[i];
        if (t.k !== 'n') continue;
        const same = neighbours(st, i).filter((j) => st.cells[j] && st.cells[j].k === 'n' && st.cells[j].v === t.v);
        if (!same.length) continue;
        const v = t.v * 2 ** same.length;
        const gone = same.map((j) => ({ id: st.cells[j].id, at: j }));
        for (const j of same) st.cells[j] = null;
        // crates next to the merge (or next to a block that went into it) break
        const broke = [];
        for (const j of new Set([i, ...same].flatMap((x) => neighbours(st, x)))) {
          const ct = st.cells[j];
          if (ct && ct.k === 'c') { broke.push({ id: ct.id, at: j }); st.cells[j] = null; }
        }
        t.v = v;
        score += v;
        merges += same.length;
        crates += broke.length;
        top = Math.max(top, v);
        chain++;
        steps.push({ type: 'merge', id: t.id, at: i, v, gone, broke });
        done = true;
        break;
      }
      if (!done) break;
      const moves = settle(st);
      if (moves.length) steps.push({ type: 'fall', moves });
      // the merged block and everything that moved may merge again
      const next = new Set([steps.filter((s) => s.type === 'merge').pop().id, ...moves.map((m) => m.id)]);
      act = new Set([...act, ...next].filter((id) => st.cells.some((x) => x && x.id === id)));
    }
    return { steps, score, merges, crates, chain, top };
  }

  // drop a block of value v into column c; null when the column is full
  function drop(st, c, v) {
    const i = landing(st, c);
    if (i < 0) return null;
    const t = tile('n', v);
    st.cells[i] = t;
    const res = resolve(st, [i]);
    res.land = i;
    res.id = t.id;
    return res;
  }
  // gravity turns round: everything falls the other way, then merges
  function flip(st) {
    st.g = -st.g;
    const moves = settle(st);
    const res = resolve(st, moves.map((m) => m.to));
    res.steps.unshift({ type: 'fall', moves });
    return res;
  }

  const maxTile = (st) => st.cells.reduce((m, t) => (t && t.k === 'n' ? Math.max(m, t.v) : m), 0);
  const empties = (st) => st.cells.reduce((n, t) => n + (t ? 0 : 1), 0);
  const cratesLeft = (st) => st.cells.reduce((n, t) => n + (t && t.k === 'c' ? 1 : 0), 0);

  // the next block: 2 up to a ceiling that grows with the biggest block on the board, small ones more often
  function nextValue(st, rng) {
    const top = Math.max(8, maxTile(st));
    const K = Math.max(3, Math.min(10, Math.round(Math.log2(top)) - 3));
    let sum = 0;
    const w = [];
    for (let k = 1; k <= K; k++) { const x = (K - k + 1) ** 1.2; w.push(x); sum += x; }
    let r = rng() * sum;
    for (let k = 1; k <= K; k++) { r -= w[k - 1]; if (r <= 0) return 2 ** k; }
    return 2 ** K;
  }

  // ---------- the bot (for par, move limits and the tests) ----------
  const lg = (v) => Math.log2(v);
  function evaluate(st) {
    let e = 0;
    const top = maxTile(st);
    e += lg(top || 1) * 60;
    let blocks = 0;
    for (let i = 0; i < st.cells.length; i++) {
      const t = st.cells[i];
      if (!t) continue;
      if (t.k === 'w') continue;
      blocks++;
      const { r, c } = rc(st, i);
      // high stacks are dangerous; the higher a block sits (with gravity), the worse
      const h = st.g < 0 ? r : st.rows - 1 - r;
      e -= h * h * 0.9;
      if (t.k === 'c') { e -= 6; continue; }
      // neighbours with close values can be merged soon
      for (const j of neighbours(st, i)) {
        const u = st.cells[j];
        if (!u || u.k !== 'n' || j < i) continue;
        const d = Math.abs(lg(t.v) - lg(u.v));
        e += d === 1 ? 3 : -d * 2.2;
      }
    }
    e -= blocks * 4;
    // full columns are a real danger
    const open = openCols(st).length;
    if (open === 0) e -= 5000;
    else if (open < st.cols / 2) e -= (st.cols - open) * 40;
    return e;
  }
  function bestColumn(st, v, next) {
    let best = -1, bestE = -Infinity;
    for (const c of openCols(st)) {
      const a = clone(st);
      const r = drop(a, c, v);
      let e = r.score * 0.15;
      if (next) {
        let e2 = -Infinity;
        for (const c2 of openCols(a)) {
          const b = clone(a);
          const r2 = drop(b, c2, next);
          e2 = Math.max(e2, evaluate(b) + r2.score * 0.1);
        }
        e += e2 === -Infinity ? -9000 : e2;
      } else e += evaluate(a);
      if (e > bestE) { bestE = e; best = c; }
    }
    return best;
  }

  const api = { create, clone, tile, landing, canDrop, openCols, settle, resolve, drop, flip, maxTile, empties, cratesLeft, nextValue, evaluate, bestColumn, neighbours };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.NMD_CORE = api;
})();
