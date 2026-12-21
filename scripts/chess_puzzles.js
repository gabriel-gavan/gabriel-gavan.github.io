// Neon Chess: finds the mate puzzles for games/Neon Chess/puzzles.js.
// Plays games between the weaker AI levels and keeps positions where the side to move has exactly one first move that
// forces mate in N (and no faster mate), with material not too lopsided. Each puzzle: FEN, N and the main line (UCI).
// node scripts/chess_puzzles.js shard <seed> <out.json>   finds puzzles (run several shards at once, one per core)
// node scripts/chess_puzzles.js merge <a.json> <b.json>…  writes games/Neon Chess/puzzles.js
const fs = require('fs'), path = require('path');
const C = require('../games/Neon Chess/chess.js');
const MODE = process.argv[2] || 'shard';
const WANT = { 1: 8, 2: 20, 3: 12 }; // per shard; the merge keeps 40/40/20 for the campaign and the rest for Daily Puzzles
const got = { 1: [], 2: [], 3: [] }, seen = new Set();
let s = +(process.argv[3] || 12345);
const rng = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
const eng = new C.Engine();
const VAL = [0, 1, 3, 3, 5, 9, 0];
function material(pos) {
  let w = 0, b = 0, n = 0;
  for (const pc of pos.b) { if (!pc) continue; n++; if (pc > 0) w += VAL[pc]; else b += VAL[-pc]; }
  return { w, b, n };
}
function mainLine(pos, n) {
  const p = pos.clone(), line = [];
  for (let k = n; k >= 1; k--) {
    const m = k === n ? C.matingMoves(p, k)[0] : C.mateIn(p, k);
    line.push(p.uci(m)); p.make(m);
    if (k > 1) { const d = C.bestDefence(p, k); line.push(p.uci(d)); p.make(d); }
  }
  return line;
}
function check(pos) {
  const key = pos.fen().split(' ').slice(0, 4).join(' ');
  if (seen.has(key)) return;
  seen.add(key);
  const r = eng.think(pos.clone(), 6, 90);
  if (r.score < C.MATE - 500) return;
  const n = Math.ceil((C.MATE - r.score) / 2);
  if (n < 1 || n > 3 || got[n].length >= WANT[n]) return;
  const mat = material(pos), us = pos.side === 1 ? mat.w - mat.b : mat.b - mat.w;
  if (mat.n < 8 || us > 8 || us < -10) return;
  if (n > 1 && C.mateIn(pos.clone(), n - 1)) return;
  const firsts = C.matingMoves(pos.clone(), n);
  if (firsts.length !== 1) return;
  got[n].push({ fen: pos.fen(), n, line: mainLine(pos, n) });
  process.stdout.write(`m${n}:${got[n].length} `);
  fs.writeFileSync(process.argv[4], JSON.stringify(got));
}
const done = () => Object.keys(WANT).every((k) => got[k].length >= WANT[k]);
let games = 0;
while (MODE === 'shard' && !done() && games < 1500) {
  games++;
  const pos = new C.Position();
  const lw = 1 + Math.floor(rng() * 4), lb = 1 + Math.floor(rng() * 4);
  for (let ply = 0; ply < 160; ply++) {
    if (pos.status()) break;
    if (ply >= 14) check(pos);
    const u = C.bestMove(pos.fen(), pos.side === 1 ? lw : lb, rng);
    pos.make(pos.parseUci(u));
  }
}
console.log('\ngames', games, Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.length])));
if (MODE === 'merge') {
  const all = { 1: [], 2: [], 3: [] }, keys = new Set();
  for (const f of process.argv.slice(3).filter((x) => fs.existsSync(x))) {
    const g = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const k of [1, 2, 3]) for (const p of g[k] || []) { const key = p.fen.split(' ').slice(0, 4).join(' '); if (!keys.has(key)) { keys.add(key); all[k].push(p); } }
  }
  Object.assign(got, all);
  console.log('merged', got[1].length, got[2].length, got[3].length);
} else process.exit(0);
const out = path.join(__dirname, '..', 'games', 'Neon Chess', 'puzzles.js');
const pack = (list) => list.map((p) => `[${JSON.stringify(p.fen)},${p.n},${JSON.stringify(p.line.join(' '))}]`).join(',\n  ');
const camp = [...got[1].slice(0, 40), ...got[2].slice(0, 40), ...got[3].slice(0, 20)];
const daily = [...got[2].slice(40), ...got[3].slice(20)];
fs.writeFileSync(out, `// Neon Chess: mate puzzles found by scripts/chess_puzzles.js in games between the AI levels: [FEN, mate in N, main line (UCI)].
// Every puzzle has exactly one first move that mates in N and no faster mate. CAMPAIGN: 40 mate in 1, 40 mate in 2, 20 mate in 3.
window.NCH_PUZZLES = {
 campaign: [
  ${pack(camp)}
 ],
 daily: [
  ${pack(daily)}
 ]
};
`);
console.log('wrote', out, camp.length, daily.length);
