// Plays every Neon Merge Drop level with the bot in md.js, to measure par and the drop limits.
// Usage: node scripts/merge_drop_sim.js [--runs=6] [--level=3-5] [--ch=2] [--table]
// Prints per level: how often the bot makes the goal (without a drop limit), its median and worst drops, and (with --table)
// the PAR and WORST lists for levels.js (PAR = halfway between median and worst). Run levels in parallel with --level.
'use strict';
const path = require('path');
const G = require(path.join(__dirname, '../games/Neon Merge Drop/md.js'));
const { LEVELS, seeded } = require(path.join(__dirname, '../games/Neon Merge Drop/levels.js'));
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v === undefined ? true : v]; }));
const RUNS = +(args.runs || 6);

function play(L, seed) {
  const st = G.create(L.cols, L.rows, { walls: L.walls, start: L.start });
  const rng = seeded(seed);
  const queue = (L.queue || []).slice();
  const next = () => (queue.length ? queue.shift() : G.nextValue(st, rng));
  let v = next(), nx = next(), used = 0;
  while (G.maxTile(st) < L.goal) {
    if (used > 1500) return { win: false, used };
    const c = G.bestColumn(st, v, nx);
    if (c < 0) return { win: false, used };
    G.drop(st, c, v);
    used++;
    if (L.flip && used % L.flip === 0) G.flip(st);
    v = nx; nx = next();
  }
  return { win: true, used };
}

const table = [], worst = [];
for (const L of LEVELS) {
  if ((args.level && L.id !== args.level) || (args.ch && L.ch !== +args.ch)) { table.push(0); worst.push(0); continue; }
  const used = [];
  let wins = 0;
  for (let k = 0; k < RUNS; k++) { const r = play(L, L.seed + k * 9973); if (r.win) { wins++; used.push(r.used); } }
  used.sort((a, b) => a - b);
  const med = used.length ? used[used.length >> 1] : 0, mx = used[used.length - 1] || 0;
  table.push(L.tutorial ? 2 : Math.round((med + mx) / 2));
  worst.push(L.tutorial ? 2 : mx);
  console.log(`${L.id.padEnd(5)} ${L.cols}x${L.rows} goal=${String(L.goal).padEnd(5)} start=${L.start.length} flip=${L.flip} win=${Math.round(100 * wins / RUNS)}% med=${med} max=${mx || '-'}`);
}
if (args.table) { console.log('PAR: ' + JSON.stringify(table)); console.log('WORST: ' + JSON.stringify(worst)); }
