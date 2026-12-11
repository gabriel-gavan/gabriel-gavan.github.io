// Plays thousands of Neon Ludo matches bot against bot, to check the rules and balance the levels in games/Neon Ludo/levels.js.
// Usage: node scripts/ludo_sim.js [matches per setup]   ("me" is seat 3, blue, playing at level 1 like an average person)
const path = require('path');
const L = require(path.join(__dirname, '..', 'games', 'Neon Ludo', 'ludo.js'));
const N = +process.argv[2] || 2000, ME = 3;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
// the track must be 52 different neighbouring squares and lead into each home column
if (L.TRACK.length !== 52 || new Set(L.TRACK.map(String)).size !== 52) throw new Error('track');
L.TRACK.forEach((a, i) => { const b = L.TRACK[(i + 1) % 52]; if (Math.abs(a[0] - b[0]) > 1 || Math.abs(a[1] - b[1]) > 1) throw new Error('gap ' + i); });
for (let p = 0; p < 4; p++) { const e = L.TRACK[L.square(p, 50)], c = L.COLUMN[p][0]; if (Math.abs(e[0] - c[0]) + Math.abs(e[1] - c[1]) !== 1) throw new Error('column ' + p); }
function match(seats, rules, bot, seed, me = 1) {
  const g = L.create(seats, rules, seed), rng = L.seeded(seed + 5);
  g.turn = ME;
  let n = 0, total = 0;
  while (!g.over && n++ < 20000) {
    total++;
    L.roll(g);
    let list;
    while (g.dice.length && !g.over && (list = L.allMoves(g)).length) L.play(g, L.choose(g, list, g.turn === ME || (g.rules.team && g.turn === L.partner(ME)) ? (g.turn === ME ? me : bot) : bot, rng));
    L.endTurn(g);
    if (!g.rules.team && g.order.includes(ME)) break;
  }
  if (n >= 20000) throw new Error('endless match');
  const place = g.rules.team ? (L.done(g, ME) && L.done(g, L.partner(ME)) ? 1 : 2) : g.order.indexOf(ME) + 1;
  return { place, rolls: g.rolls[ME], total, cap: g.captures[ME], lost: g.lost[ME] };
}
function report(name, seats, rules, bot, me) {
  const r = []; for (let i = 0; i < N; i++) r.push(match(seats, rules, bot, i * 31 + 7, me));
  const pl = [1, 2, 3, 4].map((p) => Math.round(r.filter((x) => x.place === p).length / N * 100));
  const w = r.filter((x) => x.place === 1), q = (k, f) => { const a = w.map((x) => x[k]).sort((a, b) => a - b); return a[Math.floor(a.length * f)]; };
  console.log(name.padEnd(34), 'place %', pl.join('/'), '| wins: rolls', q('rolls', 0.25), q('rolls', 0.5), q('rolls', 0.75), '| captures', q('cap', 0.25), q('cap', 0.5), q('cap', 0.75), '| lost', q('lost', 0.25), q('lost', 0.5), q('lost', 0.75), '| all rolls', Math.round(r.reduce((a, x) => a + x.total, 0) / N));
}
module.exports = { match };
if (require.main === module) {
  const duo = [false, true, false, true], four = [true, true, true, true];
  for (const bot of [0, 1, 2]) {
    report('1v1 1 pawn, bot ' + bot, duo, { pieces: 1, stars: false }, bot);
    report('1v1 2 pawns, bot ' + bot, duo, { pieces: 2, stars: false }, bot);
    report('1v1 4 pawns, bot ' + bot, duo, {}, bot);
    report('4 players 2 pawns, bot ' + bot, four, { pieces: 2 }, bot);
    report('4 players 4 pawns, bot ' + bot, four, {}, bot);
    report('4p 3 pawns forced, bot ' + bot, four, { pieces: 3, forced: true }, bot);
    report('4p 3 pawns 2 dice, bot ' + bot, four, { pieces: 3, dice2: true }, bot);
    report('4p 3 pawns chests, bot ' + bot, four, { pieces: 3, chests: true }, bot);
    report('team 2 pawns, bot ' + bot, four, { pieces: 2, team: true }, bot);
    report('team 3 pawns, bot ' + bot, four, { pieces: 3, team: true }, bot);
  }
}
// the tour: how often an average player gets each place and meets each goal
if (require.main === module) {
  const { LEVELS } = require(path.join(__dirname, '..', 'games', 'Neon Ludo', 'levels.js'));
  for (const V of LEVELS) {
    const r = []; for (let i = 0; i < N; i++) r.push(match(V.seats, V.rules, V.bot, i * 17 + 3));
    const w = r.filter((x) => x.place === 1), ok = (x, g) => (g.type === 'rolls' ? x.rolls <= g.n : g.type === 'caps' ? x.cap >= g.n : x.lost <= g.n);
    const pc = (a, b) => Math.round(a / b * 100) + '%';
    console.log(V.id, `${V.players}p ${V.rules.pieces} pawns bot ${V.bot}`.padEnd(20), '1st', pc(w.length, N), '2nd', pc(r.filter((x) => x.place === 2).length, N),
      '| when winning:', V.goals.map((g) => `${g.type} ${g.n}: ${pc(w.filter((x) => ok(x, g)).length, w.length)}`).join(', '), '| 3 stars', pc(w.filter((x) => V.goals.every((g) => ok(x, g))).length, N), '| rolls', Math.round(r.reduce((a, x) => a + x.total, 0) / N));
  }
}
