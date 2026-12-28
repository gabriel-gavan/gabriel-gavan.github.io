/* Neon Mini Game Hub — leaderboard API (Cloudflare Worker + D1 database bound as "DB").

   POST /score  { game, score, pid, name }  -> saves the player's best for today, this week and all time
                                              -> { ok, ranks: { day: {rank,total}, week: {...}, all: {...} } }
   GET  /top?game=fusion-drop&period=day|week|all&pid=...  -> { top: [{ name, score, me }], me: {rank,total,score} }
   POST /name   { pid, name }               -> renames the player on every board
   /chess/*                                 -> Neon Chess online rooms (see the chess section below)

   Days and weeks are UTC, so everyone shares the same board. Player ids are random strings made by
   the browser (no accounts, no personal data). IP addresses are only used, hashed, for rate limiting. */

// Games with a leaderboard and the scores they can really produce (anything else is rejected).
const GAMES = {
  "fusion-drop":     { min: 1, max: 1000000,  lower: false },
  "fusion-drop-daily": { min: 1, max: 1000000, lower: false }, // today's Daily Drop (same drops for everyone)
  "flipper-nova":    { min: 1, max: 50000000, lower: false },
  "neon-putt":       { min: 9, max: 90,       lower: true  }, // front 9, 1 to 10 strokes each
  "neon-putt-18":    { min: 18, max: 180,     lower: true  }, // full 18 holes
  "neon-deckrunner": { min: 1, max: 100000,   lower: false }, // run score: floors, boss, HP left, speed, heat
  "neon-heist":      { min: 1, max: 90,       lower: false }, // stars, 30 levels x 3
  "neon-heist-daily": { min: 3, max: 400,     lower: true  }, // moves on today's Daily Heist
  "neon-hover-drift": { min: 1, max: 10000000, lower: false }, // endless run score
  "neon-hover-drift-daily": { min: 1, max: 10000000, lower: false }, // score on today's Daily Challenge (same mission for everyone)
  "neon-block-fit": { min: 1, max: 10000000, lower: false }, // endless score
  "neon-block-fit-daily": { min: 1, max: 10000000, lower: false }, // score on today's Daily Board (same pieces for everyone)
  "neon-solitaire": { min: 1, max: 1000000, lower: false }, // total games won
  "neon-solitaire-daily": { min: 52, max: 5000, lower: true }, // fewest moves to win today's Daily Deal (same deal for everyone)
  "neon-ludo":       { min: 1, max: 1000000, lower: false }, // total games won
  "neon-ludo-daily": { min: 28, max: 2000, lower: true }, // fewest rolls to win today's Daily Match (same dice for everyone)
  "neon-penalty":    { min: 1, max: 100000, lower: false }, // goals in one Sudden Death game
  "neon-penalty-daily": { min: 1, max: 3000, lower: false }, // points in today's Daily Cup (same ten kicks for everyone)
  "neon-bubble-pop": { min: 1, max: 2000000, lower: false }, // points in one Endless game
  "neon-bubble-pop-daily": { min: 1, max: 100000, lower: false }, // points in today's Daily Puzzle (same board for everyone)
  "neon-hex-block-fit": { min: 1, max: 10000000, lower: false }, // endless score
  "neon-hex-block-fit-daily": { min: 1, max: 10000000, lower: false }, // score on today's Daily Board (same pieces for everyone)
  "neon-2048": { min: 1, max: 10000000, lower: false }, // endless score
  "neon-2048-daily": { min: 1, max: 10000000, lower: false }, // score on today's Daily Board (same board for everyone)
  "neon-merge-drop": { min: 1, max: 100000000, lower: false }, // endless score
  "neon-merge-drop-daily": { min: 1, max: 100000000, lower: false }, // score on today's Daily Machine (same blocks for everyone)
  "neon-downtown": { min: 1, max: 100000000, lower: false }, // Street Hustle score (8-minute free roam)
  "neon-downtown-daily": { min: 1, max: 100000, lower: false }, // score on today's Daily Sprint (same checkpoints for everyone)
  "neon-trio-match": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-trio-match-daily": { min: 10, max: 3600, lower: true }, // seconds to clear today's Daily Pile (same pile for everyone)
  "neon-mahjong": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-mahjong-daily": { min: 5, max: 3600, lower: true }, // seconds to clear today's Daily Deal (same layout for everyone)
  "neon-color-sort": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-color-sort-daily": { min: 5, max: 999, lower: true }, // pours to sort today's Daily Mix (same tubes for everyone)
  "neon-bolts-nuts": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-bolts-nuts-daily": { min: 5, max: 999, lower: true }, // moves to sort today's Daily Bolt-Up (same bolts for everyone)
  "neon-car-escape": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-car-escape-daily": { min: 5, max: 999, lower: true }, // moves to clear today's Daily Lot (same cars for everyone)
  "neon-nonogram": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-nonogram-daily": { min: 10, max: 7200, lower: true }, // seconds to solve today's Daily Puzzle (+15 s per mistake)
  "neon-jigsaw": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-jigsaw-daily": { min: 10, max: 7200, lower: true }, // seconds to finish today's Daily Jigsaw (+20 s per hint)
  "neon-voxel-paint": { min: 1, max: 10000000, lower: false }, // Rush score
  "neon-voxel-paint-daily": { min: 10, max: 7200, lower: true }, // seconds to paint today's Daily Paint (+10 s per miss, +20 s per booster)
  "nebular-hyper-lane": { min: 100, max: 60000, lower: false }, // fleet power at the end of a run (submitted game by Navula LLC)
  "prism-guard": { min: 1, max: 50000000, lower: false }, // score of one endless run (submitted game by Hamo Games)
  "neon-chess": { min: 1, max: 1000000, lower: false }, // games won against the computer (all time)
  "neon-chess-daily": { min: 3, max: 3600, lower: true }, // seconds to solve today's Daily Puzzle (+15 s per wrong try, +30 s per hint)
  "neon-darts": { min: 9, max: 999, lower: true }, // fewest darts to win a 501 leg against the computer
  "neon-darts-daily": { min: 5, max: 60, lower: true }, // darts for today's 5 Daily Checkouts (12 per missed checkout)
  "neon-spider-solitaire": { min: 1, max: 1000000, lower: false }, // games won (all time)
  "neon-spider-solitaire-daily": { min: 40, max: 5000, lower: true }, // fewest moves to win today's Daily Web (same 2-suit deal for everyone)
  "neon-freecell": { min: 1, max: 1000000, lower: false }, // games won (all time)
  "neon-freecell-daily": { min: 30, max: 5000, lower: true }, // fewest moves to win today's Daily Voyage (same deal for everyone)
  "neon-bowling": { min: 1, max: 300, lower: false }, // the score of one 10-frame Classic game
  "neon-bowling-daily": { min: 1, max: 1100, lower: false }, // Daily Spares: 100 per spare made + 1 per pin (same 10 leaves for everyone)
  "neon-air-hockey": { min: 1, max: 100000, lower: false }, // total match wins (Tour + Quick Match vs the computer)
  "neon-air-hockey-daily": { min: 1, max: 5000, lower: false }, // Daily Blitz: 100 per goal - 50 per goal against + 300 for the win, 90 s (same opponent and table rules for everyone)
  "neondash":        { min: 1, max: 10000000, lower: false }, // Neon Dash (Soldier Runner) score
  "neon-runner-rush": { min: 1, max: 10000000, lower: false },
  "survivor-arena":  { min: 1, max: 10000000, lower: false },
  "neon-beat-tap":   { min: 1, max: 10000000, lower: false },
  "starfall-squadron": { min: 1, max: 10000000, lower: false },
  "neon-orbit-collector": { min: 1, max: 10000000, lower: false },
  "neon-arena":      { min: 1, max: 10000000, lower: false },
  "neo-runner":      { min: 1, max: 10000000, lower: false },
  "tetris":          { min: 1, max: 100000000, lower: false },
  "pacman":          { min: 1, max: 100000000, lower: false },
  "snake-classic":   { min: 1, max: 10000000, lower: false },
  "snake":           { min: 1, max: 100000,   lower: false },
  "typing-speed":    { min: 5, max: 250,      lower: false }, // words per minute
  "reaction-test":   { min: 100, max: 2000,   lower: true  }, // milliseconds; under 100 ms is not a human reaction
  "whack-a-mole":    { min: 1, max: 2000,     lower: false }, // 30 s round with combos
  "simon":           { min: 1, max: 300,      lower: false }, // levels (Reverse mode counts 1.5x)
  "pattern-lock":    { min: 1, max: 100,      lower: false }, // levels cleared
  "timer-bomb":      { min: 1, max: 200,      lower: false }, // bombs defused in one chain
  "higher-lower":    { min: 1, max: 20000,    lower: false }  // streak points over one deck
};

