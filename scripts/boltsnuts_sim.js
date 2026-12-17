// Neon Bolts & Nuts: build every level, check that its solution sorts the nuts, and time the solver.
// Usage: node scripts/boltsnuts_sim.js [--table]
const path = require('path');
const DIR = path.join(__dirname, '..', 'games', 'Neon Bolts and Nuts');
const G = require(path.join(DIR, 'bn.js'));
const { LEVELS, specOf, moveLimit } = require(path.join(DIR, 'levels.js'));
const table = process.argv.includes('--table');
let bad = 0, worst = 0;
for (const L of LEVELS) {
  const t0 = Date.now();
  const st = G.build(specOf(L));
  const ms = Date.now() - t0;
  worst = Math.max(worst, ms);
  if (!st) { console.log(L.id, 'NO DEAL'); bad++; continue; }
  const play = G.clone(st);
  for (const [a, b] of st.solution) if (!G.move(play, a, b)) { console.log(L.id, 'bad move', a, b); bad++; break; }
  if (!G.won(play)) { console.log(L.id, 'solution does not sort'); bad++; }
  const blockedAtStart = st.bolts.filter(G.blocked).length;
  if ((L.plates.length || L.keys || L.spares.some((s) => s.key)) && !blockedAtStart) { console.log(L.id, 'no plate or padlock'); bad++; }
  if (table) console.log(`${L.id.padEnd(5)} colours ${String(L.colors).padStart(2)} bolts ${st.bolts.length} par ${String(st.par).padStart(3)}${L.limit ? ' limit ' + moveLimit(st.par) : ''}`
    + `${L.hidden ? ' rusty' : ''}${blockedAtStart ? ' blocked ' + blockedAtStart : ''} ${ms} ms`);
}
console.log(bad ? `${bad} problems` : 'all levels sortable', '· slowest build', worst, 'ms');
process.exit(bad ? 1 : 0);
