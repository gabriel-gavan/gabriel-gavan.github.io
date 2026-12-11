// Finds winnable Klondike deals for Neon Solitaire and writes games/Neon Solitaire/deal-list.js.
// Usage: node scripts/solitaire_deals.js
// Each deal is checked by a depth-first solver (with a node limit, so a few winnable deals are missed: that is fine,
// every deal it keeps is proven winnable). For each deal it records the solver's move count (draws included) and
// how much searching it took, which orders the campaign from easy to hard.
'use strict';
const fs = require('fs');
const path = require('path');
require(path.join(__dirname, '..', 'games', 'Neon Solitaire', 'deals.js'));
const { deal, suit, rank, red } = globalThis.NSOL_DEAL;

const NODE_LIMIT = 60000;

// stock cycling: every card that can be brought to the top of the waste, with the draws it takes and the stock/waste after
function reachable(stock, waste, k) {
  const out = [];
  if (waste.length) out.push({ card: waste[waste.length - 1], draws: 0, stock, waste });
  let s = stock.slice(), w = waste.slice();
  const total = s.length + w.length;
  if (!total) return out;
  const seen = new Set([s.join(',') + '|' + w.join(',')]);
  for (let draws = 1; draws < 4 * total + 8; draws++) {
    if (s.length) {
      const n = Math.min(k, s.length);
      for (let i = 0; i < n; i++) w.push(s.pop());
    } else {
      s = w.reverse();
      w = [];
    }
    const key = s.join(',') + '|' + w.join(',');
    if (seen.has(key)) break;
    seen.add(key);
    if (w.length && !out.some((o) => o.card === w[w.length - 1])) out.push({ card: w[w.length - 1], draws, stock: s.slice(), waste: w.slice() });
  }
  return out;
}