const ALLOWED_ORIGINS = [
  "https://neonminigamehub.com",
  "https://www.neonminigamehub.com",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
];

const PER_MINUTE = 30; // score/name submissions per IP per minute
const BANNED = ["fuck", "shit", "bitch", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "porn", "sex", "dick", "pussy", "whore", "slut", "pula", "pizda", "muie", "curva"];

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, cors(origin), extra || {})
  });
}

function dayKey(d) { return d.toISOString().slice(0, 10); }
function weekKey(d) { // Monday of this UTC week
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  m.setUTCDate(m.getUTCDate() - (m.getUTCDay() + 6) % 7);
  return dayKey(m);
}
function periods(now) { return { day: "d:" + dayKey(now), week: "w:" + weekKey(now), all: "all" }; }

function cleanPid(pid) { return typeof pid === "string" && /^[a-z0-9]{12,40}$/i.test(pid) ? pid : null; }
function cleanName(name, pid) {
  let n = String(name == null ? "" : name).normalize("NFC").replace(/[^\p{L}\p{N} _.\-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
  const flat = n.toLowerCase().replace(/[^a-z]/g, "");
  if (n.length < 2 || BANNED.some(w => flat.includes(w))) n = "Player-" + pid.slice(0, 4).toUpperCase();
  return n;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
async function rateLimited(env, request, kind, max) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await sha256((kind || "neon-lb:") + ip);
  const win = Math.floor(Date.now() / 60000);
  const row = await env.DB.prepare(
    `INSERT INTO limits (ip, win, n) VALUES (?1, ?2, 1)
     ON CONFLICT(ip) DO UPDATE SET n = CASE WHEN limits.win = ?2 THEN limits.n + 1 ELSE 1 END, win = ?2
     RETURNING n`).bind(key, win).first();
  return row && row.n > (max || PER_MINUTE);
}

async function rankOf(env, game, period, score, lower) {
  const better = lower ? "score < ?3" : "score > ?3";
  const r = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM scores WHERE game = ?1 AND period = ?2 AND ${better}) AS above,
            (SELECT COUNT(*) FROM scores WHERE game = ?1 AND period = ?2) AS total`).bind(game, period, score).first();
  return { rank: r.above + 1, total: r.total };
}

async function postScore(env, body, origin) {
  const cfg = GAMES[body.game];
  const pid = cleanPid(body.pid);
  const score = Number(body.score);
  if (!cfg || !pid || !Number.isInteger(score) || score < cfg.min || score > cfg.max) return json({ ok: false, error: "invalid" }, 400, origin);
  const name = cleanName(body.name, pid);
  const now = new Date(), ts = now.getTime(), P = periods(now);
  const better = cfg.lower ? "excluded.score < scores.score" : "excluded.score > scores.score";
  const upsert = env.DB.prepare(
    `INSERT INTO scores (game, period, pid, name, score, ts) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(game, period, pid) DO UPDATE SET
       ts = CASE WHEN ${better} THEN excluded.ts ELSE scores.ts END,
       score = CASE WHEN ${better} THEN excluded.score ELSE scores.score END,
       name = excluded.name`);
  await env.DB.batch(Object.values(P).map(p => upsert.bind(body.game, p, pid, name, score, ts)));

  // the rank of the player's best on each board
  const ranks = {};
  for (const [k, p] of Object.entries(P)) {
    const best = await env.DB.prepare("SELECT score FROM scores WHERE game = ?1 AND period = ?2 AND pid = ?3").bind(body.game, p, pid).first();
    ranks[k] = Object.assign({ score: best.score }, await rankOf(env, body.game, p, best.score, cfg.lower));
  }
  // now and then, drop day and week boards older than 15 days
  if (Math.random() < 0.02) {
    const old = new Date(ts - 15 * 864e5);
    await env.DB.prepare("DELETE FROM scores WHERE (period LIKE 'd:%' AND period < ?1) OR (period LIKE 'w:%' AND period < ?2)")
      .bind("d:" + dayKey(old), "w:" + weekKey(old)).run();
  }
  return json({ ok: true, name, ranks }, 200, origin);
}

async function getTop(env, url, origin) {
  const game = url.searchParams.get("game");
  const cfg = GAMES[game];
  const which = url.searchParams.get("period") || "day";
  const period = periods(new Date())[which];
  if (!cfg || !period) return json({ error: "invalid" }, 400, origin);
  const pid = cleanPid(url.searchParams.get("pid"));
  const order = cfg.lower ? "ASC" : "DESC";
  const rows = await env.DB.prepare(
    `SELECT name, score, pid = ?3 AS me FROM scores WHERE game = ?1 AND period = ?2 ORDER BY score ${order}, ts ASC LIMIT 10`)
    .bind(game, period, pid || "").all();
  const top = rows.results.map(r => ({ name: r.name, score: r.score, me: !!r.me }));
  let me = null;
  if (pid) {
    const mine = await env.DB.prepare("SELECT score FROM scores WHERE game = ?1 AND period = ?2 AND pid = ?3").bind(game, period, pid).first();
    if (mine) me = Object.assign({ score: mine.score }, await rankOf(env, game, period, mine.score, cfg.lower));
  }
  // shared by everyone for 30 seconds at Cloudflare's edge when no player id is asked about
  return json({ game, period: which, lower: cfg.lower, top, me }, 200, origin, pid ? { "Cache-Control": "no-store" } : { "Cache-Control": "public, max-age=30" });
}

async function postName(env, body, origin) {
  const pid = cleanPid(body.pid);
  if (!pid) return json({ ok: false, error: "invalid" }, 400, origin);
  const name = cleanName(body.name, pid);
  await env.DB.prepare("UPDATE scores SET name = ?1 WHERE pid = ?2").bind(name, pid).run();
  return json({ ok: true, name }, 200, origin);
}

/* ---------- Neon Chess online: two players, each on their own device, in a room with a 6-letter code ----------
   POST /chess/new   { name, color: w|b|r, clock: minutes (0 = none), inc: seconds } -> { key, state }
   POST /chess/join  { code, name }                  -> { key, state }  (the free seat)
   GET  /chess/state?code=...&key=...                -> { state }       (polled by both players)
   POST /chess/move  { code, key, n, uci, end }      -> { state }       (n = the number of moves before this one)
   POST /chess/act   { code, key, act }              -> { state }       (resign | draw | accept | decline | rematch | cancel | invalid)
   Each seat has a secret key, known only to the browser that took it. The pages check that every move is legal;
   the server checks whose turn it is, keeps the clocks, and stores the game until nobody has touched it for 3 days. */
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const END_REASONS = ["mate", "stalemate", "fifty", "repetition", "material"];
const CLOCKS = { 0: [0], 3: [2], 5: [0, 3], 10: [0, 5], 15: [10], 30: [0] }; // minutes -> allowed increments (seconds)
function randStr(n, abc) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map(b => abc[b % abc.length]).join("");
}
const cleanCode = (c) => typeof c === "string" && /^[A-Z0-9]{6}$/.test(c.toUpperCase()) ? c.toUpperCase() : null;
const cleanKey = (k) => typeof k === "string" && /^[a-z0-9]{24}$/.test(k) ? k : null;
function seatOf(row, key) { return key && row.wkey === key ? "w" : key && row.bkey === key ? "b" : null; }
function chessView(row, side, now) {
  const opp = side === "w" ? "b" : "w";
  return {
    code: row.code, v: row.ver, game: row.game, side, status: row.status,
    moves: row.moves ? row.moves.split(" ") : [], result: row.result || "", reason: row.reason || "",
    offer: row.offer || "", rematch: row.rematch || "",
    names: { w: row.wname || "", b: row.bname || "" },
    clock: row.clock, inc: row.inc, wtime: row.wtime, btime: row.btime,
    turnAge: row.status === "play" ? now - row.turn_ts : 0,
    oppAge: row["seen_" + opp] ? now - row["seen_" + opp] : -1
  };
}
async function chessRow(env, code) {
  return await env.DB.prepare("SELECT * FROM chess_rooms WHERE code = ?1").bind(code).first();
}
// writes a change only if nobody else changed the room in between (ver is bumped on every change)
async function chessWrite(env, row, set) {
  const keys = Object.keys(set);
  const sql = `UPDATE chess_rooms SET ${keys.map((k, i) => `${k} = ?${i + 3}`).join(", ")}, ver = ver + 1, updated = ?2 WHERE code = ?1 AND ver = ${row.ver}`;
  const r = await env.DB.prepare(sql).bind(row.code, Date.now(), ...keys.map(k => set[k])).run();
  return r.meta && r.meta.changes > 0;
}
// the side to move has run out of time
function flagged(row, now) {
  if (row.status !== "play" || !row.clock) return null;
  const side = (row.moves ? row.moves.split(" ").length : 0) % 2 === 0 ? "w" : "b";
  const left = row[side + "time"] - (now - row.turn_ts);
  return left <= 0 ? side : null;
}
async function checkFlag(env, row, now) {
  const side = flagged(row, now);
  if (!side) return row;
  await chessWrite(env, row, { status: "over", result: side === "w" ? "0-1" : "1-0", reason: "time", offer: "", [side + "time"]: 0 });
  return await chessRow(env, row.code);
}

async function chessNew(env, body, origin, now) {
  let side = body.color === "w" || body.color === "b" ? body.color : (Math.random() < 0.5 ? "w" : "b");
  const mins = Number(body.clock) || 0, inc = Number(body.inc) || 0;
  if (!CLOCKS[mins] || !CLOCKS[mins].includes(inc)) return json({ ok: false, error: "invalid" }, 400, origin);
  const key = randStr(24, "abcdefghijklmnopqrstuvwxyz0123456789");
  const name = cleanName(body.name, key);
  const ms = mins * 60000;
  for (let i = 0; i < 5; i++) {
    const code = randStr(6, CODE_ABC);
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO chess_rooms (code, ver, game, wkey, bkey, wname, bname, moves, status, result, reason, offer, rematch, clock, inc, wtime, btime, turn_ts, seen_w, seen_b, created, updated)
       VALUES (?1, 1, 1, ?2, ?3, ?4, ?5, '', 'wait', '', '', '', '', ?6, ?7, ?8, ?8, ?9, ?10, ?11, ?9, ?9)`)
      .bind(code, side === "w" ? key : null, side === "b" ? key : null, side === "w" ? name : null, side === "b" ? name : null,
        mins, inc, ms, now, side === "w" ? now : 0, side === "b" ? now : 0).run();
    if (r.meta && r.meta.changes > 0) {
      // now and then, drop rooms nobody has touched for 3 days (or never joined for a day)
      if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM chess_rooms WHERE updated < ?1 OR (status = 'wait' AND updated < ?2)").bind(now - 3 * 864e5, now - 864e5).run();
      return json({ ok: true, key, state: chessView(await chessRow(env, code), side, now) }, 200, origin);
    }
  }
  return json({ ok: false, error: "server" }, 500, origin);
}

