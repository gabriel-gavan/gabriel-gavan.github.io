-- Leaderboard database (Cloudflare D1). Run once in the D1 console.
-- One row per player per board: period is "all", "d:YYYY-MM-DD" (UTC day) or "w:YYYY-MM-DD" (UTC week, Monday).
CREATE TABLE IF NOT EXISTS scores (
  game   TEXT    NOT NULL,
  period TEXT    NOT NULL,
  pid    TEXT    NOT NULL,
  name   TEXT    NOT NULL,
  score  INTEGER NOT NULL,
  ts     INTEGER NOT NULL,
  PRIMARY KEY (game, period, pid)
);
CREATE INDEX IF NOT EXISTS idx_scores_board ON scores (game, period, score);
CREATE INDEX IF NOT EXISTS idx_scores_pid ON scores (pid);

-- Submissions per (hashed) IP per minute, for rate limiting.
CREATE TABLE IF NOT EXISTS limits (
  ip  TEXT    PRIMARY KEY,
  win INTEGER NOT NULL,
  n   INTEGER NOT NULL
);

-- Neon Chess online games: one row per room (a 6-letter code). Added 2026-12-28: run this part once if the
-- tables above already exist.
CREATE TABLE IF NOT EXISTS chess_rooms (
  code    TEXT    PRIMARY KEY,
  ver     INTEGER NOT NULL,          -- bumped on every change
  game    INTEGER NOT NULL,          -- 1, then 2, 3 ... after rematches
  wkey    TEXT,                      -- the secret seat keys (only the player's browser knows its own)
  bkey    TEXT,
  wname   TEXT,
  bname   TEXT,
  moves   TEXT    NOT NULL,          -- the moves so far, UCI, separated by spaces
  status  TEXT    NOT NULL,          -- wait | play | over
  result  TEXT,                      -- 1-0 | 0-1 | 1/2-1/2
  reason  TEXT,
  offer   TEXT,                      -- w or b: that side offers a draw
  rematch TEXT,                      -- w or b: that side wants another game
  clock   INTEGER NOT NULL,          -- minutes per player, 0 = no clock
  inc     INTEGER NOT NULL,          -- seconds added after each move
  wtime   INTEGER,                   -- milliseconds left at turn_ts
  btime   INTEGER,
  turn_ts INTEGER,
  seen_w  INTEGER,
  seen_b  INTEGER,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chess_updated ON chess_rooms (updated);
