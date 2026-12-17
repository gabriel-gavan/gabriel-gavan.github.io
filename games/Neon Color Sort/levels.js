// Neon Color Sort: 6 chapters x 30 levels. Checked by scripts/colorsort_sim.js (every level can be sorted).
(function (root) {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'ncs_ch1', look: 'lab', needStars: 0, icon: '🧪', sym: 'Lb' },
    { id: 2, key: 'ncs_ch2', look: 'juice', needStars: 45, icon: '🍹', sym: 'Jc' },
    { id: 3, key: 'ncs_ch3', look: 'alchemy', needStars: 45, icon: '⚗️', sym: 'Al' },
    { id: 4, key: 'ncs_ch4', look: 'space', needStars: 45, icon: '🚀', sym: 'Sp' },
    { id: 5, key: 'ncs_ch5', look: 'pirate', needStars: 45, icon: '🏴‍☠️', sym: 'Pi' },
    { id: 6, key: 'ncs_ch6', look: 'winter', needStars: 45, icon: '❄️', sym: 'Wi' },
  ];
  const PER = 30;
  const C = 4;
  // colours per level, easy to hard
  const ramp = (i, a, b) => Math.round(a + (b - a) * i / (PER - 1));

  const LEVELS = [];
  for (const ch of CHAPTERS) {
    for (let i = 0; i < PER; i++) {
      const n = i + 1;
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, C, seed: 7919 * ch.id + 104729 * n + 31, hidden: false, spares: [{ cap: C }, { cap: C }], limit: 0 };
      if (ch.id === 1) L.colors = ramp(i, 2, 10);
      if (ch.id === 2) { L.colors = ramp(i, 4, 11); L.hidden = true; }
      if (ch.id === 3) { L.colors = ramp(i, 4, 12); L.spares = i < 20 ? [{ cap: C }, { cap: C, lock: 1 + Math.floor(i / 10) }] : [{ cap: C }, { cap: C }, { cap: C, lock: 2 }]; }
      if (ch.id === 4) { L.colors = ramp(i, 4, 12); L.spares = i < 15 ? [{ cap: C }, { cap: 2 }, { cap: 2 }] : [{ cap: C }, { cap: 3 }]; }
      if (ch.id === 5) { L.colors = ramp(i, 5, 12); L.limit = 1; }
      if (ch.id === 6) {
        L.colors = ramp(i, 6, 12);
        const k = n % 4;
        if (k === 1) L.hidden = true;
        if (k === 2) L.spares = [{ cap: C }, { cap: C, lock: 2 }];
        if (k === 3) { L.spares = [{ cap: C }, { cap: 3 }]; L.hidden = true; }
        if (k === 0) L.limit = 1;
      }
      if (ch.id === 1 && n === 1) { L.tutorial = true; L.spares = [{ cap: C }]; }
      LEVELS.push(L);
    }
  }
  // the move limit of a level (ch 5 and some of ch 6): the solver's moves plus some room
  const moveLimit = (par) => par + Math.max(5, Math.ceil(par * 0.4));
  // stars for moves
  function starsFor(par, moves) { return moves <= par + 1 ? 3 : moves <= Math.ceil(par * 1.4) + 3 ? 2 : 1; }

  const API = { CHAPTERS, LEVELS, PER, C, moveLimit, starsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NCS_LEVELS = API;
})(typeof window !== 'undefined' ? window : globalThis);
