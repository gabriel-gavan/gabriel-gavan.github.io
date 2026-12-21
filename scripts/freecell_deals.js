// Neon FreeCell: finds the deals for the Voyage. For each number of free cells (4, 3 and 2) it tries numbered deals in order
// with a best-first search and keeps the ones it wins, with the number of moves it needed (the par for the star goals).
// Moves count as in the game: a sequence moved in one go is one move, and safe cards go home on their own for free.
//   node scripts/freecell_deals.js            -> writes games/Neon FreeCell/deal-list.js
//   node scripts/freecell_deals.js test 4 30  -> tries deals 1-30 with 4 free cells and prints the results
const fs = require('fs');
const path = require('path');
require(path.join(__dirname, '..', 'games', 'Neon FreeCell', 'deal.js'));
const { deal, rank, suit, red } = globalThis.NFC_DEAL;

// a position: cols (8 arrays, last = top), cells (array of card or -1), found (4 counts)
function canStack(c, onto) { return rank(onto) === rank(c) + 1 && red(onto) !== red(c); }
// the safe cards go home: a card is safe when both foundations of the other colour already hold the card below it
function autoHome(s) {
  let moved = true;
  while (moved) {
    moved = false;
    const safe = (c) => {
      const r = rank(c);
      if (s.found[suit(c)] !== r) return false;
      if (r <= 1) return true;
      const opp = red(c) ? [0, 3] : [1, 2];
      return s.found[opp[0]] >= r && s.found[opp[1]] >= r;
    };
    for (let i = 0; i < s.cells.length; i++) {
      const c = s.cells[i];
      if (c >= 0 && safe(c)) { s.found[suit(c)]++; s.cells[i] = -1; moved = true; }
    }
    for (const col of s.cols) {
      if (col.length && safe(col[col.length - 1])) { s.found[suit(col.pop())]++; moved = true; }
    }
  }
}
// how many cards can move together: (free cells + 1) * 2 ^ (empty columns, not counting the target)
function capacity(s, toEmpty) {
  const fc = s.cells.filter((c) => c < 0).length;
  let ec = s.cols.filter((c) => !c.length).length;
  if (toEmpty) ec--;
  return (fc + 1) * Math.pow(2, Math.max(0, ec));
}
// the length of the ordered run (going down, alternate colours) at the top of a column
function runLen(col) {
  let k = col.length ? 1 : 0;
  while (k < col.length && canStack(col[col.length - k], col[col.length - k - 1])) k++;
  return k;
}
function key(s) {
  return s.found.join(',') + '|' + s.cells.filter((c) => c >= 0).sort((a, b) => a - b).join(',') + '|' + s.cols.map((c) => c.join('.')).sort().join('/');
}
function clone(s) { return { cols: s.cols.map((c) => c.slice()), cells: s.cells.slice(), found: s.found.slice() }; }
function moves(s) {
  const out = [];
  const empties = [];
  s.cols.forEach((c, i) => { if (!c.length) empties.push(i); });
  const freeCell = s.cells.indexOf(-1);
  // to a foundation
  s.cells.forEach((c, i) => { if (c >= 0 && s.found[suit(c)] === rank(c)) out.push({ from: 'cell', i, to: 'found' }); });
  s.cols.forEach((col, i) => { if (col.length && s.found[suit(col[col.length - 1])] === rank(col[col.length - 1])) out.push({ from: 'col', i, to: 'found' }); });
  // column to column (the part of the top run that fits; to an empty column, the longest part that can move)
  s.cols.forEach((col, i) => {
    if (!col.length) return;
    const run = runLen(col);
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const tgt = s.cols[j];
      if (tgt.length) {
        const top = tgt[tgt.length - 1];
        const k = rank(top) - rank(col[col.length - 1]); // cards needed to fit
        if (k < 1 || k > run) continue;
        if (!canStack(col[col.length - k], top)) continue;
        if (k > capacity(s, false)) continue;
        out.push({ from: 'col', i, to: 'col', j, n: k });
      } else if (j === empties[0]) { // all empty columns are the same: try the first only
        if (run === col.length) continue; // moving a whole column to an empty one gains nothing
        const n = Math.min(run, capacity(s, true));
        out.push({ from: 'col', i, to: 'col', j, n });
        if (n > 1) out.push({ from: 'col', i, to: 'col', j, n: 1 });
      }
    }
  });
  // cell to column
  s.cells.forEach((c, i) => {
    if (c < 0) return;
    let toEmpty = false;
    for (let j = 0; j < 8; j++) {
      const tgt = s.cols[j];
      if (!tgt.length) { if (!toEmpty) { toEmpty = true; out.push({ from: 'cell', i, to: 'col', j }); } continue; }
      if (canStack(c, tgt[tgt.length - 1])) out.push({ from: 'cell', i, to: 'col', j });
    }
  });
  // column to a free cell
  if (freeCell >= 0) s.cols.forEach((col, i) => { if (col.length) out.push({ from: 'col', i, to: 'cell', j: freeCell }); });
  return out;
}
function apply(s, m) {
  const t = clone(s);
  let cards;
  if (m.from === 'cell') { cards = [t.cells[m.i]]; t.cells[m.i] = -1; }
  else cards = t.cols[m.i].splice(t.cols[m.i].length - (m.to === 'col' ? m.n : 1));
  if (m.to === 'found') t.found[suit(cards[0])]++;
  else if (m.to === 'cell') t.cells[m.j] = cards[0];
  else t.cols[m.j].push(...cards);
  autoHome(t);
  return t;
}
// how far from a win (lower is better): cards not home, cards lying on a lower card of their column, used cells, no empty columns
function h(s) {
  let v = (52 - s.found[0] - s.found[1] - s.found[2] - s.found[3]) * 2;
  for (const col of s.cols) {
    if (!col.length) { v -= 3; continue; }
    let min = 99;
    for (let k = 0; k < col.length; k++) {
      const r = rank(col[k]);
      if (r > min) v += 2; // lies on (blocks) a lower card
      if (k > 0 && !canStack(col[k], col[k - 1])) v += 1;
      if (r < min) min = r;
    }
  }
  v += s.cells.filter((c) => c >= 0).length * 2;
  return v;
}
function solve(n, cells, limit = 200000, gw = 0.5) {
  const start = { cols: deal(n), cells: new Array(cells).fill(-1), found: [0, 0, 0, 0] };
  autoHome(start);
  const heap = [];
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].f <= e.f) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mf = last.f;
        if (l < heap.length && heap[l].f < mf) { m = l; mf = heap[l].f; }
        if (r < heap.length && heap[r].f < mf) m = r;
        if (m === i) break;
        heap[i] = heap[m]; i = m;
      }
      heap[i] = last;
    }
    return top;
  };
  const seen = new Set([key(start)]);
  push({ s: start, g: 0, f: h(start), parent: null, m: null });
  let nodes = 0;
  while (heap.length) {
    const e = pop();
    if (e.s.found.every((x) => x === 13)) {
      const path = [];
      for (let x = e; x.parent; x = x.parent) path.push(x.m);
      return { won: true, moves: e.g, nodes, path: path.reverse() };
    }
    if (++nodes > limit) break;
    for (const m of moves(e.s)) {
      const t = apply(e.s, m);
      const k = key(t);
      if (seen.has(k)) continue;
      seen.add(k);
      push({ s: t, g: e.g + 1, f: h(t) + (e.g + 1) * gw, parent: e, m });
    }
  }
  return { won: false, moves: 0, nodes };
}

