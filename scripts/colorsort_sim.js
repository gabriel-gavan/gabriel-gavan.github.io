// Neon Color Sort: build every level, check that its solution sorts the tubes, and time the solver.
// Usage: node scripts/colorsort_sim.js [--table]
const path = require('path');
const G = require(path.join(__dirname, '..', 'games', 'Neon Color Sort', 'cs.js'));
const { LEVELS, moveLimit } = require(path.join(__dirname, '..', 'games', 'Neon Color Sort', 'levels.js'));
const table = process.argv.includes('--table');
let bad = 0, worst = 0;
for (const L of LEVELS) {
  const t0 = Date.now();
  const st = G.build({ n: L.colors, C: L.C, seed: L.seed, hidden: L.hidden, spares: L.spares });
  const ms = Date.now() - t0;
  worst = Math.max(worst, ms);
  if (!st) { console.log(L.id, 'NO DEAL'); bad++; continue; }
  const play = G.clone(st);
  for (const [a, b] of st.solution) if (!G.pour(play, a, b)) { console.log(L.id, 'bad move', a, b); bad++; break; }
  if (!G.won(play)) { console.log(L.id, 'solution does not sort'); bad++; }
  if (table) console.log(`${L.id.padEnd(5)} colours ${String(L.colors).padStart(2)} tubes ${st.tubes.length} par ${String(st.par).padStart(3)}${L.limit ? ' limit ' + moveLimit(st.par) : ''}${L.hidden ? ' hidden' : ''} ${ms} ms`);
}
console.log(bad ? `${bad} problems` : 'all levels sortable', '· slowest build', worst, 'ms');
process.exit(bad ? 1 : 0);
