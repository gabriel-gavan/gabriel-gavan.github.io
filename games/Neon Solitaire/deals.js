// Neon Solitaire: the shared deal code (the game and scripts/solitaire_deals.js use the same shuffle, so a seed is the same deal everywhere).
// A card is 0..51: suit = floor(card / 13) (0 clubs, 1 diamonds, 2 hearts, 3 spades), rank = card % 13 (0 = ace ... 12 = king).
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
  // tableau column i gets i + 1 cards (the last one face up); the other 24 are the stock (its top is the end of the array)
  function deal(seed) {
    const rng = seeded(seed), d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    const tab = [];
    let k = 0;
    for (let c = 0; c < 7; c++) { tab.push(d.slice(k, k + c + 1)); k += c + 1; }
    return { tab, stock: d.slice(k) };
  }
  const suit = (c) => (c / 13) | 0;
  const rank = (c) => c % 13;
  const red = (c) => { const s = (c / 13) | 0; return s === 1 || s === 2; };
  root.NSOL_DEAL = { seeded, deal, suit, rank, red };
})(typeof window !== 'undefined' ? window : globalThis);
