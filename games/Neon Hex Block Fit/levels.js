// Neon Hex Block Fit: the campaign. 4 chapters x 20 levels, generated from a fixed seed so every player gets the same levels.
// Needs hex.js (NHEX_CORE) first.
// A level: { id, ch, n, goal, target, moves, cells: [{ q, r, kind, hp, color }], honey: [{ q, r }], portals: [[{ q, r }, { q, r }]], tutorial }
//   goal: 'lines' (clear `target` lines), 'score' (reach `target` points), 'honey' / 'ice' / 'jewels' (clear them all)
//   moves: how many pieces you may place. Stars: 1 for the goal, 2 and 3 for moves left (see starsFor).
//   cells: 'stone' (grey hex, cleared by a line), 'ice' (hp line clears), 'brick' (a coloured hex), 'jewel' (lies on an empty cell)
//   honey: empty cells covered in honey; a hex placed there sticks and needs two line clears
//   portals: pairs of cells; a hex placed on one also fills the other, if it is empty
(function () {
  'use strict';
  const H = (typeof window !== 'undefined' ? window : globalThis).NHEX_CORE || (typeof require !== 'undefined' ? require('./hex.js') : null);
  const CHAPTERS = [
    { id: 1, key: 'nhex_ch1', look: 'day', needStars: 0, icon: '⛰️' },
    { id: 2, key: 'nhex_ch2', look: 'evening', needStars: 30, icon: '🍯' },
    { id: 3, key: 'nhex_ch3', look: 'night', needStars: 30, icon: '❄️' },
    { id: 4, key: 'nhex_ch4', look: 'neon', needStars: 30, icon: '🌀' },
  ];
  const PER = 20;

  function seeded(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // picks free cells so that no line starts with fewer than two holes
  function picker(rng, L) {
    const used = new Set();
    const lineFill = H.LINES.map(() => 0);
    const take = (i, solid) => {
      used.add(i);
      if (solid) for (const k of H.LINES_OF[i]) lineFill[k]++;
    };
    for (const x of L.cells) take(H.at(x.q, x.r), x.kind !== 'jewel');
    for (const x of L.honey) used.add(H.at(x.q, x.r));
    for (const p of L.portals) for (const x of p) used.add(H.at(x.q, x.r));
    return (solid, opts = {}) => {
      for (let tries = 0; tries < 300; tries++) {
        const i = Math.floor(rng() * H.COUNT);
        if (used.has(i)) continue;
        const c = H.CELLS[i];
        const ring = Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r));
        if (opts.minRing != null && ring < opts.minRing) continue;
        if (opts.maxRing != null && ring > opts.maxRing) continue;
        if (solid && H.LINES_OF[i].some((k) => lineFill[k] >= H.LINES[k].cells.length - 2)) continue;
        take(i, solid);
        return { q: c.q, r: c.r };
      }
      return null;
    };
  }
  // stones in a mirrored pattern (left-right) look designed rather than random
  function stones(rng, L, count) {
    const pick = picker(rng, L);
    for (let k = 0; k < count; k++) {
      const p = pick(true);
      if (!p) break;
      L.cells.push({ q: p.q, r: p.r, kind: 'stone' });
      if (rng() < 0.6 && p.q !== 0) { // the mirror of (q, r) is (-q, r + q)
        const mq = -p.q, mr = p.r + p.q, mi = H.at(mq, mr);
        if (mi >= 0 && !L.cells.some((x) => x.q === mq && x.r === mr) && !L.honey.some((x) => x.q === mq && x.r === mr)) {
          const full = H.LINES_OF[mi].some((k) => H.LINES[k].cells.filter((i) => L.cells.some((x) => x.kind !== 'jewel' && H.at(x.q, x.r) === i)).length >= H.LINES[k].cells.length - 2);
          if (!full) L.cells.push({ q: mq, r: mr, kind: 'stone' });
        }
      }
    }
  }

  function make(ch, n) {
    const rng = seeded(ch * 1000 + n * 37 + 23);
    const k = n / (PER - 1); // 0..1 through the chapter
    const L = { cells: [], honey: [], portals: [] };
    if (ch === 1) {
      if (n === 0) { // the tutorial: the first two pieces (a single and a straight two) each finish a line; see TUT_TRAY in main.js
        for (const c of H.CELLS) {
          if (c.q === 0 && c.r !== 0) L.cells.push({ q: c.q, r: c.r, kind: 'brick', color: (c.r + 4) % 7 });
          if (c.q === 2 && c.r !== -1 && c.r !== 0) L.cells.push({ q: c.q, r: c.r, kind: 'brick', color: (c.r + 6) % 7 });
        }
        return Object.assign(L, { goal: 'lines', target: 3, moves: 14, tutorial: true });
      }
      if (n % 3 === 2) { L.goal = 'score'; L.target = Math.round((300 + 900 * k) / 50) * 50; L.moves = Math.round(L.target / 30 + 8); }
      else { L.goal = 'lines'; L.target = 4 + Math.round(8 * k); L.moves = Math.round(L.target * 2.2 + 6); }
      if (n >= 3) stones(rng, L, Math.round(2 + 6 * k));
    } else if (ch === 2) {
      L.goal = 'honey';
      const pick = picker(rng, L);
      const count = 3 + Math.round(7 * k);
      for (let i = 0; i < count; i++) { const p = pick(false); if (p) L.honey.push(p); }
      if (n >= 5) stones(rng, L, Math.round(1 + 4 * k));
      L.moves = Math.round(count * 2.4 + 10 - 2 * k);
    } else if (ch === 3) {
      L.goal = 'ice';
      const pick = picker(rng, L);
      const count = 3 + Math.round(6 * k);
      for (let i = 0; i < count; i++) { const p = pick(true); if (p) L.cells.push({ q: p.q, r: p.r, kind: 'ice', hp: n >= 10 && rng() < 0.3 ? 2 : 1 }); }
      if (n >= 8) for (let i = 0; i < Math.round(1 + 3 * k); i++) { const p = pick(false); if (p) L.honey.push(p); }
      if (n >= 4) stones(rng, L, Math.round(1 + 2 * k));
      L.moves = Math.round(count * 2.2 + 10 - 2 * k);
    } else {
      L.goal = 'jewels';
      const pick = picker(rng, L);
      const pairs = 1 + Math.round(2 * k);
      for (let i = 0; i < pairs; i++) {
        const a = pick(false, { minRing: 2 }), b = pick(false, { minRing: 2 });
        if (a && b) L.portals.push([a, b]);
      }
      const count = 4 + Math.round(8 * k);
      for (let i = 0; i < count; i++) { const p = pick(false); if (p) L.cells.push({ q: p.q, r: p.r, kind: 'jewel' }); }
      const mix = n % 3;
      if (mix === 1) for (let i = 0; i < 2 + Math.round(3 * k); i++) { const p = pick(true); if (p) L.cells.push({ q: p.q, r: p.r, kind: 'ice', hp: 1 }); }
      if (mix === 2) for (let i = 0; i < 2 + Math.round(2 * k); i++) { const p = pick(false); if (p) L.honey.push(p); }
      stones(rng, L, Math.round(1 + 3 * k));
      L.moves = Math.round(count * 1.5 + 9 - 2 * k);
    }
    return L;
  }

  // move limits measured with scripts/hex_sim.js (--free --table): the bot's 75th percentile x 1.2 + 3
  const MOVES = [14,  16,  19,  19,  22,  21,  22,  22,  22,  27,  26,  23,  26,  27,  26,  26,  33,  29,  35,  34,  29,  25,  29,  27,  33,  29,  33,  26,  37,  37,  33,  31,  33,  33,  33,  34,  37,  35,  33,  37,  17,  26,  23,  23,  17,  22,  25,  26,  23,  29,  38,  40,  34,  40,  38,  27,  41,  40,  44,  38,  25,  33,  38,  33,  28,  35,  35,  40,  37,  37,  38,  44,  31,  40,  44,  37,  38,  40,  41,  40];
  const LEVELS = [];
  for (const chap of CHAPTERS) {
    for (let n = 0; n < PER; n++) {
      const L = make(chap.id, n);
      L.id = `${chap.id}-${n + 1}`;
      L.ch = chap.id;
      L.n = n + 1;
      if (MOVES[LEVELS.length]) L.moves = MOVES[LEVELS.length];
      LEVELS.push(L);
    }
  }
  // stars: 1 for reaching the goal, 2 with a quarter of the moves left, 3 with 40% left
  function starsFor(L, movesLeft) {
    if (movesLeft >= Math.ceil(L.moves * 0.4)) return 3;
    if (movesLeft >= Math.ceil(L.moves * 0.25)) return 2;
    return 1;
  }
  const api = { CHAPTERS, LEVELS, PER, starsFor, seeded };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.NHEX_LEVELS = api;
})();
