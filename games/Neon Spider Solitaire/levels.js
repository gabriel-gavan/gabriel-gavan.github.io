// Neon Spider Solitaire: the Manor Tour (6 rooms x 15 deals), the Daily Web and the Classic deals, all from deal-list.js
// (1 and 2 suits: deals scripts/spider_deals.js won; 4 suits: deals ranked by how many runs it finished, most first). A level: { id, ch, n, seed, suits, par, goals: [{ type, n }], tutorial }
//   Every level is won by clearing all 8 runs (1 star); each of its two goals met gives one more star:
//   'moves' (win in at most n moves), 'time' (win in at most n seconds), 'noundo' (win without undo).
(function () {
  'use strict';
  const D = window.NSP_DEALS;
  const CHAPTERS = [
    { id: 1, key: 'nsp_ch1', room: 'library', suits: 1, needStars: 0, icon: '📚' },
    { id: 2, key: 'nsp_ch2', room: 'ballroom', suits: 1, needStars: 25, icon: '🕯️' },
    { id: 3, key: 'nsp_ch3', room: 'fireplace', suits: 2, needStars: 25, icon: '🔥' },
    { id: 4, key: 'nsp_ch4', room: 'lounge', suits: 2, needStars: 25, icon: '🍷' },
    { id: 5, key: 'nsp_ch5', room: 'cellar', suits: 4, needStars: 25, icon: '🛢️' },
    { id: 6, key: 'nsp_ch6', room: 'crypt', suits: 4, needStars: 25, icon: '💀' },
  ];
  const PER = 15;
  // 4-suit entries are [seed, runs the solver finished, nodes]: turn them into [seed, estimated moves, nodes] so that
  // all lists read the same way (more runs finished = an easier deal = fewer moves expected)
  const list = (n) => (D['s' + n] || []).map((x) => n === 4 ? [x[0], 560 - x[1] * 15, x[2]] : x);
  // the shortest solutions go to the tour first, in order (the solver's move count is a fair guide to how hard a deal is)
  const byEase = (l) => l.slice().sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  const GOALS = { 1: ['time', 'noundo'], 2: ['moves', 'noundo'], 3: ['moves', 'time'], 4: ['noundo', 'moves'], 5: ['moves', 'time'], 6: ['time', 'moves'] };
  const TIME = { 1: [600, 420], 2: [900, 660], 4: [1800, 1380] }; // seconds for the first and the last deal of a room
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r5 = (v) => Math.round(v / 5) * 5;
  const LEVELS = [];
  const used = new Set();
  for (const ch of CHAPTERS) {
    const sameSuits = CHAPTERS.filter((c) => c.suits === ch.suits);
    const part = sameSuits.indexOf(ch);
    const pool = byEase(list(ch.suits)).slice(part * PER, part * PER + PER).sort((a, b) => a[1] - b[1]);
    pool.forEach(([seed, par], i) => {
      const n = i + 1, k = i / (PER - 1);
      used.add(seed);
      const goals = GOALS[ch.id].map((type) => {
        if (type === 'moves') return { type, n: r5(clamp(ch.suits === 2 ? par * 1.6 + 70 - 15 * k : par * 1.3 + 40 - 15 * k, 120, 700)) };
        if (type === 'time') { const [a, b] = TIME[ch.suits]; return { type, n: Math.round((a + (b - a) * k) / 15) * 15 }; }
        return { type };
      });
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, seed, suits: ch.suits, par, goals };
      if (ch.id === 1 && n === 1) { L.tutorial = true; L.goals = [{ type: 'time', n: 1200 }, { type: 'moves', n: 400 }]; }
      LEVELS.push(L);
    });
  }
  const starsFor = (met) => 1 + met.filter(Boolean).length;

  // the Daily Web: 2 suits, the same deal for everyone, from the deals the tour does not use
  const dailyPool = list(2).filter((x) => !used.has(x[0]));
  function DAILY(day) {
    const [y, m, d] = day.split('-').map(Number);
    const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const pool = dailyPool.length ? dailyPool : list(2);
    return pool[((n * 7919) % pool.length + pool.length) % pool.length][0];
  }
  // Classic: a random deal from the list for 1, 2 or 4 suits
  function CLASSIC(suits, rng) {
    const l = list(suits);
    return l[Math.floor(rng() * l.length)][0];
  }
  window.NSP_LEVELS = { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC };
})();
