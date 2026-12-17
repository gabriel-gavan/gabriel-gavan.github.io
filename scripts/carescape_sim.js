// Checks every Neon Car Escape lot: it builds, it can be cleared by tapping free cars, and playing it out takes par moves.
// Run: node scripts/carescape_sim.js [--table]
const path = require('path');
const dir = path.join(__dirname, '..', 'games', 'Neon Car Escape');
const G = require(path.join(dir, 'ce.js'));
const { LEVELS, specOf, timeLimit } = require(path.join(dir, 'levels.js'));

let bad = 0, slowest = 0;
const rows = [];
for (const L of LEVELS) {
  const t0 = Date.now();
  const st = G.build(specOf(L));
  const ms = Date.now() - t0;
  slowest = Math.max(slowest, ms);
  if (!st) { console.log(L.id, 'did not build'); bad++; continue; }
  // play it: tap a hinted car until the lot is empty
  const s = G.clone(st);
  let guard = 0;
  while (!G.won(s) && guard++ < 500) {
    const h = G.hint(s);
    if (h < 0) break;
    G.tap(s, h);
  }
  if (!G.won(s)) { console.log(L.id, 'cannot be cleared'); bad++; continue; }
  if (s.moves !== st.par || s.bumps) { console.log(L.id, 'par', st.par, 'but took', s.moves, 'bumps', s.bumps); bad++; }
  if (L.blocks && !st.blocks.length) { console.log(L.id, 'no cones'); bad++; }
  if (L.fences && !st.fences.length) { console.log(L.id, 'no fences'); bad++; }
  const trucks = st.cars.filter((c) => c.len === 3).length, sleepers = st.cars.filter((c) => c.sleep).length;
  const free = G.freeCars(st).length;
  rows.push(`${L.id.padEnd(5)} ${L.W}x${String(L.H).padEnd(3)} cars ${String(st.cars.length).padStart(2)} trucks ${String(trucks).padStart(2)} cones ${st.blocks.length} fences ${String(st.fences.length).padStart(2)} sleep ${sleepers} free ${String(free).padStart(2)} rounds ${String(st.rounds).padStart(2)} par ${String(st.par).padStart(2)}${L.timer ? ' time ' + timeLimit(st.par) + 's' : ''} ${ms}ms`);
}
if (process.argv.includes('--table')) console.log(rows.join('\n'));
console.log(bad ? `${bad} problem(s)` : `all ${LEVELS.length} lots clear · slowest build ${slowest} ms`);
process.exit(bad ? 1 : 0);