if (require.main === module) {
  if (process.argv[2] === 'test') {
    const cells = +process.argv[3] || 4, count = +process.argv[4] || 20;
    let won = 0, t0 = Date.now();
    for (let n = 1; n <= count; n++) {
      const r = solve(n, cells);
      if (r.won) won++;
      console.log(n, r.won, r.moves, r.nodes);
    }
    console.log(`${won}/${count} won with ${cells} cells, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } else {
    // the Voyage: 4 cells for ports 1-2, 3 for 3-4, 2 for 5-6 (30 deals each), plus a pool of 4-cell deals for the Daily
    const want = { 4: 120, 3: 30, 2: 30 };
    const out = {};
    const t0 = Date.now();
    for (const cells of [4, 3, 2]) {
      const list = [];
      // each cell count starts at its own deal numbers, so the ports never share a deal
      for (let n = { 4: 1, 3: 2001, 2: 4001 }[cells]; list.length < want[cells]; n++) {
        if (n === 11982) continue; // the famous deal no one can win
        const r = solve(n, cells, cells === 2 ? 400000 : 200000);
        if (r.won) list.push([n, r.moves]);
        if (n % 20 === 0) console.log(`${cells} cells: ${list.length}/${want[cells]} at deal ${n}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
      out['c' + cells] = list;
      console.log(`${cells} cells: done`);
    }
    const file = path.join(__dirname, '..', 'games', 'Neon FreeCell', 'deal-list.js');
    const body = Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n');
    fs.writeFileSync(file, `// Generated by scripts/freecell_deals.js: numbered deals won by its solver, as [deal number, solver moves],\n// for 4, 3 and 2 free cells.\nwindow.NFC_DEALS = {\n${body}\n};\n`);
    console.log('wrote', file);
  }
}
module.exports = { solve, moves, apply, autoHome, capacity, runLen };
