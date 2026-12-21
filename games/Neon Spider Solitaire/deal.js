// Neon Spider Solitaire: the shared deal code (the game and scripts/spider_deals.js use the same shuffle, so a seed is the same deal everywhere).
// Two decks: card ids 0..103, rank = id % 13 (0 = ace ... 12 = king). The suit depends on how many suits the game uses:
// 1 suit: all spades; 2 suits: spades and hearts; 4 suits: clubs, diamonds, hearts and spades. face(id, n) is the card picture
// (suit * 13 + rank, suits 0 clubs, 1 diamonds, 2 hearts, 3 spades).
(function (root) {
  'use strict';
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
  const SUIT_SETS = { 1: [3], 2: [3, 2], 4: [0, 1, 2, 3] };
  const rank = (c) => c % 13;
  const suitOf = (c, n) => SUIT_SETS[n][((c / 13) | 0) % n];
  const face = (c, n) => suitOf(c, n) * 13 + rank(c);
  // columns 0-3 get 6 cards, 4-9 get 5 (the last one face up); the other 50 are the stock, dealt 10 at a time (its top is the end of the array)
  function deal(seed) {
    const rng = seeded(seed), d = [];
    for (let i = 0; i < 104; i++) d.push(i);
    for (let i = 103; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    const tab = [];
    let k = 0;
    for (let c = 0; c < 10; c++) { const n = c < 4 ? 6 : 5; tab.push(d.slice(k, k + n)); k += n; }
    return { tab, stock: d.slice(k) };
  }
  root.NSP_DEAL = { seeded, deal, rank, suitOf, face, SUIT_SETS };
})(typeof window !== 'undefined' ? window : globalThis);
