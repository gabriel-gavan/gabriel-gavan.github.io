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

  function createAsideAd(slot) {
	  const aside = document.createElement("aside");
	  aside.style.width = "160px";
	  aside.style.minHeight = "600px";

	  const ins = document.createElement("ins");
	  ins.className = "adsbygoogle";
	  ins.style.display = "inline-block";
	  ins.style.width = "160px";
	  ins.style.height = "600px";

	  ins.setAttribute("data-ad-client", "ca-pub-5482914432517813");
	  ins.setAttribute("data-ad-slot", slot);

	  aside.appendChild(ins);
	  return aside;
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
      .fixed-side-ad {
	  position: fixed;
	  top: 140px;
	  width: 160px;
	  min-height: 600px;
	  z-index: 999999;
	  display: block;
	  
	}

	.fixed-side-ad.left {
	  left: 10px;
	}

	.fixed-side-ad.right {
	  right: calc((100vw - 1300px) / 2 - 180px);
	}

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

	.sticky-mobile-ad {
	  position: fixed;
	  left: 0;
	  right: 0;
	  bottom: 0;
	  z-index: 999998;
	  background: rgba(0,0,0,0.65);
	  padding: 8px 10px;
	  display: none;
	  align-items: center;
	  justify-content: center;
	  border-top: 1px solid rgba(255,255,255,0.12);
	  backdrop-filter: blur(6px);
	}

	.sticky-mobile-ad .adsbygoogle {
	  width: 320px;
	  height: 100px;
	  display: block;
	}

	@media (max-width: 900px) {
	  .sticky-mobile-ad { display: flex; }
	  body { padding-bottom: 120px; }
	}

	@media (max-width: 1400px) {
	  .fixed-side-ad {
		display: none !important;
	  }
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
  function isGamePage() {
  // NOT the main hub → game page
	  return !document.body.classList.contains("hub-page");
	}
	
  function addCloseButton(wrapper) {
	if (!isGamePage()) return;

	  const btn = document.createElement("button");
	  btn.innerText = "×";
	  btn.type = "button";

	  btn.style.position = "absolute";
	  btn.style.top = "5px";
	  btn.style.right = "5px";
	  btn.style.background = "rgba(0,0,0,0.75)";
	  btn.style.color = "#fff";
	  btn.style.border = "1px solid rgba(255,255,255,0.3)";
	  btn.style.borderRadius = "4px";
	  btn.style.cursor = "pointer";
	  btn.style.fontSize = "16px";
	  btn.style.padding = "2px 7px";
	  btn.style.zIndex = "1000000";

	  btn.onclick = (e) => {
		e.preventDefault();
		e.stopPropagation();
		wrapper.style.display = "none";
	  };

	  wrapper.appendChild(btn);
	}			
  // 5️⃣ TOP AD
  // =============================
  function addTopAd() {
	if (!document.body.classList.contains("hub-page")) return;
    const top = document.querySelector(".top-banner");
    if (!top || top.dataset.extraAd) return;

    if (!top.querySelector(".adsbygoogle")) {
      const ins = createHorizontalAd();
      top.appendChild(ins);
      setTimeout(() => pushAd(ins), 1200);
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

	  const ad = createHorizontalAd();
	  bottom.appendChild(ad);

	  document.body.appendChild(bottom);

	  setTimeout(() => pushAd(ad), 2000);
	}

  // =============================
  // 7️⃣ SIDE ADS
  // =============================
  function addSideAds() {
	  if (window.innerWidth < 1400) return;

	  setTimeout(() => {
		if (!document.getElementById("extra-left-ad")) {
		  const left = document.createElement("aside");
		  left.id = "extra-left-ad";
		  left.className = "fixed-side-ad left";
		  left.style.display = "block";

		  const ad = createAsideAd("3686182226");
		  left.appendChild(ad);
		  addCloseButton(left); 
		  document.body.appendChild(left);
		  setTimeout(() => pushAd(ad.querySelector("ins")), 2000);
		}

		if (!document.getElementById("extra-right-ad")) {
		  const right = document.createElement("aside");
		  right.id = "extra-right-ad";
		  right.className = "fixed-side-ad right";
		  right.style.display = "block";

		  const ad = createAsideAd("7624620010");
		  right.appendChild(ad);
		  addCloseButton(right);
		  document.body.appendChild(right);
		  setTimeout(() => pushAd(ad.querySelector("ins")), 2500);
		}
	  }, 2000);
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
      const next = anchor.nextElementSibling;
      if (next && next.classList && next.classList.contains("inline-ad-slot")) return;

      const wrap = document.createElement("div");
      wrap.className = "inline-ad-slot";

      // Reuse a slot already on-page to reduce ad unit configuration risk
      const ad = createHorizontalAd("7917827151", "90px");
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
	  const ad = createHorizontalAd("8834567127", "90px");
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
  // 10️⃣ STICKY BOTTOM MOBILE AD
  // =============================
  function addStickyMobileAd() {
    if (!isHubPage) return;
    if (window.innerWidth > 768) return;

    if (document.getElementById("sticky-mobile-ad")) return;

    const wrap = document.createElement("div");
    wrap.id = "sticky-mobile-ad";
    wrap.className = "sticky-mobile-ad";

    const ad = createHorizontalAd("7917827151", "100px");
    // Make it square-ish-ish for mobile; Adsense will adapt via responsive flags
    // but we keep hard sizes for Active View stability.
    ad.style.width = "320px";
    ad.style.minHeight = "100px";

    wrap.appendChild(ad);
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
		addStickyMobileAd();
	  } else {
		addGamePageAds();
	  }

	  addSideAds();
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
