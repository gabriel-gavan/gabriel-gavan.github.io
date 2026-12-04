(function () {
  if (!location.hostname.includes("neonminigamehub.com")) {
    console.log("Ads disabled (not live domain)");
    return;
  }

  // =============================
  // 1️⃣ ADSENSE
  // =============================
  const isHubPage =
  document.body.classList.contains("hub-page");

if (!window.adsbygoogleLoaded && !document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')) {
    const adsenseScript = document.createElement("script");
    adsenseScript.async = true;
    adsenseScript.src =
      "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5482914432517813";
    adsenseScript.crossOrigin = "anonymous";
    document.head.appendChild(adsenseScript);
    window.adsbygoogleLoaded = true;
  }

  // =============================
  // 2️⃣ HELPERS
  // =============================
  function loadScript(url, target = document.body) {
    if (document.querySelector(`script[src="${url}"]`)) return;

    const s = document.createElement("script");
    s.async = true;
    s.src = url;
    target.appendChild(s);
  }

  function createContainer(id, width = "auto", height = "auto") {
    if (document.getElementById(id)) return document.getElementById(id);

    const c = document.createElement("div");
    c.id = id;
    c.style.width = width;
    c.style.height = height;
    c.style.margin = "20px auto";
    c.style.textAlign = "center";

    const target = document.querySelector(".main-content") || document.body;
    target.appendChild(c);

    return c;
  }

  function createHorizontalAd(adSlot = "8834567127", minHeight = "90px") {
	  const ins = document.createElement("ins");
	  ins.className = "adsbygoogle";
	  ins.style.display = "block";
	  ins.style.width = "100%";
	  ins.style.minHeight = minHeight;

	  ins.setAttribute("data-ad-client", "ca-pub-5482914432517813");
	  ins.setAttribute("data-ad-slot", adSlot);
	  ins.setAttribute("data-ad-format", "auto");
	  ins.setAttribute("data-full-width-responsive", "true");

	  return ins;
	}

 function pushAd(el) {
  if (!el || !el.classList.contains("adsbygoogle")) return;
  if (!document.contains(el)) return;

  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch (e) {
    console.log("Ad push error", e);
  }
}

  // =============================
  // 3️⃣ STYLES
  // =============================
  (function addAdStyles() {
    if (document.getElementById("ads-global-styles")) return;

    const style = document.createElement("style");
    style.id = "ads-global-styles";

    style.innerHTML = `
	#extra-bottom-ad {
	  width: 100%;
	  max-width: 970px;
	  min-height: 120px;
	  margin: 50px auto;
	  text-align: center;
	  display: block;
	  clear: both;
	}

	.inline-ad-slot {
	  width: 100%;
	  max-width: 960px;
	  min-height: 90px;
	  margin: 35px auto;
	  text-align: center;
	}

    `;

    document.head.appendChild(style);
  })();
	
  // =============================
  // 4️⃣ HIDE EMPTY ADSTERRA CONTAINERS ONLY
  // =============================
  function hideBlankAds() {
    document.querySelectorAll('[id^="container-"]').forEach(ad => {
      const hasIframe = ad.querySelector("iframe");
      const visibleText = ad.innerText.trim().length;

      if (!hasIframe && visibleText === 0) {
        ad.style.display = "none";
      }
    });
  }

  setInterval(hideBlankAds, 1000);

  // =============================
  // 5️⃣ TOP AD
  // =============================
  function addTopAd() {
	if (!document.body.classList.contains("hub-page")) return;
    const top = document.querySelector(".top-banner");
    if (!top || top.dataset.extraAd) return;

    if (!top.querySelector(".adsbygoogle")) {
      const ins = createHorizontalAd();
      top.appendChild(ins);
      pushAd(ins);   // above the fold: request at once, many visitors click into a game within seconds
    }

    top.dataset.extraAd = "1";
  }

  // =============================
  // 6️⃣ BOTTOM AD
  // =============================
  function addBottomAd() {
	  if (!isHubPage) return;
	  if (document.getElementById("extra-bottom-ad")) return;

	  const bottom = document.createElement("div");
	  bottom.id = "extra-bottom-ad";
	  bottom.style.width = "100%";
	  bottom.style.maxWidth = "970px";
	  bottom.style.minHeight = "120px";
	  bottom.style.margin = "50px auto";
	  bottom.style.textAlign = "center";
	  bottom.style.display = "block";
	  bottom.style.clear = "both";

	  const ad = createHorizontalAd("8527470351");   // AdSense unit "Display" → hub bottom
	  bottom.appendChild(ad);

	  document.body.appendChild(bottom);

	  setTimeout(() => pushAd(ad), 2000);
	}

  // =============================
  // 8️⃣ IN-CONTENT ADS (hub)
  // =============================
  function addInContentAds() {
    // Your homepage doesn't use `.section`, so we anchor on real hub blocks:
    // - grid containers
    // - category titles
    const anchors = Array.from(document.querySelectorAll("#grid-topPicks, #grid-best, #grid-addictive, #grid-classic, #grid-skill, #grid-strategy"));
    if (!anchors.length) return;

    anchors.forEach((anchor, i) => {
      // Insert after every other anchor; avoids spamming.
      if (i % 2 !== 1) return;

      // Avoid duplicates
      // Skip grids that already have an ad right after them (no two ads stacked)
      const next = anchor.nextElementSibling;
      if (next && (next.classList.contains("inline-ad-slot") || next.querySelector(".adsbygoogle"))) return;

      const wrap = document.createElement("div");
      wrap.className = "inline-ad-slot";

      const ad = createHorizontalAd("3686182226", "90px");   // AdSense unit "Left Banner" → after Most addictive
      wrap.appendChild(ad);

      anchor.after(wrap);
      setTimeout(() => pushAd(ad), 1200);
    });
  }

  // =============================
  // 9️⃣ GAME PAGE ADS
  // =============================
  function addGamePageAds() {
	  if (document.getElementById("game-ad")) return;

	  const game = document.querySelector("canvas, iframe, .game-container, #game");
	  if (!game) return;

	  const wrap = document.createElement("div");
	  wrap.id = "game-ad";
	  wrap.className = "game-page-ad-slot";
	  wrap.style.maxWidth = "728px";
	  wrap.style.minHeight = "90px";
	  wrap.style.margin = "30px auto 50px";
	  wrap.style.textAlign = "center";
	  wrap.style.position = "relative";
	  wrap.style.zIndex = "5";

	  const btn = document.createElement("button");
	  btn.type = "button";
	  btn.innerText = "Minimize ad";
	  btn.style.marginBottom = "6px";
	  btn.style.padding = "5px 10px";
	  btn.style.borderRadius = "999px";
	  btn.style.border = "1px solid rgba(255,255,255,0.25)";
	  btn.style.background = "rgba(0,0,0,0.65)";
	  btn.style.color = "#fff";
	  btn.style.cursor = "pointer";

	  const adBox = document.createElement("div");
	  const ad = createHorizontalAd("7624620010", "90px");   // AdSense unit "Right Banner" → game page banner
	  adBox.appendChild(ad);

	  btn.onclick = () => {
		const hidden = adBox.style.display === "none";
		adBox.style.display = hidden ? "block" : "none";
		wrap.style.minHeight = hidden ? "90px" : "32px";
		btn.innerText = hidden ? "Minimize ad" : "Show ad";
	  };

	  wrap.appendChild(btn);
	  wrap.appendChild(adBox);

	  document.body.appendChild(wrap);
	  setTimeout(() => pushAd(ad), 1200);
	}

  // =============================
  // 🔟 INIT
  // =============================
  function initExtraAds() {
	  if (isHubPage) {
		addTopAd();
		addBottomAd();
		addInContentAds();
	  } else {
		addGamePageAds();
	  }
	  // Side rails and the mobile anchor bar now come from AdSense Auto ads
	  // (Overlay formats), so they are no longer built here.
	}

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initExtraAds);
  } else {
    initExtraAds();
  }

  // =============================
  // CONSENT FALLBACK
  // =============================
  function waitForConsentAndLoadAds() {
    const check = setInterval(() => {
      try {
        if (window.googlefc && window.googlefc.getConsentStatus) {
          const status = window.googlefc.getConsentStatus();

          if (status === 1 || status === 2) {
            document.querySelectorAll(".adsbygoogle").forEach(ad => {
              pushAd(ad);
            });

            clearInterval(check);
          }
        }
      } catch (e) {}
    }, 500);
  }
	// =============================