async function chessJoin(env, body, origin, now) {
  const code = cleanCode(body.code);
  const row = code && await chessRow(env, code);
  if (!row) return json({ ok: false, error: "gone" }, 404, origin);
  if (row.status !== "wait") return json({ ok: false, error: "full" }, 409, origin);
  const side = row.wkey ? "b" : "w";
  const key = randStr(24, "abcdefghijklmnopqrstuvwxyz0123456789");
  const ok = await chessWrite(env, row, { [side + "key"]: key, [side + "name"]: cleanName(body.name, key), status: "play", turn_ts: now, ["seen_" + side]: now });
  if (!ok) return json({ ok: false, error: "full" }, 409, origin);
  return json({ ok: true, key, state: chessView(await chessRow(env, code), side, now) }, 200, origin);
}

async function chessState(env, url, origin, now) {
  const code = cleanCode(url.searchParams.get("code"));
  let row = code && await chessRow(env, code);
  if (!row) return json({ ok: false, error: "gone" }, 404, origin);
  const side = seatOf(row, cleanKey(url.searchParams.get("key")));
  if (!side) return json({ ok: false, error: "key" }, 403, origin);
  // "online" for the other player: written at most every 30 seconds (an update that matches nothing writes nothing)
  if (now - (row["seen_" + side] || 0) > 30000) await env.DB.prepare(`UPDATE chess_rooms SET seen_${side} = ?2 WHERE code = ?1 AND seen_${side} < ?3`).bind(code, now, now - 30000).run();
  row = await checkFlag(env, row, now);
  return json({ ok: true, state: chessView(row, side, now) }, 200, origin, { "Cache-Control": "no-store" });
}

