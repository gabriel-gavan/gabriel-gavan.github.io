// Neon Air Hockey: the Tour (8 opponents x 5 matches), the Daily Blitz and the opponents' skill.
window.NAH_LEVELS = (function () {
  'use strict';

  // the ladder: each opponent plays better than the one before. skill goes from 0 (a beginner) to about 1.1 (the champion)
  const OPPONENTS = [
    { id: 1, name: 'Pip', icon: '🐣', col: '#7aff8a', needStars: 0, skill: 0.08 },
    { id: 2, name: 'Foxy', icon: '🦊', col: '#ff9a3a', needStars: 8, skill: 0.2 },
    { id: 3, name: 'Volt', icon: '⚡', col: '#ffe03a', needStars: 8, skill: 0.32 },
    { id: 4, name: 'Viper', icon: '🐍', col: '#5affc8', needStars: 8, skill: 0.44 },
    { id: 5, name: 'Reef', icon: '🦈', col: '#3ab8ff', needStars: 8, skill: 0.56 },
    { id: 6, name: 'Talon', icon: '🦅', col: '#b47aff', needStars: 8, skill: 0.68 },
    { id: 7, name: 'Unit-7', icon: '🤖', col: '#ff3a8a', needStars: 8, skill: 0.82 },
    { id: 8, name: 'The Champ', icon: '👑', col: '#ffd34d', needStars: 8, skill: 0.96 },
  ];
  const PER = 5;

  // the 5 matches of each opponent: [rule, goals or seconds, extras]
  // first: the first to that many goals wins · timed: the most goals when the clock runs out (a tie goes to a golden goal)
  // extras: bumpers (neon posts on the centre line), multi (two pucks), small (smaller goals), fast (a faster puck),
  // guards (bars sliding across both goals)
  const PLAN = {
    1: [['first', 3], ['first', 5], ['timed', 60], ['first', 5, 'bumpers'], ['first', 7]],
    2: [['first', 5], ['first', 5, 'bumpers'], ['timed', 75], ['first', 5, 'fast'], ['first', 7]],
    3: [['first', 5, 'multi'], ['first', 5], ['timed', 75, 'bumpers'], ['first', 5, 'small'], ['first', 7]],
    4: [['first', 5, 'guards'], ['timed', 90, 'multi'], ['first', 5, 'fast'], ['first', 5, 'bumpers small'], ['first', 7]],
    5: [['first', 5, 'small'], ['first', 5, 'multi bumpers'], ['timed', 90, 'fast'], ['first', 5, 'guards'], ['first', 7]],
    6: [['first', 5, 'fast multi'], ['timed', 90, 'guards'], ['first', 5, 'small fast'], ['first', 6, 'bumpers'], ['first', 7]],
    7: [['first', 5, 'guards small'], ['first', 6, 'multi'], ['timed', 90, 'fast bumpers'], ['first', 6, 'small'], ['first', 7, 'fast']],
    8: [['first', 6, 'fast'], ['timed', 90, 'multi guards'], ['first', 6, 'small bumpers'], ['first', 7, 'fast multi'], ['first', 7]],
  };

  const LEVELS = [];
  for (const O of OPPONENTS) {
    PLAN[O.id].forEach(([rule, n, extras], i) => {
      LEVELS.push({ id: `${O.id}-${i + 1}`, op: O.id, n: i + 1, rule, target: rule === 'first' ? n : 0, secs: rule === 'timed' ? n : 0,
        extras: extras ? extras.split(' ') : [], skill: O.skill + i * 0.025, tutorial: O.id === 1 && i === 0 });
    });
  }

  // stars for the margin. A loss gets none. First to N: 3 stars if the opponent scored at most a fifth of N, 2 if at most
  // 45 %, 1 for any win. Timed: 3 stars for winning by 4 or more, 2 by 2 or more, 1 for any win.
  function starsFor(L, me, op) {
    if (me <= op) return 0;
    if (L.rule === 'timed') return me - op >= 4 ? 3 : me - op >= 2 ? 2 : 1;
    return op <= Math.floor(L.target * 0.2) ? 3 : op <= Math.floor(L.target * 0.45) ? 2 : 1;
  }
  // the thresholds, for the level list and the result screen: [opponent goals at most] or [winning margin at least]
  function starRule(L) {
    if (L.rule === 'timed') return [1, 2, 4];
    return [L.target - 1, Math.floor(L.target * 0.45), Math.floor(L.target * 0.2)];
  }

  function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // the Daily Blitz: 90 seconds against the same opponent with the same extra for everyone on a day.
  // Score: 100 per goal, -50 per goal against, +300 for the win (at least 1).
  const DAILY_EXTRAS = [[], ['bumpers'], ['multi'], ['small'], ['fast'], ['guards'], ['multi', 'bumpers'], ['fast', 'small']];
  function DAILY(dateStr) {
    const rng = seeded(hash('nah-daily-' + dateStr));
    const op = OPPONENTS[3 + Math.floor(rng() * 4)];
    return { id: 'daily', op: op.id, n: 0, rule: 'timed', target: 0, secs: 90, extras: DAILY_EXTRAS[Math.floor(rng() * DAILY_EXTRAS.length)].slice(), skill: op.skill };
  }

  return { OPPONENTS, LEVELS, PER, starsFor, starRule, DAILY, seeded, hash };
})();
