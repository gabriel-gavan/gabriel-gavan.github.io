/* Latest Articles = automatic tech news.
   news/news.json is refreshed every 6 hours by .github/workflows/news.yml.
   The hand-written cards in #latestNews stay as the fallback if the file can't be loaded. */
(function () {
  "use strict";
  var SHOW = 9;
  var ICONS = { tech: "💻", ai: "🤖", gaming: "🎮", science: "🔬", security: "🛡️", dev: "⌨️" };
  var items = null;

  function t(key, vars) {
    var d = window.translations || {};
    var s = d[key] || FALLBACK[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }
  var FALLBACK = {
    news_read: "Read full story ↗", news_just_now: "Just now",
    news_min: "{n} min ago", news_hours: "{n}h ago", news_days: "{n}d ago",
    news_topic_tech: "Tech", news_topic_ai: "AI", news_topic_gaming: "Gaming",
    news_topic_science: "Science", news_topic_security: "Security", news_topic_dev: "Dev"
  };

  function ago(iso) {
    var min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (min < 2) return t("news_just_now");
    if (min < 60) return t("news_min", { n: min });
    var h = Math.round(min / 60);
    if (h < 24) return t("news_hours", { n: h });
    return t("news_days", { n: Math.round(h / 24) });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function render() {
    var grid = document.getElementById("latestNews");
    if (!grid || !items || !items.length) return;
    var frag = document.createDocumentFragment();
    items.slice(0, SHOW).forEach(function (it) {
      if (!/^https:\/\//.test(it.url)) return;
      var topic = ICONS[it.topic] ? it.topic : "tech";
      var a = el("a", "card news-card");
      a.href = it.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";
      a.setAttribute("data-topic", topic);

      var banner = el("div", "news-banner");
      banner.appendChild(el("span", "news-icon", ICONS[topic]));
      banner.appendChild(el("span", "news-topic", t("news_topic_" + topic)));
      a.appendChild(banner);

      a.appendChild(el("h3", null, it.title));
      if (it.summary) a.appendChild(el("p", null, it.summary));

      var meta = el("div", "news-meta");
      var when = el("time", null, it.source + " · " + ago(it.date));
      when.dateTime = it.date;
      meta.appendChild(when);
      meta.appendChild(el("span", "news-read", t("news_read")));
      a.appendChild(meta);
      frag.appendChild(a);
    });
    if (!frag.childNodes.length) return;
    grid.replaceChildren(frag);
    grid.classList.add("news-grid");
  }

  // the hub calls this again after a language change
  window.renderNews = render;

  fetch("news/news.json?h=" + Math.floor(Date.now() / 36e5), { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      items = (data && data.items) || [];
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render);
      else render();
    })
    .catch(function (e) { console.log("News not loaded, keeping the default cards:", e.message || e); });
})();
