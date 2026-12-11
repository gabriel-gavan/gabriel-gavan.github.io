// Works out the star limits of every match in games/Neon Penalty/levels.js and writes them into its NEED table: node scripts/penalty_need.js
const fs = require('fs'), path = require('path');
const { P, rng, playerShot, freeKick, playerSave } = require('./penalty_sim.js');
const FILE = path.join(__dirname, '..', 'games', 'Neon Penalty', 'levels.js');
const { LEVELS } = require(FILE), N = 4000;
const w = (L) => (L.wind ? (rng() < 0.5 ? 1 : -1) * L.wind * (0.6 + rng() * 0.4) : 0);
const goal = (L) => { const s = playerShot({ wind: w(L) }); return P.outcome(s, P.decide(s, L.keeper, rng)).res === 'goal'; };
const tries = {
  shoot: goal,
  free: (L) => { const x = (rng() - 0.5) * 12, s = freeKick({ x, z: L.dist, wind: 0 }); return P.outcome(s, P.decide(s, L.keeper, rng), P.wallOf(x, L.dist, L.wall)).res === 'goal'; },
  // aims at the target: 0.8 m wide, the keeper is there too
  target: (L) => { const tx = (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 1.4), ty = 0.5 + rng() * 1.6, s = P.shot({ tx: tx + P.gauss(rng) * 0.33, ty: ty + P.gauss(rng) * 0.3, power: 0.6 });
    return Math.hypot(s.tx - tx, s.ty - ty) < 0.62 && P.outcome(s, P.decide(s, L.keeper, rng)).res === 'goal'; },
  save: (L) => playerSave(L.kicker, w(L)).res === 'save',
};
const need = [[], [], [], [], [], []];
for (const L of LEVELS) {
  let txt, val;
  if (L.kind === 'duel') {
    let win = 0, two = 0; const lost = [];
    for (let i = 0; i < N; i++) {
      let a = 0, b = 0, k = 0;
      const mine = () => { if (goal(L)) a++; }, his = () => { if (playerSave(L.kicker, w(L)).res === 'goal') b++; };
      for (k = 0; k < 5; k++) { mine(); his(); }
      const by = a - b, c = b;
      while (a === b && k++ < 30) { mine(); his(); }
      if (a > b) { win++; if (by >= 2) two++; lost.push(c); }
    }
    const clean = [0, 1, 2, 3].find((c) => lost.filter((x) => x <= c).length / win > 0.3);
    val = [Math.max(1, clean)]; txt = `win ${Math.round(win / N * 100)}%, by two ${Math.round(two / N * 100)}%, clean <= ${clean}`;
  } else {
    const h = Array(L.kicks + 1).fill(0);
    for (let i = 0; i < N; i++) { let n = 0; for (let k = 0; k < L.kicks; k++) if (tries[L.kind](L)) n++; h[n]++; }
    const atLeast = (n) => h.slice(n).reduce((a, b) => a + b, 0) / N;
    let one = 1; while (atLeast(one + 1) > 0.68) one++;
    let three = L.kicks; while (three > one + 1 && atLeast(three) < 0.13) three--;
    one = Math.min(one, L.kicks - 2); three = Math.max(three, one + 2);
    if (L.ch < 3 || L.kind === 'save') one = Math.max(1, one - 1); // gentle at the start; real reactions vary more than the model's
    val = [one, Math.round((one + three) / 2), three]; if (val[1] === three) val[1]--;
    txt = val.map((n) => `${n}: ${Math.round(atLeast(n) * 100)}%`).join(', ');
  }
  need[L.ch - 1].push(val);
  console.log(L.id, L.kind.padEnd(6), txt);
}
const src = fs.readFileSync(FILE, 'utf8');
fs.writeFileSync(FILE, src.replace(/  const NEED = .*;\n/, () => '  const NEED = ' + JSON.stringify(need) + ';\n').replace('  /*NEED*/\n', ''));
