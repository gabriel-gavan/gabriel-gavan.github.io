// Neon Darts: the ladder (6 opponents x 3 matches) and the checkout challenges (3 chapters x 10).
// An opponent opens when the one before is beaten in the title match (match 3) and has needStars stars;
// a checkout chapter opens when the one before has needStars stars. Inside, the matches and checkouts open one by one.
window.NDR_LEVELS = (function () {
  // level: the computer's accuracy (1-6); room: where the match is played (see ROOMS in main.js)
  const OPPONENTS = [
    { id: 'benny', emoji: '🧢', color: '#6bff9e', level: 1, room: 'pub', needStars: 0 },
    { id: 'mags', emoji: '👵', color: '#ffd34d', level: 2, room: 'cabin', needStars: 5 },
    { id: 'tex', emoji: '🤠', color: '#ff9f43', level: 3, room: 'loft', needStars: 5 },
    { id: 'priya', emoji: '👩', color: '#22e6ff', level: 4, room: 'beach', needStars: 5 },
    { id: 'baron', emoji: '🎩', color: '#b06bff', level: 5, room: 'lounge', needStars: 5 },
    { id: 'volt', emoji: '🤖', color: '#ff4fd8', level: 6, room: 'club', needStars: 5 },
  ];
  // the three matches against each opponent: start score, double out, legs to win, and how much better the
  // opponent throws than its base level. Benny plays without double out; Mags starts asking for doubles.
  function matches(oi) {
    const dbl = oi >= 1;
    return [
      { start: 301, dbl: oi >= 2, legs: 1, plus: 0 },
      { start: 501, dbl, legs: 1, plus: 0.25 },
      { start: 501, dbl, legs: 2, plus: 0.4, title: true },
    ];
  }
  const LADDER = [];
  OPPONENTS.forEach((o, oi) => matches(oi).forEach((m, mi) => LADDER.push(Object.assign({
    id: `l${oi + 1}-${mi + 1}`, ch: oi + 1, n: mi + 1, opp: o, ai: Math.min(6, o.level + m.plus),
  }, m))));
  // stars for a won match: darts per leg (the fewer the better), by the start score
  function matchStars(won, dartsPerLeg, start) {
    if (!won) return 0;
    const [a, b] = start === 301 ? [21, 30] : [30, 45];
    return dartsPerLeg <= a ? 3 : dartsPerLeg <= b ? 2 : 1;
  }
  // checkouts: finish the score on a double within 9 darts (3 visits); a bust ends the visit
  const CHECKOUT_CHAPTERS = [
    { id: 1, icon: '🎯', list: [32, 40, 16, 36, 24, 50, 20, 56, 48, 60], needStars: 0 },
    { id: 2, icon: '🔥', list: [61, 70, 81, 76, 90, 96, 100, 87, 110, 104], needStars: 18 },
    { id: 3, icon: '🐟', list: [121, 130, 141, 124, 150, 132, 160, 158, 164, 170], needStars: 18 },
  ];
  const CHECKOUTS = [];
  CHECKOUT_CHAPTERS.forEach((c) => c.list.forEach((s, i) => CHECKOUTS.push({ id: `c${c.id}-${i + 1}`, ch: c.id, n: i + 1, start: s })));
  // stars for a checkout: finishing in the fewest darts possible is 3, up to 3 more is 2, within 9 is 1
  const checkoutStars = (darts, par) => (darts <= par ? 3 : darts <= par + 3 ? 2 : 1);
  // Target mode (the target board): 9 darts, the bands score 25/50/75/100
  const targetStars = (pts) => (pts >= 600 ? 3 : pts >= 400 ? 2 : pts > 0 ? 1 : 0);
  return { OPPONENTS, LADDER, matchStars, CHECKOUT_CHAPTERS, CHECKOUTS, checkoutStars, targetStars };
})();
