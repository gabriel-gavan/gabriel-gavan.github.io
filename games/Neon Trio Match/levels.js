// Neon Trio Match: the campaign. 6 themed chapters x 25 levels, generated from fixed seeds so every player gets the same piles.
// A level: { id, ch, n, theme, seed, w, h, layers, fill, up, trios, types, window, cages, bombs, timer, hidden, tutorial }
//   w x h: the bottom layer in tiles; layers: how high the pile goes; trios: about how many trios (the pile decides the exact count)
//   types: how many different items; window: how mixed the items are (6 = easy, 9 = hard)
//   cages: caged tiles (open after N trios); bombs: tiles that go off after N taps; timer: the level has a time limit
//   hidden: covered tiles show a box until they are free
// The board itself is built by tm.js from these numbers. Stars come from the time (see starsFor).
(function (root) {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'ntm_ch1', theme: 'food', look: 'kitchen', needStars: 0, icon: '🍔' },
    { id: 2, key: 'ntm_ch2', theme: 'toys', look: 'toyroom', needStars: 40, icon: '🧸' },
    { id: 3, key: 'ntm_ch3', theme: 'tools', look: 'camp', needStars: 40, icon: '🔨' },
    { id: 4, key: 'ntm_ch4', theme: 'space', look: 'space', needStars: 40, icon: '🚀' },
    { id: 5, key: 'ntm_ch5', theme: 'animals', look: 'farm', needStars: 40, icon: '🐴' },
    { id: 6, key: 'ntm_ch6', theme: 'sweets', look: 'winter', needStars: 40, icon: '🧁' },
  ];
  const PER = 25;
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // the pile's size for about `trios` trios in `layers` layers
  function dims(trios, layers, fill) {
    const per = 1 + (layers - 1) * 0.62;
    const base = trios * 3 / per / fill;
    const w = clamp(Math.round(Math.sqrt(base * 1.1)), 3, 7);
    const h = clamp(Math.ceil(base / w), 3, 7);
    return { w, h };
  }

  const LEVELS = [];
  for (const C of CHAPTERS) {
    for (let n = 1; n <= PER; n++) {
      const k = (n - 1) / (PER - 1); // 0 ... 1 through the chapter
      const big = n % 5 === 0; // every fifth level is a big pile
      const c = C.id;
      let trios = Math.round(lerp(4 + c * 2, 16 + c * 2.4, k)) + (big ? 3 : 0);
      let layers = clamp(Math.round(lerp(1 + (c > 1 ? 1 : 0), 3 + Math.min(c, 3) * 0.5, k)) + (big ? 1 : 0), 1, 6);
      let types = clamp(Math.round(lerp(3 + c, 8 + c * 0.7, k)), 3, 12);
      const fill = 0.78;
      const L = { id: `${c}-${n}`, ch: c, n, theme: C.theme, seed: 1009 * c + 7919 * n + 17, fill, up: 0.85,
        window: k < 0.3 ? 6 : 9, cages: 0, bombs: 0, timer: false, hidden: false };
      // what each chapter brings
      if (c === 2 || (c === 6 && n % 2 === 0)) L.cages = clamp(Math.round(lerp(2, 7, k)), 1, 8);
      if (c === 3 || (c === 6 && n % 3 === 0)) L.timer = true;
      if (c === 4 || (c === 6 && n % 2 === 1 && n > 2)) L.bombs = clamp(Math.round(lerp(1, 3, k)), 1, 3);
      if (c === 5 || (c === 6 && n % 4 === 1)) L.hidden = true;
      // the first levels of the game teach it
      if (c === 1 && n === 1) { trios = 3; layers = 1; types = 3; L.tutorial = true; L.window = 3; }
      if (c === 1 && n === 2) { trios = 5; layers = 2; types = 3; }
      if (c === 1 && n === 3) { trios = 7; layers = 2; types = 4; }
      Object.assign(L, dims(trios, layers, fill), { trios, layers, types });
      if (L.tutorial) Object.assign(L, { w: 3, h: 3, fill: 2 });
      LEVELS.push(L);
    }
  }

  // stars from the seconds a level took; the par is about a tap and a quarter a second plus a little thinking time
  const parTime = (tiles) => Math.round(tiles * 1.25 + 6);
  const limitTime = (tiles) => Math.round(tiles * 2.6 + 25);
  function starsFor(tiles, secs) {
    const par = parTime(tiles);
    return secs <= par ? 3 : secs <= par * 1.6 ? 2 : 1;
  }

  const api = { CHAPTERS, LEVELS, PER, starsFor, parTime, limitTime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NTM_LEVELS = api;
})(typeof window !== 'undefined' ? window : globalThis);
