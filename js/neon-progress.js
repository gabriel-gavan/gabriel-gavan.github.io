/* Neon progress: stars, best scores, daily challenge, achievements and "Play next".
   Everything is stored only in this browser (localStorage key "nr_progress").

   Games call:  NeonProgress.report({ score, stars, win, lower, max, final })
     score  number, optional   best score (lower: true when fewer is better, e.g. golf strokes)
     stars  0-3, optional      stars earned this game
     win    boolean, optional
     max    number, optional   shown as "best/max" on the hub card (e.g. floor 6/8)
     final  boolean            true = the game is over: show "Play next" (default true)
   The hub calls NeonProgress.renderHub() after the game cards are drawn. */
(function () {
  "use strict";
  if (window.NeonProgress) return;

  var KEY = "nr_progress";
  var SITE = "https://neonminigamehub.com";
  var EPOCH = new Date(2026, 11, 1); // daily challenge #1 = 1 Dec 2026
  // Leaderboard API: workers/leaderboard (Cloudflare Worker). If it is not deployed, requests just fail
  // quietly and no leaderboard is shown.
  var LB_URL = "https://neon-leaderboard.gabi-gabz.workers.dev";
  var LB_GAMES = { "fusion-drop": "", "flipper-nova": "", "neon-putt": "", "neon-putt-18": "", "neon-deckrunner": "", "neon-heist": " ★", "neon-heist-daily": " 👣", "neondash": "", "fusion-drop-daily": "",
    "neon-runner-rush": "", "survivor-arena": "", "neon-beat-tap": "", "starfall-squadron": "", "neon-orbit-collector": "", "neon-arena": "",
    "neo-runner": "", "tetris": "", "pacman": "", "snake-classic": "", "snake": "", "typing-speed": " wpm", "reaction-test": " ms",
    "whack-a-mole": "", "simon": "", "pattern-lock": "", "timer-bomb": " 💣", "higher-lower": "",
    "neon-hover-drift": "", "neon-hover-drift-daily": " 🏁",
    "neon-block-fit": "", "neon-block-fit-daily": "",
    "neon-solitaire": " 🏆", "neon-solitaire-daily": " 🃏",
    "neon-ludo": " 🏆", "neon-ludo-daily": " 🎲",
    "neon-penalty": " ⚽", "neon-penalty-daily": "",
    "neon-bubble-pop": "", "neon-bubble-pop-daily": "",
    "neon-hex-block-fit": "", "neon-hex-block-fit-daily": "",
    "neon-2048": "", "neon-2048-daily": "",
    "neon-merge-drop": "", "neon-merge-drop-daily": "",
    "neon-downtown": "", "neon-downtown-daily": "",
    "neon-trio-match": "", "neon-trio-match-daily": " s",
    "neon-mahjong": "", "neon-mahjong-daily": " s",
    "neon-color-sort": "", "neon-color-sort-daily": " 🧪",
    "neon-bolts-nuts": "", "neon-bolts-nuts-daily": " 🔩",
    "neon-car-escape": "", "neon-car-escape-daily": " 🚗",
    "neon-nonogram": "", "neon-nonogram-daily": " s",
    "neon-jigsaw": "", "neon-jigsaw-daily": " s",
    "neon-voxel-paint": "", "neon-voxel-paint-daily": " s", "nebular-hyper-lane": "", "prism-guard": "", "neon-chess": "", "neon-chess-daily": " s", "neon-darts": " darts", "neon-darts-daily": " darts", "neon-spider-solitaire": " 🏆", "neon-spider-solitaire-daily": " 🕸️", "neon-freecell": " 🏆", "neon-freecell-daily": " ⚓", "neon-bowling": "", "neon-bowling-daily": " pts", "neon-air-hockey": " wins", "neon-air-hockey-daily": " pts" }; // id -> unit
  var LB_EXTRA = { "neon-downtown-daily": 1, "neon-merge-drop-daily": 1, "neon-2048-daily": 1, "neon-hex-block-fit-daily": 1, "neon-bubble-pop-daily": 1, "neon-penalty-daily": 1, "neon-ludo-daily": 1, "neon-solitaire-daily": 1, "neon-block-fit-daily": 1, "neon-hover-drift-daily": 1, "neon-heist-daily": 1, "fusion-drop-daily": 1, "neon-trio-match-daily": 1, "neon-mahjong-daily": 1, "neon-color-sort-daily": 1, "neon-bolts-nuts-daily": 1, "neon-car-escape-daily": 1, "neon-nonogram-daily": 1, "neon-jigsaw-daily": 1, "neon-voxel-paint-daily": 1, "neon-chess-daily": 1, "neon-darts-daily": 1, "neon-spider-solitaire-daily": 1, "neon-freecell-daily": 1, "neon-bowling-daily": 1, "neon-air-hockey-daily": 1, "neon-putt-18": 1 }; // boards that are not a game in games.json (a game reports to them with r.board)

  // ---------- storage ----------
  function readJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function load() {
    var p = readJSON(KEY, {});
    p.games = p.games || {};
    p.daily = p.daily || { done: {}, count: 0, streak: 0, last: null };
    p.daily.done = p.daily.done || {};
    p.ach = p.ach || {};
    p.maxStreak = p.maxStreak || 0;
    return p;
  }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage full or blocked */ } }

  function dayKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function today() { return dayKey(new Date()); }
  function yesterday() { var d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); }
  function dayNumber() {
    var n = new Date(); n.setHours(0, 0, 0, 0);
    return Math.round((n - EPOCH) / 864e5) + 1;
  }
  function parseDay(k) { var a = String(k).split("-"); return new Date(+a[0], +a[1] - 1, +a[2]); }
  // whole days from day key a to day key b (1 = b is the day after a)
  function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 864e5); }
  function num(key) { try { return parseInt(localStorage.getItem(key) || "0", 10) || 0; } catch (e) { return 0; } }
  function setItem(key, v) { try { localStorage.setItem(key, v); } catch (e) { /* storage unavailable */ } }

  // ---------- daily streak with streak freezes ----------
  // One freeze is earned for every 7 days in a row (at most 3). If the player misses days,
  // freezes cover them (one per missed day) and the streak goes on.
  var FREEZE_KEY = "nr_streak_freezes", FREEZE_MAX = 3;
  function freezes() { return Math.min(FREEZE_MAX, Math.max(0, num(FREEZE_KEY))); }
  // Counts today in the streak (once per day). Used by the hub's card clicks and by game pages.
  function bumpStreak() {
    var day = today(), prev = localStorage.getItem("nr_daily_last_date");
    var st = num("nr_daily_streak"), out = { streak: st, used: 0, earned: 0 };
    if (prev === day) return out;
    var gap = prev ? daysBetween(prev, day) : 0, fz = freezes(), next;
    if (prev && gap <= 0) next = Math.max(st, 1);            // clock moved back: keep it
    else if (prev && gap === 1) next = st + 1;
    else if (prev && st > 0 && gap - 1 <= fz) { out.used = gap - 1; fz -= out.used; next = st + 1; }
    else next = 1;
    if (next > st && next % 7 === 0 && fz < FREEZE_MAX) { fz++; out.earned = 1; }
    setItem("nr_daily_last_date", day);
    setItem("nr_daily_streak", String(next));
    setItem(FREEZE_KEY, String(fz));
    out.streak = next;
    if (out.used || out.earned) setItem("nr_streak_note", JSON.stringify({ day: day, used: out.used, earned: out.earned, n: next }));
    return out;
  }
  // For the hub's Daily Streak box: today | pending (played yesterday) | frozen (a freeze will cover it) | none
  function streakStatus() {
    var last = localStorage.getItem("nr_daily_last_date"), n = num("nr_daily_streak"), fz = freezes();
    var r = { n: n, freezes: fz, state: "none" };
    if (!last || n <= 0) return r;
    var gap = daysBetween(last, today());
    r.state = gap <= 0 ? "today" : gap === 1 ? "pending" : gap - 1 <= fz ? "frozen" : "none";
    return r;
  }

  // ---------- weekly challenge (Monday to Sunday) ----------
  function mondayOf(d) { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; }
  function weekKey() { return dayKey(mondayOf(new Date())); }
  function weekNumber() { return Math.round((mondayOf(new Date()) - mondayOf(EPOCH)) / (7 * 864e5)) + 1; }
  var WEEKLY = [
    { key: "wk_stars", n: 15, field: "stars" },
    { key: "wk_games", n: 7, field: "games" },
    { key: "wk_daily", n: 3, field: "daily" },
    { key: "wk_wins", n: 5, field: "wins" },
    { key: "wk_games", n: 10, field: "games" },
    { key: "wk_stars", n: 25, field: "stars" },
    { key: "wk_daily", n: 5, field: "daily" },
    { key: "wk_wins", n: 8, field: "wins" }
  ];
  function weeklyChallenge() {
    var n = weekNumber(), L = WEEKLY.length, c = WEEKLY[((n - 1) % L + L) % L];
    return { num: n, key: c.key, n: c.n, field: c.field };
  }
  function thisWeek(p) {
    var k = weekKey();
    if (!p.week || p.week.id !== k) p.week = { id: k, stars: 0, games: {}, daily: 0, wins: 0, done: false };
    p.week.games = p.week.games || {};
    return p.week;
  }
  function weekProgress(w, c) { return c.field === "games" ? Object.keys(w.games).length : (w[c.field] || 0); }
  // true when the weekly challenge has just been completed
  function checkWeekly(p) {
    var w = thisWeek(p), c = weeklyChallenge();
    if (w.done || weekProgress(w, c) < c.n) return false;
    w.done = true;
    p.weeklyCount = (p.weeklyCount || 0) + 1;
    return true;
  }

  // ---------- translations ----------
  var EN = {
    np_play_next: "Play next", np_all_games: "All games", np_new_best: "New best!",
    np_daily_title: "🎯 Daily Challenge", np_daily_play: "Play now", np_daily_share: "Share",
    np_daily_done: "✅ Done! A new challenge arrives tomorrow.",
    np_daily_streak: "🔥 {n}-day challenge streak", np_copied: "Copied!",
    np_daily_toast: "🎯 Daily challenge complete!",
    np_ach_title: "🏅 Achievements", np_ach_count: "{n} of {t} unlocked", np_ach_toast: "🏅 Achievement unlocked: {name}",
    np_best: "Best {n}",
    ch_heist3: "Clear any Neon Heist level with 3★ (at or under par)",
    ch_fusion: "Score {n} points in Fusion Drop",
    ch_flipper: "Score {n} points in Flipper Nova",
    ch_putt: "Finish a full round of Neon Putt",
    ch_putt_par: "Finish a Neon Putt round at or under par",
    ch_word: "Solve a Word Glow puzzle",
    ch_word4: "Solve a Word Glow puzzle in 4 guesses or fewer",
    ch_deck: "Reach floor {n} in Neon Deckrunner",
    ch_deckwin: "Win a full Neon Deckrunner run",
    ch_whack: "Score {n} points in Whack-a-Mole", ch_bomb: "Defuse {n} bombs in one Timer Bomb chain", ch_pattern: "Clear {n} levels in Pattern Lock",
    ch_simon: "Reach a score of {n} in Simon", ch_hilo: "Score {n} points in Higher / Lower", ch_slide4: "Solve a 4×4 or 5×5 Sliding Puzzle",
    ch_rps: "Beat the learning CPU at Rock Paper Scissors",
    ch_mines: "Clear a Minesweeper board on Intermediate or Expert", ch_sudoku: "Solve a Neon Sudoku in under 10 minutes",
    ch_memory: "Clear a Memory Grid board with 3 stars", ch_ttt: "Beat the Normal AI or draw with Impossible at Tic Tac Toe",
    ch_reaction: "Average {n} ms or faster in a Reaction Test set", ch_guess: "Guess the number within par", ch_snake: "Score {n} in Neon Snake",
    ach_first: "First Game", ach_first_d: "Play your first game",
    ach_explorer: "Explorer", ach_explorer_d: "Play 5 different games",
    ach_globe: "Globetrotter", ach_globe_d: "Play 15 different games",
    ach_legend: "Neon Legend", ach_legend_d: "Play 30 different games",
    ach_regular: "Regular", ach_regular_d: "Play 50 games in total",
    ach_streak3: "On Fire", ach_streak3_d: "Play 3 days in a row",
    ach_streak7: "Unstoppable", ach_streak7_d: "Play 7 days in a row",
    ach_streak30: "Devoted", ach_streak30_d: "Play 30 days in a row",
    ach_star: "First Star", ach_star_d: "Earn a star in any game",
    ach_perfect: "Perfect", ach_perfect_d: "Earn 3 stars in any game",
    ach_stars: "Star Collector", ach_stars_d: "Earn 12 stars across all games",
    ach_daily1: "Challenger", ach_daily1_d: "Complete a daily challenge",
    ach_daily7: "Challenge Champion", ach_daily7_d: "Complete 7 daily challenges",
    ach_heist: "Master Thief", ach_heist_d: "Collect all 24 stars in Neon Heist",
    ach_deck: "Deck Master", ach_deck_d: "Win a Neon Deckrunner run",
    ach_weekly: "Weekly Winner", ach_weekly_d: "Complete a weekly challenge",
    ach_level10: "Rising Star", ach_level10_d: "Reach level 10",
    ach_fav: "Fan Favorite", ach_fav_d: "Add a game to your favorites",
    np_freeze_used: "🧊 Streak freeze used — your {n}-day streak is safe!",
    np_freeze_earned: "🧊 +1 streak freeze for 7 days in a row!",
    np_freezes: "🧊 Streak freezes: {n}/3 — earn one every 7 days in a row",
    retention_streak_frozen: "🧊 You missed a day — play today and a streak freeze saves your {n}-day streak.",
    np_level: "Level {n}", np_xp_to: "{xp} XP to level {n}",
    np_xp_how: "Earn XP by playing, collecting stars and finishing challenges.",
    np_level_up: "⬆️ Level {n}! {title}",
    lv_t1: "Rookie", lv_t2: "Player", lv_t3: "Arcade Fan", lv_t4: "Arcade Ace", lv_t5: "Neon Pro", lv_t6: "Neon Master", lv_t7: "Neon Legend",
    np_week_title: "📅 Weekly Challenge", np_week_left: "{n} days left", np_week_last: "Last day!",
    np_week_done: "✅ Complete! A new one starts on Monday.", np_week_toast: "📅 Weekly challenge complete!",
    wk_stars: "Earn {n} stars this week", wk_games: "Play {n} different games this week",
    wk_daily: "Complete {n} daily challenges this week", wk_wins: "Win {n} games this week",
    np_new_title: "✨ New since your last visit", np_new_badge: "NEW",
    np_install_title: "📲 Get Neon Hub as an app",
    np_install_text: "Open it in one tap from your home screen. Games you've played also work offline.",
    np_install_btn: "Install", np_install_ios: "Tap Share ⬆️, then “Add to Home Screen”.", np_close: "Close",
    np_share_score: "I scored {score} in {game}! Can you beat me?",
    np_share_win: "I beat {game}! Can you?",
    np_share_play: "I just played {game} — your turn!",
    np_share_beat: "I beat your {n} with {score} in {game}! 😎",
    np_beat_intro: "🎯 A friend scored {n} — can you beat it?",
    np_beat_won: "🏆 You beat your friend's {n}!",
    np_word_title: "🔤 Daily Word", np_word_new: "Today's word is waiting for you",
    np_word_mid: "{n}/6 guesses — finish today's word", np_word_won: "✅ Solved in {n}/6!",
    np_word_lost: "❌ Not today — a new word tomorrow", np_word_done: "✅ Done — a new word tomorrow",
    np_heist_title: "🕵️ Daily Heist", np_heist_new: "Today's map is waiting — fewest moves wins",
    np_heist_done: "✅ Today: {n} moves — can you do fewer?",
    np_drop_title: "🔮 Daily Drop", np_drop_new: "Same drops for everyone today — top score wins",
    np_drop_done: "✅ Today: {n} points — beat it?",
    np_recent_title: "🕹️ Recently played", np_recent_sub: "Jump back into your last games.",
    np_lb_title: "🏆 Leaderboard", np_lb_day: "Today", np_lb_week: "This week", np_lb_all: "All time",
    np_lb_you: "You: #{rank} of {total}", np_lb_empty: "No scores yet — be the first!",
    np_lb_error: "The leaderboard is not available right now.", np_lb_loading: "Loading…",
    np_lb_name: "Your name", np_lb_save: "Save name", np_lb_save_fail: "Not saved, try again", np_lb_saved: "Saved!",
    np_lb_rank_day: "🏆 #{n} on today's leaderboard!", np_lb_rank_all: "🏆 #{n} of all time!",
    np_lb_today_in: "🏆 Today's top in {game}", np_lb_see: "See all"
  };
  var dict = null, dictP = null;
  function langCode() {
    try { return window.currentLang || localStorage.getItem("site-lang") || "en"; } catch (e) { return "en"; }
  }
  function ensureDict() {
    if (window.translations) { dict = window.translations; return Promise.resolve(dict); }
    if (dictP) return dictP;
    var lang = langCode();
    dictP = fetch("/lang/" + lang + ".json").then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (d) { dict = d || {}; return dict; });
    return dictP;
  }
  function t(key, vars) {
    var d = window.translations || dict || {};
    var s = d[key] || EN[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }
  function fmt(n) { try { return Number(n).toLocaleString(); } catch (e) { return String(n); } }

  // ---------- game catalog ----------
  var catalogP = null;
  function catalog() {
    if (catalogP) return catalogP;
    catalogP = fetch("/games/games.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
      var seen = {}, list = [];
      Object.keys(d).forEach(function (k) {
        (Array.isArray(d[k]) ? d[k] : []).forEach(function (g) {
          if (!g || !g.id || seen[g.id]) return;
          seen[g.id] = 1;
          list.push(g);
        });
      });
      return list;
    }).catch(function () { return []; });
    return catalogP;
  }
  function norm(path) {
    try { path = decodeURI(path); } catch (e) { /* keep as is */ }
    return path.replace(/^\/+/, "").replace(/\/index\.html$/, "/").toLowerCase();
  }
  function findCurrent(list) {
    var here = norm(location.pathname);
    for (var i = 0; i < list.length; i++) {
      if (!/^https?:/.test(list[i].url) && norm(list[i].url) === here) return list[i];
    }
    return null;
  }
  function gameHref(g) { return /^https?:/.test(g.url) ? g.url : "/" + encodeURI(g.url); }
  function gameTitle(g) { return t(g.title); }

  // ---------- daily challenge ----------
  // Rotates through this list, one per day; the same challenge for everyone on a given date.
  var CHALLENGES = [
    { game: "neon-heist", key: "ch_heist3", test: function (r) { return r.stars >= 3; } },
    { game: "fusion-drop", key: "ch_fusion", n: 2500, test: function (r, c) { return r.score >= c.n; } },
    { game: "word-glow", key: "ch_word", test: function (r) { return !!r.win; } },
    { game: "flipper-nova", key: "ch_flipper", n: 20000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-putt", key: "ch_putt", test: function (r) { return !!r.win; } },
    { game: "neon-deckrunner", key: "ch_deck", n: 4, test: function (r, c) { return (r.floor || 0) >= c.n; } },
    { game: "word-glow", key: "ch_word4", test: function (r) { return r.win && r.stars >= 2; } },
    { game: "fusion-drop", key: "ch_fusion", n: 5000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-putt", key: "ch_putt_par", test: function (r) { return r.stars >= 3; } },
    { game: "flipper-nova", key: "ch_flipper", n: 40000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-heist", key: "ch_heist3", test: function (r) { return r.stars >= 3; } },
    { game: "neon-deckrunner", key: "ch_deckwin", test: function (r) { return !!r.win; } },
    { game: "whack-a-mole", key: "ch_whack", n: 60, test: function (r, c) { return r.score >= c.n; } },
    { game: "timer-bomb", key: "ch_bomb", n: 5, test: function (r, c) { return r.score >= c.n; } },
    { game: "pattern-lock", key: "ch_pattern", n: 6, test: function (r, c) { return r.score >= c.n; } },
    { game: "simon", key: "ch_simon", n: 8, test: function (r, c) { return r.score >= c.n; } },
    { game: "higher-lower", key: "ch_hilo", n: 40, test: function (r, c) { return r.score >= c.n; } },
    { game: "sliding-puzzle", key: "ch_slide4", test: function (r) { return r.win && r.stars >= 2; } },
    { game: "rps", key: "ch_rps", test: function (r) { return !!r.win; } },
    { game: "minesweeper", key: "ch_mines", test: function (r) { return r.win && r.stars >= 2; } },
    { game: "neon-sudoku", key: "ch_sudoku", test: function (r) { return r.win && r.stars >= 3; } },
    { game: "memory-grid", key: "ch_memory", test: function (r) { return r.win && r.stars >= 3; } },
    { game: "tictactoe-ai", key: "ch_ttt", test: function (r) { return r.stars >= 3; } },
    { game: "reaction-test", key: "ch_reaction", n: 300, test: function (r, c) { return r.score != null && r.score <= c.n; } },
    { game: "guess-number", key: "ch_guess", test: function (r) { return r.win && r.stars >= 3; } },
    { game: "snake", key: "ch_snake", n: 200, test: function (r, c) { return r.score >= c.n; } }
  ];
  function todaysChallenge() {
    var n = dayNumber();
    var c = CHALLENGES[((n - 1) % CHALLENGES.length + CHALLENGES.length) % CHALLENGES.length];
    return { num: n, game: c.game, key: c.key, n: c.n, test: c.test };
  }
  function challengeText(c) { return t(c.key, { n: c.n != null ? fmt(c.n) : "" }); }

  // ---------- achievements ----------
  function stats(p) {
    var counts = readJSON("gamePlayCounts", {});
    var ids = Object.keys(counts).filter(function (k) { return counts[k] > 0; });
    var total = ids.reduce(function (a, k) { return a + (Number(counts[k]) || 0); }, 0);
    var cur = parseInt(localStorage.getItem("nr_daily_streak") || "0", 10) || 0;
    var stars = 0, anyStar = 0, maxStar = 0;
    Object.keys(p.games).forEach(function (k) {
      var s = p.games[k].stars || 0;
      stars += s; if (s > 0) anyStar = 1; if (s > maxStar) maxStar = s;
    });
    var heist = p.games["neon-heist"] || {}, deck = p.games["neon-deckrunner"] || {};
    var s = {
      distinct: ids.length, total: total, streak: Math.max(p.maxStreak, cur),
      stars: stars, anyStar: anyStar, maxStar: maxStar, daily: p.daily.count || 0,
      heistStars: heist.best || 0, deckWins: deck.wins || 0,
      weekly: p.weeklyCount || 0, favs: readJSON("nr_favorites", []).length || 0,
      achN: ACH.filter(function (a) { return p.ach[a.id]; }).length
    };
    s.xp = xpOf(s);
    s.level = levelInfo(s.xp).level;
    return s;
  }

  // ---------- XP and levels (worked out from the saved progress, so it never drifts) ----------
  function xpOf(s) {
    return Math.min(s.total, 500) * 5 + s.distinct * 20 + s.stars * 25 + s.daily * 60 +
      s.weekly * 200 + s.achN * 40 + Math.min(s.streak, 100) * 10;
  }
  // Level 1 -> 2 needs 100 XP, and each next level 50 XP more than the one before.
  function levelInfo(xp) {
    var level = 1, need = 100;
    while (xp >= need) { xp -= need; level++; need = 100 + 50 * (level - 1); }
    return { level: level, into: xp, need: need };
  }
  var TITLES = [[22, "lv_t7"], [16, "lv_t6"], [12, "lv_t5"], [8, "lv_t4"], [5, "lv_t3"], [3, "lv_t2"], [1, "lv_t1"]];
  function levelTitle(level) {
    for (var i = 0; i < TITLES.length; i++) if (level >= TITLES[i][0]) return t(TITLES[i][1]);
    return t("lv_t1");
  }
  // Toast on a game page when the player has gone up a level since it was last shown.
  function levelUpMessage(p) {
    var lv = stats(p).level, seen = num("nr_level_seen");
    if (lv <= seen) return null;
    setItem("nr_level_seen", String(lv));
    return seen ? t("np_level_up", { n: lv, title: levelTitle(lv) }) : null; // first time: just remember it
  }
  var ACH = [
    { id: "first", icon: "🎮", ok: function (s) { return s.total >= 1; } },
    { id: "explorer", icon: "🧭", ok: function (s) { return s.distinct >= 5; } },
    { id: "globe", icon: "🗺️", ok: function (s) { return s.distinct >= 15; } },
    { id: "legend", icon: "🌌", ok: function (s) { return s.distinct >= 30; } },
    { id: "regular", icon: "🕹️", ok: function (s) { return s.total >= 50; } },
    { id: "streak3", icon: "🔥", ok: function (s) { return s.streak >= 3; } },
    { id: "streak7", icon: "⚡", ok: function (s) { return s.streak >= 7; } },
    { id: "streak30", icon: "👑", ok: function (s) { return s.streak >= 30; } },
    { id: "star", icon: "⭐", ok: function (s) { return s.anyStar > 0; } },
    { id: "perfect", icon: "🌟", ok: function (s) { return s.maxStar >= 3; } },
    { id: "stars", icon: "💫", ok: function (s) { return s.stars >= 12; } },
    { id: "daily1", icon: "🎯", ok: function (s) { return s.daily >= 1; } },
    { id: "daily7", icon: "🏆", ok: function (s) { return s.daily >= 7; } },
    { id: "heist", icon: "🕶️", ok: function (s) { return s.heistStars >= 24; } },
    { id: "deck", icon: "🃏", ok: function (s) { return s.deckWins >= 1; } },
    { id: "fav", icon: "❤️", ok: function (s) { return s.favs >= 1; } },
    { id: "weekly", icon: "📅", ok: function (s) { return s.weekly >= 1; } },
    { id: "level10", icon: "🚀", ok: function (s) { return s.level >= 10; } }
  ];
  // Marks newly earned achievements as unlocked and returns them.
  function checkAchievements(p) {
    var s = stats(p), fresh = [];
    p.maxStreak = Math.max(p.maxStreak, s.streak);
    ACH.forEach(function (a) {
      if (!p.ach[a.id] && a.ok(s)) { p.ach[a.id] = today(); fresh.push(a); }
    });
    return fresh;
  }

  // ---------- play tracking on game pages ----------
  // The hub records a play when a card is clicked; this covers games opened any other way
  // (from "Play next", a bookmark or a search result).
  function pushRecent(id) {
    var list = readJSON("nr_recent", []);
    if (!Array.isArray(list)) list = [];
    list = list.filter(function (x) { return x !== id; });
    list.unshift(id);
    setItem("nr_recent", JSON.stringify(list.slice(0, 12)));
  }
  function recordVisit(g) {
    try {
      pushRecent(g.id);
      if (sessionStorage.getItem("nr_hub_recorded") === g.id) { sessionStorage.removeItem("nr_hub_recorded"); return; }
      var counts = readJSON("gamePlayCounts", {});
      counts[g.id] = (counts[g.id] || 0) + 1;
      localStorage.setItem("gamePlayCounts", JSON.stringify(counts));
      localStorage.setItem("nr_last_played_game_id", g.id);
      localStorage.setItem("nr_last_played_game_title", gameTitle(g));
      localStorage.setItem("nr_last_played_game_url", g.url);
      bumpStreak();
      var pk = "nr_daily_play_count_" + today();
      localStorage.setItem(pk, String((parseInt(localStorage.getItem(pk) || "0", 10) || 0) + 1));
    } catch (e) { /* storage unavailable */ }
  }

  // ---------- UI on game pages (shadow DOM, so game styles can't clash) ----------
  var host = null, root = null;
  var CSS = [
    ":host{all:initial}",
    "*{box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}",
    ".toasts{position:fixed;top:14px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:8px;align-items:center;z-index:2147483000;pointer-events:none;width:max-content;max-width:92vw}",
    ".toast{background:rgba(2,6,23,.92);color:#fef3c7;border:1px solid rgba(250,204,21,.6);box-shadow:0 0 18px rgba(250,204,21,.35);padding:9px 16px;border-radius:999px;font-size:14px;font-weight:800;text-align:center;animation:in .35s ease-out}",
    ".next{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);width:min(380px,94vw);z-index:2147482000;background:rgba(2,6,23,.95);border:1px solid rgba(56,189,248,.55);box-shadow:0 0 24px rgba(56,189,248,.35);border-radius:16px;padding:10px 12px;color:#e5e7eb;animation:up .35s ease-out}",
    ".lbl{font-size:11px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#7dd3fc;margin:0 26px 6px 2px}",
    ".row{display:flex;align-items:center;gap:10px;text-decoration:none;color:#f8fafc;border-radius:12px;padding:4px;transition:background .15s}",
    ".row:hover,.row:focus-visible{background:rgba(56,189,248,.14);outline:none}",
    ".row img{width:56px;height:56px;border-radius:10px;object-fit:cover;flex:none;background:#0f172a}",
    ".nm{flex:1;font-size:16px;font-weight:800;line-height:1.2}",
    ".go{flex:none;background:linear-gradient(90deg,#22d3ee,#a855f7);color:#020617;font-weight:900;border-radius:999px;padding:8px 14px;font-size:14px}",
    ".foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:13px}",
    ".foot a{color:#93c5fd;text-decoration:none;font-weight:700}",
    ".share{background:rgba(56,189,248,.12);border:1px solid rgba(56,189,248,.55);color:#e0f2fe;font-weight:800;font-size:13px;border-radius:999px;padding:5px 12px;cursor:pointer}",
    ".share:hover{background:rgba(56,189,248,.25)}",
    ".foot .btns{display:flex;gap:6px}",
    ".lbw{position:fixed;inset:0;z-index:2147483100;display:grid;place-items:center;background:rgba(2,6,23,.72);animation:fade .2s}",
    ".lbx{position:relative;width:min(400px,94vw);max-height:88vh;overflow:auto;background:#020617;border:1px solid rgba(250,204,21,.55);box-shadow:0 0 30px rgba(250,204,21,.25);border-radius:18px;padding:14px 14px 12px;color:#e5e7eb}",
    ".lbx h3{margin:0 30px 10px 2px;font-size:17px;color:#fde68a}",
    ".tabs{display:flex;gap:6px;margin-bottom:10px}",
    ".tab{flex:1;background:rgba(15,23,42,.8);border:1px solid rgba(148,163,184,.3);color:#cbd5e1;border-radius:999px;padding:6px 4px;font-weight:800;font-size:13px;cursor:pointer}",
    ".tab.on{background:linear-gradient(90deg,#facc15,#f97316);color:#1c1917;border-color:transparent}",
    ".rows{list-style:none;margin:0;padding:0;min-height:120px}",
    ".rows li{display:flex;gap:10px;align-items:center;padding:7px 10px;border-radius:10px;font-size:14px}",
    ".rows li:nth-child(odd){background:rgba(15,23,42,.7)}",
    ".rows li.me{background:rgba(250,204,21,.16);outline:1px solid rgba(250,204,21,.5)}",
    ".rows .rk{width:28px;font-weight:900;color:#94a3b8;text-align:right}",
    ".rows li:nth-child(1) .rk{color:#facc15}.rows li:nth-child(2) .rk{color:#e2e8f0}.rows li:nth-child(3) .rk{color:#fb923c}",
    ".rows .nm2{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}",
    ".rows .sc{font-weight:900;color:#f8fafc}",
    ".note{color:#94a3b8;font-size:13px;text-align:center;padding:28px 6px}",
    ".you{margin:8px 2px 0;font-size:13px;color:#fde68a;font-weight:800;min-height:1em}",
    ".nmrow{display:flex;gap:6px;align-items:center;margin-top:10px;font-size:13px;color:#94a3b8}",
    ".nmrow input{flex:1;min-width:0;background:#0f172a;border:1px solid rgba(148,163,184,.4);border-radius:8px;color:#f8fafc;padding:7px 9px;font-size:16px}",
    ".nmrow button{white-space:nowrap;background:rgba(250,204,21,.15);border:1px solid rgba(250,204,21,.6);color:#fef3c7;border-radius:8px;padding:7px 12px;font-weight:800;cursor:pointer}",
    "@keyframes fade{from{opacity:0}}",
    ".next.top{top:16px;bottom:auto}",
    ".x{position:absolute;top:6px;right:8px;background:none;border:0;color:#94a3b8;font-size:20px;cursor:pointer;line-height:1;padding:4px}",
    "@keyframes up{from{opacity:0;transform:translate(-50%,20px)}}",
    "@keyframes in{from{opacity:0;transform:translateY(-10px)}}"
  ].join("");
  function ui() {
    if (root) return root;
    host = document.createElement("div");
    host.id = "neon-progress-ui";
    document.body.appendChild(host);
    root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var st = document.createElement("style");
    st.textContent = CSS;
    root.appendChild(st);
    var toasts = document.createElement("div");
    toasts.className = "toasts";
    root.appendChild(toasts);
    return root;
  }
  function toast(text, ms) {
    var r = ui(), box = r.querySelector(".toasts");
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 3800);
  }

  var nextShownAt = 0, nextEl = null, nextCloseHandlers = null;
  function hideNext() {
    if (nextEl) { nextEl.remove(); nextEl = null; }
    if (nextCloseHandlers) {
      document.removeEventListener("pointerdown", nextCloseHandlers.down, true);
      document.removeEventListener("keydown", nextCloseHandlers.key, true);
      nextCloseHandlers = null;
    }
  }
  function pickNext(list, cur) {
    var counts = readJSON("gamePlayCounts", {});
    var tags = (cur.tags || []).filter(function (x) { return x !== "featured" && x !== "classic"; });
    var best = null, bestScore = -1;
    list.forEach(function (g) {
      if (g.id === cur.id || /^https?:/.test(g.url)) return;
      var s = Math.random() * 1.5;
      if (g.category === cur.category) s += 2;
      (g.tags || []).forEach(function (x) { if (tags.indexOf(x) >= 0) s += 1; });
      if (!counts[g.id]) s += 2; // prefer games this player hasn't tried
      if (s > bestScore) { bestScore = s; best = g; }
    });
    return best;
  }
  // "I scored 1,850 in Fusion Drop! Can you beat me? ⭐⭐⭐" + a link to the game
  function shareResult(cur, r, btn) {
    var name = gameTitle(cur), text;
    var shown = r.score != null ? (r.max ? fmt(r.score) + "/" + fmt(r.max) : fmt(r.score)) : "";
    if (r.beaten != null) text = t("np_share_beat", { n: fmt(r.beaten), score: shown, game: name });
    else if (r.score != null) text = t("np_share_score", { score: shown, game: name });
    else if (r.win) text = t("np_share_win", { game: name });
    else text = t("np_share_play", { game: name });
    if (typeof r.stars === "number" && r.stars > 0) text += " " + "⭐".repeat(Math.min(3, r.stars));
    // a friend opening this link sees the score to beat (see beatFromLink)
    var url = SITE + gameHref(cur) + (r.score != null ? "?beat=" + encodeURIComponent(r.score) : "");
    if (navigator.share) { navigator.share({ title: name, text: text, url: url }).catch(function () { }); return; }
    var all = text + "\n" + url;
    (navigator.clipboard ? navigator.clipboard.writeText(all) : Promise.reject()).then(function () {
      btn.textContent = "✓ " + t("np_copied");
      setTimeout(function () { btn.textContent = "📤 " + t("np_daily_share"); }, 1800);
    }).catch(function () { window.prompt("", all); });
  }
  function showNext(list, cur, result) {
    var g = pickNext(list, cur);
    if (!g) return;
    hideNext();
    var r = ui();
    nextEl = document.createElement("div");
    nextEl.className = "next";
    nextEl.setAttribute("role", "dialog");
    nextEl.setAttribute("aria-label", t("np_play_next"));
    var lbl = document.createElement("div"); lbl.className = "lbl"; lbl.textContent = t("np_play_next");
    var a = document.createElement("a"); a.className = "row"; a.href = gameHref(g);
    var img = document.createElement("img"); img.alt = ""; img.src = "/images/" + g.id + "_200.webp";
    img.onerror = function () { img.style.visibility = "hidden"; };
    var nm = document.createElement("span"); nm.className = "nm"; nm.textContent = gameTitle(g);
    var go = document.createElement("span"); go.className = "go"; go.textContent = "▶";
    a.appendChild(img); a.appendChild(nm); a.appendChild(go);
    var foot = document.createElement("div"); foot.className = "foot";
    var home = document.createElement("a"); home.href = "/"; home.textContent = "🏠 " + t("np_all_games");
    foot.appendChild(home);
    var btns = document.createElement("div"); btns.className = "btns";
    if (LB_GAMES.hasOwnProperty(cur.id) || (result && result.board)) {
      var lb = document.createElement("button"); lb.type = "button"; lb.className = "share";
      lb.textContent = "🏆";
      lb.setAttribute("aria-label", t("np_lb_title"));
      lb.onclick = function () { openBoard(result && result.board ? result.board : cur); };
      btns.appendChild(lb);
    }
    if (result) {
      var sh = document.createElement("button"); sh.type = "button"; sh.className = "share";
      sh.textContent = "📤 " + t("np_daily_share");
      sh.onclick = function () { shareResult(cur, result, sh); };
      btns.appendChild(sh);
    }
    foot.appendChild(btns);
    var x = document.createElement("button"); x.className = "x"; x.type = "button"; x.textContent = "×";
    x.setAttribute("aria-label", "Close");
    x.onclick = hideNext;
    nextEl.appendChild(x); nextEl.appendChild(lbl); nextEl.appendChild(a); nextEl.appendChild(foot);
    r.appendChild(nextEl);
    avoidAds(nextEl);
    nextShownAt = Date.now();
    // Get out of the way as soon as the player goes back to the game.
    nextCloseHandlers = {
      down: function (e) { if (Date.now() - nextShownAt > 600 && !(e.composedPath && e.composedPath().indexOf(host) >= 0)) hideNext(); },
      key: function () { if (Date.now() - nextShownAt > 600) hideNext(); }
    };
    document.addEventListener("pointerdown", nextCloseHandlers.down, true);
    document.addEventListener("keydown", nextCloseHandlers.key, true);
  }

  // Never cover an ad (AdSense rule): wait for the break ad to close, and if an ad is
  // visible at the bottom of the screen, show the panel at the top instead.
  function breakAdVisible() {
    var b = document.getElementById("neon-game-break-ad");
    // (offsetParent is always null for a fixed element, so check the style and the box instead)
    return !!(b && b.style.display !== "none" && getComputedStyle(b).display !== "none" && b.getClientRects().length > 0);
  }
  function whenNoBreakAd(fn, waited) {
    waited = waited || 0;
    if (!breakAdVisible()) return fn();
    if (waited > 60000) return; // ad still open after a minute: skip the panel
    setTimeout(function () { whenNoBreakAd(fn, waited + 500); }, 500);
  }
  function overlaps(a, b) {
    return a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  }
  function avoidAds(el) {
    var box = el.getBoundingClientRect();
    var ads = document.querySelectorAll("ins.adsbygoogle, #game-ad, #sticky-mobile-ad, iframe[id^='aswift'], iframe[id^='google_ads']");
    for (var i = 0; i < ads.length; i++) {
      if (overlaps(box, ads[i].getBoundingClientRect())) { el.classList.add("top"); return; }
    }
  }

  // ---------- "beat my score" links: /games/Fusion%20Drop/index.html?beat=3200 ----------
  function readSession(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch (e) { return null; } }
  function beatFromLink(cur) {
    var n = NaN;
    try { n = parseFloat(new URLSearchParams(location.search).get("beat")); } catch (e) { }
    if (!isFinite(n) || n <= 0) return;
    try { sessionStorage.setItem("nr_beat", JSON.stringify({ id: cur.id, n: n })); } catch (e) { }
    setTimeout(function () { toast(t("np_beat_intro", { n: fmt(n) }), 7000); }, 600);
  }

  // ---------- leaderboards (workers/leaderboard) ----------
  function playerId() {
    var id = localStorage.getItem("nr_pid");
    if (!id || !/^[a-z0-9]{12,40}$/.test(id)) {
      var a = new Uint8Array(12);
      (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (v, i) { a[i] = Math.random() * 256; });
      id = Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
      setItem("nr_pid", id);
    }
    return id;
  }
  function playerName() { return localStorage.getItem("nr_lb_name") || "Player-" + playerId().slice(0, 4).toUpperCase(); }
  function lbFetch(path, body) {
    var opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
    return fetch(LB_URL + path, opt).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function submitScore(game, score) {
    lbFetch("/score", { game: game, score: Math.round(score), pid: playerId(), name: playerName() }).then(function (res) {
      var rk = res && res.ranks;
      if (!rk) return;
      // only when this result is the player's best on that board (the toast would repeat otherwise)
      var fresh = function (b) { return b && b.score === Math.round(score); };
      if (fresh(rk.all) && rk.all.rank <= 10) toast(t("np_lb_rank_all", { n: rk.all.rank }), 4500);
      else if (fresh(rk.day) && rk.day.rank <= 10) toast(t("np_lb_rank_day", { n: rk.day.rank }), 4500);
    }).catch(function () { /* offline or not deployed */ });
  }
  function scoreText(game, score) { return fmt(score) + (LB_GAMES[game] || ""); }
  var boardEl = null;
  function closeBoard() { if (boardEl) { boardEl.remove(); boardEl = null; } }
  function openBoard(g, period) {
    closeBoard();
    var r = ui();
    boardEl = document.createElement("div");
    boardEl.className = "lbw";
    boardEl.setAttribute("role", "dialog");
    boardEl.setAttribute("aria-label", t("np_lb_title"));
    boardEl.innerHTML = "<div class=\"lbx\"><button type=\"button\" class=\"x\">×</button><h3></h3><div class=\"tabs\"></div>" +
      "<ol class=\"rows\"></ol><div class=\"you\"></div><label class=\"nmrow\"><span></span><input maxlength=\"16\" autocomplete=\"nickname\"><button type=\"button\"></button></label></div>";
    // typing a name must not move the game behind
    ["keydown", "keyup", "keypress"].forEach(function (ev) { boardEl.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    boardEl.addEventListener("pointerdown", function (e) { if (e.target === boardEl) closeBoard(); });
    var x = boardEl.querySelector(".x");
    x.setAttribute("aria-label", t("np_close"));
    x.onclick = closeBoard;
    boardEl.querySelector("h3").textContent = t("np_lb_title") + " · " + (g.name || gameTitle(g));
    var rows = boardEl.querySelector(".rows"), you = boardEl.querySelector(".you"), tabs = boardEl.querySelector(".tabs");
    var show = function (which) {
      [].forEach.call(tabs.children, function (b) { b.classList.toggle("on", b.dataset.p === which); });
      rows.innerHTML = "<li class=\"note\"></li>";
      rows.firstChild.textContent = t("np_lb_loading");
      you.textContent = "";
      lbFetch("/top?game=" + encodeURIComponent(g.id) + "&period=" + which + "&pid=" + playerId()).then(function (res) {
        rows.innerHTML = "";
        if (!res.top.length) { rows.innerHTML = "<li class=\"note\"></li>"; rows.firstChild.textContent = t("np_lb_empty"); }
        res.top.forEach(function (e, i) {
          var li = document.createElement("li");
          if (e.me) li.className = "me";
          var rk = document.createElement("span"); rk.className = "rk"; rk.textContent = i + 1;
          var nm = document.createElement("span"); nm.className = "nm2"; nm.textContent = e.name;
          var sc = document.createElement("span"); sc.className = "sc"; sc.textContent = scoreText(g.id, e.score);
          li.appendChild(rk); li.appendChild(nm); li.appendChild(sc);
          rows.appendChild(li);
        });
        if (res.me) you.textContent = t("np_lb_you", { rank: res.me.rank, total: res.me.total }) + " · " + scoreText(g.id, res.me.score);
      }).catch(function () { rows.innerHTML = "<li class=\"note\"></li>"; rows.firstChild.textContent = t("np_lb_error"); });
    };
    [["day", "np_lb_day"], ["week", "np_lb_week"], ["all", "np_lb_all"]].forEach(function (p) {
      var b = document.createElement("button"); b.type = "button"; b.className = "tab"; b.dataset.p = p[0];
      b.textContent = t(p[1]);
      b.onclick = function () { show(p[0]); };
      tabs.appendChild(b);
    });
    var nmrow = boardEl.querySelector(".nmrow"), input = nmrow.querySelector("input"), save = nmrow.querySelector("button");
    nmrow.querySelector("span").textContent = t("np_lb_name");
    input.value = playerName();
    save.textContent = t("np_lb_save");
    save.onclick = function () {
      var v = input.value.trim();
      if (v.length < 2) return;
      setItem("nr_lb_name", v);
      lbFetch("/name", { pid: playerId(), name: v }).then(function (res) {
        if (!res || !res.ok) throw new Error("not saved");
        if (res.name) { setItem("nr_lb_name", res.name); input.value = res.name; }
        save.textContent = "✓ " + t("np_lb_saved");
        setTimeout(function () { save.textContent = t("np_lb_save"); }, 1600);
        show(tabs.querySelector(".on").dataset.p);
      }).catch(function () {
        // the server did not take the name: say so instead of pretending it worked
        save.textContent = "✗ " + t("np_lb_save_fail");
        setTimeout(function () { save.textContent = t("np_lb_save"); }, 3000);
      });
    };
    r.appendChild(boardEl);
    show(period || "day");
  }
  // Hub: top 3 of today for the daily challenge game (or a scored game picked by the date).
  function renderLeaders(list) {
    var box = document.getElementById("np-leaders");
    if (!box) return;
    var ids = Object.keys(LB_GAMES).filter(function (k) { return !LB_EXTRA[k]; }), c = todaysChallenge();
    var id = LB_GAMES.hasOwnProperty(c.game) ? c.game : ids[((dayNumber() % ids.length) + ids.length) % ids.length];
    var g = null;
    list.forEach(function (x) { if (x.id === id) g = x; });
    if (!g) { box.hidden = true; return; }
    lbFetch("/top?game=" + encodeURIComponent(id) + "&period=day").then(function (res) {
      box.hidden = false;
      box.innerHTML = "<div class=\"np-lead-head\"><span class=\"np-lead-title\"></span><button type=\"button\" class=\"np-lead-see\"></button></div><ol class=\"np-lead-list\"></ol>";
      box.querySelector(".np-lead-title").textContent = t("np_lb_today_in", { game: gameTitle(g) });
      var see = box.querySelector(".np-lead-see");
      see.textContent = t("np_lb_see") + " ›";
      see.onclick = function () { openBoard(g, "day"); };
      var ol = box.querySelector(".np-lead-list");
      if (!res.top.length) {
        var a = document.createElement("a"); a.className = "np-lead-empty"; a.href = g.url;
        a.textContent = t("np_lb_empty") + " ▶";
        ol.replaceWith(a);
        return;
      }
      res.top.slice(0, 3).forEach(function (e, i) {
        var li = document.createElement("li");
        var m = document.createElement("span"); m.className = "np-lead-medal"; m.textContent = ["🥇", "🥈", "🥉"][i];
        var n = document.createElement("span"); n.className = "np-lead-name"; n.textContent = e.name;
        var sc = document.createElement("b"); sc.textContent = scoreText(id, e.score);
        li.appendChild(m); li.appendChild(n); li.appendChild(sc);
        ol.appendChild(li);
      });
    }).catch(function () { box.hidden = true; });
  }

  // ---------- the API games call ----------
  var lastNextAt = 0;
  function report(r) {
    r = r || {};
    Promise.all([catalog(), ensureDict()]).then(function (res) {
      var list = res[0], cur = findCurrent(list);
      if (!cur) return;
      var p = load(), g = p.games[cur.id] || {}, msgs = [];
      var score = typeof r.score === "number" && isFinite(r.score) ? r.score : null;
      // r.board: the score belongs to another leaderboard of this game (e.g. the Daily Heist), not to its best score
      var board = r.board && LB_GAMES.hasOwnProperty(r.board) ? r.board : null;
      if (board) { if (score != null) submitScore(board, score); score = null; }
      var beat = readSession("nr_beat"), beaten = null;
      if (beat && beat.id === cur.id && score != null && (r.lower ? score < beat.n : score > beat.n)) {
        beaten = beat.n;
        msgs.push(t("np_beat_won", { n: fmt(beat.n) }));
        try { sessionStorage.removeItem("nr_beat"); } catch (e) { }
      }
      if (score != null) {
        var better = g.best == null || (r.lower ? score < g.best : score > g.best);
        if (better) { if (g.best != null) msgs.push("🏆 " + t("np_new_best")); g.best = score; }
        g.lower = !!r.lower;
      }
      if (r.max) g.max = r.max;
      if (typeof r.stars === "number") g.stars = Math.max(g.stars || 0, Math.min(3, r.stars));
      if (r.win) g.wins = (g.wins || 0) + 1;
      g.last = today();
      p.games[cur.id] = g;

      var c = todaysChallenge(), day = today();
      if (c.game === cur.id && !p.daily.done[day] && c.test({ score: score, stars: r.stars || 0, win: !!r.win, floor: r.floor }, c)) {
        p.daily.done = {}; p.daily.done[day] = 1; // keep only today's entry
        p.daily.count = (p.daily.count || 0) + 1;
        p.daily.streak = p.daily.last === yesterday() ? (p.daily.streak || 0) + 1 : 1;
        p.daily.last = day;
        thisWeek(p).daily++;
        msgs.push(t("np_daily_toast"));
      }
      if (score != null && LB_GAMES.hasOwnProperty(cur.id)) submitScore(cur.id, score);
      var w = thisWeek(p);
      w.games[cur.id] = 1;
      if (typeof r.stars === "number" && r.stars > 0) w.stars += Math.min(3, r.stars);
      if (r.win) w.wins++;
      if (checkWeekly(p)) msgs.push(t("np_week_toast"));
      checkAchievements(p).forEach(function (a) { msgs.push(t("np_ach_toast", { name: t("ach_" + a.id) })); });
      save(p);
      var up = levelUpMessage(p);
      if (up) msgs.push(up);

      msgs.forEach(function (m, i) { setTimeout(function () { toast(m); }, i * 700); });
      // "Play next": after the ad break has had its moment, and not more than every 3 minutes.
      if (r.final !== false && Date.now() - lastNextAt > 180000) {
        lastNextAt = Date.now();
        var result = { score: score, max: r.max, stars: r.stars, win: !!r.win, beaten: beaten, board: board ? { id: board, name: r.boardName } : null };
        setTimeout(function () { whenNoBreakAd(function () { showNext(list, cur, result); }); }, 1600);
      }
    });
  }

  // ---------- hub ----------
  function starsHTML(n) {
    return "<span class=\"np-on\">" + "★".repeat(n) + "</span><span class=\"np-off\">" + "★".repeat(3 - n) + "</span>";
  }
  function decorateCards(p, isNew) {
    document.querySelectorAll(".game-card").forEach(function (card) {
      var old = card.querySelector(".np-card-prog");
      if (old) old.remove();
      var oldNew = card.querySelector(".np-new-badge");
      if (oldNew) oldNew.remove();
      var g = p.games[card.dataset.id];
      if (!g || (g.stars == null && g.best == null)) {
        if (isNew && isNew[card.dataset.id] && !card.classList.contains("game-card-external")) {
          var nb = document.createElement("span");
          nb.className = "np-new-badge";
          nb.textContent = t("np_new_badge");
          (card.querySelector(".game-link") || card).appendChild(nb);
        }
        return;
      }
      var el = document.createElement("div");
      el.className = "np-card-prog";
      var html = g.stars != null ? starsHTML(g.stars) : "";
      if (g.best != null) {
        var val = g.max ? fmt(g.best) + "/" + fmt(g.max) : fmt(g.best);
        html += (html ? " · " : "") + "<span class=\"np-best\"></span>";
        el.innerHTML = html;
        el.querySelector(".np-best").textContent = t("np_best", { n: val });
      } else {
        el.innerHTML = html;
      }
      (card.querySelector(".game-link") || card).appendChild(el);
    });
  }
  function renderDaily(p, list) {
    var box = document.getElementById("np-daily");
    if (!box) return;
    var c = todaysChallenge(), g = null;
    list.forEach(function (x) { if (x.id === c.game) g = x; });
    if (!g) { box.hidden = true; return; }
    var done = !!p.daily.done[today()];
    var streak = p.daily.last === today() || p.daily.last === yesterday() ? p.daily.streak || 0 : 0;
    box.hidden = false;
    box.classList.toggle("done", done);
    box.innerHTML =
      "<img class=\"np-daily-img\" alt=\"\">" +
      "<div class=\"np-daily-main\"><div class=\"np-daily-head\"><span class=\"np-daily-title\"></span><span class=\"np-daily-num\"></span></div>" +
      "<div class=\"np-daily-text\"></div><div class=\"np-daily-sub\"></div></div>" +
      "<div class=\"np-daily-actions\"><a class=\"np-btn np-play\"></a><button type=\"button\" class=\"np-btn np-share\"></button></div>";
    var img = box.querySelector(".np-daily-img");
    img.src = "images/" + g.id + "_200.webp";
    img.onerror = function () { img.style.display = "none"; };
    box.querySelector(".np-daily-title").textContent = t("np_daily_title");
    box.querySelector(".np-daily-num").textContent = "#" + c.num;
    box.querySelector(".np-daily-text").textContent = challengeText(c);
    var sub = done ? t("np_daily_done") : "";
    if (streak > 1) sub += (sub ? "  " : "") + t("np_daily_streak", { n: streak });
    box.querySelector(".np-daily-sub").textContent = sub;
    var play = box.querySelector(".np-play");
    play.href = g.url;
    play.textContent = "▶ " + t("np_daily_play");
    play.onclick = function () { try { sessionStorage.removeItem("nr_hub_recorded"); } catch (e) { } };
    var share = box.querySelector(".np-share");
    share.hidden = !done;
    share.textContent = "📤 " + t("np_daily_share");
    share.onclick = function () {
      var text = "Neon Mini Game Hub · Daily #" + c.num + " ✅\n🎯 " + challengeText(c) +
        (streak > 1 ? "\n🔥 " + streak : "") + "\n" + SITE;
      if (navigator.share) { navigator.share({ text: text }).catch(function () { }); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
        share.textContent = "✓ " + t("np_copied");
        setTimeout(function () { share.textContent = "📤 " + t("np_daily_share"); }, 1800);
      }).catch(function () { window.prompt("", text); });
    };
  }
  function renderAchievements(p) {
    var box = document.getElementById("np-achievements");
    if (!box) return;
    var n = ACH.filter(function (a) { return p.ach[a.id]; }).length;
    box.hidden = false;
    box.innerHTML = "<button type=\"button\" class=\"np-ach-head\" aria-expanded=\"false\"><span class=\"np-ach-title\"></span><span class=\"np-ach-count\"></span><span class=\"np-ach-arrow\">▾</span></button><div class=\"np-ach-list\"></div>";
    // Compact row of icons by default; the header opens the full list (remembered in this browser).
    // On phones it always starts collapsed (header only); on larger screens the last choice is kept.
    var mobile = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
    var open = !mobile && localStorage.getItem("nr_ach_open") === "1";
    var head = box.querySelector(".np-ach-head");
    var setOpen = function (v) {
      box.classList.toggle("open", v);
      head.setAttribute("aria-expanded", v ? "true" : "false");
    };
    setOpen(open);
    head.onclick = function () {
      open = !open;
      setOpen(open);
      try { localStorage.setItem("nr_ach_open", open ? "1" : "0"); } catch (e) { }
    };
    box.querySelector(".np-ach-title").textContent = t("np_ach_title");
    box.querySelector(".np-ach-count").textContent = t("np_ach_count", { n: n, t: ACH.length });
    var listEl = box.querySelector(".np-ach-list");
    ACH.forEach(function (a) {
      var on = !!p.ach[a.id];
      var el = document.createElement("div");
      el.className = "np-ach" + (on ? " on" : "");
      el.title = t("ach_" + a.id) + " — " + t("ach_" + a.id + "_d");
      var ic = document.createElement("span"); ic.className = "np-ach-icon"; ic.textContent = on ? a.icon : "🔒";
      var tx = document.createElement("span"); tx.className = "np-ach-text";
      var nm = document.createElement("b"); nm.textContent = t("ach_" + a.id);
      var ds = document.createElement("small"); ds.textContent = t("ach_" + a.id + "_d");
      tx.appendChild(nm); tx.appendChild(ds);
      el.appendChild(ic); el.appendChild(tx);
      listEl.appendChild(el);
    });
  }
  // ---------- NEW games ----------
  // A game is NEW for 14 days, until it is played, when either
  //  - it appeared in the catalog since this visitor's last visit to the hub, or
  //  - games.json gives it an "added": "YYYY-MM-DD" date in the last 14 days (shown to everyone).
  var NEW_DAYS = 14, returning = null;
  function updateNewGames(list) {
    var known = readJSON("nr_known_games", null), counts = readJSON("gamePlayCounts", {});
    var marks = readJSON("nr_new_games", {}), day = today(), ids = {}, isNew = {};
    list.forEach(function (g) { ids[g.id] = 1; });
    if (Array.isArray(known)) {
      var seen = {};
      known.forEach(function (id) { seen[id] = 1; });
      Object.keys(ids).forEach(function (id) { if (!seen[id] && !marks[id]) marks[id] = day; });
    }
    Object.keys(marks).forEach(function (id) {
      if (counts[id] || !ids[id] || daysBetween(marks[id], day) >= NEW_DAYS) delete marks[id];
    });
    setItem("nr_known_games", JSON.stringify(Object.keys(ids)));
    setItem("nr_new_games", JSON.stringify(marks));
    list.forEach(function (g) {
      if (counts[g.id] || g.external) return;
      var age = g.added ? daysBetween(g.added, day) : -1;
      if (marks[g.id] || (age >= 0 && age < NEW_DAYS)) isNew[g.id] = 1;
    });
    // returning visitor: had been here before this page load (known list or plays)
    if (returning === null) returning = Array.isArray(known) || Object.keys(counts).length > 0;
    return { isNew: isNew, returning: returning };
  }
  function renderNewBanner(list, info) {
    var box = document.getElementById("np-new");
    if (!box) return;
    var dismissed = readJSON("nr_new_dismissed", []);
    var games = list.filter(function (g) { return info.isNew[g.id] && dismissed.indexOf(g.id) < 0; });
    if (!info.returning || !games.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = "<span class=\"np-new-title\"></span><div class=\"np-new-list\"></div><button type=\"button\" class=\"np-x\">×</button>";
    box.querySelector(".np-new-title").textContent = t("np_new_title");
    var wrap = box.querySelector(".np-new-list");
    games.slice(0, 8).forEach(function (g) {
      var a = document.createElement("a");
      a.className = "np-new-chip";
      a.href = g.url;
      var img = document.createElement("img"); img.alt = ""; img.src = "images/" + g.id + "_200.webp";
      img.onerror = function () { img.remove(); };
      var s = document.createElement("span"); s.textContent = gameTitle(g);
      a.appendChild(img); a.appendChild(s);
      wrap.appendChild(a);
    });
    var x = box.querySelector(".np-x");
    x.setAttribute("aria-label", t("np_close"));
    x.onclick = function () {
      setItem("nr_new_dismissed", JSON.stringify(dismissed.concat(games.map(function (g) { return g.id; })).slice(-200)));
      box.hidden = true;
    };
  }

  // ---------- weekly challenge and level on the hub ----------
  function renderWeekly(p) {
    var box = document.getElementById("np-weekly");
    if (!box) return;
    var w = thisWeek(p), c = weeklyChallenge(), have = Math.min(weekProgress(w, c), c.n);
    var left = 7 - (new Date().getDay() + 6) % 7; // days left including today
    box.hidden = false;
    box.classList.toggle("done", !!w.done);
    box.innerHTML = "<div class=\"np-week-top\"><span class=\"np-week-title\"></span><span class=\"np-week-text\"></span><span class=\"np-week-left\"></span></div>" +
      "<div class=\"np-bar\"><i></i></div><span class=\"np-week-count\"></span>";
    box.querySelector(".np-week-title").textContent = t("np_week_title");
    box.querySelector(".np-week-text").textContent = t(c.key, { n: c.n });
    box.querySelector(".np-week-left").textContent = w.done ? t("np_week_done") : left <= 1 ? t("np_week_last") : t("np_week_left", { n: left });
    box.querySelector(".np-bar i").style.width = Math.round(100 * have / c.n) + "%";
    box.querySelector(".np-week-count").textContent = have + "/" + c.n;
  }
  // Reads Word Glow's own saved state (games/Word Glow/index.html): same word for everyone each day.
  var WG_LANGS = ["en", "ro", "fr", "de", "it", "es", "pt-br", "sv"];
  function renderWord(list) {
    var box = document.getElementById("np-word");
    if (!box) return;
    var g = null;
    list.forEach(function (x) { if (x.id === "word-glow") g = x; });
    if (!g) { box.hidden = true; return; }
    var lang = localStorage.getItem("wordglow_lang") || localStorage.getItem("site-lang") || "en";
    if (WG_LANGS.indexOf(lang) < 0) lang = "en";
    var d = new Date(), dn = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    var saved = readJSON("wordglow_daily_" + lang, null), st = readJSON("wordglow_stats_daily_" + lang, {});
    var tries = saved && saved.day === dn && Array.isArray(saved.guesses) ? saved.guesses.length : 0;
    var finished = st.lastDay === dn || (saved && saved.day === dn && saved.over), text, state;
    if (finished && saved && saved.won === true) { text = t("np_word_won", { n: tries }); state = "won"; }
    else if (finished && saved && saved.won === false) { text = t("np_word_lost"); state = "lost"; }
    else if (finished) { text = t("np_word_done"); state = "won"; }
    else if (tries) { text = t("np_word_mid", { n: tries }); state = "mid"; }
    else { text = t("np_word_new"); state = "new"; }
    box.hidden = false;
    box.className = "np-word " + state;
    box.innerHTML = "<span class=\"np-word-title\"></span><span class=\"np-word-text\"></span><a class=\"np-btn np-word-play\"></a>";
    box.querySelector(".np-word-title").textContent = t("np_word_title");
    box.querySelector(".np-word-text").textContent = text;
    var a = box.querySelector(".np-word-play");
    a.href = g.url;
    a.textContent = state === "new" || state === "mid" ? "▶ " + t("np_daily_play") : "📊";
    a.setAttribute("aria-label", t("np_daily_play"));
    // the other daily puzzles, in the same style, right below the word
    var prev = box;
    [["neon-heist", "np-dheist", "neonheist_daily", "np_heist"], ["fusion-drop", "np-ddrop", "fusiondrop_daily", "np_drop"]].forEach(function (d) {
      var game = null;
      list.forEach(function (x) { if (x.id === d[0]) game = x; });
      var el = document.getElementById(d[1]);
      if (!game) { if (el) el.hidden = true; return; }
      if (!el) { el = document.createElement("div"); el.id = d[1]; prev.parentNode.insertBefore(el, prev.nextSibling); }
      prev = el;
      var s = readJSON(d[2], null), x = new Date();
      var today = Math.floor(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()) / 864e5);
      var done = s && s.day === today && s.best;
      el.hidden = false;
      el.className = "np-word " + (done ? "won" : "new");
      el.innerHTML = "<span class=\"np-word-title\"></span><span class=\"np-word-text\"></span><a class=\"np-btn np-word-play\"></a>";
      el.querySelector(".np-word-title").textContent = t(d[3] + "_title");
      el.querySelector(".np-word-text").textContent = done ? t(d[3] + "_done", { n: fmt(s.best) }) : t(d[3] + "_new");
      var b = el.querySelector(".np-word-play");
      b.href = gameHref(game) + "?daily=1";
      b.textContent = "▶ " + t("np_daily_play");
    });
  }
  function renderLevel(p) {
    var box = document.getElementById("np-level");
    if (!box) return;
    var s = stats(p), L = levelInfo(s.xp);
    if (!num("nr_level_seen")) setItem("nr_level_seen", String(L.level));
    box.hidden = false;
    box.innerHTML = "<div class=\"np-level-badge\"></div><div class=\"np-level-main\"><div class=\"np-level-top\"><b></b><span class=\"np-level-to\"></span></div>" +
      "<div class=\"np-bar\"><i></i></div><small class=\"np-level-how\"></small></div>";
    box.querySelector(".np-level-badge").textContent = L.level;
    box.querySelector(".np-level-top b").textContent = t("np_level", { n: L.level }) + " · " + levelTitle(L.level);
    box.querySelector(".np-level-to").textContent = t("np_xp_to", { xp: fmt(L.need - L.into), n: L.level + 1 });
    box.querySelector(".np-bar i").style.width = Math.round(100 * L.into / L.need) + "%";
    box.querySelector(".np-level-how").textContent = t("np_xp_how");
  }

  // ---------- "install the app" banner ----------
  var installEvt = null;
  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function renderInstall() {
    var box = document.getElementById("np-install");
    if (!box) return;
    var dismissed = localStorage.getItem("nr_install_dismissed");
    var played = Object.keys(readJSON("gamePlayCounts", {})).length > 0;
    var show = played && !isStandalone() && !localStorage.getItem("nr_installed") && (installEvt || isIOS()) &&
      !(dismissed && daysBetween(dismissed, today()) < 14);
    box.hidden = !show;
    if (!show) return;
    box.innerHTML = "<div class=\"np-install-main\"><b></b><small></small></div><button type=\"button\" class=\"np-btn np-install-btn\"></button><button type=\"button\" class=\"np-x\">×</button>";
    box.querySelector("b").textContent = t("np_install_title");
    box.querySelector("small").textContent = installEvt ? t("np_install_text") : t("np_install_ios");
    var btn = box.querySelector(".np-install-btn");
    btn.textContent = t("np_install_btn");
    btn.hidden = !installEvt;
    btn.onclick = function () {
      if (!installEvt) return;
      installEvt.prompt();
      installEvt.userChoice.then(function (c) {
        if (c && c.outcome === "accepted") setItem("nr_installed", "1");
        installEvt = null;
        renderInstall();
      }).catch(function () { });
    };
    var x = box.querySelector(".np-x");
    x.setAttribute("aria-label", t("np_close"));
    x.onclick = function () { setItem("nr_install_dismissed", today()); box.hidden = true; };
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    if (!document.getElementById("np-install")) return; // only the hub offers its own button
    e.preventDefault();
    installEvt = e;
    renderInstall();
  });
  window.addEventListener("appinstalled", function () { setItem("nr_installed", "1"); installEvt = null; renderInstall(); });

  var leadersDone = false;
  function renderHub() {
    var p = load();
    thisWeek(p);
    checkWeekly(p);
    checkAchievements(p); // play-count and streak achievements are earned on the hub too
    save(p);
    decorateCards(p);
    renderAchievements(p);
    renderWeekly(p);
    renderLevel(p);
    renderInstall();
    catalog().then(function (list) {
      var info = updateNewGames(list);
      decorateCards(p, info.isNew);
      renderNewBanner(list, info);
      renderDaily(p, list);
      renderWord(list);
      if (!leadersDone) { leadersDone = true; renderLeaders(list); } // once per page load
    });
  }

  window.NeonProgress = {
    report: report,
    renderHub: renderHub,
    today: todaysChallenge,
    bumpStreak: bumpStreak,
    pushRecent: pushRecent,
    openBoard: openBoard,
    streakStatus: streakStatus,
    _load: load
  };

  // On a game page: count the visit (the hub page has no matching game).
  catalog().then(function (list) {
    var cur = findCurrent(list);
    if (!cur) return;
    ensureDict().then(function () {
      recordVisit(cur);
      beatFromLink(cur);
      var p = load(), msgs = [];
      thisWeek(p).games[cur.id] = 1; // "play N different games this week"
      if (checkWeekly(p)) msgs.push(t("np_week_toast"));
      checkAchievements(p).forEach(function (a) { msgs.push(t("np_ach_toast", { name: t("ach_" + a.id) })); });
      save(p);
      // streak freeze used or earned today (by this visit or by the hub click that opened it)
      var note = readJSON("nr_streak_note", null);
      if (note && note.day === today() && !note.shown) {
        if (note.used) msgs.unshift(t("np_freeze_used", { n: note.n }));
        if (note.earned) msgs.push(t("np_freeze_earned"));
        note.shown = 1;
        setItem("nr_streak_note", JSON.stringify(note));
      }
      var up = levelUpMessage(p);
      if (up) msgs.push(up);
      msgs.forEach(function (m, i) { setTimeout(function () { toast(m); }, 900 + i * 700); });
    });
  });

  // ---------- installable app: offline cache for pages already visited ----------
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    var registerSW = function () { navigator.serviceWorker.register("/sw.js").catch(function () { }); };
    if (document.readyState === "complete") registerSW(); else window.addEventListener("load", registerSW);
  }
})();
