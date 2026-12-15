// Neon Bubble Pop: 8 worlds x 20 levels. Each world adds one thing: bombs, rainbow orbs, moving blocks, a falling ceiling, then bosses.
// Kinds: 'clear' (pop every orb), 'free' (free every critter), 'boss' (beat the UFO). Stars are for score.
// TUNE comes from scripts/bubble_sim.js: [shots, score for 2 stars, score for 3 stars] per level, so that an average player wins most levels
// and 3 stars take good shots.
(function () {
  'use strict';
  const WORLDS = [
    { id: 1, key: 'nbub_w1', look: 'meadow', icon: '🌼', needStars: 0 },
    { id: 2, key: 'nbub_w2', look: 'pirate', icon: '🏴‍☠️', needStars: 30 },
    { id: 3, key: 'nbub_w3', look: 'city', icon: '🌃', needStars: 30 },
    { id: 4, key: 'nbub_w4', look: 'snow', icon: '❄️', needStars: 30 },
    { id: 5, key: 'nbub_w5', look: 'cave', icon: '💎', needStars: 30 },
    { id: 6, key: 'nbub_w6', look: 'castle', icon: '🏰', needStars: 30 },
    { id: 7, key: 'nbub_w7', look: 'farm', icon: '🛸', needStars: 30 },
    { id: 8, key: 'nbub_w8', look: 'space', icon: '🚀', needStars: 30 },
  ];
  const PER = 20;
  const SHAPES = ['full', 'pyramid', 'stripes', 'valley', 'holes', 'checker', 'diamond', 'columns', 'zigzag', 'heart'];
  const TUNE = [[29,3450,4000],[31,3500,4250],[12,2250,2550],[33,3750,4350],[15,2300,2900],[17,1450,2700],[23,2600,3650],[14,3600,4550],[39,4500,5700],[13,3600,3800],[13,1900,2450],[42,4000,5100],[13,2900,3200],[30,3100,3750],[14,3300,3950],[31,3150,3800],[33,3200,5000],[20,3700,4150],[38,4550,5150],[12,7300,7950],[26,3050,4000],[31,3300,4400],[12,2850,3050],[25,1950,2450],[15,2950,3150],[33,2200,3250],[31,2950,3950],[14,2650,3550],[26,2250,3200],[13,3000,3200],[29,3250,4150],[37,4250,5350],[12,3300,3600],[32,3250,4650],[20,4100,4550],[30,3500,4650],[41,4100,5050],[15,2700,3400],[39,3950,5150],[19,4500,5100],[29,2350,3550],[37,3700,4250],[25,3750,4350],[37,4450,5700],[15,3100,3550],[31,4350,5150],[19,2500,3500],[18,3500,4350],[33,4250,4850],[12,4100,5000],[33,2450,3600],[36,3650,4600],[26,5050,5250],[43,4900,6100],[27,4450,5250],[37,6750,7850],[33,3850,7000],[33,4650,5900],[39,3600,4350],[41,6350,7650],[35,3600,4550],[19,3700,3900],[12,2700,3150],[31,2550,3600],[12,2650,2900],[32,3600,4650],[27,3650,5250],[19,4500,5250],[29,3700,4600],[12,2550,3200],[41,4200,5300],[23,3550,4700],[24,3750,4400],[75,7300,8850],[25,3700,5850],[48,4500,5650],[56,5200,8050],[27,4250,5250],[50,6850,7950],[42,6100,7100],[71,4750,7150],[35,3450,4450],[19,3500,4400],[54,4200,5400],[25,4550,4950],[44,3050,5150],[68,5000,7250],[25,4200,4800],[87,8000,9300],[30,4850,6000],[53,5500,6550],[44,6500,7200],[14,3550,4300],[74,5950,7350],[32,4750,6100],[67,5550,7350],[72,6450,8300],[44,4450,7100],[75,5500,7650],[39,5800,7400],[51,4800,6350],[53,3950,6150],[29,4850,5450],[54,5450,7900],[32,4500,5250],[19,4000,4650],[45,4600,6400],[30,4450,5350],[62,5350,7050],[36,5350,5800],[41,3950,4400],[47,4850,5950],[30,4800,6550],[59,5800,7650],[43,7700,8900],[61,9200,12900],[83,5150,8500],[21,4450,5500],[107,7900,12750],[86,9350,10900],[54,5650,7200],[48,4450,6200],[17,3500,3900],[47,4300,5750],[53,5850,7500],[49,4700,5950],[42,5000,5550],[29,8300,9100],[44,5650,7050],[67,8100,9350],[67,6350,7400],[67,5850,7650],[39,4750,6150],[63,5900,6850],[85,7250,9850],[68,7900,9300],[60,5250,7650],[33,8700,9550],[53,4150,6950],[93,9700,11700],[53,4050,5800],[35,4100,7800],[18,3250,4200],[30,4500,5750],[47,5400,6650],[55,4850,6450],[41,3750,4900],[25,4600,5500],[39,4650,5350],[49,7000,7700],[51,6850,8600],[53,4750,6950],[25,4750,5400],[44,4300,5150],[90,9100,11300],[86,7350,9550],[41,4150,4600],[68,8150,10900],[47,4400,6100],[77,9200,10450]];
  const LEVELS = [];
  for (const w of WORLDS) {
    for (let n = 1; n <= PER; n++) {
      const i = (w.id - 1) * PER + n - 1, k = n / PER, h = (i * 7919) % 101 / 100; // h: a steady "random" number per level
      const s = {
        rows: Math.min(10, 4 + Math.floor(k * 3) + Math.floor(w.id / 3) + (n % 4 === 0 ? 1 : 0)),
        colours: Math.min(6, (w.id === 1 ? 3 : 4) + Math.floor(k * 1.6) + (w.id >= 5 ? 1 : 0)),
        shape: n === 1 ? 'full' : SHAPES[(i * 3 + w.id) % SHAPES.length],
        bombs: 0, rainbows: 0, stones: 0, critters: 0, blocks: 0, drop: 0, boss: 0, bossKind: 0,
        seed: 1000 + i * 37,
      };
      let kind = n % 5 === 3 || n % 5 === 0 ? 'free' : 'clear';
      if (w.id === 1 && n <= 2) kind = 'clear';
      if (w.id >= 2) s.bombs = (n % 3 === 1 ? 1 : 0) + (w.id === 2 ? 1 + Math.floor(k * 2) : 0);
      if (w.id >= 3) s.rainbows = w.id === 3 ? 1 + Math.floor(k * 2) : n % 4 === 2 ? 1 : 0;
      if (w.id >= 4) s.blocks = w.id === 4 ? (n > 12 ? 2 : 1) : n % 3 === 0 ? 1 : 0;
      if (w.id >= 5) { s.drop = w.id === 5 ? Math.max(5, 9 - Math.floor(k * 4)) : n % 2 ? 8 : 0; s.stones = 1 + Math.floor(h * 3) + Math.floor(k * 2); }
      if (w.id >= 6 && (n % 5 === 0)) { kind = 'boss'; s.boss = 8 + w.id + Math.floor(k * 8); s.bossKind = (n / 5 - 1 + w.id) % 4; s.bossEvery = Math.max(4, 7 - (w.id - 6)); }
      if (kind === 'free') s.critters = 2 + Math.floor(k * 3) + (w.id > 4 ? 1 : 0);
      if (kind === 'boss') { s.critters = 0; s.rows = Math.max(5, s.rows - 1); }
      const t = TUNE[i] || [];
      LEVELS.push({ id: `${w.id}-${n}`, w: w.id, ch: w.id, n, kind, spec: s, shots: t[0] || 30, stars: [t[1] || 3000, t[2] || 6000], tutorial: i === 0 });
    }
  }
  // the Daily Puzzle: one board for everyone, made from the date; points decide
  function daily(seed) {
    const r = (seed * 9301 + 49297) % 233280 / 233280;
    return { id: 'daily', w: 0, ch: 0, n: 0, kind: 'clear', shots: 34, stars: [0, 0], spec: { rows: 7, colours: 5, shape: SHAPES[Math.floor(r * SHAPES.length)], bombs: 1, rainbows: 1, stones: 1, critters: 2, blocks: seed % 3 === 0 ? 1 : 0, drop: seed % 2 ? 7 : 0, boss: 0, seed } };
  }
  const api = { WORLDS, LEVELS, PER, SHAPES, daily };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.NBUB_LEVELS = api;
})();
