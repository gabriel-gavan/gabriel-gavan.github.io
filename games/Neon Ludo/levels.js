// Neon Ludo: the World Tour, 6 worlds x 5 matches. Every world adds a rule. You are always blue (seat 3).
// Stars: 1st place = 1 star, plus 1 for each goal met; 2nd of four players = 1 star. The goal numbers come from scripts/ludo_sim.js.
//   goals: 'rolls' (win in at most n rolls), 'caps' (capture at least n pawns), 'lost' (lose at most n pawns)
(function () {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'ludo_ch1', look: 'garden', icon: '🌷', needStars: 0, rules: { stars: false } },
    { id: 2, key: 'ludo_ch2', look: 'city', icon: '🌃', needStars: 7, rules: { stars: true } },
    { id: 3, key: 'ludo_ch3', look: 'beach', icon: '🏖️', needStars: 7, rules: { forced: true } },
    { id: 4, key: 'ludo_ch4', look: 'snow', icon: '❄️', needStars: 7, rules: { dice2: true } },
    { id: 5, key: 'ludo_ch5', look: 'treasure', icon: '💎', needStars: 7, rules: { chests: true } },
    { id: 6, key: 'ludo_ch6', look: 'space', icon: '🚀', needStars: 7, rules: { team: true } },
  ];
  // [players, pawns each, bot level, goal, n, goal, n]
  const TABLE = [
    [[2, 1, 0, 'rolls', 30, 'lost', 1], [2, 2, 0, 'rolls', 50, 'lost', 1], [2, 2, 0, 'caps', 1, 'rolls', 48], [2, 2, 1, 'rolls', 46, 'lost', 0], [2, 3, 1, 'caps', 2, 'lost', 1]],
    [[2, 2, 0, 'rolls', 48, 'lost', 0], [4, 2, 0, 'caps', 2, 'lost', 1], [4, 2, 0, 'rolls', 48, 'caps', 2], [4, 2, 1, 'lost', 1, 'caps', 2], [4, 3, 1, 'rolls', 84, 'caps', 4]],
    [[2, 2, 0, 'caps', 1, 'lost', 1], [4, 2, 0, 'caps', 2, 'lost', 1], [4, 2, 1, 'caps', 3, 'rolls', 54], [4, 2, 1, 'lost', 1, 'caps', 3], [4, 3, 1, 'caps', 5, 'lost', 3]],
    [[2, 2, 0, 'rolls', 24, 'lost', 1], [4, 2, 0, 'caps', 2, 'rolls', 27], [4, 2, 1, 'lost', 1, 'caps', 2], [4, 3, 1, 'rolls', 42, 'caps', 4], [4, 3, 1, 'caps', 5, 'lost', 2]],
    [[2, 2, 1, 'rolls', 46, 'lost', 1], [4, 2, 0, 'caps', 2, 'lost', 1], [4, 2, 1, 'rolls', 50, 'caps', 2], [4, 2, 2, 'lost', 1, 'caps', 2], [4, 3, 1, 'rolls', 82, 'caps', 4]],
    [[4, 1, 0, 'rolls', 32, 'lost', 1], [4, 2, 0, 'caps', 1, 'lost', 1], [4, 2, 1, 'rolls', 52, 'lost', 1], [4, 2, 2, 'caps', 2, 'rolls', 54], [4, 3, 2, 'caps', 3, 'lost', 2]],
  ];
  const PER = 5, LEVELS = [];
  const SEATS = { 2: [false, true, false, true], 4: [true, true, true, true] }; // two players sit across from each other
  CHAPTERS.forEach((c, k) => TABLE[k].forEach(([players, pieces, bot, g1, n1, g2, n2], i) => {
    LEVELS.push({ id: `${c.id}-${i + 1}`, ch: c.id, n: i + 1, seats: SEATS[players], players, bot, rules: Object.assign({ pieces }, c.rules),
      goals: [{ type: g1, n: n1 }, { type: g2, n: n2 }], tutorial: k === 0 && i === 0 });
  }));
  // the Daily Match: one against one with four pawns; the date decides everyone's dice
  const DAILY = { seats: SEATS[2], players: 2, bot: 1, rules: { pieces: 4, stars: true } };
  const api = { CHAPTERS, LEVELS, PER, SEATS, DAILY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.NLUDO_LEVELS = api;
})();
