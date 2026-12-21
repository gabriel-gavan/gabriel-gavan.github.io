// Neon Chess: plays the AI levels against each other to check that each level beats the one below it.
// node scripts/chess_arena.js [games per pair]
const C = require('../games/Neon Chess/chess.js');
const G = +(process.argv[2] || 6);
function play(wl, bl) {
  const pos = new C.Position();
  for (let ply = 0; ply < 240; ply++) {
    const st = pos.status();
    if (st) return st.result;
    const u = C.bestMove(pos.fen(), pos.side === 1 ? wl : bl);
    pos.make(pos.parseUci(u));
  }
  return '1/2-1/2';
}
for (let a = 1; a < 6; a++) {
  let sa = 0, sb = 0;
  for (let g = 0; g < G; g++) {
    const w = g % 2 ? a + 1 : a, b = g % 2 ? a : a + 1;
    const r = play(w, b);
    const wp = r === '1-0' ? 1 : r === '0-1' ? 0 : 0.5;
    if (w === a) { sa += wp; sb += 1 - wp; } else { sb += wp; sa += 1 - wp; }
  }
  console.log(`level ${a} vs ${a + 1}: ${sa} - ${sb}`);
}
