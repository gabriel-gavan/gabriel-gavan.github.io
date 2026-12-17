// Neon Bolts & Nuts: 5 chapters x 25 levels. Checked by scripts/boltsnuts_sim.js (every level can be sorted).
(function (root) {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'nbn_ch1', look: 'garage', needStars: 0, icon: '🔧' },
    { id: 2, key: 'nbn_ch2', look: 'factory', needStars: 40, icon: '🏭' },
    { id: 3, key: 'nbn_ch3', look: 'shipyard', needStars: 40, icon: '⚓' },
    { id: 4, key: 'nbn_ch4', look: 'space', needStars: 40, icon: '🚀' },
    { id: 5, key: 'nbn_ch5', look: 'toys', needStars: 40, icon: '🧸' },
  ];
  const PER = 25;
  const C = 4;
  // colours per level, easy to hard
  const ramp = (i, a, b) => Math.round(a + (b - a) * i / (PER - 1));

  const LEVELS = [];
  for (const ch of CHAPTERS) {
    for (let i = 0; i < PER; i++) {
      const n = i + 1;
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, C, seed: 6271 * ch.id + 92821 * n + 17, hidden: false, spares: [{ cap: C }, { cap: C }], plates: [], keys: 0, limit: 0 };
      if (ch.id === 1) L.colors = ramp(i, 2, 9);
      if (ch.id === 2) { L.colors = ramp(i, 5, 11); L.plates = i < 12 ? [1] : [1, 2]; }
      if (ch.id === 3) {
        L.colors = ramp(i, 4, 11);
        L.spares = i < 12 ? [{ cap: C }, { cap: 2 }, { cap: 2 }] : [{ cap: C }, { cap: 3 }];
        L.hidden = i >= 4 && n % 2 === 0;
      }
      if (ch.id === 4) {
        L.colors = ramp(i, 4, 11);
        L.spares = [{ cap: C }, { cap: C, key: true }];
        if (i >= 12) { L.keys = 1; L.spares = [{ cap: C }, { cap: C }, { cap: C, key: true }]; }
      }
      if (ch.id === 5) {
        L.colors = ramp(i, 5, 11);
        L.limit = 1;
        const k = n % 4;
        if (k === 1) L.plates = [1];
        if (k === 2) L.spares = [{ cap: C }, { cap: C, key: true }];
        if (k === 3) { L.spares = [{ cap: C }, { cap: 3 }]; L.hidden = true; }
        if (k === 0) L.hidden = true;
      }
      if (ch.id === 1 && n === 1) { L.tutorial = true; L.spares = [{ cap: C }]; }
      LEVELS.push(L);
    }
  }
  const specOf = (L) => ({ n: L.colors, C: L.C, seed: L.seed, hidden: L.hidden, spares: L.spares, plates: L.plates, keys: L.keys });
  // the move limit of a level (chapter 5): the solver's moves plus some room
  const moveLimit = (par) => par + Math.max(5, Math.ceil(par * 0.4));
  // stars for moves
  function starsFor(par, moves) { return moves <= par + 1 ? 3 : moves <= Math.ceil(par * 1.4) + 3 ? 2 : 1; }

  const API = { CHAPTERS, LEVELS, PER, C, specOf, moveLimit, starsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NBN_LEVELS = API;
})(typeof window !== 'undefined' ? window : globalThis);
