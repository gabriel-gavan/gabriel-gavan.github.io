// Neon Nonogram: check every campaign puzzle. Its clues come from its picture, it solves line by line from its given cells,
// and the picture matches its level (model, size). Also tries the mirrored pictures the Rush and Daily modes use.
// Run: node scripts/nonogram_sim.js [--table]
const G = require('../games/Neon Nonogram/ng.js');
const { LEVELS } = require('../games/Neon Nonogram/levels.js');
const PUZ = require('../games/Neon Nonogram/puzzles.js');
let bad = 0;
const rows = [];
if (PUZ.length !== LEVELS.length) { console.log(`puzzles.js has ${PUZ.length} puzzles, levels.js ${LEVELS.length}`); bad++; }
LEVELS.forEach((L, i) => {
  const P = PUZ[i];
  if (!P || P.id !== L.id || P.m !== L.m) { console.log(`${L.id}: puzzles.js is out of date (${P && P.m} for ${L.m})`); bad++; return; }
  const d = G.decode(P.px);
  if (Math.max(d.W, d.H) !== L.N) { console.log(`${L.id}: size ${d.W}x${d.H}, the level wants ${L.N}`); bad++; }
  const filled = d.sol.reduce((a, b) => a + b, 0);
  if (filled < d.W * d.H * 0.2) { console.log(`${L.id} ${L.m}: only ${filled} of ${d.W * d.H} cells filled`); bad++; }
  if (d.col.some((c) => c >= P.pal.length)) { console.log(`${L.id}: a colour outside the palette`); bad++; }
  const p = G.make(d.W, d.H, d.sol);
  const known = new Int8Array(d.W * d.H).fill(-1);
  for (const c of P.giv) known[c] = p.sol[c];
  if (!G.solve(p, known).solved) { console.log(`${L.id} ${L.m}: does not solve from its givens`); bad++; }
  const m = G.decode(G.mirror(P.px)), pm = G.make(m.W, m.H, m.sol);
  const gm = G.givens(pm, 7);
  const km = new Int8Array(m.W * m.H).fill(-1);
  for (const c of gm) km[c] = pm.sol[c];
  if (!G.solve(pm, km).solved) { console.log(`${L.id}: the mirrored picture does not solve`); bad++; }
  rows.push(`${L.id.padEnd(5)} ${L.m.padEnd(26)} ${(d.W + 'x' + d.H).padEnd(6)} filled ${String(Math.round(filled / (d.W * d.H) * 100)).padStart(3)}%  givens ${P.giv.length}`);
});
if (process.argv.includes('--table')) console.log(rows.join('\n'));
console.log(bad ? `${bad} problem(s)` : `all ${LEVELS.length} puzzles solve line by line`);
process.exit(bad ? 1 : 0);