// 🎮 PUBLIC API FOR GAME PAGES
// =============================
	window.NeonAds = {
	  showGameBreakAd: function (containerSelector) {

		const target =
		  document.querySelector(containerSelector) ||
		  document.querySelector(".game-container") ||
		  document.querySelector("#game") ||
		  document.body;

		if (!target) return;

		let wrap = document.getElementById("neon-game-break-ad");

		if (!wrap) {
		  wrap = document.createElement("div");
		  wrap.id = "neon-game-break-ad";

		  wrap.style.position = "fixed";
		  wrap.style.top = "0";
		  wrap.style.left = "0";
		  wrap.style.width = "100%";
		  wrap.style.height = "100%";
		  wrap.style.background = "rgba(0,0,0,0.9)";
		  wrap.style.display = "flex";
		  wrap.style.alignItems = "center";
		  wrap.style.justifyContent = "center";
		  wrap.style.zIndex = "999999";

		  // ✅ CLOSE BUTTON
		  const close = document.createElement("button");
		  close.innerText = "×";
		  close.style.position = "absolute";
		  close.style.top = "20px";
		  close.style.right = "20px";
		  close.style.fontSize = "28px";
		  close.style.background = "transparent";
		  close.style.color = "white";
		  close.style.border = "none";
		  close.style.cursor = "pointer";

		  close.onclick = () => {
			wrap.style.display = "none";
		  };

		  // ✅ AD CONTAINER (SQUARE)
		  const ad = document.createElement("ins");
		  ad.className = "adsbygoogle";
		  ad.style.display = "inline-block";
		  ad.style.width = "300px";
		  ad.style.height = "250px";

		  ad.setAttribute("data-ad-client", "ca-pub-5482914432517813");
		  ad.setAttribute("data-ad-slot", "1570389117");

		  wrap.appendChild(close);
		  wrap.appendChild(ad);

		  document.body.appendChild(wrap);

		  setTimeout(() => {
			try {
			  (window.adsbygoogle = window.adsbygoogle || []).push({});
			} catch (e) {}
		  }, 300);

		} else {
		  wrap.style.display = "flex";
		}
	  },

	  hideGameBreakAd: function () {
		const wrap = document.getElementById("neon-game-break-ad");
		if (wrap) wrap.style.display = "none";
	  },

	  // Call at a natural pause (game over, level/hole done). Shows the break ad at most
	  // once every 2 minutes per tab, never on the first pause, and closes it again
	  // if Google has no ad to fill it (no empty black screen).
	  breakPoint: function () {
		const KEY = "neon_break_ad", COOLDOWN_MS = 120000, now = Date.now();
		let s = {};
		try { s = JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch (e) {}
		s.n = (s.n || 0) + 1;
		const due = s.n >= 2 && (!s.t || now - s.t > COOLDOWN_MS);
		if (due) s.t = now;
		try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
		if (!due) return false;

		const self = this;
		setTimeout(function () {            // let the player see their result first
		  self.showGameBreakAd();
		  setTimeout(function () {
			const ins = document.querySelector("#neon-game-break-ad ins.adsbygoogle");
			if (!ins || ins.getAttribute("data-ad-status") !== "filled") self.hideGameBreakAd();
		  }, 3500);
		}, 900);
		return true;
	  }
	};

	document.addEventListener("keydown", function (e) {
	  const wrap = document.getElementById("neon-game-break-ad");
	  if (!wrap || wrap.style.display === "none") return;
	  if (e.key === "Escape") wrap.style.display = "none";
	  // keep game keys (Space, arrows…) from acting on the game behind the ad
	  e.stopPropagation();
	  e.preventDefault();
	}, true);
  waitForConsentAndLoadAds();
})();
