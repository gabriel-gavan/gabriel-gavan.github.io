/* Prism Guard — audio.js : all sound synthesised in code (WebAudio, no files) */
(function () {
  'use strict';
  var SND = window.SND = {
    ctx: null,
    master: null,
    muted: false,
    ready: false,
    noiseBuf: null,
    ambient: null
  };

  function now() { return SND.ctx.currentTime; }

  SND.init = function () {
    if (SND.ctx) {
      if (SND.ctx.state === 'suspended') SND.ctx.resume();
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      SND.ctx = new AC();
    } catch (e) { return; }
    SND.master = SND.ctx.createGain();
    SND.master.gain.value = SND.muted ? 0 : 0.85;
    // gentle limiter-ish
    var comp = SND.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    SND.master.connect(comp);
    comp.connect(SND.ctx.destination);

    // noise buffer
    var len = Math.floor(SND.ctx.sampleRate * 1.2);
    var buf = SND.ctx.createBuffer(1, len, SND.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    SND.noiseBuf = buf;
    SND.ready = true;
    startAmbient();
  };

  SND.setMuted = function (m) {
    SND.muted = !!m;
    if (SND.master) {
      var t = now();
      SND.master.gain.cancelScheduledValues(t);
      SND.master.gain.setTargetAtTime(SND.muted ? 0 : 0.85, t, 0.05);
    }
  };

  function tone(freq, dur, type, gain, slideTo, delay, filterHz) {
    if (!SND.ready || SND.muted) return;
    var t = now() + (delay || 0);
    var o = SND.ctx.createOscillator();
    var g = SND.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var node = o;
    if (filterHz) {
      var f = SND.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filterHz;
      o.connect(f); node = f;
    }
    node.connect(g);
    g.connect(SND.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise(dur, gain, type, freq, q, delay, sweepTo) {
    if (!SND.ready || SND.muted) return;
    var t = now() + (delay || 0);
    var src = SND.ctx.createBufferSource();
    src.buffer = SND.noiseBuf;
    src.loop = true;
    var f = SND.ctx.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq || 1200, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, sweepTo), t + dur);
    f.Q.value = q || 1;
    var g = SND.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(SND.master);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.03);
  }

  function startAmbient() {
    if (!SND.ready || SND.ambient) return;
    var t = now();
    var g = SND.ctx.createGain();
    g.gain.value = 0.0;
    g.gain.setTargetAtTime(0.030, t, 2.5);
    var f = SND.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    f.Q.value = 0.7;
    var a = SND.ctx.createOscillator();
    a.type = 'sawtooth'; a.frequency.value = 55;
    var b = SND.ctx.createOscillator();
    b.type = 'sine'; b.frequency.value = 82.4;
    var c = SND.ctx.createOscillator();
    c.type = 'sine'; c.frequency.value = 110;
    var cg = SND.ctx.createGain(); cg.gain.value = 0.35;
    a.connect(f); b.connect(f); c.connect(cg); cg.connect(f);
    f.connect(g); g.connect(SND.master);
    a.start(t); b.start(t); c.start(t);
    // slow filter drift
    var lfo = SND.ctx.createOscillator();
    lfo.type = 'sine'; lfo.frequency.value = 0.06;
    var lg = SND.ctx.createGain(); lg.gain.value = 160;
    lfo.connect(lg); lg.connect(f.frequency);
    lfo.start(t);
    SND.ambient = { gain: g };
  }

  SND.setAmbientLevel = function (v) {
    if (SND.ambient) SND.ambient.gain.gain.setTargetAtTime(v, now(), 0.4);
  };

  /* ---------- effects ---------- */
  var step = 0;
  SND.block = function (combo) {
    var base = 520 * Math.pow(1.0595, Math.min(18, combo || 0));
    tone(base, 0.16, 'triangle', 0.16, base * 1.5, 0);
    tone(base * 2.01, 0.10, 'sine', 0.07, base * 2.6, 0.01);
    noise(0.09, 0.06, 'highpass', 2600, 0.7);
  };
  SND.perfect = function () {
    tone(1046, 0.28, 'sine', 0.15, 1568);
    tone(1568, 0.34, 'sine', 0.09, 2093, 0.03);
    tone(2093, 0.30, 'triangle', 0.05, 2637, 0.06);
    noise(0.16, 0.05, 'highpass', 4200, 0.6);
  };
  SND.shatter = function () {
    noise(0.22, 0.13, 'bandpass', 1800, 0.9, 0, 420);
    tone(180, 0.18, 'square', 0.05, 70, 0, 900);
  };
  SND.kill = function () {
    noise(0.30, 0.14, 'lowpass', 2400, 1.1, 0, 300);
    tone(320, 0.22, 'sawtooth', 0.07, 90, 0, 1400);
  };
  SND.hit = function () {
    noise(0.45, 0.20, 'lowpass', 900, 0.8, 0, 90);
    tone(120, 0.5, 'sine', 0.24, 42);
    tone(90, 0.6, 'square', 0.09, 30, 0, 500);
  };
  SND.waveStart = function (n) {
    tone(220, 0.5, 'sawtooth', 0.06, 660, 0, 2200);
    tone(330, 0.5, 'sine', 0.05, 880, 0.04);
    noise(0.5, 0.05, 'bandpass', 600, 1.2, 0, 3000);
  };
  SND.boss = function () {
    tone(55, 1.4, 'sawtooth', 0.16, 48, 0, 700);
    tone(82.5, 1.2, 'square', 0.07, 70, 0.05, 600);
    noise(1.2, 0.09, 'lowpass', 500, 0.9, 0, 160);
  };
  SND.overdrive = function () {
    tone(300, 0.7, 'sawtooth', 0.10, 1800, 0, 3000);
    tone(600, 0.7, 'sine', 0.08, 2400, 0.03);
    noise(0.8, 0.10, 'bandpass', 400, 1.0, 0, 5000);
  };
  SND.ui = function () { tone(760, 0.07, 'triangle', 0.09, 980); };
  SND.over = function () {
    var seq = [523, 415, 349, 262];
    for (var i = 0; i < seq.length; i++) tone(seq[i], 0.6, 'triangle', 0.09, seq[i] * 0.99, i * 0.16, 1800);
    noise(1.1, 0.07, 'lowpass', 1200, 0.7, 0, 120);
  };
  SND.charge = function () {
    step = (step + 1) % 2;
    tone(step ? 1320 : 1760, 0.14, 'sine', 0.05, step ? 1980 : 2640);
  };
})();
