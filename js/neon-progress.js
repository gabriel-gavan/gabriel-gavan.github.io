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
    ach_deck: "Deck Master", ach_deck_d: "Win a Neon Deckrunner run"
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
    { game: "fusion-drop", key: "ch_fusion", n: 1500, test: function (r, c) { return r.score >= c.n; } },
    { game: "word-glow", key: "ch_word", test: function (r) { return !!r.win; } },
    { game: "flipper-nova", key: "ch_flipper", n: 20000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-putt", key: "ch_putt", test: function (r) { return !!r.win; } },
    { game: "neon-deckrunner", key: "ch_deck", n: 4, test: function (r, c) { return r.score >= c.n; } },
    { game: "word-glow", key: "ch_word4", test: function (r) { return r.win && r.stars >= 2; } },
    { game: "fusion-drop", key: "ch_fusion", n: 3000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-putt", key: "ch_putt_par", test: function (r) { return r.stars >= 3; } },
    { game: "flipper-nova", key: "ch_flipper", n: 40000, test: function (r, c) { return r.score >= c.n; } },
    { game: "neon-heist", key: "ch_heist3", test: function (r) { return r.stars >= 3; } },
    { game: "neon-deckrunner", key: "ch_deckwin", test: function (r) { return !!r.win; } }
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
    return {
      distinct: ids.length, total: total, streak: Math.max(p.maxStreak, cur),
      stars: stars, anyStar: anyStar, maxStar: maxStar, daily: p.daily.count || 0,
      heistStars: heist.best || 0, deckWins: deck.wins || 0
    };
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
    { id: "deck", icon: "🃏", ok: function (s) { return s.deckWins >= 1; } }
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
  function recordVisit(g) {
    try {
      if (sessionStorage.getItem("nr_hub_recorded") === g.id) { sessionStorage.removeItem("nr_hub_recorded"); return; }
      var counts = readJSON("gamePlayCounts", {});
      counts[g.id] = (counts[g.id] || 0) + 1;
      localStorage.setItem("gamePlayCounts", JSON.stringify(counts));
      localStorage.setItem("nr_last_played_game_id", g.id);
      localStorage.setItem("nr_last_played_game_title", gameTitle(g));
      localStorage.setItem("nr_last_played_game_url", g.url);
      var day = today(), prev = localStorage.getItem("nr_daily_last_date");
      if (prev !== day) {
        var st = parseInt(localStorage.getItem("nr_daily_streak") || "0", 10) || 0;
        localStorage.setItem("nr_daily_last_date", day);
        localStorage.setItem("nr_daily_streak", String(prev === yesterday() ? st + 1 : 1));
      }
      var pk = "nr_daily_play_count_" + day;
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
  function toast(text) {
    var r = ui(), box = r.querySelector(".toasts");
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 3800);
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
  function showNext(list, cur) {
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

  // ---------- the API games call ----------
  var lastNextAt = 0;
  function report(r) {
    r = r || {};
    Promise.all([catalog(), ensureDict()]).then(function (res) {
      var list = res[0], cur = findCurrent(list);
      if (!cur) return;
      var p = load(), g = p.games[cur.id] || {}, msgs = [];
      var score = typeof r.score === "number" && isFinite(r.score) ? r.score : null;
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
      if (c.game === cur.id && !p.daily.done[day] && c.test({ score: score, stars: r.stars || 0, win: !!r.win }, c)) {
        p.daily.done = {}; p.daily.done[day] = 1; // keep only today's entry
        p.daily.count = (p.daily.count || 0) + 1;
        p.daily.streak = p.daily.last === yesterday() ? (p.daily.streak || 0) + 1 : 1;
        p.daily.last = day;
        msgs.push(t("np_daily_toast"));
      }
      checkAchievements(p).forEach(function (a) { msgs.push(t("np_ach_toast", { name: t("ach_" + a.id) })); });
      save(p);

      msgs.forEach(function (m, i) { setTimeout(function () { toast(m); }, i * 700); });
      // "Play next": after the ad break has had its moment, and not more than every 3 minutes.
      if (r.final !== false && Date.now() - lastNextAt > 180000) {
        lastNextAt = Date.now();
        setTimeout(function () { whenNoBreakAd(function () { showNext(list, cur); }); }, 1600);
      }
    });
  }

  // ---------- hub ----------
  function starsHTML(n) {
    return "<span class=\"np-on\">" + "★".repeat(n) + "</span><span class=\"np-off\">" + "★".repeat(3 - n) + "</span>";
  }
  function decorateCards(p) {
    document.querySelectorAll(".game-card").forEach(function (card) {
      var old = card.querySelector(".np-card-prog");
      if (old) old.remove();
      var g = p.games[card.dataset.id];
      if (!g || (g.stars == null && g.best == null)) return;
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
  function renderHub() {
    var p = load();
    checkAchievements(p); // play-count and streak achievements are earned on the hub too
    save(p);
    decorateCards(p);
    renderAchievements(p);
    catalog().then(function (list) { renderDaily(p, list); });
  }

  window.NeonProgress = {
    report: report,
    renderHub: renderHub,
    today: todaysChallenge,
    _load: load
  };

  // On a game page: count the visit (the hub page has no matching game).
  catalog().then(function (list) {
    var cur = findCurrent(list);
    if (!cur) return;
    ensureDict().then(function () {
      recordVisit(cur);
      var p = load();
      if (checkAchievements(p).length) save(p); // earned silently; shown on the hub
    });
  });
})();
