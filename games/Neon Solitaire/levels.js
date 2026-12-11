// Neon Solitaire: the World Tour (6 cities x 15 deals), the Daily Deal and the Classic deals, all from deal-list.js
// (deals proven winnable by scripts/solitaire_deals.js). A level: { id, ch, n, seed, draw, par, goals: [{ type, n }], tutorial }
//   Every level is won by finishing the deal (1 star); each of its two goals met gives one more star:
//   'moves' (win in at most n moves), 'time' (win in at most n seconds), 'noundo' (win without undo).
(function () {
  'use strict';
  const D = window.NSOL_DEALS;
  const CHAPTERS = [
    { id: 1, key: 'nsol_ch1', look: 'paris', draw: 1, needStars: 0, icon: '🗼' },
    { id: 2, key: 'nsol_ch2', look: 'tokyo', draw: 1, needStars: 25, icon: '🏮' },
    { id: 3, key: 'nsol_ch3', look: 'newyork', draw: 1, needStars: 25, icon: '🗽' },
    { id: 4, key: 'nsol_ch4', look: 'rio', draw: 3, needStars: 25, icon: '🌴' },
    { id: 5, key: 'nsol_ch5', look: 'cairo', draw: 3, needStars: 25, icon: '🏺' },
    { id: 6, key: 'nsol_ch6', look: 'sydney', draw: 3, needStars: 25, icon: '🌉' },
  ];
  const PER = 15;
  // the easiest deals (the solver needed the least searching) go to the tour, in order of difficulty
  const byEase = (list) => list.slice().sort((a, b) => a[2] - b[2] || a[1] - b[1]);
  const easy1 = byEase(D.d1).slice(0, 45), easy3 = byEase(D.d3).slice(0, 45);
  const GOALS = { 1: ['time', 'moves'], 2: ['moves', 'noundo'], 3: ['time', 'noundo'], 4: ['moves', 'time'], 5: ['noundo', 'moves'], 6: ['time', 'noundo'] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const LEVELS = [];
  for (const ch of CHAPTERS) {
    const pool = (ch.draw === 1 ? easy1 : easy3).slice((ch.id - 1) % 3 * PER, (ch.id - 1) % 3 * PER + PER)
      .sort((a, b) => a[2] - b[2]);
    pool.forEach(([seed, par], i) => {
      const n = i + 1, k = i / (PER - 1);
      const goals = GOALS[ch.id].map((type) => {
        if (type === 'moves') return { type, n: Math.round(clamp(par * 1.15 + 30 - 10 * k, 90, 260) / 5) * 5 };
        if (type === 'time') {
          const base = ch.draw === 1 ? 480 - (ch.id - 1) * 45 : 600 - (ch.id - 4) * 60;
          return { type, n: Math.round((base - 90 * k) / 15) * 15 };
        }
        return { type };
      });
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, seed, draw: ch.draw, par, goals };
      if (ch.id === 1 && n === 1) { L.tutorial = true; L.goals = [{ type: 'time', n: 900 }, { type: 'moves', n: 300 }]; }
      LEVELS.push(L);
    });
  }
  const starsFor = (met) => 1 + met.filter(Boolean).length;

  // the Daily Deal: Draw 1, the same deal for everyone, from the deals the tour does not use
  const tourSeeds = new Set(LEVELS.map((L) => L.seed));
  const dailyPool = D.d1.filter((x) => !tourSeeds.has(x[0]));
  function DAILY(day) {
    const [y, m, d] = day.split('-').map(Number);
    const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    return dailyPool[((n * 7919) % dailyPool.length + dailyPool.length) % dailyPool.length][0];
  }
  // Classic: a random winnable deal for the chosen draw size
  function CLASSIC(draw, rng) {
    const list = draw === 3 ? D.d3 : D.d1;
    return list[Math.floor(rng() * list.length)][0];
  }
  window.NSOL_LEVELS = { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC };
})();