function solve(seed, k) {
  const d = deal(seed);
  const start = { tab: d.tab.map((col) => ({ down: col.slice(0, -1), up: col.slice(-1) })), found: [0, 0, 0, 0], stock: d.stock.slice(), waste: [] };
  const seen = new Set();
  let nodes = 0;
  const keyOf = (st) => st.found.join('') + '|' + st.tab.map((c) => c.down.length + ':' + c.up.join('.')).sort().join('/') + '|' + st.stock.join('.') + '|' + st.waste.join('.');
  const clone = (st) => ({ tab: st.tab.map((c) => ({ down: c.down.slice(), up: c.up.slice() })), found: st.found.slice(), stock: st.stock.slice(), waste: st.waste.slice() });
  const fits = (card, col) => {
    if (!col.up.length) return !col.down.length && rank(card) === 12;
    const top = col.up[col.up.length - 1];
    return rank(top) === rank(card) + 1 && red(top) !== red(card);
  };
  const flip = (col) => { if (!col.up.length && col.down.length) col.up.push(col.down.pop()); };
  // safe moves to the foundations are made at once (they never hurt)
  function autoPlay(st) {
    let moves = 0, again = true;
    while (again) {
      again = false;
      const minRed = Math.min(st.found[1], st.found[2]), minBlack = Math.min(st.found[0], st.found[3]);
      const safe = (c) => st.found[suit(c)] === rank(c) && rank(c) <= (red(c) ? minBlack : minRed) + 1;
      for (const col of st.tab) {
        const c = col.up[col.up.length - 1];
        if (c != null && safe(c)) { col.up.pop(); st.found[suit(c)]++; flip(col); moves++; again = true; }
      }
      const w = st.waste[st.waste.length - 1];
      if (w != null && safe(w)) { st.waste.pop(); st.found[suit(w)]++; moves++; again = true; }
    }
    return moves;
  }
  function dfs(st, depth) {
    if (st.found.every((f) => f === 13)) return 0;
    if (++nodes > NODE_LIMIT || depth > 400) return -1;
    const key = keyOf(st);
    if (seen.has(key)) return -1;
    seen.add(key);
    const tryState = (nst, cost) => {
      const extra = autoPlay(nst);
      const r = dfs(nst, depth + 1);
      return r < 0 ? -1 : r + cost + extra;
    };
    const reach = reachable(st.stock, st.waste, k);
    // 1. tableau to foundation
    for (let i = 0; i < 7; i++) {
      const col = st.tab[i], c = col.up[col.up.length - 1];
      if (c != null && st.found[suit(c)] === rank(c)) {
        const n = clone(st); n.tab[i].up.pop(); n.found[suit(c)]++; flip(n.tab[i]);
        const r = tryState(n, 1); if (r >= 0) return r;
      }
    }
    // 2. stock/waste to foundation
    for (const o of reach) {
      if (st.found[suit(o.card)] !== rank(o.card)) continue;
      const n = clone(st); n.stock = o.stock.slice(); n.waste = o.waste.slice(); n.waste.pop(); n.found[suit(o.card)]++;
      const r = tryState(n, o.draws + 1); if (r >= 0) return r;
    }
    // 3. tableau to tableau: whole face-up runs (to turn a card over or empty a column), or part of a run to free a foundation card
    for (let i = 0; i < 7; i++) {
      const col = st.tab[i];
      for (let j = 0; j < col.up.length; j++) {
        const card = col.up[j];
        if (j > 0) { const under = col.up[j - 1]; if (st.found[suit(under)] !== rank(under)) continue; }
        if (j === 0 && !col.down.length && rank(card) === 12) continue; // a king already at the bottom of a column
        for (let t = 0; t < 7; t++) {
          if (t === i || !fits(card, st.tab[t])) continue;
          const n = clone(st); const run = n.tab[i].up.splice(j); n.tab[t].up.push(...run); flip(n.tab[i]);
          const r = tryState(n, 1); if (r >= 0) return r;
          if (!st.tab[t].up.length) break; // one empty column is as good as another
        }
      }
    }
    // 4. stock/waste to tableau
    for (const o of reach) {
      for (let t = 0; t < 7; t++) {
        if (!fits(o.card, st.tab[t])) continue;
        const n = clone(st); n.stock = o.stock.slice(); n.waste = o.waste.slice(); n.waste.pop(); n.tab[t].up.push(o.card);
        const r = tryState(n, o.draws + 1); if (r >= 0) return r;
        if (!st.tab[t].up.length) break;
      }
    }
    // 5. foundation back to tableau (only to hold a card that then fits)
    for (let s = 0; s < 4; s++) {
      if (!st.found[s]) continue;
      const card = s * 13 + st.found[s] - 1;
      for (let t = 0; t < 7; t++) {
        if (!st.tab[t].up.length || !fits(card, st.tab[t])) continue;
        const n = clone(st); n.found[s]--; n.tab[t].up.push(card);
        const r = tryState(n, 1); if (r >= 0) return r;
      }
    }
    return -1;
  }
  const first = clone(start);
  const pre = autoPlay(first);
  const r = dfs(first, 0);
  return r < 0 ? null : { moves: r + pre, nodes };
}

function collect(k, want, from) {
  const list = [];
  let tried = 0, seed = from;
  const t0 = Date.now();
  while (list.length < want) {
    seed++;
    tried++;
    const s = solve(seed, k);
    if (s) list.push([seed, s.moves, s.nodes]);
  }
  console.log(`draw ${k}: ${list.length} winnable of ${tried} tried (${Math.round(list.length / tried * 100)}%), ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return list;
}

if (require.main === module) {
  const d1 = collect(1, 600, 1000);
  const d3 = collect(3, 300, 500000);
  const out = path.join(__dirname, '..', 'games', 'Neon Solitaire', 'deal-list.js');
  const fmtList = (l) => '[' + l.map((x) => `[${x.join(',')}]`).join(',') + ']';
  fs.writeFileSync(out, '// Generated by scripts/solitaire_deals.js: winnable deals as [seed, solver moves, solver nodes].\n' +
    `window.NSOL_DEALS = {\n  d1: ${fmtList(d1)},\n  d3: ${fmtList(d3)}\n};\n`);
  console.log('wrote', out);
}
module.exports = { solve, reachable };
