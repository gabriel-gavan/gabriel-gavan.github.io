// Neon Ludo: the rules and the bots, without any graphics (also used by scripts/ludo_sim.js in Node).
// Players go clockwise: 0 red (top left), 1 green (top right), 2 yellow (bottom right), 3 blue (bottom left).
// A pawn's position: -1 in the yard, 0 its start square, 1..50 round the track, 51..55 its home column, 56 home.
(function (root) {
  'use strict';
  // the 52 squares of the track as [column, row] on the 15 x 15 board, clockwise from red's start square
  const TRACK = [];
  const run = (c, r, dc, dr, n) => { for (let i = 0; i < n; i++) TRACK.push([c + dc * i, r + dr * i]); };
  run(1, 6, 1, 0, 5); run(6, 5, 0, -1, 6); run(7, 0, 1, 0, 1);
  run(8, 0, 0, 1, 6); run(9, 6, 1, 0, 6); run(14, 7, 0, 1, 1);
  run(14, 8, -1, 0, 6); run(8, 9, 0, 1, 6); run(7, 14, -1, 0, 1);
  run(6, 14, 0, -1, 6); run(5, 8, -1, 0, 6); run(0, 7, 0, -1, 1); run(0, 6, 1, 0, 1);
  const START = [0, 13, 26, 39], STARS = [8, 21, 34, 47], LAST = 50, HOME = 56;
  const COLUMN = [0, 1, 2, 3].map((p) => [1, 2, 3, 4, 5].map((k) => [[k, 7], [7, k], [14 - k, 7], [7, 14 - k]][p]));
  const YARD = [[0, 0], [9, 0], [9, 9], [0, 9]].map(([c, r]) => [[1.4, 1.4], [3.6, 1.4], [1.4, 3.6], [3.6, 3.6]].map(([a, b]) => [c + a, r + b]));
  const RULES = { pieces: 4, stars: true, forced: false, dice2: false, chests: false, team: false };

  function seeded(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const square = (p, s) => (s >= 0 && s <= LAST ? (START[p] + s) % 52 : -1); // the track square of a pawn, or -1
  const partner = (p) => (p + 2) % 4;

  // seats: 4 booleans. seed: every player has their own dice sequence, so a seed always gives each player the same rolls
  function create(seats, rules, seed) {
    const g = {
      rules: Object.assign({}, RULES, rules), seats: seats.slice(), pos: [], turn: 0, dice: [], rolled: false, extra: false, streak: 0,
      order: [], rolls: [0, 0, 0, 0], captures: [0, 0, 0, 0], lost: [0, 0, 0, 0], chests: [], over: false,
      rng: [0, 1, 2, 3].map((p) => seeded(seed * 7 + p * 7919 + 13)), chestRng: seeded(seed + 99991),
    };
    for (let p = 0; p < 4; p++) g.pos.push(seats[p] ? Array(g.rules.pieces).fill(-1) : []);
    if (g.rules.chests) for (let i = 0; i < 4; i++) addChest(g);
    return g;
  }
  const isSafe = (g, sq) => START.includes(sq) || (g.rules.stars && STARS.includes(sq));
  function addChest(g) {
    for (let k = 0; k < 60; k++) {
      const sq = Math.floor(g.chestRng() * 52);
      if (isSafe(g, sq) || g.chests.includes(sq)) continue;
      if (g.pos.some((ps, p) => ps.some((s) => square(p, s) === sq))) continue;
      g.chests.push(sq);
      return;
    }
  }
  const done = (g, p) => g.pos[p].length > 0 && g.pos[p].every((s) => s === HOME);
  const friends = (g, a, b) => a === b || (g.rules.team && partner(a) === b);
  // whose pawns this player moves: their own, or the partner's once their own are all home (team play)
  const controls = (g, p) => (g.rules.team && done(g, p) && !done(g, partner(p)) ? partner(p) : p);

  function roll(g, force) {
    const p = g.turn, n = g.rules.dice2 ? 2 : 1;
    g.dice = [];
    for (let i = 0; i < n; i++) g.dice.push(force ? force[i] : 1 + Math.floor(g.rng[p]() * 6));
    g.last = g.dice.slice(); // what was rolled, for showing the dice
    g.rolls[p]++;
    g.rolled = true;
    const lucky = n === 2 ? g.dice[0] === g.dice[1] : g.dice[0] === 6;
    g.streak = lucky ? g.streak + 1 : 0;
    g.extra = lucky;
    g.burnt = g.streak === 3; // the third lucky roll in a row is lost
    if (g.burnt) { g.dice = []; g.extra = false; }
    return g.dice.slice();
  }
  function victims(g, p, sq) {
    const list = [];
    if (sq < 0 || isSafe(g, sq)) return list;
    for (let q = 0; q < 4; q++) if (!friends(g, p, q)) g.pos[q].forEach((s, i) => { if (square(q, s) === sq) list.push({ p: q, i }); });
    return list;
  }
  // legal moves for the player on turn with one die: [{ p, i, die, from, to, hits }]
  function moves(g, die) {
    const p = controls(g, g.turn), list = [];
    g.pos[p].forEach((s, i) => {
      let to;
      if (s === HOME) return;
      if (s < 0) { if (die !== 6) return; to = 0; } else { to = s + die; if (to > HOME) return; }
      list.push({ p, i, die, from: s, to, hits: victims(g, p, square(p, to)) });
    });
    if (g.rules.forced && list.some((m) => m.hits.length)) return list.filter((m) => m.hits.length);
    return list;
  }
  const allMoves = (g) => g.dice.flatMap((d, k) => (g.dice.indexOf(d) === k ? moves(g, d) : []));
  // plays a move; returns what happened
  function play(g, m) {
    const ev = { hits: m.hits, home: false, chest: -1, finished: -1, over: false };
    g.dice.splice(g.dice.indexOf(m.die), 1);
    g.pos[m.p][m.i] = m.to;
    for (const h of m.hits) { g.pos[h.p][h.i] = -1; g.lost[h.p]++; g.captures[g.turn]++; }
    if (m.hits.length) g.extra = true;
    if (m.to === HOME) { ev.home = true; g.extra = true; }
    const ci = g.chests.indexOf(square(m.p, m.to));
    if (ci >= 0) { ev.chest = g.chests[ci]; g.chests.splice(ci, 1); addChest(g); g.extra = true; }
    if (done(g, m.p) && !g.order.includes(m.p)) { g.order.push(m.p); ev.finished = m.p; }
    const left = [0, 1, 2, 3].filter((p) => g.seats[p] && !g.order.includes(p));
    if (g.rules.team) { if ([0, 1].some((p) => done(g, p) && done(g, partner(p)))) g.over = true; } else if (left.length <= 1) { g.order.push(...left); g.over = true; }
    if (!g.over && !g.rules.team && done(g, g.turn)) { g.extra = false; g.dice = []; }
    ev.over = g.over;
    return ev;
  }
  // after a roll and its moves: same player again (extra roll) or the next one
  function endTurn(g) {
    g.rolled = false;
    g.dice = [];
    if (g.over) return;
    if (g.extra) { g.extra = false; return; }
    g.streak = 0;
    for (let k = 0; k < 4; k++) {
      g.turn = (g.turn + 1) % 4;
      if (g.seats[g.turn] && (g.rules.team || !g.order.includes(g.turn))) return;
    }
  }

  // how many enemy pawns could hit a pawn of p standing on s with one roll
  function danger(g, p, s) {
    const sq = square(p, s);
    if (sq < 0 || isSafe(g, sq)) return 0;
    let n = 0;
    for (let q = 0; q < 4; q++) {
      if (friends(g, p, q)) continue;
      for (const t of g.pos[q]) {
        if (t < 0 || t > LAST) continue;
        const gap = (sq - square(q, t) + 52) % 52;
        if (gap >= 1 && gap <= 6 && t + gap <= LAST) n++;
      }
    }
    return n;
  }
  // the bots: level 0 plays loosely, 1 knows the basics, 2 also weighs the risk of being hit
  function choose(g, list, level, rng) {
    if (list.length < 2) return list[0];
    if (level === 0 && rng() < 0.55) return list[Math.floor(rng() * list.length)];
    let best = null, top = -1e9;
    for (const m of list) {
      let v = m.to * 0.15 + rng() * 2;
      for (const h of m.hits) v += 40 + g.pos[h.p][h.i] * 0.8;
      if (m.to === HOME) v += 38;
      if (m.from < 0) v += 30;
      if (m.from <= LAST && m.to > LAST && m.to < HOME) v += 22;
      const sq = square(m.p, m.to);
      if (sq >= 0 && isSafe(g, sq)) v += 14;
      if (g.chests.includes(sq)) v += 16;
      if (level === 2) {
        v += danger(g, m.p, m.from) * (8 + m.from * 0.5) - danger(g, m.p, m.to) * (8 + m.to * 0.5);
        if (m.from >= 0 && m.from <= LAST && isSafe(g, square(m.p, m.from))) v -= 7;
      }
      if (v > top) { top = v; best = m; }
    }
    return best;
  }

  const api = { TRACK, START, STARS, COLUMN, YARD, LAST, HOME, RULES, seeded, square, partner, create, isSafe, done, friends, controls, roll, moves, allMoves, play, endTurn, danger, choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LUDO = api;
})(typeof window !== 'undefined' ? window : globalThis);
