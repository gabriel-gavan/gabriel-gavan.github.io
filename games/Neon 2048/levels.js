// Neon 2048: the campaign. 5 chapters x 12 levels, generated from a fixed seed so every player gets the same levels.
// A level: { id, ch, n, size, goal, start: [{ r, c, v, k }], x2, limit, par, moves, tutorial }
//   size: the board is size x size; goal: the tile to make (64 ... 4096)
//   start: the tiles on the board at the start (k 's' = stone, 'x' = x2 tile, otherwise a number v)
//   x2: the chance that a new tile is a x2 tile; limit: true when running out of moves loses the level
//   par: the moves a good player needs (measured by scripts/g2048_sim.js); stars come from moves used (see starsFor)
//   moves: the move limit (only when limit is true)
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'n2k_ch1', look: 'day', needStars: 0, icon: '🕹️' },
    { id: 2, key: 'n2k_ch2', look: 'evening', needStars: 18, icon: '⛰️' },
    { id: 3, key: 'n2k_ch3', look: 'night', needStars: 18, icon: '✖️' },
    { id: 4, key: 'n2k_ch4', look: 'neon', needStars: 18, icon: '⏱️' },
    { id: 5, key: 'n2k_ch5', look: 'party', needStars: 18, icon: '👑' },
  ];
  const PER = 12;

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

  // the cells of a board in snake order from one corner, turned and mirrored by the level's seed
  function snakeCells(size, rng) {
    const flipR = rng() < 0.5, flipC = rng() < 0.5, swap = rng() < 0.5;
    const out = [];
    for (let a = 0; a < size; a++) {
      for (let b0 = 0; b0 < size; b0++) {
        const b = a % 2 ? size - 1 - b0 : b0;
        let r = swap ? b : a, c = swap ? a : b;
        if (flipR) r = size - 1 - r;
        if (flipC) c = size - 1 - c;
        out.push({ r, c });
      }
    }
    return out;
  }

  // the start: a chain of falling powers of two along the snake (their sum is the goal minus about `budget` points of new tiles),
  // plus stones and x2 tiles off the chain. Each x2 tile on the board can double the biggest tile, so the chain is built
  // for goal / 2^x2s: the player still has to earn that part with new tiles before the x2 tiles finish the job.
  function build(rng, size, goal, budget, stones, x2s) {
    const cells = snakeCells(size, rng);
    const start = [];
    goal /= 2 ** x2s;
    let rest = Math.max(0, goal - budget);
    let k = 0;
    for (let v = goal / 2; v >= 4 && k < cells.length - 3; v /= 2) {
      if (rest >= v) { start.push({ r: cells[k].r, c: cells[k].c, v }); rest -= v; k++; }
    }
    // the rest of the board, from the far end of the snake: stones first, then x2 tiles
    const free = cells.slice(k + 2).reverse();
    for (let i = 0; i < stones && free.length > 2; i++) {
      const j = Math.floor(rng() * Math.min(free.length, 4 + i * 2));
      const p = free.splice(j, 1)[0];
      start.push({ r: p.r, c: p.c, k: 's' });
    }
    for (let i = 0; i < x2s && free.length > 2; i++) {
      const p = free.splice(Math.floor(rng() * free.length), 1)[0];
      start.push({ r: p.r, c: p.c, k: 'x' });
    }
    // two small tiles to start with
    for (let i = 0; i < 2 && free.length; i++) {
      const p = free.splice(Math.floor(rng() * free.length), 1)[0];
      start.push({ r: p.r, c: p.c, v: 2 });
    }
    return start;
  }

  function make(ch, n) {
    const rng = seeded(ch * 1000 + n * 41 + 7);
    const k = n / (PER - 1); // 0..1 through the chapter
    let size, goal, budget, stones = 0, x2s = 0, x2 = 0, limit = false;
    if (ch === 1) {
      if (n === 0) { // the tutorial: a 3x3 board where two swipes make a 32
        return { size: 3, goal: 32, x2: 0, limit: false, tutorial: true,
          start: [{ r: 0, c: 0, v: 16 }, { r: 0, c: 1, v: 8 }, { r: 0, c: 2, v: 8 }, { r: 1, c: 2, v: 2 }] };
      }
      if (n < 4) { size = 3; goal = [0, 64, 64, 128][n]; budget = [0, 40, 56, 80][n]; }
      else { size = 4; goal = [128, 256, 256, 256, 512, 512, 512, 512][n - 4]; budget = Math.round(90 + 150 * k); }
    } else if (ch === 2) {
      size = n < 6 ? 4 : 5; goal = [256, 256, 512, 512, 512, 1024][n % 6]; stones = 1 + Math.floor(n / 3); budget = Math.round(120 + 160 * k);
      if (size === 4) stones = Math.min(stones, goal >= 1024 ? 1 : 2);
    } else if (ch === 3) {
      size = 5; goal = [512, 512, 1024, 1024, 1024, 2048][n % 6] * (n >= 6 && n % 6 === 5 ? 1 : 1); x2s = n % 4 === 3 ? 2 : 1; x2 = 0.04 + 0.03 * k; stones = n >= 6 ? 1 + (n % 2) : 0;
      budget = Math.round(180 + 220 * k);
    } else if (ch === 4) {
      size = n < 4 ? 4 : 5; goal = [256, 512, 512, 1024][n % 4] * (n >= 8 ? 2 : 1); limit = true;
      stones = n % 3 === 1 ? 2 : n % 3 === 2 ? 1 : 0; x2s = n % 3 === 2 ? 1 : 0; x2 = n % 3 === 2 ? 0.05 : 0;
      budget = Math.round(140 + 180 * k);
    } else {
      size = 6; goal = [1024, 1024, 2048, 2048, 2048, 2048, 4096, 4096, 4096, 4096, 4096, 4096][n]; limit = true;
      stones = 2 + (n % 3); x2s = n % 4 === 3 ? 1 : 0; x2 = 0.04; budget = Math.round(220 + 260 * k);
    }
    return { size, goal, x2, x2s, limit, start: build(rng, size, goal, budget, stones, x2s) };
  }

  // par and move limits measured with scripts/g2048_sim.js (--table, 4 runs a level):
  // PAR = halfway between the bot's median and worst run, WORST = its worst run (the move limit gives 50% more than that)
  const PAR = [2, 22, 32, 48, 74, 129, 110, 151, 150, 166, 164, 158, 68, 79, 134, 102, 108, 133, 116, 136, 218, 168, 201, 348, 154, 178, 245, 340, 151, 126, 227, 218, 212, 292, 228, 384, 82, 170, 132, 150, 129, 168, 148, 151, 216, 314, 184, 428, 77, 121, 168, 532, 106, 73, 114, 80, 130, 144, 224, 526];
  const WORST = [2, 23, 33, 48, 78, 171, 122, 152, 183, 211, 198, 180, 70, 85, 166, 105, 118, 137, 120, 139, 254, 174, 220, 531, 160, 211, 263, 393, 206, 143, 251, 225, 257, 413, 243, 413, 82, 174, 151, 164, 139, 179, 151, 156, 217, 345, 185, 570, 95, 127, 200, 728, 174, 84, 151, 89, 223, 249, 231, 528];
  const LEVELS = [];
  for (const chap of CHAPTERS) {
    for (let n = 0; n < PER; n++) {
      const L = make(chap.id, n);
      L.id = `${chap.id}-${n + 1}`;
      L.ch = chap.id;
      L.n = n + 1;
      const est = L.tutorial ? 2 : Math.max(8, Math.round((L.goal / 2 ** (L.x2s || 0) - L.start.reduce((a, t) => a + (t.v || 0), 0)) / 2.2));
      L.par = PAR[LEVELS.length] || est;
      L.moves = L.limit ? Math.ceil((WORST[LEVELS.length] || L.par * 1.6) * 1.5) + 8 : 0;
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
  else window.N2048_LEVELS = api;
})();
