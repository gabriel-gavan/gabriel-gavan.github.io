// Balances Neon Penalty: node scripts/penalty_sim.js [N]. Plays every kind of kick with a model of an average player.
const path = require('path');
const P = require(path.join(__dirname, '..', 'games', 'Neon Penalty', 'penalty.js'));
const N = +process.argv[2] || 4000, rng = P.seeded(7), pc = (a) => String(Math.round(a * 100)).padStart(3) + '%';
// an average player aims between the keeper and the post, and is off by about 35 cm; with wind they correct most of it
function playerShot(o) {
  const side = rng() < 0.5 ? -1 : 1, tx = side * (1.7 + rng() * 1.5), ty = 0.4 + rng() * 1.7;
  const power = 0.35 + rng() * 0.5, s = P.shot({ ...o, tx: tx + P.gauss(rng) * 0.35, ty: Math.max(0.2, ty + P.gauss(rng) * 0.3), power, curl: P.gauss(rng) * 0.35 });
  if (o.wind) s.tx -= s.drift * (0.55 + rng() * 0.5);
  return s;
}
function freeKick(o) { // over or round the wall
  const side = -Math.sign(o.x || 0.01), over = rng() < 0.6, tx = (over ? side : -side) * (1.2 + rng() * 1.8);
  return P.shot({ ...o, tx: tx + P.gauss(rng) * 0.45, ty: Math.max(0.2, 1.1 + rng() * 1.2 + P.gauss(rng) * 0.35), power: 0.3 + rng() * 0.4, curl: (over ? 0 : -side) * (0.8 + rng() * 1.4), lift: over ? 1.3 + rng() : 0.4 });
}
function playerSave(lv, wind) { // sees the ball, taps after about 0.4 s
  const s = P.botShot(lv, rng, { wind }), end = P.ballAt(s, s.T);
  const t = Math.max(0.12, 0.4 + P.gauss(rng) * 0.07), d = P.playerDive(t, end[0] + P.gauss(rng) * 0.3, end[1] + P.gauss(rng) * 0.28);
  return P.outcome(s, rng() < 0.12 ? P.playerDive(t, -end[0], end[1]) : d);
}
const rate = (f, ok = 'goal') => { let n = 0; for (let i = 0; i < N; i++) if (f().res === ok) n++; return n / N; };
module.exports = { P, rng, playerShot, freeKick, playerSave, rate };
if (require.main === module) {
  console.log('lv | penalty | wind 3 | free kick 20 m, wall 3 | 24 m, wall 4 | your saves | bot scores');
  for (let lv = 0; lv <= 10; lv++) {
    const a = rate(() => { const s = playerShot({}); return P.outcome(s, P.decide(s, lv, rng)); });
    const b = rate(() => { const s = playerShot({ wind: rng() < 0.5 ? 3 : -3 }); return P.outcome(s, P.decide(s, lv, rng)); });
    const fk = (z, n) => rate(() => { const x = (rng() - 0.5) * 12, s = freeKick({ x, z }); return P.outcome(s, P.decide(s, lv, rng), P.wallOf(x, z, n)); });
    const sv = rate(() => playerSave(lv), 'save'), bs = rate(() => playerSave(lv));
    console.log(String(lv).padStart(2), '|', pc(a), '  |', pc(b), ' |', pc(fk(20, 3)), '                 |', pc(fk(24, 4)), '       |', pc(sv), '      |', pc(bs));
  }
}
