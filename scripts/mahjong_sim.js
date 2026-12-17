// Checks the 100 Neon Mahjong Solitaire levels: every deal is built, its own solution is played to the end, and a greedy
// bot (the hint) plays it too, shuffling when stuck. Usage: node scripts/mahjong_sim.js [--table]
const path = require('path');
const G = require(path.join(__dirname, '..', 'games', 'Neon Mahjong', 'mj.js'));
const { CHAPTERS, LEVELS } = require(path.join(__dirname, '..', 'games', 'Neon Mahjong', 'levels.js'));
const table = process.argv.includes('--table');

let bad = 0;
for (const c of CHAPTERS) {
  const ls = LEVELS.filter((L) => L.ch === c.id);
  const sizes = [];
  let botWins = 0, shuffles = 0;
  for (const L of ls) {
    const st = G.build(L);
    const n = st.tiles.length;
    sizes.push(n);
    // the built-in solution
    const s1 = G.clone(st);
    for (const [a, b] of st.solution) if (!G.match(s1, a, b)) { console.log(`${L.id}: solution step fails`); bad++; break; }
    if (!G.won(s1)) { console.log(`${L.id}: solution does not clear`); bad++; }
    // faces: even per match class
    const cnt = {};
    for (const t of st.tiles) cnt[G.matchClass(t.f)] = (cnt[G.matchClass(t.f)] || 0) + 1;
    if (Object.values(cnt).some((v) => v % 2)) { console.log(`${L.id}: odd face count`); bad++; }
    // the greedy bot, with up to 3 shuffles
    const s2 = G.clone(st), rng = G.seeded(L.seed + 5);
    let sh = 0, matches = 0;
    while (!G.won(s2)) {
      const p = G.bestPair(s2);
      if (!p) { if (sh >= 3 || !G.reshuffle(s2, rng)) break; sh++; continue; }
      G.match(s2, p[0], p[1]);
      matches++;
      if (L.storm && matches % L.storm === 0) G.reshuffle(s2, rng);
    }
    if (G.won(s2)) botWins++;
    shuffles += sh;
    const layers = Math.max(...st.tiles.map((t) => t.l)) + 1;
    if (table) console.log(`${L.id.padEnd(5)} ${L.layout.padEnd(9)} tiles ${String(n).padStart(3)} layers ${layers} kinds ${L.types}${L.lucky ? ' lucky' : ''}${L.storm ? ' storm' + L.storm : ''}${L.timer ? ' timer' : ''}  bot ${G.won(s2) ? 'won' : 'lost'}${sh ? ' (' + sh + ' shuffles)' : ''}`);
  }
  console.log(`chapter ${c.id} ${c.shape}: tiles ${Math.min(...sizes)}-${Math.max(...sizes)}, bot wins ${botWins}/${ls.length}, shuffles ${shuffles}`);
}
console.log(bad ? `${bad} problems` : 'all levels solvable');
process.exitCode = bad ? 1 : 0;