async function chessMove(env, body, origin, now) {
  const code = cleanCode(body.code);
  let row = code && await chessRow(env, code);
  if (!row) return json({ ok: false, error: "gone" }, 404, origin);
  const side = seatOf(row, cleanKey(body.key));
  if (!side) return json({ ok: false, error: "key" }, 403, origin);
  row = await checkFlag(env, row, now);
  const moves = row.moves ? row.moves.split(" ") : [];
  const turn = moves.length % 2 === 0 ? "w" : "b";
  const uci = String(body.uci || "");
  if (row.status !== "play" || turn !== side || Number(body.n) !== moves.length || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) || moves.length >= 1200)
    return json({ ok: false, error: "turn", state: chessView(row, side, now) }, 409, origin);
  const set = { moves: moves.concat(uci).join(" "), turn_ts: now, offer: row.offer === side ? row.offer : "" };
  if (row.clock) set[side + "time"] = row[side + "time"] - (now - row.turn_ts) + row.inc * 1000;
  // the end of the game as the mover's page saw it (the other page checks the same position)
  const end = body.end || null;
  if (end && END_REASONS.includes(end.reason) && ["1-0", "0-1", "1/2-1/2"].includes(end.result)) Object.assign(set, { status: "over", result: end.result, reason: end.reason, offer: "" });
  if (!await chessWrite(env, row, set)) return json({ ok: false, error: "turn", state: chessView(await chessRow(env, code), side, now) }, 409, origin);
  return json({ ok: true, state: chessView(await chessRow(env, code), side, now) }, 200, origin);
}

