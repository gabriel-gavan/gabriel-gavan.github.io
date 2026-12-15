// Neon Bubble Pop: plays every level with a bot to set the shots and the star scores (games/Neon Bubble Pop/levels.js, TUNE).
// node scripts/bubble_sim.js [runs] [first-last] [--kind=boss]   prints a table; with --write it puts the TUNE line into levels.js (levels not played keep their numbers)
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'games', 'Neon Bubble Pop');
const B = require(path.join(DIR, 'bubble.js'));
const { LEVELS } = require(path.join(DIR, 'levels.js'));
function play(L, skill, seed, limit) {
  const rng = B.seeded(seed), G = B.create(Object.assign({}, L.spec));
  G.rng = B.seeded(L.spec.seed * 7 + seed); // the launcher's colours differ from game to game
  let cur = B.nextShot(G), next = B.nextShot(G), left = limit;
  for (;;) {
    // swap when the other orb makes a bigger pop
    const a = B.botAim(G, cur, skill, rng), t = B.trace(G, a);
    left--;
    if (t.cell) B.place(G, t.cell[0], t.cell[1], cur); else G.shots++;
    B.turnEnd(G);
    const r = B.result(G, L.kind, left);
    if (r) return { win: r === 'win', shots: limit - left, score: G.score + (r === 'win' ? B.winBonus(G, left) : 0) };
    cur = next; next = B.nextShot(G);
  }
}
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const args = process.argv.slice(2), runs = +(args.find((a) => /^\d+$/.test(a)) || 16), range = args.find((a) => /^\d+-\d+$/.test(a));
const [from, to] = range ? range.split('-').map(Number) : [1, LEVELS.length];
const kind = (args.find((a) => a.startsWith('--kind=')) || '').slice(7); // e.g. --kind=boss: only those levels
const tune = [];
const t0 = Date.now();
LEVELS.forEach((L, i) => {
  if (i + 1 < from || i + 1 > to || (kind && L.kind !== kind)) { tune.push([L.shots, L.stars[0], L.stars[1]]); return; } // kept as it is
  // 1. how many shots an average player needs
  const free = []; for (let k = 0; k < runs; k++) free.push(play(L, 0.5, 100 + k, 90));
  const used = free.filter((g) => g.win).map((g) => g.shots);
  const shots = Math.max(12, Math.ceil(pct(used, 0.7) * 1.2) + 3);
  // 2. scores with that many shots: 2 stars for a good game, 3 for a great one
  const g = []; for (let k = 0; k < runs; k++) g.push(play(L, 0.6, 500 + k, shots));
  const wins = g.filter((x) => x.win), sc = wins.map((x) => x.score);
  const s2 = Math.round(pct(sc, 0.45) / 50) * 50, s3 = Math.round(pct(sc, 0.85) / 50) * 50;
  tune.push([shots, s2, Math.max(s3, s2 + 200)]);
  console.log(`${L.id.padEnd(5)} ${L.kind.padEnd(5)} rows ${L.spec.rows} col ${L.spec.colours} ${L.spec.shape.padEnd(8)} | free-play wins ${used.length}/${runs} shots p70 ${pct(used, 0.7)} -> limit ${shots} | win ${wins.length}/${runs} | stars ${s2} ${s3}`);
});
console.log('ms', Date.now() - t0);
if (args.includes('--write')) {
  const file = path.join(DIR, 'levels.js'), src = fs.readFileSync(file, 'utf8');
  const out = src.replace(/const TUNE = \[.*\];/, 'const TUNE = ' + JSON.stringify(tune) + ';');
  fs.writeFileSync(file, out);
  console.log('levels.js updated');
}
