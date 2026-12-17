// Builds every Neon Trio Match level and checks it: the tile count, that the order the level was made from wins
// (with its cages and bombs), and how often a greedy bot that only sees the free tiles wins (a rough difficulty).
// Usage: node scripts/trio_sim.js [--table]
const path = require('path');
const G = require(path.join(__dirname, '../games/Neon Trio Match/tm.js'));
const { LEVELS, CHAPTERS, parTime } = require(path.join(__dirname, '../games/Neon Trio Match/levels.js'));

function playOrder(L) {
  const st = G.build(L);
  for (const id of st.order) {
    const r = G.pick(st, id);
    if (!r) return 'blocked ' + id;
    if (r.lost) return 'tray full';
    if (G.boomed(st)) return 'bomb';
  }
  return G.won(st) ? 'ok' : 'not cleared';
}
function playBot(L) {
  const st = G.build(L);
  for (let k = 0; k < 1000; k++) {
    if (G.won(st)) return true;
    const id = G.bestPick(st);
    if (id < 0) return false;
    const r = G.pick(st, id);
    if (r.lost || G.boomed(st)) return false;
  }
  return false;
}

const table = process.argv.includes('--table');
let bad = 0;
for (const C of CHAPTERS) {
  const ls = LEVELS.filter((L) => L.ch === C.id);
  let wins = 0, tiles = 0, minT = 1e9, maxT = 0;
  for (const L of ls) {
    const st = G.build(L);
    const n = st.tiles.length;
    const res = playOrder(L);
    const bot = playBot(L);
    if (res !== 'ok' || n % 3) { bad++; console.log('BAD', L.id, res, n); }
    wins += bot ? 1 : 0;
    tiles += n; minT = Math.min(minT, n); maxT = Math.max(maxT, n);
    if (table) {
      const layers = Math.max(...st.tiles.map((t) => t.l)) + 1;
      console.log(`${L.id.padEnd(5)} tiles ${String(n).padStart(3)} (want ${L.trios * 3}) ${L.w}x${L.h} layers ${layers}/${L.layers} types ${st.types} cages ${st.tiles.filter((t) => t.cage).length} bombs ${st.tiles.filter((t) => t.fuse).map((t) => t.fuse).join(',') || '-'} par ${parTime(n)}s bot ${bot ? 'win' : 'LOSE'}`);
    }
  }
  console.log(`chapter ${C.id} ${C.theme}: tiles ${minT}-${maxT} (avg ${Math.round(tiles / ls.length)}), greedy bot wins ${wins}/${ls.length}`);
}
console.log(bad ? `${bad} BAD levels` : 'all levels solvable');
