function thumbSrcset(id) {
    return `
        images/${id}_200.webp 200w,
        images/${id}_400.webp 400w,
        images/${id}_800.webp 800w
    `;
}

function thumbFallback(id) {
    return `images/${id}_400.webp`;
}

function safeParseJSON(raw, fallback) {
    try {
        return JSON.parse(raw) || fallback;
    } catch {
        return fallback;
    }
}

function normalizeGamesList(games) {
    const list = [];
    if (Array.isArray(games?.topPicks)) list.push(...games.topPicks);
    if (Array.isArray(games?.sports)) list.push(...games.sports);
    if (Array.isArray(games?.classic)) list.push(...games.classic);
    if (Array.isArray(games?.skill)) list.push(...games.skill);
    if (Array.isArray(games?.strategy)) list.push(...games.strategy);
    return list;
}

// ---------- Favorites (♥ on each card, stored only in this browser) ----------
let nrGamesData = null;

function trText(key, fallback) {
    const d = window.translations || {};
    return d[key] || fallback;
}

function getFavorites() {
    const f = safeParseJSON(localStorage.getItem("nr_favorites"), []);
    return Array.isArray(f) ? f.filter(x => typeof x === "string") : [];
}

function setFavButton(btn, on) {
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    const label = on ? trText("fav_remove", "Remove from favorites") : trText("fav_add", "Add to favorites");
    btn.setAttribute("aria-label", label);
    btn.title = label;
}

function gamesById() {
    const byId = {};
    Object.keys(nrGamesData || {}).forEach(k => {
        (Array.isArray(nrGamesData[k]) ? nrGamesData[k] : []).forEach(g => { if (g && g.id && !byId[g.id]) byId[g.id] = g; });
    });
    return byId;
}

// "Recently played" row: last 6 games played on this device (newest first), shown from 2 games on.
// Filled by js/neon-progress.js on game pages and by the card clicks in index.html.
function renderRecent() {
    const wrap = document.getElementById("recent-wrap");
    if (!wrap || !nrGamesData) return;
    const byId = gamesById();
    let ids = safeParseJSON(localStorage.getItem("nr_recent"), []);
    if (!Array.isArray(ids)) ids = [];
    const last = localStorage.getItem("nr_last_played_game_id"); // players from before this list existed
    if (!ids.length && last) ids = [last];
    const recent = ids.map(id => byId[id]).filter(Boolean).slice(0, 6);
    fillGrid("grid-recent", recent);
    wrap.hidden = recent.length < 2;
}

// "My Favorites" row: newest favorite first; hidden while there are none.
function renderFavorites() {
    const wrap = document.getElementById("favorites-wrap");
    if (!wrap || !nrGamesData) return;
    const byId = gamesById();
    const favs = getFavorites().map(id => byId[id]).filter(Boolean);
    fillGrid("grid-favorites", favs);
    wrap.hidden = favs.length === 0;
}

document.addEventListener("click", e => {
    const btn = e.target.closest && e.target.closest(".fav-btn");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const id = btn.dataset.fav;
    const on = !getFavorites().includes(id);
    const favs = getFavorites().filter(x => x !== id);
    if (on) favs.unshift(id);
    try { localStorage.setItem("nr_favorites", JSON.stringify(favs)); } catch { /* storage unavailable */ }

    // The favorites row sits above the other rows: keep the tapped card where it was on screen.
    const before = btn.getBoundingClientRect().top;
    renderFavorites();
    document.querySelectorAll(".fav-btn").forEach(b => { if (b.dataset.fav === id) setFavButton(b, on); });
    if (document.body.contains(btn)) {
        window.scrollBy(0, btn.getBoundingClientRect().top - before);
        btn.classList.remove("pop");
        void btn.offsetWidth; // restart the animation
        btn.classList.add("pop");
    }
    if (typeof window.nrAfterGamesRendered === "function") window.nrAfterGamesRendered();
}, true);

// Back button from a game (page restored from the browser's cache): refresh the rows.
window.addEventListener("pageshow", e => {
    if (!e.persisted || !nrGamesData) return;
    renderRecent();
    if (typeof window.nrAfterGamesRendered === "function") window.nrAfterGamesRendered();
});

