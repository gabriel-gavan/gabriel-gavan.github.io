// Neon Chess: checks the rules engine (perft node counts from well-known positions), hashes, SAN and the AI.
// node scripts/chess_test.js
const C = require('../games/Neon Chess/chess.js');
function perft(pos, d) {
  if (d === 0) return 1;
  let n = 0;
  for (const m of pos.legal()) {
    const ha = pos.ha, hb = pos.hb;
    pos.make(m);
    const p2 = pos.clone(); p2.rehash();
    if (p2.ha !== pos.ha || p2.hb !== pos.hb) throw new Error('hash drift after ' + pos.fen());
    n += perft(pos, d - 1);
    pos.unmake();
    if (pos.ha !== ha || pos.hb !== hb) throw new Error('unmake hash');
  }
  return n;
}
const CASES = [
  [C.START, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
let bad = 0;
for (const [fen, want] of CASES) {
  const pos = new C.Position(fen);
  want.forEach((w, i) => { const got = perft(pos, i + 1); if (got !== w) { bad++; console.log('PERFT FAIL', fen, 'd' + (i + 1), got, '!=', w); } });
  if (pos.fen() !== fen) { bad++; console.log('FEN round trip', pos.fen(), fen); }
}
// SAN and status
const p = new C.Position();
for (const s of ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']) { const m = p.parseSan(s); if (!m) { bad++; console.log('SAN parse', s); break; } p.make(m); }
const st = p.status();
if (!st || st.result !== '1-0' || st.reason !== 'mate') { bad++; console.log('mate status', st); }
// mate search
const mp = new C.Position('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
const mm = C.mateIn(mp, 1);
if (!mm || mp.uci(mm) !== 'd1d8') { bad++; console.log('mate in 1', mm && mp.uci(mm)); }
// the AI takes a hanging queen and finds a mate in 2 at the top level
const t0 = Date.now();
const q = C.bestMove('rnb1kbnr/pppp1ppp/8/4p1q1/3P4/2N5/PPP1PPPP/R1BQKBNR w KQkq - 0 1', 5);
if (q !== 'c1g5') { bad++; console.log('takes queen', q); }
const m2 = C.bestMove('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 6);
if (m2 !== 'h5f7') { bad++; console.log('scholar mate', m2); }
console.log('AI moves in', Date.now() - t0, 'ms');
for (let lv = 1; lv <= 6; lv++) { const t = Date.now(); const mv = C.bestMove(C.START, lv); console.log('level', lv, mv, Date.now() - t, 'ms'); }
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
