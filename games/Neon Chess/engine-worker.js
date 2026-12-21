// Neon Chess: runs the computer player off the page's thread, so the board keeps moving while it thinks.
// Messages (moves are UCI strings):
//   { id, kind: 'move', fen, level } -> { id, move }      the AI's move at a level (1-6)
//   { id, kind: 'hint', fen, ms }    -> { id, move }      the best move it finds in ms
//   { id, kind: 'mates', fen, n }    -> { id, moves }     every move that still forces mate in n (puzzles)
//   { id, kind: 'defend', fen, n }   -> { id, move }      the defence that holds out longest against mate in n
importScripts('chess.js');
self.onmessage = (e) => {
  const d = e.data, C = self.NCH_CHESS, out = { id: d.id };
  try {
    if (d.kind === 'hint') out.move = C.hintMove(d.fen, d.ms);
    else if (d.kind === 'mates') { const p = new C.Position(d.fen); out.moves = C.matingMoves(p, d.n).map((m) => p.uci(m)); }
    else if (d.kind === 'defend') { const p = new C.Position(d.fen); const r = C.bestDefence(p, d.n); out.move = r ? p.uci(r) : null; }
    else out.move = C.bestMove(d.fen, d.level);
  } catch (err) { out.move = null; }
  self.postMessage(out);
};
