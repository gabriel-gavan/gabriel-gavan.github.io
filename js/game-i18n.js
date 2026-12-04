/* Shared translation helper for game pages.
   - Uses the language picked on the hub (localStorage "site-lang"), English otherwise.
   - Loads /lang/en.json + /lang/<lang>.json; anything missing falls back to English.
   - Fills elements with data-i18n="key" (text), data-i18n-aria="key" (aria-label) and data-i18n-title="key" (title).
   - In code: GI18N.t("key", { n: 3 }) replaces {n}; await GI18N.ready before first use. */
(function () {
  "use strict";
  var SUPPORTED = ["en", "ro", "zh", "hi", "ja", "ko", "fr", "it", "de", "sv", "pt-br", "es"];
  var lang = "en";
  try { lang = localStorage.getItem("site-lang") || "en"; } catch (e) { /* storage blocked */ }
  if (SUPPORTED.indexOf(lang) < 0) lang = "en";
  document.documentElement.lang = lang === "pt-br" ? "pt-BR" : lang;

  var dict = {}, loaded = false;
  function fetchLang(code) {
    return fetch("/lang/" + code + ".json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function t(key, vars) {
    // until the files arrive, draw nothing rather than flashing raw keys on the canvas
    var s = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (loaded ? key : "");
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }
  function apply(root) {
    (root || document).querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n"); if (dict[k] != null) el.textContent = dict[k];
    });
    (root || document).querySelectorAll("[data-i18n-aria]").forEach(function (el) {
      var k = el.getAttribute("data-i18n-aria"); if (dict[k] != null) el.setAttribute("aria-label", dict[k]);
    });
    (root || document).querySelectorAll("[data-i18n-title]").forEach(function (el) {
      var k = el.getAttribute("data-i18n-title"); if (dict[k] != null) el.setAttribute("title", dict[k]);
    });
  }
  var ready = fetchLang("en").catch(function () { return {}; }).then(function (en) {
    if (lang === "en") return en;
    return fetchLang(lang).then(function (d) { return Object.assign({}, en, d); }).catch(function () { return en; });
  }).then(function (d) {
    dict = d; loaded = true;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { apply(); });
    else apply();
  });

  window.GI18N = { lang: lang, t: t, apply: apply, ready: ready };
})();
