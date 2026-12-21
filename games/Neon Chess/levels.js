// Neon Chess: the ladder (6 opponents x 5 games) and the puzzle chapters (mate in 1, 2 and 3).
// An opponent opens when the one before is beaten in the title match (game 5) with at least needStars stars;
// a puzzle chapter opens when the one before has needStars stars. Inside a chapter the games and puzzles open one by one.
window.NCH_LEVELS = (function () {
  // level: the AI strength (1-6, a .5 is halfway to the next); room: the Poly Haven HDRI behind the table
  const OPPONENTS = [
    { id: 'milo', emoji: '👦', color: '#6bff9e', level: 1, room: 'comfy_cafe', needStars: 0 },
    { id: 'rosa', emoji: '👵', color: '#ffd34d', level: 2, room: 'veranda', needStars: 8 },
    { id: 'victor', emoji: '🧔', color: '#ff9f43', level: 3, room: 'reading_room', needStars: 8 },
    { id: 'yuki', emoji: '👩', color: '#22e6ff', level: 4, room: 'fireplace', needStars: 8 },
    { id: 'dmitri', emoji: '🎩', color: '#b06bff', level: 5, room: 'ballroom', needStars: 8 },
    { id: 'nova', emoji: '🤖', color: '#ff4fd8', level: 6, room: 'neon_photostudio', needStars: 8 },
  ];
  // the five games against each opponent: your colour and how much stronger the opponent plays than its base level
  const GAMES = [
    { you: 'w', plus: 0 },
    { you: 'b', plus: 0 },
    { you: 'w', plus: 0.3 },
    { you: 'b', plus: 0.3 },
    { you: 'w', plus: 0.5, title: true },
  ];
  const LADDER = [];
  OPPONENTS.forEach((o, oi) => GAMES.forEach((g, gi) => LADDER.push({
    id: `l${oi + 1}-${gi + 1}`, ch: oi + 1, n: gi + 1, opp: o, you: g.you, ai: Math.min(6, o.level + g.plus), title: !!g.title,
  })));
  const PUZZLE_CHAPTERS = [
    { id: 1, mate: 1, icon: '♙', from: 0, count: 40, needStars: 0 },
    { id: 2, mate: 2, icon: '♘', from: 40, count: 40, needStars: 60 },
    { id: 3, mate: 3, icon: '♕', from: 80, count: 20, needStars: 60 },
  ];
  const PUZZLES = [];
  PUZZLE_CHAPTERS.forEach((c) => { for (let i = 0; i < c.count; i++) PUZZLES.push({ id: `p${c.id}-${i + 1}`, ch: c.id, n: i + 1, idx: c.from + i, mate: c.mate }); });
  // stars: a win with no hints or take-backs is 3, with up to 2 it is 2; a draw is 1. Puzzles: 3 clean, 2 with one slip.
  const gameStars = (result, helps) => (result === 'win' ? (helps === 0 ? 3 : helps <= 2 ? 2 : 1) : result === 'draw' ? 1 : 0);
  const puzzleStars = (slips) => (slips === 0 ? 3 : slips === 1 ? 2 : 1);
  // quick game strengths
  const STRENGTHS = [1, 2, 3, 4, 5, 6];
  return { OPPONENTS, GAMES, LADDER, PUZZLE_CHAPTERS, PUZZLES, gameStars, puzzleStars, STRENGTHS };
})();
