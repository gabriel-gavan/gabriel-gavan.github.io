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
