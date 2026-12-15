// Neon 2048: the rules, without any graphics (main.js draws them; scripts/g2048_sim.js tests them in Node).
// A board is n x n cells. A cell is null or a tile { id, k, v }:
//   k 'n': a number tile with value v (2, 4, 8 ...)
//   k 'x': a x2 tile: it merges with any number tile and doubles it
//   k 's': a stone: it never moves and tiles stop against it
// A move slides every tile as far as it goes in one direction; two equal numbers that meet merge into one (once per move).
(function (root) {
  'use strict';
  const DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
  let nextId = 1;
  const tile = (k, v) => ({ id: nextId++, k, v: v || 0 });

  function create(n, start) {
    const cells = new Array(n * n).fill(null);
    for (const s of start || []) cells[s.r * n + s.c] = tile(s.k || 'n', s.v);
    return { n, cells };
  }
  const clone = (st) => ({ n: st.n, cells: st.cells.map((t) => t && { ...t }) });
  const canMerge = (a, b) => (a.k === 'n' && b.k === 'n' && a.v === b.v) || (a.k === 'x' && b.k === 'n') || (a.k === 'n' && b.k === 'x');

  // the cells of each line, starting at the edge the tiles slide towards
  function lines(n, dir) {
    const out = [];
    for (let a = 0; a < n; a++) {
      const line = [];
      for (let b = 0; b < n; b++) {
        if (dir === 'left') line.push(a * n + b);
        else if (dir === 'right') line.push(a * n + (n - 1 - b));
        else if (dir === 'up') line.push(b * n + a);
        else line.push((n - 1 - b) * n + a);
      }
      out.push(line);
    }
    return out;
  }

  // slides the board (in place). Returns what happened, for the animation and the score:
  //   moved: did anything move; slides: [{ id, from, to }]; merges: [{ keep, gone, at, v }]; score: points of this move
  function slide(st, dir) {
    const n = st.n, cells = st.cells;
    const res = { moved: false, slides: [], merges: [], score: 0 };
    for (const line of lines(n, dir)) {
      // a stone splits the line into parts that slide on their own
      let seg = [];
      const flush = () => {
        let put = 0, last = null; // last: the tile at seg[put - 1] that may still merge
        const tiles = seg.map((i) => cells[i]).filter(Boolean);
        const before = seg.map((i) => cells[i]);
        for (const i of seg) cells[i] = null;
        for (const t of tiles) {
          const from = before.indexOf(t);
          if (last && !last.merged && canMerge(last, t)) {
            const at = seg[put - 1];
            const v = last.k === 'x' ? t.v * 2 : t.k === 'x' ? last.v * 2 : last.v * 2;
            // the number tile survives (a x2 tile is used up)
            const keep = last.k === 'x' ? t : last, gone = keep === last ? t : last;
            const x2 = last.k === 'x' || t.k === 'x';
            keep.v = v; keep.k = 'n'; keep.merged = true;
            cells[at] = keep;
            res.merges.push({ keep: keep.id, gone: gone.id, at, v, x2 });
            res.slides.push({ id: t.id, from: seg[from], to: at });
            res.score += v;
            res.moved = true;
            last = keep;
            continue;
          }
          const to = seg[put++];
          cells[to] = t;
          if (to !== seg[from]) res.moved = true;
          res.slides.push({ id: t.id, from: seg[from], to });
          last = t;
        }
        seg = [];
      };
      for (const i of line) {
        if (cells[i] && cells[i].k === 's') { flush(); continue; }
        seg.push(i);
      }
      flush();
    }
    for (const t of cells) if (t) delete t.merged;
    return res;
  }

  const empties = (st) => { const e = []; st.cells.forEach((t, i) => { if (!t) e.push(i); }); return e; };
  // a new tile on a random empty cell: a 2 (or a 4 one time in ten), or now and then a x2 tile
  function spawn(st, rng, x2Chance = 0) {
    const e = empties(st);
    if (!e.length) return null;
    const i = e[Math.floor(rng() * e.length)];
    const roll = rng();
    st.cells[i] = roll < x2Chance ? tile('x') : tile('n', roll < x2Chance + (1 - x2Chance) * 0.9 ? 2 : 4);
    return i;
  }
  function canMove(st) {
    const n = st.n, c = st.cells;
    for (let i = 0; i < n * n; i++) {
      const t = c[i];
      if (!t) return true;
      if (t.k === 's') continue;
      const r = Math.floor(i / n), col = i % n;
      if (col + 1 < n && c[i + 1] && c[i + 1].k !== 's' && canMerge(t, c[i + 1])) return true;
      if (r + 1 < n && c[i + n] && c[i + n].k !== 's' && canMerge(t, c[i + n])) return true;
    }
    return false;
  }
  const maxTile = (st) => st.cells.reduce((m, t) => (t && t.k === 'n' && t.v > m ? t.v : m), 0);

  // a simple player for tests and for measuring the levels: tries each move, averages a few random spawns, keeps the best
  // a snake of weights from one corner: big tiles kept in order along it, plus room to move
  const snakes = new Map();
  function snake(n) {
    if (!snakes.has(n)) {
      const w = new Array(n * n);
      let k = n * n;
      for (let r = 0; r < n; r++) for (let c0 = 0; c0 < n; c0++) { const c = r % 2 ? n - 1 - c0 : c0; w[r * n + c] = Math.pow(4, (k-- ) / n); }
      snakes.set(n, w);
    }
    return snakes.get(n);
  }
  function evaluate(st) {
    const n = st.n, c = st.cells, w = snake(n);
    let best = -Infinity;
    // the best of the 4 corners the snake can start from
    for (let f = 0; f < 4; f++) {
      let v = 0;
      for (let i = 0; i < n * n; i++) {
        const t = c[i];
        if (!t || t.k !== 'n') continue;
        let r = Math.floor(i / n), col = i % n;
        if (f & 1) col = n - 1 - col;
        if (f & 2) r = n - 1 - r;
        v += t.v * w[r * n + col];
      }
      if (v > best) best = v;
    }
    let empty = 0;
    for (const t of c) if (!t) empty++;
    return best * (1 + empty * 0.12);
  }
  // expectimax, two moves deep: my move, every possible new tile, my next move
  function maxNode(st, depth) {
    let best = -1;
    for (const d of Object.keys(DIRS)) {
      const s2 = clone(st);
      if (!slide(s2, d).moved) continue;
      const v = depth > 1 ? chanceNode(s2, depth - 1) : evaluate(s2);
      if (v > best) best = v;
    }
    return best < 0 ? 0 : best;
  }
  function chanceNode(st, depth) {
    const e = empties(st);
    if (!e.length) return maxNode(st, depth);
    let tot = 0;
    // on a roomy board, a spread of empty cells stands in for all of them
    const pick = e.length > 6 ? e.filter((_, k) => k % Math.ceil(e.length / 6) === 0) : e;
    for (const i of pick) {
      for (const [v, p] of [[2, 0.9], [4, 0.1]]) {
        st.cells[i] = { id: 0, k: 'n', v };
        tot += p * maxNode(st, depth);
      }
      st.cells[i] = null;
    }
    return tot / pick.length;
  }
  function bestMove(st) {
    let best = null;
    for (const d of Object.keys(DIRS)) {
      const s2 = clone(st);
      if (!slide(s2, d).moved) continue;
      const v = chanceNode(s2, 2);
      if (!best || v > best.v) best = { v, d };
    }
    return best && best.d;
  }

  const api = { DIRS, create, clone, slide, spawn, canMove, canMerge, empties, maxTile, bestMove, tile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.N2048_CORE = api;
})(typeof window !== 'undefined' ? window : this);
