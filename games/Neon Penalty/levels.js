// Neon Penalty: the career, 6 cups x 8 matches. Each cup adds something: shooting, keeping goal, wind, free kicks, then everything at once.
// Kinds: 'shoot' (penalties), 'target' (hit the marked spot), 'free' (free kicks over a wall), 'save' (you are the keeper), 'duel' (a shootout: both).
// need: what 1, 2 and 3 stars take - goals, targets or saves; a duel gives 1 star for winning, +1 for winning by two, +1 for letting in at most `clean`.
// The numbers come from scripts/penalty_sim.js: an average player gets 1 star about 3 times in 4 and 3 stars about 1 time in 5.
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'npen_ch1', look: 'park', icon: '🌳', needStars: 0 },
    { id: 2, key: 'npen_ch2', look: 'city', icon: '🏙️', needStars: 11 },
    { id: 3, key: 'npen_ch3', look: 'wind', icon: '💨', needStars: 11 },
    { id: 4, key: 'npen_ch4', look: 'sunset', icon: '🌇', needStars: 11 },
    { id: 5, key: 'npen_ch5', look: 'snow', icon: '❄️', needStars: 11 },
    { id: 6, key: 'npen_ch6', look: 'final', icon: '🏆', needStars: 11 },
  ];
  // [kind, keeper level, kicker level, wind, wall, distance]
  const TABLE = [
    [['shoot', 0], ['shoot', 1], ['target', 0], ['shoot', 2], ['target', 1], ['shoot', 2.5], ['target', 1.5], ['shoot', 3]],
    [['save', 0, 0], ['shoot', 3], ['duel', 2, 1], ['target', 2], ['save', 0, 2], ['duel', 2.5, 2], ['shoot', 3.5], ['duel', 3, 3]],
    [['shoot', 2, 0, 2], ['target', 1, 0, 3], ['duel', 2.5, 3, 2], ['save', 0, 4, 3], ['shoot', 3, 0, 4], ['duel', 3, 4, 3], ['target', 2, 0, 5], ['duel', 3.5, 4, 4]],
    [['free', 1, 0, 0, 2, 17], ['shoot', 4], ['free', 2, 0, 0, 3, 19], ['duel', 3.5, 5], ['target', 3], ['free', 3, 0, 0, 3, 22], ['save', 0, 6], ['duel', 4, 5]],
    [['free', 3, 0, 2, 3, 19], ['save', 0, 6, 3], ['duel', 4, 5, 2], ['target', 3, 0, 4], ['free', 4, 0, 3, 4, 22], ['shoot', 4.5, 0, 3], ['duel', 4.5, 6, 3], ['duel', 4.5, 7, 2]],
    [['shoot', 5, 0, 2], ['free', 4, 0, 2, 4, 21], ['duel', 4.5, 7], ['save', 0, 8, 3], ['target', 4, 0, 4], ['free', 5, 0, 4, 4, 24], ['duel', 5, 8, 3], ['duel', 5.5, 8, 2]],
  ];
  const NEED = [[[2,4,5],[2,4,5],[3,5,6],[2,4,5],[3,5,6],[2,4,5],[2,4,5],[2,4,5]],[[2,4,5],[2,4,5],[1],[2,4,5],[2,4,5],[1],[2,4,5],[1]],[[3,4,5],[4,5,6],[1],[2,4,5],[3,4,5],[1],[3,4,5],[1]],[[3,4,5],[2,3,4],[3,4,5],[1],[2,3,4],[3,4,5],[2,4,5],[1]],[[3,4,5],[2,4,5],[1],[2,3,4],[2,3,4],[2,3,4],[1],[1]],[[2,3,4],[2,3,4],[1],[2,4,5],[2,3,4],[2,3,4],[1],[1]]];
  const PER = 8, LEVELS = [], KICKS = { shoot: 5, target: 6, free: 5, save: 5, duel: 5 };
  CHAPTERS.forEach((c, k) => TABLE[k].forEach(([kind, keeper, kicker = 0, wind = 0, wall = 0, dist = 11], i) => {
    const need = (NEED[k] || [])[i];
    LEVELS.push({ id: `${c.id}-${i + 1}`, ch: c.id, n: i + 1, kind, keeper, kicker, wind, wall, dist, kicks: KICKS[kind], need, rival: (k * 8 + i) % 16, tutorial: k === 0 && i === 0 });
  }));
  // the Daily Cup: the same ten kicks for everyone; points decide
  const DAILY = { kicks: 10, kinds: ['shoot', 'target', 'shoot', 'free', 'shoot', 'target', 'free', 'shoot', 'target', 'free'] };
  // the rivals: club names stay the same in every language
  const CLUBS = [['Nova FC', '#ff3d5e', '#ffffff'], ['Volt City', '#ffd23a', '#1c1c2a'], ['Comet United', '#8a5cff', '#ffffff'], ['Thunder 11', '#ff7a1a', '#14203a'],
    ['Orbit Rovers', '#22d6c6', '#0a2a3a'], ['Pixel Athletic', '#ff5fd0', '#2a0a3a'], ['Iron Foxes', '#b0301a', '#f0e0c0'], ['Polar Bears', '#e8f4ff', '#2a6ac8'],
    ['Lava Kings', '#e02a10', '#1a0a0a'], ['Jade Dragons', '#12a05a', '#ffe08a'], ['Royal Owls', '#5a2ad0', '#ffd23a'], ['Storm Riders', '#3a4a6a', '#8ae0ff'],
    ['Solar Lions', '#ffa81a', '#7a1a0a'], ['Night Wolves', '#2a2a3a', '#b0b8d0'], ['Coral Bay', '#ff7a6a', '#0a5a7a'], ['Galaxy Stars', '#101a5a', '#ffd23a']];
  const api = { CHAPTERS, LEVELS, PER, DAILY, CLUBS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.NPEN_LEVELS = api;
})();
