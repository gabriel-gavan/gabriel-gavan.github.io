// Neon Spider Solitaire: finds deals that can be won, for 1, 2 and 4 suits, and writes games/Neon Spider Solitaire/deal-list.js.
// A depth-first search that sees every card (so it proves a deal winnable; a player still has to find the way, with undo).
// It tries the most useful moves first (joining cards of one suit, turning a card over, emptying a column) and remembers
// the positions it has seen. A deal it can't win within the node limit is left out.
// Usage: node scripts/spider_deals.js [count1 count2 count4]   (how many winnable deals to find per suit count; uses all but one CPU core)
'use strict';
const path = require('path');
const fs = require('fs');
require(path.join(__dirname, '..', 'games', 'Neon Spider Solitaire', 'deal.js'));
const { deal, rank, suitOf } = globalThis.NSP_DEAL;
const W0 = Object.assign({ fd: 3, brk: 2, off: 1, empty: 6, stock: 2, g: 0.15 }, JSON.parse(process.env.NSP_W || '{}'));

function solve(seed, n, limit, w) {
  const W = Object.assign({}, W0, w || {});
  const d = deal(seed);
  const suit = (c) => suitOf(c, n);
  const start = { cols: d.tab.map((a) => a.slice()), up: d.tab.map((a) => a.length - 1), stock: d.stock.slice(), done: 0 };
  const seen = new Set();
  let nodes = 0;
  const key = (s) => s.cols.map((c, i) => s.up[i] + ':' + c.slice(s.up[i]).join(',')).join(';') + '|' + s.stock.length;
  const runStart = (col, up) => {
    let k = col.length - 1;
    while (k > up && rank(col[k - 1]) === rank(col[k]) + 1 && suit(col[k - 1]) === suit(col[k])) k--;
    return k;
  };
  // remove a finished king-to-ace run from the end of column j, and turn over the card under it
  function settle(s, j) {
    const col = s.cols[j], L = col.length;
    if (L >= 13 && L - 13 >= s.up[j] && rank(col[L - 13]) === 12) {
      let ok = true;
      for (let k = L - 13; k < L - 1; k++) if (rank(col[k]) !== rank(col[k + 1]) + 1 || suit(col[k]) !== suit(col[k + 1])) { ok = false; break; }
      if (ok) { col.length = L - 13; s.done++; }
    }
    if (col.length && s.up[j] > col.length - 1) s.up[j] = col.length - 1;
    if (!col.length) s.up[j] = 0;
  }
  function apply(s, m) {
    const t = { cols: s.cols.slice(), up: s.up.slice(), stock: s.stock, done: s.done };
    if (m.deal) {
      t.stock = s.stock.slice();
      for (let j = 0; j < 10; j++) { t.cols[j] = s.cols[j].concat([t.stock.pop()]); }
      for (let j = 0; j < 10; j++) settle(t, j);
      return t;
    }
    const src = s.cols[m.i];
    t.cols[m.i] = src.slice(0, m.k);
    t.cols[m.j] = s.cols[m.j].concat(src.slice(m.k));
    settle(t, m.i);
    settle(t, m.j);
    return t;
  }
  function moves(s) {
    const out = [];
    let firstEmpty = -1;
    for (let j = 0; j < 10; j++) if (!s.cols[j].length) { firstEmpty = j; break; }
    for (let i = 0; i < 10; i++) {
      const col = s.cols[i];
      if (!col.length) continue;
      const r = runStart(col, s.up[i]);
      const reveals = r > 0 && r === s.up[i];
      for (let j = 0; j < 10; j++) {
        if (j === i || !s.cols[j].length) continue;
        const top = s.cols[j][s.cols[j].length - 1];
        const k = r + (rank(col[r]) - (rank(top) - 1));
        if (k !== r) continue; // moving part of a one-suit run onto another card gains nothing
        if (rank(top) !== rank(col[r]) + 1) continue;
        const suited = suit(top) === suit(col[r]);
        const empties = r === 0;
        if (!suited && !reveals && !empties && rank(col[r - 1]) === rank(col[r]) + 1) continue; // off-suit parent to off-suit parent
        const score = (suited ? 100 + (col.length - r) : 10) + (reveals ? 50 : 0) + (empties ? 40 : 0);
        out.push({ i, j, k: r, score });
      }
      if (firstEmpty >= 0) {
        for (let k = r; k < col.length; k++) {
          if (k === 0) continue;
          const rev = k === r && reveals;
          out.push({ i, j: firstEmpty, k, score: rev ? 30 : k === r ? 4 : 2 });
        }
      }
    }
    if (s.stock.length && firstEmpty < 0) out.push({ deal: true, score: 0 });
    out.sort((a, b) => b.score - a.score);
    return out;
  }
  // how far a position looks from a win (lower is better): cards still face down, places where a column is not one
  // run of one suit, and finished runs (which count most)
  function h(s) {
    let v = -s.done * 60 + s.stock.length * W.stock; // a card still in the stock counts like a break to come
    for (let i = 0; i < 10; i++) {
      const col = s.cols[i];
      if (!col.length) { v -= W.empty; continue; }
      v += s.up[i] * W.fd;
      for (let k = s.up[i]; k < col.length - 1; k++) {
        if (rank(col[k]) !== rank(col[k + 1]) + 1) v += W.brk;
        else if (suit(col[k]) !== suit(col[k + 1])) v += W.off;
      }
    }
    return v;
  }
  // best-first search: always grow the most promising position found so far (a little weight on moves made keeps solutions short)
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
  seen.add(key(start));
  if (W.beam) {
    // beam search: keep the best `beam` positions after each move, until one of them is won (limit = most moves)
    let level = [{ s: start, f: h(start) }], best = 0;
    for (let depth = 0; depth < 1200 && level.length; depth++) {
      const next = [];
      for (const e of level) {
        for (const m of moves(e.s)) {
          const t = apply(e.s, m);
          if (t.done === 8) return { won: true, moves: depth + 1, nodes };
          const k = key(t);
          if (seen.has(k)) continue;
          seen.add(k);
          nodes++;
          if (t.done > best) best = t.done;
          next.push({ s: t, f: h(t) });
        }
      }
      next.sort((a, b) => a.f - b.f);
      level = next.slice(0, W.beam);
      if (nodes > limit) break;
    }
    return { won: false, moves: 0, nodes, best };
  }
  push({ s: start, g: 0, f: h(start), parent: null });
  while (heap.length) {
    const e = pop();
    if (e.s.done === 8) {
      let n2 = 0;
      for (let x = e; x.parent; x = x.parent) n2++;
      return { won: true, moves: n2, nodes };
    }
    if (++nodes > limit) break;
    for (const m of moves(e.s)) {
      const t = apply(e.s, m);
      const k = key(t);
      if (seen.has(k)) continue;
      seen.add(k);
      push({ s: t, g: e.g + 1, f: h(t) + (e.g + 1) * W.g, parent: e });
    }
  }
  return { won: false, moves: 0, nodes };
}

