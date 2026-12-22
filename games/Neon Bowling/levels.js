// Neon Bowling: the Tour (6 alleys x 10 challenges), the Daily Spares and the pin leaves.
// Pins are numbered the usual way: 1 is the head pin, 7 is the back left corner and 10 the back right corner.
window.NBW_LEVELS = (function () {
  'use strict';

  // each alley has its own lane: how far the oil goes (metres from the foul line), how much the ball hooks on the dry part,
  // bumpers, the lights going out, sliding blockers, and how far the aim guide reaches (1 = all the way to the pins)
  const CHAPTERS = [
    { id: 1, key: 'nbw_ch1', icon: '🎳', needStars: 0, oil: 9, hook: 1.0, bumpers: true, guide: 1, col: '#ff5a8a' },
    { id: 2, key: 'nbw_ch2', icon: '🎯', needStars: 14, oil: 9.5, hook: 1.0, guide: 1, col: '#5ad8ff' },
    { id: 3, key: 'nbw_ch3', icon: '🌀', needStars: 14, oil: 6.5, hook: 1.7, guide: 0.6, col: '#b48cff' },
    { id: 4, key: 'nbw_ch4', icon: '🌙', needStars: 14, oil: 8.5, hook: 1.2, dark: true, guide: 0.6, col: '#5affc8' },
    { id: 5, key: 'nbw_ch5', icon: '🚧', needStars: 14, oil: 9, hook: 1.1, blockers: true, guide: 0.45, col: '#c8ff5a' },
    { id: 6, key: 'nbw_ch6', icon: '🏆', needStars: 14, oil: 11, hook: 0.9, guide: 0.3, col: '#ffd34d' },
  ];
  const PER = 10;

  // pin leaves for the spare challenges, by how hard they are
  const LEAVES = {
    e: [[1], [5], [2], [3], [8], [9], [1, 5], [2, 5], [3, 5]],
    m: [[1, 2], [1, 3], [2, 4], [3, 6], [1, 2, 4], [1, 3, 6], [2, 8], [3, 9], [6, 10], [4, 7], [1, 2, 8], [1, 3, 9], [5, 8], [5, 9]],
    h: [[7], [10], [2, 4, 5, 8], [3, 5, 6, 9], [1, 2, 4, 7], [1, 3, 6, 10], [4, 5], [5, 6], [2, 4, 7], [3, 6, 10], [1, 2, 4, 10], [1, 3, 6, 7]],
    x: [[2, 7], [3, 10], [5, 7], [5, 10], [4, 5, 7], [5, 6, 10], [8, 10], [7, 9], [2, 10], [3, 7]],
  };

  function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pickLeaves(rng, mix, n) {
    const out = [], used = new Set();
    for (let i = 0; i < n; i++) {
      const pool = LEAVES[mix[i % mix.length]];
      let L, guard = 0;
      do { L = pool[Math.floor(rng() * pool.length)]; guard++; } while (used.has(L.join()) && guard < 20);
      used.add(L.join());
      out.push(L.slice());
    }
    return out;
  }

  // the 10 challenges of each alley: [type, size, leaf mix]
  // game: bowl `size` frames (stars for the score) · strike: `size` balls at a full rack (stars for strikes)
  // pins: `size` balls at a full rack (stars for the pins) · spare: `size` leaves, one ball each (stars for the spares made)
  const PLAN = {
    1: [['pins', 3], ['game', 3], ['strike', 5], ['pins', 5], ['game', 5], ['spare', 5, 'e'], ['strike', 6], ['game', 5], ['spare', 5, 'em'], ['game', 10]],
    2: [['spare', 5, 'e'], ['spare', 5, 'm'], ['game', 3], ['spare', 6, 'em'], ['spare', 5, 'mh'], ['pins', 5], ['spare', 6, 'mh'], ['game', 5], ['spare', 6, 'h'], ['game', 10]],
    3: [['pins', 4], ['strike', 5], ['game', 3], ['spare', 5, 'm'], ['strike', 6], ['game', 5], ['spare', 5, 'mh'], ['pins', 6], ['strike', 8], ['game', 10]],
    4: [['game', 3], ['spare', 5, 'em'], ['strike', 5], ['pins', 5], ['game', 5], ['spare', 6, 'mh'], ['strike', 6], ['spare', 5, 'hx'], ['game', 5], ['game', 10]],
    5: [['pins', 4], ['game', 3], ['spare', 5, 'm'], ['strike', 5], ['game', 5], ['pins', 6], ['spare', 6, 'mh'], ['strike', 8], ['game', 6], ['game', 10]],
    6: [['strike', 6], ['spare', 6, 'mh'], ['game', 5], ['spare', 6, 'hx'], ['pins', 6], ['strike', 8], ['spare', 6, 'hx'], ['game', 6], ['spare', 8, 'x'], ['game', 10]],
  };
  // how hard each alley is: scales the star thresholds
  const HARD = { 1: 0.85, 2: 0.95, 3: 1.0, 4: 1.03, 5: 0.95, 6: 1.12 };

  const LEVELS = [];
  for (const C of CHAPTERS) {
    PLAN[C.id].forEach(([type, size, mix], i) => {
      const n = i + 1, h = HARD[C.id], rng = seeded(hash(`nbw-${C.id}-${n}`));
      const L = { id: `${C.id}-${n}`, ch: C.id, n, type, size, tutorial: C.id === 1 && n === 1 };
      if (type === 'game') L.th = [7, 10.5, 14.5].map((f) => Math.round(f * h * size / (size >= 10 ? 1 : 0.95)));
      else if (type === 'pins') L.th = [6.2, 7.6, 8.9].map((f) => Math.min(10 * size, Math.round(f * h * size)));
      else if (type === 'strike') L.th = [0.2, 0.4, 0.62].map((f, k) => Math.max(k + 1, Math.min(size, Math.round(f * h * size))));
      else {
        L.leaves = pickLeaves(rng, mix.split(''), size);
        const base = mix === 'x' ? [0.25, 0.4, 0.6] : mix.includes('x') ? [0.35, 0.55, 0.8] : mix.includes('h') ? [0.4, 0.65, 0.85] : [0.5, 0.75, 1];
        L.th = base.map((f, k) => Math.max(k + 1, Math.min(size, Math.round(f * size))));
      }
      LEVELS.push(L);
    });
  }

  // stars for a result: the number of thresholds met
  const starsFor = (L, value) => L.th.filter((t) => value >= t).length;

  // the Daily Spares: 10 leaves from all the pools, the same for everyone on a day
  function DAILY(dateStr) {
    const rng = seeded(hash('nbw-daily-' + dateStr));
    return pickLeaves(rng, ['e', 'm', 'm', 'h', 'm', 'h', 'e', 'x', 'h', 'm'], 10);
  }

  return { CHAPTERS, LEVELS, PER, starsFor, DAILY, LEAVES, seeded, hash };
})();
