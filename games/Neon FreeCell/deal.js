// Neon FreeCell: the shared deal code (the game and scripts/freecell_deals.js use it, so a deal number is the same deal everywhere).
// Deals are numbered 1 to 1000000 with the classic numbered-deal shuffle, so deal numbers match the ones FreeCell players know.
// Card ids 0..51: suit * 13 + rank (suits 0 clubs, 1 diamonds, 2 hearts, 3 spades; rank 0 = ace ... 12 = king), which is also the
// card picture in cards.png. Red suits are diamonds and hearts.
(function (root) {
  'use strict';
  const rank = (c) => c % 13;
  const suit = (c) => (c / 13) | 0;
  const red = (c) => { const s = suit(c); return s === 1 || s === 2; };
  // the 8 columns, dealt row by row from left to right: columns 0-3 get 7 cards, 4-7 get 6 (the last card of a list is the top)
  function deal(n) {
    let seed = n >>> 0;
    const rnd = () => { seed = (Math.imul(seed, 214013) + 2531011) >>> 0; return (seed >>> 16) & 0x7fff; };
    const deck = [];
    for (let i = 0; i < 52; i++) deck.push((i & 3) * 13 + (i >> 2)); // the deck order the numbering uses: A♣ A♦ A♥ A♠ 2♣ ...
    const tab = [[], [], [], [], [], [], [], []];
    for (let left = 52, k = 0; left > 0; left--, k++) {
      const j = rnd() % left;
      tab[k % 8].push(deck[j]);
      deck[j] = deck[left - 1];
    }
    return tab;
  }
  // a seeded random number generator (for Classic deals and other choices)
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
  const NAMES = 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ');
  const name = (c) => NAMES[rank(c)] + '♣♦♥♠'[suit(c)];
  root.NFC_DEAL = { deal, rank, suit, red, seeded, name };
})(typeof window !== 'undefined' ? window : globalThis);