// several worker threads share the seeds: each tries a quick, narrow search first, then a wider one
const STEPS = { 1: [{ beam: 40 }, { beam: 150 }], 2: [{ beam: 60 }, { beam: 200 }], 4: [{ beam: 80 }] };
const { Worker, isMainThread, parentPort } = require('worker_threads');
if (!isMainThread) {
  parentPort.on('message', ({ seed, n }) => {
    let r = { won: false, moves: 0, nodes: 0 }, tries = 0;
    for (const st of STEPS[n]) { tries++; r = solve(seed, n, 1.2e6, st); if (r.won) break; }
    parentPort.postMessage({ seed, n, r, tries });
  });
} else if (require.main === module) {
  // node spider_deals.js <count1> <count2> <count4> [suits e.g. 1,2]  - each suit count is saved to a cache file as soon as it
  // is done, and deal-list.js is written from all cache files at the end.
  // 4 suits: a narrow search rarely proves a 4-suit deal, so those deals are kept as tried and ranked by how many runs the
  // search finished (most first) - [seed, runs finished, nodes].
  const want = { 1: +(process.argv[2] || 90), 2: +(process.argv[3] || 130), 4: +(process.argv[4] || 70) };
  const only = (process.argv[5] || '1,2,4').split(',').map(Number);
  const threads = Math.max(1, Math.min(6, require("os").cpus().length - 1));
  const cache = (n) => path.join(__dirname, `.spider_deals_s${n}.json`);
  const t0 = Date.now();
  (async () => {
    for (const n of only) {
      let next = n * 100000 + 1, tried = 0;
      const results = new Map();
      const ws = [];
      const enough = () => n === 4 ? tried >= want[n] * 2 : [...results.values()].filter((x) => x.won).length >= want[n];
      await new Promise((resolve) => {
        let active = 0, sent = 0;
        const feed = (w) => {
          if (enough() || (n === 4 && sent >= want[n] * 2)) { if (--active === 0) resolve(); return; }
          sent++;
          w.postMessage({ seed: next++, n });
        };
        for (let i = 0; i < threads; i++) {
          const w = new Worker(__filename, { resourceLimits: { maxOldGenerationSizeMb: 1300 } });
          ws.push(w);
          active++;
          w.on('message', ({ seed, r }) => {
            tried++;
            results.set(seed, r);
            const won = [...results.values()].filter((x) => x.won).length;
            if (tried % 5 === 0) console.log(`${n} suit(s): ${won} won of ${tried} tried, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
            feed(w);
          });
          feed(w);
        }
      });
      for (const w of ws) w.terminate();
      let list;
      if (n === 4) {
        list = [...results.entries()].map(([seed, r]) => [seed, r.won ? 8 : r.best || 0, r.nodes])
          .sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, want[n]).sort((a, b) => a[0] - b[0]);
      } else {
        list = [...results.entries()].filter(([, r]) => r.won).sort((a, b) => a[0] - b[0]).slice(0, want[n])
          .map(([seed, r]) => [seed, r.moves, r.nodes]);
      }
      fs.writeFileSync(cache(n), JSON.stringify(list));
      console.log(`${n} suit(s): kept ${list.length} of ${tried} tried`);
    }
    const out = {};
    for (const n of [1, 2, 4]) out['s' + n] = fs.existsSync(cache(n)) ? JSON.parse(fs.readFileSync(cache(n), 'utf8')) : [];
    const file = path.join(__dirname, '..', 'games', 'Neon Spider Solitaire', 'deal-list.js');
    const body = Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n');
    fs.writeFileSync(file, `// Generated by scripts/spider_deals.js. s1, s2: deals the solver won, as [seed, solver moves, solver nodes].\n// s4: deals ranked by runs the solver finished, as [seed, runs finished, solver nodes].\nwindow.NSP_DEALS = {\n${body}\n};\n`);
    console.log('wrote', file);
  })();
}
module.exports = { solve };
