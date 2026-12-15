// Plays every Neon Hex Block Fit level with a simple greedy bot, to check that the move limits are fair.
// Usage: node scripts/hex_sim.js [--runs=20] [--level=2-5] [--ch=3]
// Prints, per level: how often the bot wins, the moves it needs (median) and how often it would get 3 stars.
// The rules here must match main.js (placePiece / resolveLines / hitCell).
'use strict';
const path = require('path');
const dir = path.join(__dirname, '..', 'games', 'Neon Hex Block Fit');
const H = require(path.join(dir, 'hex.js'));
const { LEVELS, starsFor } = require(path.join(dir, 'levels.js'));

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const RUNS = +(args.runs || 20);
if (args.free) for (const L of LEVELS) L.moves = 80; // to measure the moves a level needs

function play(L, rng) {
  const grid = new Array(H.COUNT).fill(null);
  const honey = new Set(L.honey.map((x) => H.at(x.q, x.r)));
  const jewels = new Set();
  const twin = new Map();
  for (const [a, b] of L.portals) { const ia = H.at(a.q, a.r), ib = H.at(b.q, b.r); twin.set(ia, ib); twin.set(ib, ia); }
  for (const c of L.cells) {
    const i = H.at(c.q, c.r);
    if (c.kind === 'jewel') jewels.add(i); else grid[i] = { kind: c.kind, hp: c.hp || 1 };
  }
  const goalCount = () => L.goal === 'honey' ? honey.size : L.goal === 'ice' ? grid.filter((c) => c && c.kind === 'ice').length : jewels.size;
  let score = 0, lines = 0, combo = 0, since = 0, moves = L.moves;
  const occ = (i) => !!grid[i];
  const pick = () => { let x = rng() * H.SHAPE_W; for (const s of H.SHAPES) { x -= s.w; if (x <= 0) return s; } return H.SHAPES[0]; };
  let tray = [];
  const deal = () => {
    for (let t = 0; t < 40; t++) { tray = [pick(), pick(), pick()]; if (tray.some((s) => H.fitsAnywhere(occ, s))) break; }
  };
  const done = () => L.goal === 'lines' ? lines >= L.target : L.goal === 'score' ? score >= L.target : goalCount() === 0;
  // a move: place, fill portal twins, collect jewels, clear lines
  function apply(g, hn, jw, cells) {
    const placed = cells.slice();
    for (const i of cells) { const j = twin.get(i); if (j != null && !g[j] && !placed.includes(j)) placed.push(j); }
    for (const i of placed) g[i] = { kind: 'brick', sticky: hn.has(i) };
    const full = H.fullLines((i) => !!g[i]);
    const hit = new Set();
    for (const k of full) for (const i of H.LINES[k].cells) hit.add(i);
    let goal = 0;
    for (const i of hit) {
      const c = g[i];
      if (jw.has(i)) { jw.delete(i); goal++; }
      if (c.kind === 'ice' && c.hp > 1) { c.hp--; continue; }
      if (c.sticky) { c.sticky = false; hn.delete(i); goal++; continue; }
      if (c.kind === 'ice') goal++;
      g[i] = null;
    }
    return { placed: placed.length, lines: full.length, cells: hit.size, goal };
  }
  deal();
  let used = 0;
  while (!done()) {
    if (moves <= 0) return { win: false, used };
    // try every piece in every spot; keep the best by a simple score
    let best = null;
    for (let t = 0; t < tray.length; t++) {
      const sh = tray[t];
      if (!sh) continue;
      for (const p of H.placements(occ, sh)) {
        const g = grid.map((c) => c && { ...c }), hn = new Set(honey), jw = new Set(jewels);
        const res = apply(g, hn, jw, p.cells);
        let v = res.lines * 40 + res.goal * 30 + sh.n * 2;
        // stay compact: count filled neighbours of the placed cells, punish lone empty cells
        for (const i of p.cells) {
          const c = H.CELLS[i];
          for (const [dq, dr] of H.DIRS) { const j = H.at(c.q + dq, c.r + dr); if (j < 0 || g[j]) v += 1; }
        }
        let holes = 0;
        for (let i = 0; i < H.COUNT; i++) {
          if (g[i]) continue;
          const c = H.CELLS[i];
          if (H.DIRS.every(([dq, dr]) => { const j = H.at(c.q + dq, c.r + dr); return j < 0 || g[j]; })) holes++;
        }
        v -= holes * 6;
        // near-full lines that hold the goal are worth filling
        if (L.goal !== 'lines' && L.goal !== 'score') {
          const ks = new Set();
          for (const i of p.cells) for (const k of H.LINES_OF[i]) ks.add(k);
          for (const k of ks) {
            const ln = H.LINES[k].cells, f = ln.filter((i) => g[i]).length;
            if (ln.some((i) => hn.has(i) || (g[i] && g[i].kind === 'ice') || jw.has(i))) v += (f / ln.length) ** 2 * 14;
          }
        }
        v += rng() * 0.5;
        if (!best || v > best.v) best = { v, t, p, sh };
      }
    }
    if (!best) return { win: false, used, stuck: true };
    tray[best.t] = null;
    const res = apply(grid, honey, jewels, best.p.cells);
    used++; moves--;
    score += res.placed;
    if (res.lines) {
      since = 0; combo++; lines += res.lines;
      score += Math.round(res.cells * 10 * res.lines * (1 + 0.5 * (combo - 1)));
    } else if (++since >= 3) combo = 0;
    if (!tray.some(Boolean)) deal();
  }
  return { win: true, used, left: moves };
}

let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const out = [], table = [];
for (const L of LEVELS) {
  if (args.level && L.id !== args.level) continue;
  if (args.ch && L.ch !== +args.ch) continue;
  let wins = 0, three = 0, stuck = 0;
  const used = [];
  for (let k = 0; k < RUNS; k++) {
    const r = play(L, rng);
    if (r.win) { wins++; used.push(r.used); if (starsFor(L, r.left) === 3) three++; }
    if (r.stuck) stuck++;
  }
  used.sort((a, b) => a - b);
  const med = used.length ? used[used.length >> 1] : '-';
  const p75 = used.length ? used[Math.min(used.length - 1, Math.floor(used.length * 0.75))] : 0;
  table.push(p75);
  out.push(`${L.id.padEnd(5)} ${L.goal.padEnd(7)} t=${String(L.target || '').padEnd(5)} moves=${String(L.moves).padEnd(3)} win=${Math.round(100 * wins / RUNS)}% med=${med} 3*=${Math.round(100 * three / RUNS)}% stuck=${stuck}`);
}
console.log(out.join('\n'));
if (args.table) console.log('p75: ' + JSON.stringify(table));
