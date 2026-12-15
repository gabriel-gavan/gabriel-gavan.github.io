// Plays every Neon 2048 level with the expectimax bot in g2048.js, to measure par (the moves a good player needs).
// Usage: node scripts/g2048_sim.js [--runs=6] [--level=3-5] [--ch=2] [--table]
// Prints per level: how often the bot reaches the goal, its median and worst moves, and (with --table) the PAR and WORST lists for levels.js
// (PAR = halfway between median and worst; levels run in parallel with --level=ch-n, one process each).
'use strict';
const path = require('path');
const dir = path.join(__dirname, '..', 'games', 'Neon 2048');
const G = require(path.join(dir, 'g2048.js'));
const { LEVELS } = require(path.join(dir, 'levels.js'));

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v === undefined ? true : v]; }));
const RUNS = +(args.runs || 6);

function play(L, rng) {
  const st = G.create(L.size, L.start);
  let used = 0;
  while (G.maxTile(st) < L.goal) {
    if (used > 3000) return { win: false, used };
    const d = G.bestMove(st);
    if (!d) return { win: false, used };
    G.slide(st, d);
    G.spawn(st, rng, L.x2);
    used++;
  }
  return { win: true, used };
}

let seed = 11;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const table = [], worst = [];
for (const L of LEVELS) {
  if (args.level && L.id !== args.level) { table.push(0); worst.push(0); continue; }
  if (args.ch && L.ch !== +args.ch) { table.push(0); worst.push(0); continue; }
  const used = [];
  let wins = 0;
  for (let k = 0; k < RUNS; k++) { const r = play(L, rng); if (r.win) { wins++; used.push(r.used); } }
  used.sort((a, b) => a - b);
  const med = used.length ? used[used.length >> 1] : 0;
  const mx = used[used.length - 1] || 0;
  table.push(L.tutorial ? 2 : Math.round((med + mx) / 2));
  worst.push(L.tutorial ? 2 : mx);
  console.log(`${L.id.padEnd(5)} ${L.size}x${L.size} goal=${String(L.goal).padEnd(5)} start=${L.start.length} est=${L.par} win=${Math.round(100 * wins / RUNS)}% med=${med} max=${used[used.length - 1] || '-'}`);
}
if (args.table) { console.log('PAR: ' + JSON.stringify(table)); console.log('WORST: ' + JSON.stringify(worst)); }