async function loadGames() {
    const res = await fetch("games/games.json", { cache: "no-cache" }); // always pick up new games
    const games = await res.json();
    nrGamesData = games;
    renderFavorites();
    renderRecent();

    // Existing sections
    fillGrid("grid-topPicks", games.topPicks);
    fillGrid("grid-sports", games.sports);
    fillGrid("grid-classic", games.classic);
    fillGrid("grid-skill", games.skill);
    fillGrid("grid-strategy", games.strategy);

    // Plays on this device (proxy for “most addictive”)
    const playCounts = safeParseJSON(localStorage.getItem("gamePlayCounts"), {});
    const getPlays = (id) => {
        const n = Number(playCounts?.[id] || 0);
        return Number.isFinite(n) && n > 0 ? n : 0;
    };

    const BEST_COUNT = 12;
    const ADDICTIVE_COUNT = 12;

    const topPicks = Array.isArray(games.topPicks) ? games.topPicks : [];
    const topPickIds = new Set(topPicks.map(g => g.id));

    // Games outside Top Picks — keeps the hero sections from repeating the same titles.
    const otherGames = [
        ...(Array.isArray(games.sports) ? games.sports : []),
        ...(Array.isArray(games.classic) ? games.classic : []),
        ...(Array.isArray(games.skill) ? games.skill : []),
        ...(Array.isArray(games.strategy) ? games.strategy : []),
    ].filter(g => !topPickIds.has(g.id));

    // BEST games: standouts from the rest of the catalog (distinct from Top Picks).
    // Pinned games (e.g. the Roblox game) always come first in Trending Now.
    const pinned = Array.isArray(games.trendingFirst) ? games.trendingFirst : [];
    // games.json "trendingIds": the hand-picked order for this row; the rest of the catalog fills any gap.
    const byId = gamesById();
    const picked = (Array.isArray(games.trendingIds) ? games.trendingIds : []).map(id => byId[id]).filter(Boolean);
    const pickedIds = new Set(picked.map(g => g.id));
    const trendPool = [...picked, ...otherGames.filter(g => !pickedIds.has(g.id))];
    const bestGames = [...pinned, ...trendPool.slice(0, Math.max(0, BEST_COUNT - pinned.length))];

    // Most addictive:
    // - sort the whole catalog by local plays
    // - fall back to a different slice of the rest so it never just repeats Top Picks or BEST
    const allGames = normalizeGamesList(games);
    const addictiveSorted = [...allGames].sort((a, b) => getPlays(b.id) - getPlays(a.id));
    const topPlayed = addictiveSorted.filter(g => getPlays(g.id) > 0).slice(0, ADDICTIVE_COUNT);

    const addictiveGames = topPlayed.length > 0
        ? topPlayed
        : (() => {
            // new visitor: take turns from each category (each list is ordered best first),
            // leaving out partner demos and the tiny filler games
            const FALLBACK_SKIP = new Set(["p2e-command", "tictactoe-ai", "guess-number"]);
            const lists = ["strategy", "sports", "skill", "classic"].map(k => (Array.isArray(games[k]) ? games[k] : [])
                .filter(g => !topPickIds.has(g.id) && !bestGames.some(b => b.id === g.id) && !FALLBACK_SKIP.has(g.id)));
            const out = [];
            for (let i = 0; out.length < ADDICTIVE_COUNT && lists.some(l => i < l.length); i++) {
                lists.forEach(l => { if (l[i] && out.length < ADDICTIVE_COUNT && !out.includes(l[i])) out.push(l[i]); });
            }
            return out;
        })();

    fillGrid("grid-best", bestGames);
    fillGrid("grid-addictive", addictiveGames);

    // Badges + Continue/Streak boxes (defined in index.html)
    if (typeof window.nrAfterGamesRendered === "function") window.nrAfterGamesRendered();
}

function fillGrid(id, list) {
    const c = document.getElementById(id);
    if (!c) return;

    const safeList = Array.isArray(list) ? list : [];
    const favs = getFavorites();
    const favAdd = trText("fav_add", "Add to favorites"), favRemove = trText("fav_remove", "Remove from favorites");
    c.innerHTML = safeList.map(g => {
        const title = typeof t === "function" ? t(g.title) : g.title;
        // External games (Roblox, or a game on its developer's own site) open in a new tab and carry a small badge.
        const ext = g.external === "roblox" || g.external === "web";
        const extAttrs = ext ? ' target="_blank" rel="noopener noreferrer"' : "";
        const extBadge = !ext ? "" : g.external === "roblox" ? '<span class="badge-external">Roblox ↗</span>'
            : `<span class="badge-external">${trText("badge_ext_site", "Other site")} ↗</span>`;

        return `
        <div class="game-card${ext ? " game-card-external" : ""}"
             data-id="${g.id}"
             data-title="${title}"
             data-desc="${g.desc || ''}"
             data-tags="${(g.tags || []).join(',')}">

            <a href="${g.url}" class="game-link"${extAttrs}>
                ${extBadge}
                <img 
                    class="game-thumb"
                    src="${thumbFallback(g.id)}"
                    srcset="${thumbSrcset(g.id)}"
                    sizes="(max-width: 600px) 50vw, (max-width: 480px) 45vw, 240px"
                    loading="lazy"
                    decoding="async"
                    alt="${title}"
                >
                <h3>${title}</h3>
            </a>
            <button type="button" class="fav-btn${favs.includes(g.id) ? " on" : ""}" data-fav="${g.id}"
                    aria-pressed="${favs.includes(g.id)}" aria-label="${favs.includes(g.id) ? favRemove : favAdd}"
                    title="${favs.includes(g.id) ? favRemove : favAdd}">♥</button>

        </div>
        `;
    }).join("");
}


//document.addEventListener("DOMContentLoaded", loadGames);
