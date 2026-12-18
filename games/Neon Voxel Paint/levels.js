// Neon Voxel Paint: 8 chapters of 10 voxel models (models.js, baked by scripts/voxel_bake.py), easiest first in each chapter.
// A model is painted by numbers: every voxel carries the number of its colour. Stars for few misses.
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'nvp_ch1', icon: '🐾', look: 'pets', tile: 'grass', needStars: 20 },
    { id: 2, key: 'nvp_ch2', icon: '🚦', look: 'street', tile: 'crete', needStars: 20 },
    { id: 3, key: 'nvp_ch3', icon: '🧑‍🍳', look: 'town', tile: 'crete', needStars: 20 },
    { id: 4, key: 'nvp_ch4', icon: '🚗', look: 'road', tile: 'crete', needStars: 20 },
    { id: 5, key: 'nvp_ch5', icon: '🎡', look: 'park', tile: 'grass', needStars: 20 },
    { id: 6, key: 'nvp_ch6', icon: '👽', look: 'alien', tile: 'crete', needStars: 20 },
    { id: 7, key: 'nvp_ch7', icon: '🦍', look: 'wild', tile: 'grass', needStars: 20 },
    { id: 8, key: 'nvp_ch8', icon: '🐉', look: 'fantasy', tile: 'grass', needStars: 20 },
  ];
  const PER = 10;
  const M = (typeof window !== 'undefined' ? window : globalThis).NVP_MODELS || { puzzles: [] };
  const LEVELS = M.puzzles.map((p, i) => ({ id: p.id, ch: Math.floor(i / PER) + 1, n: i % PER + 1, model: i, voxels: p.n, colours: p.pal.length,
    tutorial: i === 0 }));
  // stars for the misses (a wrong colour tapped onto a voxel): 3 with none, 2 with up to 3, else 1
  const starsFor = (misses) => (misses === 0 ? 3 : misses <= 3 ? 2 : 1);
  const api = { CHAPTERS, LEVELS, PER, starsFor };
  (typeof window !== 'undefined' ? window : globalThis).NVP_LEVELS = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
