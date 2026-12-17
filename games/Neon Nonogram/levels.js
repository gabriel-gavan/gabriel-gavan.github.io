// Neon Nonogram: 6 chapters of 15 puzzles. Each puzzle is the silhouette of one model from one view (VIEW), baked into puzzles.js
// by scripts/nonogram_levels.js; its longer side grows from 5 cells to 15 through the campaign.
(function () {
  'use strict';
  const PER = 15;
  const CHAPTERS = [
    { id: 1, key: 'nng_ch1', icon: '🍩', bundle: 'snack', size: [5, 9], needStars: 30,
      models: [['apple', 'front'], ['ice-cream', 'front'], ['cupcake', 'front'], ['donut-sprinkles', 'top'], ['cherries', 'isoL'], ['fries', 'front'],
        ['pineapple', 'front'], ['burger', 'front'], ['banana', 'iso'], ['carrot', 'iso'], ['croissant', 'top'], ['watermelon', 'top'],
        ['cake-birthday', 'iso'], ['sundae', 'front'], ['hot-dog', 'iso']] },
    { id: 2, key: 'nng_ch2', icon: '🎄', bundle: 'holiday', size: [6, 10], needStars: 30,
      models: [['present-a-round', 'front'], ['tree-decorated', 'front'], ['candy-cane-red', 'front'], ['snowman', 'front'], ['sock-red-cane', 'isoL'],
        ['gingerbread-man', 'front'], ['wreath-decorated', 'front'], ['hanukkah-dreidel', 'front'], ['tree-snow-a', 'front'], ['nutcracker', 'front'],
        ['snowflake-a', 'front'], ['sled', 'side'], ['train-locomotive', 'front'], ['hanukkah-menorah-candles', 'front'], ['snowman-hat', 'front']] },
    { id: 3, key: 'nng_ch3', icon: '🦊', bundle: 'meadow', size: [7, 12], needStars: 30,
      models: [['tree-autumn', 'front'], ['bear', 'front'], ['fish-large', 'front'], ['Cow', 'side'], ['Horse', 'side'], ['Fox', 'side'], ['Wolf', 'side'],
        ['Deer', 'side'], ['Alpaca', 'side'], ['Bull', 'side'], ['Donkey', 'side'], ['Husky', 'side'], ['ShibaInu', 'side'], ['Stag', 'side'], ['reindeer', 'side']] },
    { id: 4, key: 'nng_ch4', icon: '🏴‍☠️', bundle: 'pirate', size: [8, 13], needStars: 30,
      models: [['barrel', 'front'], ['bottle-large', 'front'], ['chest', 'side'], ['palm-detailed-bend', 'front'], ['tower-complete-large', 'front'],
        ['castle-gate', 'front'], ['tower-watch', 'front'], ['crate-bottles', 'front'], ['flag-pirate-high', 'iso'], ['cannon', 'side'],
        ['boat-row-large', 'top'], ['cannon-mobile', 'front'], ['ship-wreck', 'side'], ['ship-ghost', 'side'], ['ship-pirate-large', 'side']] },
    { id: 5, key: 'nng_ch5', icon: '🚗', bundle: 'road', size: [9, 14], needStars: 30,
      models: [['sedan', 'side'], ['taxi', 'side'], ['police', 'side'], ['van', 'side'], ['suv', 'side'], ['truck', 'side'], ['race', 'side'],
        ['delivery', 'side'], ['ambulance', 'side'], ['tractor', 'side'], ['garbage-truck', 'side'], ['firetruck', 'side'], ['school-bus', 'side'],
        ['citybus', 'side'], ['towtruck', 'side']] },
    { id: 6, key: 'nng_ch6', icon: '🚀', bundle: 'space', size: [10, 15], needStars: 30,
      models: [['rover', 'front'], ['alien', 'front'], ['astronautA', 'front'], ['satelliteDish', 'front'], ['Pancake', 'topN'], ['Dispatcher', 'topN'],
        ['Striker', 'topN'], ['Insurgent', 'topN'], ['Imperial', 'topN'], ['Zenith', 'topN'], ['Omen', 'topN'], ['Challenger', 'topN'],
        ['Executioner', 'topN'], ['Spitfire', 'topN'], ['Bob', 'topN']] },
  ];
  // the model's name in the hub's translations: nng_m_ plus the model name in lower case, '-' as '_'
  const nameKey = (m) => 'nng_m_' + m.toLowerCase().replace(/-/g, '_');
  const LEVELS = [];
  for (const c of CHAPTERS) {
    c.models.forEach(([m, v], i) => {
      const N = c.size[0] + Math.round(i * (c.size[1] - c.size[0]) / (PER - 1));
      LEVELS.push({ id: `${c.id}-${i + 1}`, ch: c.id, n: i + 1, m, v, N, b: c.bundle, tutorial: c.id === 1 && i === 0 });
    });
  }
  // stars: no mistakes 3, one mistake 2, more 1
  const starsFor = (mistakes) => (mistakes <= 0 ? 3 : mistakes === 1 ? 2 : 1);
  const root = typeof window !== 'undefined' ? window : globalThis;
  root.NNG_LEVELS = { CHAPTERS, LEVELS, PER, starsFor, nameKey };
  if (typeof module !== 'undefined') module.exports = root.NNG_LEVELS;
})();
