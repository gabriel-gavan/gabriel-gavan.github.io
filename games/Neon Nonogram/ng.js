// Neon Nonogram: the rules. A puzzle is a W x H picture; each row and column has clues, the lengths of its runs of filled cells.
// Cells: -1 unknown, 0 empty, 1 filled. The line solver finds every cell that all placements of a line's runs agree on,
// and a puzzle is fair when solving line by line fills it completely (cells "given" at the start make that true).
(function () {
  'use strict';
  function seeded(seed) {
    let s = seed >>> 0 || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // the runs of a line of 0/1
  function clues(line) {
    const out = [];
    let run = 0;
    for (const v of line) { if (v === 1) run++; else if (run) { out.push(run); run = 0; } }
    if (run) out.push(run);
    return out;
  }
  // the cells of one line that every placement of its runs agrees on; null when no placement fits
  function solveLine(cl, cells) {
    const n = cells.length, k = cl.length;
    // zeros[i]: how many cells in [0, i) are known empty (a run cannot cover them); ones likewise for filled
    const zeros = new Int16Array(n + 1), ones = new Int16Array(n + 1);
    for (let i = 0; i < n; i++) { zeros[i + 1] = zeros[i] + (cells[i] === 0); ones[i + 1] = ones[i] + (cells[i] === 1); }
    const canFill = (a, b) => zeros[b] - zeros[a] === 0; // cells [a, b) may all be filled
    const canEmpty = (a, b) => ones[b] - ones[a] === 0;
    // fw[j][i]: the first j runs fit in [0, i) with every other cell of it empty; bw[j][i]: runs j.. fit in [i, n)
    const fw = [], bw = [];
    for (let j = 0; j <= k; j++) { fw.push(new Uint8Array(n + 1)); bw.push(new Uint8Array(n + 2)); }
    for (let i = 0; i <= n; i++) fw[0][i] = canEmpty(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const L = cl[j - 1];
      for (let i = 1; i <= n; i++) {
        let ok = cells[i - 1] !== 1 && fw[j][i - 1];
        const s = i - L;
        if (!ok && s >= 0 && canFill(s, i)) {
          if (s === 0) ok = j === 1;
          else ok = cells[s - 1] !== 1 && fw[j - 1][s - 1];
        }
        fw[j][i] = ok ? 1 : 0;
      }
    }
    for (let i = n; i >= 0; i--) bw[k][i] = canEmpty(i, n) ? 1 : 0;
    bw[k][n + 1] = 1;
    for (let j = k - 1; j >= 0; j--) {
      const L = cl[j];
      for (let i = n - 1; i >= 0; i--) {
        let ok = cells[i] !== 1 && bw[j][i + 1];
        const e = i + L;
        if (!ok && e <= n && canFill(i, e)) {
          if (e === n) ok = j === k - 1;
          else ok = cells[e] !== 1 && bw[j + 1][e + 1];
        }
        bw[j][i] = ok ? 1 : 0;
      }
    }
    if (!fw[k][n]) return null;
    const mayEmpty = new Uint8Array(n), fillCount = new Int16Array(n + 1);
    for (let c = 0; c < n; c++) {
      if (cells[c] === 1) continue;
      for (let j = 0; j <= k; j++) if (fw[j][c] && bw[j][c + 1]) { mayEmpty[c] = 1; break; }
    }
    for (let j = 0; j < k; j++) {
      const L = cl[j];
      for (let s = 0; s + L <= n; s++) {
        if (!canFill(s, s + L)) continue;
        const left = s === 0 ? j === 0 : cells[s - 1] !== 1 && fw[j][s - 1];
        if (!left) continue;
        const e = s + L;
        const right = e === n ? j === k - 1 : cells[e] !== 1 && bw[j + 1][e + 1];
        if (!right) continue;
        fillCount[s]++; fillCount[e]--;
      }
    }
    const out = new Int8Array(n);
    let run = 0;
    for (let c = 0; c < n; c++) {
      run += fillCount[c];
      const f = run > 0, e = !!mayEmpty[c];
      if (!f && !e) return null;
      out[c] = f && e ? -1 : f ? 1 : 0;
      if (cells[c] !== -1 && out[c] !== -1 && out[c] !== cells[c]) return null;
      if (cells[c] !== -1) out[c] = cells[c];
    }
    return out;
  }
  // a puzzle from a picture: { W, H, sol (0/1 per cell, row by row), rows, cols }
  function make(W, H, sol) {
    const rows = [], cols = [];
    for (let y = 0; y < H; y++) rows.push(clues(Array.from({ length: W }, (_, x) => sol[y * W + x])));
    for (let x = 0; x < W; x++) cols.push(clues(Array.from({ length: H }, (_, y) => sol[y * W + x])));
    return { W, H, sol: Int8Array.from(sol), rows, cols };
  }
  const rowOf = (p, g, y) => g.slice(y * p.W, y * p.W + p.W);
  const colOf = (p, g, x) => { const a = new Int8Array(p.H); for (let y = 0; y < p.H; y++) a[y] = g[y * p.W + x]; return a; };
  // solve line by line from what is known; returns { g, solved, ok }
  function solve(p, known) {
    const g = Int8Array.from(known);
    let changed = true, ok = true;
    const dirtyR = new Uint8Array(p.H).fill(1), dirtyC = new Uint8Array(p.W).fill(1);
    while (changed && ok) {
      changed = false;
      for (let y = 0; y < p.H && ok; y++) {
        if (!dirtyR[y]) continue;
        dirtyR[y] = 0;
        const r = solveLine(p.rows[y], rowOf(p, g, y));
        if (!r) { ok = false; break; }
        for (let x = 0; x < p.W; x++) if (g[y * p.W + x] !== r[x]) { g[y * p.W + x] = r[x]; dirtyC[x] = 1; changed = true; }
      }
      for (let x = 0; x < p.W && ok; x++) {
        if (!dirtyC[x]) continue;
        dirtyC[x] = 0;
        const c = solveLine(p.cols[x], colOf(p, g, x));
        if (!c) { ok = false; break; }
        for (let y = 0; y < p.H; y++) if (g[y * p.W + x] !== c[y]) { g[y * p.W + x] = c[y]; dirtyR[y] = 1; changed = true; }
      }
    }
    return { g, ok, solved: ok && g.every((v) => v !== -1) };
  }
  // the fewest start cells that make the puzzle solvable line by line (greedy, then pruned)
  function givens(p, seed) {
    const rng = seeded(seed);
    const known = new Int8Array(p.W * p.H).fill(-1);
    const giv = [];
    for (let guard = 0; guard < p.W * p.H; guard++) {
      const r = solve(p, known);
      if (r.solved) break;
      // a filled cell in the line with the most unknown cells, so it tells the most
      let best = -1, bestScore = -1;
      for (let i = 0; i < r.g.length; i++) {
        if (r.g[i] !== -1) continue;
        const x = i % p.W, y = Math.floor(i / p.W);
        let ur = 0, uc = 0;
        for (let a = 0; a < p.W; a++) ur += r.g[y * p.W + a] === -1;
        for (let a = 0; a < p.H; a++) uc += r.g[a * p.W + x] === -1;
        const score = Math.max(ur, uc) + (p.sol[i] ? 2 : 0) + rng();
        if (score > bestScore) { bestScore = score; best = i; }
      }
      known[best] = p.sol[best];
      giv.push(best);
    }
    // drop the ones that are not needed
    for (let i = giv.length - 1; i >= 0; i--) {
      const c = giv[i];
      known[c] = -1;
      if (solve(p, known).solved) giv.splice(i, 1);
      else known[c] = p.sol[c];
    }
    return giv.sort((a, b) => a - b);
  }
  // the next cells a player can work out from what they know: [{ i, v }] from the line with the most news
  function deduce(p, g) {
    let best = null;
    const tryLine = (cells, idx) => {
      const r = solveLine(cells.cl, cells.v);
      if (!r) return;
      const news = [];
      for (let a = 0; a < r.length; a++) if (cells.v[a] === -1 && r[a] !== -1) news.push({ i: idx(a), v: r[a] });
      if (news.length && (!best || news.filter((n) => n.v).length > best.filter((n) => n.v).length)) best = news;
    };
    for (let y = 0; y < p.H; y++) tryLine({ cl: p.rows[y], v: rowOf(p, g, y) }, (a) => y * p.W + a);
    for (let x = 0; x < p.W; x++) tryLine({ cl: p.cols[x], v: colOf(p, g, x) }, (a) => a * p.W + x);
    return best || [];
  }
  // a row is done when its filled cells are all found
  function lineDone(p, g, horiz, k) {
    const n = horiz ? p.W : p.H;
    for (let a = 0; a < n; a++) {
      const i = horiz ? k * p.W + a : a * p.W + k;
      if (p.sol[i] === 1 && g[i] !== 1) return false;
    }
    return true;
  }
  const won = (p, g) => p.sol.every((v, i) => v !== 1 || g[i] === 1);
  // a picture stored as rows of letters ('.' empty, 'a'.. a palette colour), separated by '/'
  function decode(px) {
    const rows = px.split('/'), H = rows.length, W = rows[0].length;
    const sol = [], col = [];
    for (const r of rows) for (const ch of r) { sol.push(ch === '.' ? 0 : 1); col.push(ch === '.' ? -1 : ch.charCodeAt(0) - 97); }
    return { W, H, sol, col };
  }
  // mirrored left to right (the daily and rush puzzles reuse campaign pictures this way)
  function mirror(px) { return px.split('/').map((r) => r.split('').reverse().join('')).join('/'); }
  (typeof window !== "undefined" ? window : globalThis).NNG_CORE = { seeded, clues, solveLine, make, solve, givens, deduce, lineDone, won, decode, mirror };
  if (typeof module !== "undefined") module.exports = globalThis.NNG_CORE || window.NNG_CORE;
})();
