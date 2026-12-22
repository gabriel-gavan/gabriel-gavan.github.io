/* Neon Mini Game Hub — leaderboard API (Cloudflare Worker + D1 database bound as "DB").

   POST /score  { game, score, pid, name }  -> saves the player's best for today, this week and all time
                                              -> { ok, ranks: { day: {rank,total}, week: {...}, all: {...} } }
   GET  /top?game=fusion-drop&period=day|week|all&pid=...  -> { top: [{ name, score, me }], me: {rank,total,score} }
   POST /name   { pid, name }               -> renames the player on every board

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
async function rateLimited(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await sha256("neon-lb:" + ip);
  const win = Math.floor(Date.now() / 60000);
  const row = await env.DB.prepare(
    `INSERT INTO limits (ip, win, n) VALUES (?1, ?2, 1)
     ON CONFLICT(ip) DO UPDATE SET n = CASE WHEN limits.win = ?2 THEN limits.n + 1 ELSE 1 END, win = ?2
     RETURNING n`).bind(key, win).first();
  return row && row.n > PER_MINUTE;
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    try {
      if (request.method === "GET" && url.pathname === "/top") return await getTop(env, url, origin);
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
