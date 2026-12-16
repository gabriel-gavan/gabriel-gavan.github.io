// Neon Merge Drop: the campaign. 4 chapters x 15 levels, generated from a fixed seed so every player gets the same levels.
// A level: { id, ch, n, cols, rows, goal, start, walls, flip, drops, par, seed, queue, tutorial }
//   goal: the block to make; drops: how many blocks you get; flip: gravity turns round every `flip` drops (0 = never)
//   start: blocks and crates on the board at the start ({ r, c, v } or { r, c, k: 'c' }); walls: cells that belong to the machine
//   seed: the level's block sequence (the same for everyone); queue: fixed first blocks (the tutorial)
//   par: the drops a good player needs (measured with scripts/merge_drop_sim.js); stars come from the drops used (see starsFor)
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'nmd_ch1', look: 'day', needStars: 0, icon: '🏭' },
    { id: 2, key: 'nmd_ch2', look: 'evening', needStars: 25, icon: '📦' },
    { id: 3, key: 'nmd_ch3', look: 'night', needStars: 25, icon: '🧱' },
    { id: 4, key: 'nmd_ch4', look: 'neon', needStars: 25, icon: '🔃' },
  ];
  const PER = 15;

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

  // raised floors for the narrow-shaft chapter: wall height per column (from the bottom)
  const SHAFTS = [
    [2, 0, 0, 0, 2], [0, 1, 2, 1, 0], [3, 1, 0, 1, 3], [0, 0, 3, 0, 0], [2, 1, 0, 0, 1, 2],
    [0, 2, 0, 2, 0], [3, 0, 1, 0, 3], [1, 0, 2, 0, 1, 3], [0, 3, 0, 3, 0], [4, 2, 0, 0, 2, 4],
    [3, 0, 2, 2, 0, 3], [0, 2, 4, 2, 0], [4, 0, 2, 0, 4], [2, 0, 3, 0, 3, 0], [4, 2, 0, 1, 2, 4],
  ];

  // the start: a few blocks on the floor of the machine (well below the goal, so it still takes work), plus crates
  function fill(rng, cols, rows, walls, goal, blocks, crates) {
    const floor = [];
    const base = (c) => walls.filter((w) => w.c === c).length;
    for (let c = 0; c < cols; c++) floor.push(base(c));
    const start = [];
    const top = Math.max(8, goal / 4);
    for (let k = 0; k < blocks; k++) {
      const c = Math.floor(rng() * cols), r = floor[c];
      if (r >= rows - 3) continue;
      // a value from top ... top/8, never equal to a neighbour (or it would merge at once)
      let v = 0;
      for (let tries = 0; tries < 8; tries++) {
        const cand = Math.max(2, top / 2 ** Math.floor(rng() * 4));
        const near = start.filter((t) => t.v && Math.abs(t.r - r) + Math.abs(t.c - c) === 1);
        if (!near.some((t) => t.v === cand)) { v = cand; break; }
      }
      if (!v) continue;
      start.push({ r, c, v });
      floor[c]++;
    }
    for (let k = 0; k < crates; k++) {
      const c = Math.floor(rng() * cols), r = floor[c];
      if (r >= rows - 3) continue;
      start.push({ r, c, k: 'c' });
      floor[c]++;
    }
    return start;
  }

  function make(ch, n) {
    const rng = seeded(ch * 1000 + n * 37 + 11);
    const k = n / (PER - 1);
    let cols = 5, rows = 7, goal, blocks = 0, crates = 0, walls = [], flip = 0;
    if (ch === 1) {
      if (n === 0) { // the tutorial: one 8 dropped onto the 8 makes 16, which merges with the 16 into 32
        return { cols: 4, rows: 5, goal: 32, walls: [], flip: 0, tutorial: true, queue: [8, 2, 4, 2],
          start: [{ r: 0, c: 0, v: 8 }, { r: 0, c: 1, v: 16 }] };
      }
      rows = n < 5 ? 6 : 7;
      goal = [0, 32, 64, 64, 64, 128, 128, 128, 128, 256, 256, 256, 256, 256, 512][n];
      blocks = n < 3 ? 0 : 3 + Math.floor(k * 3);
    } else if (ch === 2) {
      goal = [64, 128, 128, 128, 256, 256, 256, 256, 512, 256, 512, 512, 512, 1024, 1024][n];
      crates = 2 + Math.floor(k * 6);
      blocks = 3 + Math.floor(k * 3);
    } else if (ch === 3) {
      const sh = SHAFTS[n];
      cols = sh.length;
      rows = 8;
      sh.forEach((h, c) => { for (let r = 0; r < h; r++) walls.push({ r, c }); });
      goal = [64, 128, 128, 128, 256, 256, 256, 256, 256, 256, 512, 512, 512, 512, 1024][n];
      blocks = 3 + Math.floor(k * 3);
      crates = n >= 8 ? 2 : 0;
    } else {
      goal = [64, 128, 128, 256, 256, 256, 256, 512, 512, 512, 512, 512, 1024, 1024, 1024][n];
      flip = [12, 12, 10, 10, 10, 9, 9, 8, 8, 8, 7, 7, 7, 6, 6][n];
      blocks = 3 + Math.floor(k * 3);
      crates = n >= 5 ? 2 + (n % 3) : 0;
    }
    return { cols, rows, goal, walls, flip, start: fill(rng, cols, rows, walls, goal, blocks, crates) };
  }

  // par and drop limits measured with scripts/merge_drop_sim.js (--table):
  // PAR = halfway between the bot's median and worst run, WORST = its worst run (the drop limit gives 40% more than that)
  const PAR = [2, 13, 30, 25, 25, 55, 56, 59, 52, 74, 100, 69, 115, 102, 109, 25, 56, 59, 76, 89, 122, 79, 86, 162, 97, 128, 121, 86, 194, 132, 29, 47, 60, 63, 103, 147, 121, 106, 193, 102, 199, 191, 146, 260, 246, 27, 44, 49, 101, 88, 83, 77, 114, 120, 147, 109, 126, 168, 120, 84];
  const WORST = [2, 13, 35, 28, 32, 68, 66, 62, 58, 83, 111, 80, 139, 126, 122, 27, 62, 63, 88, 103, 140, 89, 97, 195, 115, 167, 125, 110, 273, 159, 34, 49, 88, 72, 116, 172, 135, 114, 205, 115, 239, 215, 172, 333, 333, 31, 52, 61, 121, 99, 94, 86, 132, 130, 158, 126, 154, 189, 138, 108];
  const LEVELS = [];
  for (const chap of CHAPTERS) {
    for (let n = 0; n < PER; n++) {
      const L = make(chap.id, n);
      L.id = `${chap.id}-${n + 1}`;
      L.ch = chap.id;
      L.n = n + 1;
      L.seed = chap.id * 7919 + n * 104729 + 3;
      const est = L.tutorial ? 2 : Math.round(L.goal / 6);
      L.par = PAR[LEVELS.length] || est;
      L.drops = L.tutorial ? 10 : Math.ceil((WORST[LEVELS.length] || L.par * 1.5) * 1.4) + 5;
      LEVELS.push(L);
    }
  }
  // stars: 3 for the goal within par (+15%), 2 within half as much again, 1 otherwise
  function starsFor(L, used) {
    if (used <= Math.ceil(L.par * 1.15) + 1) return 3;
    if (used <= Math.ceil(L.par * 1.5) + 2) return 2;
    return 1;
  }
  const api = { CHAPTERS, LEVELS, PER, starsFor, seeded };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.NMD_LEVELS = api;
})();
