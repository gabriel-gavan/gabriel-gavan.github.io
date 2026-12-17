// Neon Car Escape: 6 chapters x 20 lots. Checked by scripts/carescape_sim.js (every lot can be cleared).
(function (root) {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'nce_ch1', look: 'mall', needStars: 0, icon: '🛍️' },
    { id: 2, key: 'nce_ch2', look: 'depot', needStars: 36, icon: '🚚' },
    { id: 3, key: 'nce_ch3', look: 'site', needStars: 36, icon: '🚧' },
    { id: 4, key: 'nce_ch4', look: 'downtown', needStars: 36, icon: '⏱️' },
    { id: 5, key: 'nce_ch5', look: 'night', needStars: 36, icon: '🌙' },
    { id: 6, key: 'nce_ch6', look: 'harbor', needStars: 36, icon: '⛴️' },
  ];
  const PER = 20;
  const ramp = (i, a, b) => Math.round(a + (b - a) * i / (PER - 1));
  const rampF = (i, a, b) => a + (b - a) * i / (PER - 1);

  const LEVELS = [];
  for (const ch of CHAPTERS) {
    for (let i = 0; i < PER; i++) {
      const n = i + 1;
      // the lot grows through a chapter; later chapters start bigger
      const W = Math.min(8, ramp(i, 4, 7) + (ch.id >= 3 ? 1 : 0)), H = Math.min(11, ramp(i, 5, 9) + (ch.id >= 2 ? 1 : 0) + (ch.id >= 5 ? 1 : 0));
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, W, H, seed: 7919 * ch.id + 104729 * n + 31, density: rampF(i, 0.62, 0.9), long: 0, blocks: 0, fences: 0, sleepers: 0,
        timer: 0, depth: Math.min(8, 2 + Math.floor(i / 3)) };
      if (ch.id === 2) L.long = rampF(i, 0.3, 0.5);
      if (ch.id === 3) { L.blocks = ramp(i, 1, 5); L.fences = ramp(i, 1, 3); L.long = 0.15; }
      if (ch.id === 4) { L.timer = 1; L.long = 0.2; }
      if (ch.id === 5) { L.sleepers = ramp(i, 1, 5); L.long = 0.2; }
      if (ch.id === 6) {
        L.long = 0.25;
        const k = n % 4;
        if (k === 0) L.timer = 1;
        if (k === 1) { L.blocks = 3; L.fences = 2; }
        if (k === 2) L.sleepers = 4;
        if (k === 3) { L.long = 0.5; L.timer = 1; }
      }
      if (ch.id === 1 && n === 1) Object.assign(L, { tutorial: true, W: 4, H: 4, density: 0.5, depth: 1 });
      LEVELS.push(L);
    }
  }
  const specOf = (L) => ({ W: L.W, H: L.H, seed: L.seed, density: L.density, long: L.long, blocks: L.blocks, fences: L.fences, sleepers: L.sleepers, depth: L.depth });
  // seconds on the clock for a timed lot: some room per tap
  const timeLimit = (par) => Math.round(10 + par * 2.2);
  // stars for moves: every bump is a wasted move
  function starsFor(par, moves) { return moves <= par + Math.floor(par / 15) ? 3 : moves <= par + 3 + Math.floor(par / 8) ? 2 : 1; }

  const API = { CHAPTERS, LEVELS, PER, specOf, timeLimit, starsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NCE_LEVELS = API;
})(typeof window !== 'undefined' ? window : globalThis);