async function chessAct(env, body, origin, now) {
  const code = cleanCode(body.code);
  let row = code && await chessRow(env, code);
  if (!row) return json({ ok: false, error: "gone" }, 404, origin);
  const side = seatOf(row, cleanKey(body.key));
  if (!side) return json({ ok: false, error: "key" }, 403, origin);
  row = await checkFlag(env, row, now);
  const opp = side === "w" ? "b" : "w", act = body.act;
  const win = side === "w" ? "1-0" : "0-1", lose = side === "w" ? "0-1" : "1-0";
  let set = null;
  if (act === "cancel" && row.status === "wait") {
    await env.DB.prepare("DELETE FROM chess_rooms WHERE code = ?1 AND status = 'wait'").bind(code).run();
    return json({ ok: true, state: null }, 200, origin);
  }
  if (row.status === "play") {
    if (act === "resign") set = { status: "over", result: lose, reason: "resign", offer: "" };
    else if (act === "invalid") set = { status: "over", result: win, reason: "invalid", offer: "" }; // the other page sent an impossible move
    else if (act === "draw" && !row.offer) set = { offer: side };
    else if (act === "accept" && row.offer === opp) set = { status: "over", result: "1/2-1/2", reason: "agreed", offer: "" };
    else if (act === "decline" && row.offer === opp) set = { offer: "" };
  } else if (row.status === "over" && act === "rematch") {
    if (row.rematch === opp) {
      // both want another game: same room, colours swapped
      const ms = row.clock * 60000;
      set = { game: row.game + 1, wkey: row.bkey, bkey: row.wkey, wname: row.bname, bname: row.wname, seen_w: row.seen_b, seen_b: row.seen_w,
        moves: "", status: "play", result: "", reason: "", offer: "", rematch: "", wtime: ms, btime: ms, turn_ts: now };
    } else if (!row.rematch) set = { rematch: side };
  }
  if (set && !await chessWrite(env, row, set)) return json({ ok: false, error: "busy" }, 409, origin);
  row = await chessRow(env, code);
  return json({ ok: !!set, state: chessView(row, seatOf(row, cleanKey(body.key)), now) }, 200, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    try {
      if (request.method === "GET" && url.pathname === "/top") return await getTop(env, url, origin);
      if (url.pathname.startsWith("/chess/")) {
        const now = Date.now(), what = url.pathname.slice(7);
        if (request.method === "GET" && what === "state") return await chessState(env, url, origin, now);
        if (request.method !== "POST" || !["new", "join", "move", "act"].includes(what)) return json({ error: "not found" }, 404, origin);
        if (!ALLOWED_ORIGINS.includes(origin)) return json({ ok: false, error: "origin" }, 403, origin);
        // new rooms: 10 a minute per IP; moves and the rest: 120 a minute (two players on one network share it)
        if (await rateLimited(env, request, what === "new" ? "nch-new:" : "nch:", what === "new" ? 10 : 120)) return json({ ok: false, error: "slow down" }, 429, origin);
        let body;
        try { body = await request.json(); } catch (e) { return json({ ok: false, error: "invalid" }, 400, origin); }
        body = body || {};
        if (what === "new") return await chessNew(env, body, origin, now);
        if (what === "join") return await chessJoin(env, body, origin, now);
        if (what === "move") return await chessMove(env, body, origin, now);
        return await chessAct(env, body, origin, now);
      }
      if (request.method === "POST" && (url.pathname === "/score" || url.pathname === "/name")) {
        if (!ALLOWED_ORIGINS.includes(origin)) return json({ ok: false, error: "origin" }, 403, origin);
        if (await rateLimited(env, request)) return json({ ok: false, error: "slow down" }, 429, origin);
        let body;
        try { body = await request.json(); } catch (e) { return json({ ok: false, error: "invalid" }, 400, origin); }
        return url.pathname === "/score" ? await postScore(env, body || {}, origin) : await postName(env, body || {}, origin);
      }
      if (url.pathname === "/") return json({ ok: true, service: "neon-leaderboard" }, 200, origin);
      return json({ error: "not found" }, 404, origin);
    } catch (e) {
      return json({ ok: false, error: "server" }, 500, origin);
    }
  }
};
