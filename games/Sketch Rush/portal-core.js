/* Sketch Rush portal shim: audio mute hook, key hygiene, iOS audio resume.
   No network access, no analytics, no outbound links. */
(function () {
  "use strict";
  var muted = false;
  var contexts = [];

  // --- Track every AudioContext so the portal can mute/suspend the game audio.
  function wrapCtx(name) {
    var Native = window[name];
    if (!Native || Native.__pvfWrapped) return;
    function Wrapped() {
      var args = Array.prototype.slice.call(arguments);
      var ctx = new (Function.prototype.bind.apply(Native, [null].concat(args)))();
      contexts.push(ctx);
      if (muted) { try { ctx.suspend(); } catch (e) {} }
      return ctx;
    }
    Wrapped.prototype = Native.prototype;
    Wrapped.__pvfWrapped = true;
    try { Object.setPrototypeOf(Wrapped, Native); } catch (e) {}
    window[name] = Wrapped;
  }
  wrapCtx("AudioContext");
  wrapCtx("webkitAudioContext");

  // While muted by the portal, refuse resume() so the in-game sound toggle cannot undo it.
  ["AudioContext", "webkitAudioContext"].forEach(function (n) {
    var P = window[n] && window[n].prototype;
    if (!P || P.__pvfResumeWrapped) return;
    var nativeResume = P.resume;
    if (typeof nativeResume !== "function") return;
    P.resume = function () {
      if (muted) return Promise.resolve();
      return nativeResume.apply(this, arguments);
    };
    P.__pvfResumeWrapped = true;
  });

  function setMuted(value) {
    muted = !!value;
    contexts.forEach(function (ctx) {
      try {
        if (muted) { if (ctx.state === "running") ctx.suspend(); }
        else if (ctx.state === "suspended" || ctx.state === "interrupted") ctx.resume();
      } catch (e) {}
    });
  }

  // iOS can leave the AudioContext suspended/interrupted after backgrounding; resume on next gesture.
  function resumeOnGesture() {
    if (muted) return;
    contexts.forEach(function (ctx) {
      try { if (ctx.state === "suspended" || ctx.state === "interrupted") ctx.resume(); } catch (e) {}
    });
  }
  document.addEventListener("touchend", resumeOnGesture, { passive: true });

  // Stop Space / arrow keys scrolling the host page (not inside form controls).
  window.addEventListener("keydown", function (ev) {
    if (ev.key !== " " && ev.key !== "ArrowUp" && ev.key !== "ArrowDown" && ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    var t = ev.target, tag = t && t.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A" || (t && t.isContentEditable)) return;
    ev.preventDefault();
  });

  // Phase helper shared by the SDK bridges.
  function phase() {
    var c = document.querySelector(".play-cabinet[data-phase]");
    return c ? c.getAttribute("data-phase") : null;
  }
  function onPhase(cb) {
    var last = undefined;
    function check() {
      var p = phase();
      if (p !== last) { last = p; try { cb(p); } catch (e) {} }
    }
    function start() {
      new MutationObserver(check).observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeFilter: ["data-phase"]
      });
      check();
    }
    if (document.documentElement) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  window.__pvfPortal = { setMuted: setMuted, audioStates: function () { return contexts.map(function (c) { return c.state; }); }, isMuted: function () { return muted; }, phase: phase, onPhase: onPhase };
})();
