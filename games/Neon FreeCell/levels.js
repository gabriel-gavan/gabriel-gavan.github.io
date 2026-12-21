// Neon FreeCell: the Voyage (6 ports x 15 deals), the Daily Voyage and Classic deals. The Voyage and the Daily use deals from
// deal-list.js, all won by scripts/freecell_deals.js with the port's number of free cells. A level:
//   { id, ch, n, deal, cells, par, goals: [{ type, n }], tutorial }
//   Every level is won by moving all 52 cards home (1 star); each of its two goals met gives one more star:
//   'moves' (win in at most n moves), 'time' (win in at most n seconds), 'noundo' (win without undo).
(function () {
  'use strict';
  const D = window.NFC_DEALS;
  const CHAPTERS = [
    { id: 1, key: 'nfc_ch1', port: 'dawn', cells: 4, needStars: 0, icon: '🌅' },
    { id: 2, key: 'nfc_ch2', port: 'coral', cells: 4, needStars: 25, icon: '🐚' },
    { id: 3, key: 'nfc_ch3', port: 'palm', cells: 3, needStars: 25, icon: '🌴' },
    { id: 4, key: 'nfc_ch4', port: 'storm', cells: 3, needStars: 25, icon: '⛈️' },
    { id: 5, key: 'nfc_ch5', port: 'sunset', cells: 2, needStars: 25, icon: '🌇' },
    { id: 6, key: 'nfc_ch6', port: 'moon', cells: 2, needStars: 25, icon: '🌙' },
  ];
  const PER = 15;
  const list = (cells) => D['c' + cells] || [];
  // the shortest solutions go first (the solver's move count is a fair guide to how hard a deal is)
  const byEase = (l) => l.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const GOALS = { 1: ['time', 'noundo'], 2: ['moves', 'noundo'], 3: ['moves', 'time'], 4: ['noundo', 'moves'], 5: ['moves', 'time'], 6: ['time', 'moves'] };
  const TIME = { 4: [480, 360], 3: [600, 450], 2: [720, 540] }; // seconds for the first and the last deal of a port
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r5 = (v) => Math.round(v / 5) * 5;
  const LEVELS = [];
  const used = new Set();
  // the 4-cell list also feeds the Daily: the Voyage takes its first 30 deals in ease order, the rest are for the Daily
  for (const ch of CHAPTERS) {
    const same = CHAPTERS.filter((c) => c.cells === ch.cells);
    const part = same.indexOf(ch);
    const pool = byEase(list(ch.cells)).slice(part * PER, part * PER + PER);
    pool.forEach(([deal, par], i) => {
      const n = i + 1, k = i / (PER - 1);
      used.add(deal);
      const goals = GOALS[ch.id].map((type) => {
        if (type === 'moves') return { type, n: r5(clamp(par * 1.6 + 35 - 10 * k, 60, 220)) };
        if (type === 'time') { const [a, b] = TIME[ch.cells]; return { type, n: Math.round((a + (b - a) * k) / 15) * 15 }; }
        return { type };
      });
      const L = { id: `${ch.id}-${n}`, ch: ch.id, n, deal, cells: ch.cells, par, goals };
      if (ch.id === 1 && n === 1) { L.tutorial = true; L.goals = [{ type: 'time', n: 900 }, { type: 'moves', n: 200 }]; }
      LEVELS.push(L);
    });
  }
  const starsFor = (met) => 1 + met.filter(Boolean).length;

  // the Daily Voyage: 4 cells, the same deal for everyone, from the solved deals the Voyage does not use
  const dailyPool = list(4).filter((x) => !used.has(x[0]));
  function DAILY(day) {
    const [y, m, d] = day.split('-').map(Number);
    const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const pool = dailyPool.length ? dailyPool : list(4);
    return pool[((n * 7919) % pool.length + pool.length) % pool.length][0];
  }
  // Classic: 4 free cells, any deal from 1 to 32000 (all of them can be won but deal 11982), or a number the player types (1 to 1000000)
  const MAX_DEAL = 1000000;
  function CLASSIC(rng) {
    let n;
    do n = 1 + Math.floor(rng() * 32000); while (n === 11982);
    return n;
  }
  window.NFC_LEVELS = { CHAPTERS, LEVELS, PER, starsFor, DAILY, CLASSIC, MAX_DEAL };
})();
