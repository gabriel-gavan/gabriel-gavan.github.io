// Neon Block Fit: the campaign. 5 chapters x 20 levels, generated from a fixed seed so every player gets the same levels.
// A level: { id, ch, n, goal, target, moves, cells: [{ r, c, kind, hp, t }], tutorial }
//   goal: 'lines' (clear `target` lines), 'score' (reach `target` points), 'crystals' / 'locks' / 'bombs' / 'jewels' (clear them all)
//   moves: how many pieces you may place. Stars: 1 for the goal, 2 and 3 for moves left (see starsFor).
//   cells: what is on the board at the start: 'junk' (grey brick), 'crystal' (hp hits), 'lock', 'bomb' (t = moves before it blows), 'jewel' (on an empty cell)
(function () {
  'use strict';
  const N = 8;
  const CHAPTERS = [
    { id: 1, key: 'nbf_ch1', look: 'day', needStars: 0, icon: '🧱' },
    { id: 2, key: 'nbf_ch2', look: 'evening', needStars: 30, icon: '💎' },
    { id: 3, key: 'nbf_ch3', look: 'night', needStars: 30, icon: '🔒' },
    { id: 4, key: 'nbf_ch4', look: 'neon', needStars: 30, icon: '💣' },
    { id: 5, key: 'nbf_ch5', look: 'party', needStars: 30, icon: '✨' },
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

  // free cells, chosen so that no row or column starts full
  function placer(rng, cells) {
    const used = new Set(cells.map((x) => x.r * N + x.c));
    const rows = new Array(N).fill(0), cols = new Array(N).fill(0);
    for (const x of cells) if (x.kind !== 'jewel') { rows[x.r]++; cols[x.c]++; }
    return (kind, extra = {}, region = null) => {
      for (let tries = 0; tries < 200; tries++) {
        const r = region ? region.r0 + Math.floor(rng() * (region.r1 - region.r0 + 1)) : Math.floor(rng() * N);
        const c = region ? region.c0 + Math.floor(rng() * (region.c1 - region.c0 + 1)) : Math.floor(rng() * N);
        if (used.has(r * N + c)) continue;
        if (kind !== 'jewel' && (rows[r] >= N - 2 || cols[c] >= N - 2)) continue;
        used.add(r * N + c);
        if (kind !== 'jewel') { rows[r]++; cols[c]++; }
        const cell = Object.assign({ r, c, kind }, extra);
        cells.push(cell);
        return cell;
      }
      return null;
    };
  }

  // symmetric junk patterns make the board look designed rather than random
  function junkPattern(rng, cells, count) {
    const add = placer(rng, cells);
    for (let i = 0; i < count; i++) {
      const cell = add('junk');
      if (!cell) break;
      if (rng() < 0.6) { // mirror it
        const m = cells.find((x) => x.r === cell.r && x.c === N - 1 - cell.c);
        if (!m && cell.c !== N - 1 - cell.c) cells.push({ r: cell.r, c: N - 1 - cell.c, kind: 'junk' });
      }
    }
  }

  function make(ch, n) {
    const rng = seeded(ch * 1000 + n * 37 + 11);
    const k = n / (PER - 1); // 0..1 through the chapter
    const cells = [];
    let goal, target = 0, moves;
    if (ch === 1) {
      if (n === 0) { // the tutorial: the first two pieces (a single and a 1x2) each finish a row; see TUT_TRAY in main.js
        for (let c = 0; c < N; c++) if (c !== 3) cells.push({ r: 7, c, kind: 'brick', color: c % 7 });
        for (let c = 0; c < N; c++) if (c !== 3 && c !== 4) cells.push({ r: 6, c, kind: 'brick', color: (c + 3) % 7 });
        return { goal: 'lines', target: 3, moves: 14, cells, tutorial: true };
      }
      if (n % 3 === 2) { goal = 'score'; target = Math.round((300 + 900 * k) / 50) * 50; moves = Math.round(target / 32 + 8); }
      else { goal = 'lines'; target = 4 + Math.round(8 * k); moves = Math.round(target * 2.4 + 6); }
      if (n >= 6) junkPattern(rng, cells, Math.round(2 + 6 * k));
    } else if (ch === 2) {
      goal = 'crystals';
      const add = placer(rng, cells);
      const count = 3 + Math.round(7 * k);
      for (let i = 0; i < count; i++) add('crystal', { hp: n >= 12 && rng() < 0.35 ? 3 : 2 });
      if (n >= 5) junkPattern(rng, cells, Math.round(1 + 4 * k));
      moves = Math.round(count * 2.6 + 10 - 3 * k);
    } else if (ch === 3) {
      goal = 'locks';
      const add = placer(rng, cells);
      const count = 4 + Math.round(9 * k);
      for (let i = 0; i < count; i++) add('lock');
      if (n >= 8) for (let i = 0; i < Math.round(1 + 3 * k); i++) add('crystal', { hp: 2 });
      junkPattern(rng, cells, Math.round(1 + 4 * k));
      moves = Math.round(count * 1.9 + 10 - 3 * k);
    } else if (ch === 4) {
      goal = 'bombs';
      const add = placer(rng, cells);
      const count = 1 + Math.round(4 * k);
      for (let i = 0; i < count; i++) add('bomb', { t: Math.round(14 - 5 * k + i * 2) });
      if (n >= 6) for (let i = 0; i < Math.round(2 + 4 * k); i++) add('lock');
      junkPattern(rng, cells, Math.round(2 + 4 * k));
      moves = Math.round(count * 4 + 12);
    } else {
      goal = 'jewels';
      const add = placer(rng, cells);
      const count = 5 + Math.round(9 * k);
      for (let i = 0; i < count; i++) add('jewel');
      const mix = n % 4;
      if (mix === 1) for (let i = 0; i < 2 + Math.round(3 * k); i++) add('crystal', { hp: 2 });
      if (mix === 2) for (let i = 0; i < 3 + Math.round(3 * k); i++) add('lock');
      if (mix === 3 && n > 4) add('bomb', { t: 16 - Math.round(4 * k) });
      junkPattern(rng, cells, Math.round(1 + 3 * k));
      moves = Math.round(count * 1.6 + 12 - 2 * k);
    }
    return { goal, target, moves, cells };
  }

  const LEVELS = [];
  for (const chap of CHAPTERS) {
    for (let n = 0; n < PER; n++) {
      const L = make(chap.id, n);
      L.id = `${chap.id}-${n + 1}`;
      L.ch = chap.id;
      L.n = n + 1;
      LEVELS.push(L);
    }
  }
  // stars: 1 for reaching the goal, 2 with a quarter of the moves left, 3 with 40% left
  function starsFor(L, movesLeft) {
    if (movesLeft >= Math.ceil(L.moves * 0.4)) return 3;
    if (movesLeft >= Math.ceil(L.moves * 0.25)) return 2;
    return 1;
  }
  window.NBF_LEVELS = { CHAPTERS, LEVELS, PER, N, starsFor, seeded };
})();
