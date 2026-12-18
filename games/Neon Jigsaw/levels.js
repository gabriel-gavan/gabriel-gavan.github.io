// Neon Jigsaw: 6 chapters of 10 pictures. Each picture is a render of a small 3D diorama (scenes.js) cut into more pieces as the game goes on.
// Chapter twists: the faint guide picture on the board goes away (Hex Village, Pirate Cove, Space Port) and pieces come turned (Dungeon, Space Port).
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, bundle: 'forest', key: 'njg_ch1', icon: '🦊', needStars: 18, pieces: [16, 16, 20, 20, 24, 24, 30, 30, 36, 36], ghost: true, rot: false },
    { id: 2, bundle: 'country', key: 'njg_ch2', icon: '🏕️', needStars: 18, pieces: [20, 24, 24, 30, 30, 36, 36, 42, 48, 48], ghost: true, rot: false },
    { id: 3, bundle: 'village', key: 'njg_ch3', icon: '🏰', needStars: 18, pieces: [24, 30, 30, 36, 42, 42, 48, 54, 60, 60], ghost: false, rot: false },
    { id: 4, bundle: 'dungeon', key: 'njg_ch4', icon: '🗝️', needStars: 18, pieces: [20, 24, 30, 30, 36, 42, 48, 54, 60, 70], ghost: true, rot: true },
    { id: 5, bundle: 'pirate', key: 'njg_ch5', icon: '🏴‍☠️', needStars: 18, pieces: [36, 42, 48, 48, 54, 60, 70, 77, 80, 88], ghost: false, rot: false },
    { id: 6, bundle: 'space', key: 'njg_ch6', icon: '🚀', needStars: 18, pieces: [48, 54, 60, 60, 70, 70, 80, 88, 96, 100], ghost: false, rot: true },
  ];
  const PER = 10;
  const LEVELS = [];
  for (const c of CHAPTERS) {
    for (let i = 0; i < PER; i++) {
      const pieces = c.pieces[i];
      // the time for 3 stars: a few seconds a piece, more when the pieces are turned or there is no guide picture
      const par = Math.round(15 + pieces * (3 + (c.rot ? 1.6 : 0) + (c.ghost ? 0 : 0.7)));
      LEVELS.push({ id: `${c.id}-${i + 1}`, ch: c.id, n: i + 1, b: c.bundle, pieces, ghost: c.ghost, rot: c.rot, par, scene: i, tutorial: c.id === 1 && i === 0 });
    }
  }
  // stars for the time: 3 within par, 2 within 1.8 x par, else 1
  const starsFor = (secs, par) => (secs <= par ? 3 : secs <= par * 1.8 ? 2 : 1);
  const api = { CHAPTERS, LEVELS, PER, starsFor };
  (typeof window !== 'undefined' ? window : globalThis).NJG_LEVELS = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
