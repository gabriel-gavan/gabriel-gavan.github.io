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
    if (Array.isArray(games?.classic)) list.push(...games.classic);
    if (Array.isArray(games?.skill)) list.push(...games.skill);
    if (Array.isArray(games?.strategy)) list.push(...games.strategy);
    return list;
}

async function loadGames() {
    const res = await fetch("games/games.json", { cache: "no-cache" }); // always pick up new games
    const games = await res.json();

    // Existing sections
    fillGrid("grid-topPicks", games.topPicks);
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
        ...(Array.isArray(games.classic) ? games.classic : []),
        ...(Array.isArray(games.skill) ? games.skill : []),
        ...(Array.isArray(games.strategy) ? games.strategy : []),
    ].filter(g => !topPickIds.has(g.id));

    // BEST games: standouts from the rest of the catalog (distinct from Top Picks).
    // Pinned games (e.g. the Roblox game) always come first in Trending Now.
    const pinned = Array.isArray(games.trendingFirst) ? games.trendingFirst : [];
    const bestGames = [...pinned, ...otherGames.slice(0, Math.max(0, BEST_COUNT - pinned.length))];

    // Most addictive:
    // - sort the whole catalog by local plays
    // - fall back to a different slice of the rest so it never just repeats Top Picks or BEST
    const allGames = normalizeGamesList(games);
    const addictiveSorted = [...allGames].sort((a, b) => getPlays(b.id) - getPlays(a.id));
    const topPlayed = addictiveSorted.filter(g => getPlays(g.id) > 0).slice(0, ADDICTIVE_COUNT);

    const addictiveGames = topPlayed.length > 0
        ? topPlayed
        : otherGames.slice(BEST_COUNT, BEST_COUNT + ADDICTIVE_COUNT);

    fillGrid("grid-best", bestGames);
    fillGrid("grid-addictive", addictiveGames);

    // Badges + Continue/Streak boxes (defined in index.html)
    if (typeof window.nrAfterGamesRendered === "function") window.nrAfterGamesRendered();
}

function fillGrid(id, list) {
    const c = document.getElementById(id);
    if (!c) return;

    const safeList = Array.isArray(list) ? list : [];
    c.innerHTML = safeList.map(g => {
        const title = typeof t === "function" ? t(g.title) : g.title;
        // External games (Roblox) open in a new tab and carry a small badge.
        const ext = g.external === "roblox";
        const extAttrs = ext ? ' target="_blank" rel="noopener noreferrer"' : "";
        const extBadge = ext ? '<span class="badge-external">Roblox ↗</span>' : "";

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

        </div>
        `;
    }).join("");
}


//document.addEventListener("DOMContentLoaded", loadGames);
