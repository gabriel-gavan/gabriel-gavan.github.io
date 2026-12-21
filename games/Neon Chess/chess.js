// Neon Chess: the rules (legal moves, check, mate, draws, SAN, FEN) and the computer player (alpha-beta search).
// Written for this game. Runs in the page, in a Web Worker (engine-worker.js) and in Node (scripts/chess_*.js).
// Squares: 0 = a1 ... 7 = h1, 8 = a2 ... 63 = h8. Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; black is negative.
(function (root) {
  'use strict';
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const WHITE = 1, BLACK = -1;
  const FILES = 'abcdefgh';
  const LETTER = ['', 'P', 'N', 'B', 'R', 'Q', 'K'];
  const fileOf = (s) => s & 7, rankOf = (s) => s >> 3;
  const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);
  const sqIndex = (n) => FILES.indexOf(n[0]) + (parseInt(n[1], 10) - 1) * 8;
  // moves are integers: from | to << 6 | promo << 12 | flags << 15
  const F_CAP = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;
  const mFrom = (m) => m & 63, mTo = (m) => (m >> 6) & 63, mPromo = (m) => (m >> 12) & 7, mFlags = (m) => m >> 15;
  const mk = (f, t, pr, fl) => f | (t << 6) | (pr << 12) | (fl << 15);

  const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // precomputed targets and rays
  const knightT = [], kingT = [], rays = [];
  for (let s = 0; s < 64; s++) {
    const f = fileOf(s), r = rankOf(s);
    knightT[s] = KN.map(([df, dr]) => [f + df, r + dr]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => a + b * 8);
    kingT[s] = KG.map(([df, dr]) => [f + df, r + dr]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => a + b * 8);
    rays[s] = [...DIAG, ...ORTH].map(([df, dr]) => { const out = []; let a = f + df, b = r + dr; while (a >= 0 && a < 8 && b >= 0 && b < 8) { out.push(a + b * 8); a += df; b += dr; } return out; });
  }
  // rays 0-3 are diagonal, 4-7 straight

  // Zobrist keys (two 32-bit halves), from a fixed seed so hashes match between page and worker
  let seed = 0x9e3779b9;
  const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
  const ZA = new Int32Array(13 * 64), ZB = new Int32Array(13 * 64);
  for (let i = 0; i < 13 * 64; i++) { ZA[i] = rnd(); ZB[i] = rnd(); }
  const ZCA = new Int32Array(16), ZCB = new Int32Array(16), ZEA = new Int32Array(8), ZEB = new Int32Array(8);
  for (let i = 0; i < 16; i++) { ZCA[i] = rnd(); ZCB[i] = rnd(); }
  for (let i = 0; i < 8; i++) { ZEA[i] = rnd(); ZEB[i] = rnd(); }
  const ZSA = rnd(), ZSB = rnd();
  const zi = (pc, s) => (pc + 6) * 64 + s;

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  class Position {
    constructor(fen) { this.load(fen || START); }
    load(fen) {
      const parts = fen.trim().split(/\s+/);
      this.b = new Int8Array(64);
      let r = 7, f = 0;
      for (const ch of parts[0]) {
        if (ch === '/') { r--; f = 0; continue; }
        if (/\d/.test(ch)) { f += +ch; continue; }
        const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1;
        this.b[r * 8 + f] = ch === ch.toUpperCase() ? t : -t;
        f++;
      }
      this.side = parts[1] === 'b' ? BLACK : WHITE;
      this.castle = 0;
      const c = parts[2] || '-';
      if (c.includes('K')) this.castle |= 1; if (c.includes('Q')) this.castle |= 2;
      if (c.includes('k')) this.castle |= 4; if (c.includes('q')) this.castle |= 8;
      this.ep = parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1;
      this.half = +(parts[4] || 0);
      this.full = +(parts[5] || 1);
      this.kings = [this.b.indexOf(K), this.b.indexOf(-K)];
      this.stack = [];
      this.hist = [];
      this.rehash();
      return this;
    }
    rehash() {
      let a = 0, b = 0;
      for (let s = 0; s < 64; s++) if (this.b[s]) { a ^= ZA[zi(this.b[s], s)]; b ^= ZB[zi(this.b[s], s)]; }
      a ^= ZCA[this.castle]; b ^= ZCB[this.castle];
      if (this.ep >= 0) { a ^= ZEA[this.ep & 7]; b ^= ZEB[this.ep & 7]; }
      if (this.side === BLACK) { a ^= ZSA; b ^= ZSB; }
      this.ha = a; this.hb = b;
    }
    clone() {
      const p = Object.create(Position.prototype);
      p.b = new Int8Array(this.b); p.side = this.side; p.castle = this.castle; p.ep = this.ep; p.half = this.half; p.full = this.full;
      p.kings = this.kings.slice(); p.stack = []; p.hist = this.hist.slice(); p.ha = this.ha; p.hb = this.hb;
      return p;
    }
    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let e = 0;
        for (let f = 0; f < 8; f++) {
          const pc = this.b[r * 8 + f];
          if (!pc) { e++; continue; }
          if (e) { s += e; e = 0; }
          const l = 'pnbrqk'[Math.abs(pc) - 1];
          s += pc > 0 ? l.toUpperCase() : l;
        }
        if (e) s += e;
        if (r) s += '/';
      }
      let c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
      return `${s} ${this.side === WHITE ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
    }
    // is square s attacked by side `by`?
    attacked(s, by) {
      const b = this.b;
      const pr = by === WHITE ? -1 : 1; // a white pawn attacks from one rank below
      const f = fileOf(s), r = rankOf(s) + pr;
      if (r >= 0 && r < 8) {
        if (f > 0 && b[r * 8 + f - 1] === P * by) return true;
        if (f < 7 && b[r * 8 + f + 1] === P * by) return true;
      }
      for (const t of knightT[s]) if (b[t] === N * by) return true;
      for (const t of kingT[s]) if (b[t] === K * by) return true;
      const ray = rays[s];
      for (let d = 0; d < 8; d++) {
        const line = ray[d];
        for (let i = 0; i < line.length; i++) {
          const pc = b[line[i]];
          if (!pc) continue;
          if (pc * by > 0) {
            const t = pc * by;
            if (t === Q || (d < 4 ? t === B : t === R)) return true;
          }
          break;
        }
      }
      return false;
    }
    inCheck(side = this.side) { return this.attacked(this.kings[side === WHITE ? 0 : 1], -side); }
    // pseudo-legal moves (captures only when caps is true)
    pseudo(caps) {
      const b = this.b, us = this.side, out = [];
      for (let s = 0; s < 64; s++) {
        const pc = b[s] * us;
        if (pc <= 0) continue;
        if (pc === P) {
          const dir = us === WHITE ? 8 : -8, r = rankOf(s), last = us === WHITE ? 6 : 1, startR = us === WHITE ? 1 : 6;
          const t = s + dir;
          if (!caps || r === last) {
            if (!b[t]) {
              if (r === last) { for (const pr of [Q, N, R, B]) out.push(mk(s, t, pr, 0)); }
              else if (!caps) {
                out.push(mk(s, t, 0, 0));
                if (r === startR && !b[t + dir]) out.push(mk(s, t + dir, 0, F_DOUBLE));
              }
            }
          }
          for (const df of [-1, 1]) {
            const f = fileOf(s) + df;
            if (f < 0 || f > 7) continue;
            const c = t + df;
            if (b[c] * us < 0) {
              if (r === last) { for (const pr of [Q, N, R, B]) out.push(mk(s, c, pr, F_CAP)); }
              else out.push(mk(s, c, 0, F_CAP));
            } else if (c === this.ep) out.push(mk(s, c, 0, F_CAP | F_EP));
          }
        } else if (pc === N || pc === K) {
          for (const t of (pc === N ? knightT : kingT)[s]) {
            const q = b[t] * us;
            if (q > 0) continue;
            if (q < 0) out.push(mk(s, t, 0, F_CAP)); else if (!caps) out.push(mk(s, t, 0, 0));
          }
          if (pc === K && !caps) {
            const home = us === WHITE ? 4 : 60;
            if (s === home && !this.attacked(s, -us)) {
              const ks = us === WHITE ? 1 : 4, qs = us === WHITE ? 2 : 8;
              if (this.castle & ks && !b[s + 1] && !b[s + 2] && b[s + 3] === R * us && !this.attacked(s + 1, -us) && !this.attacked(s + 2, -us)) out.push(mk(s, s + 2, 0, F_CASTLE));
              if (this.castle & qs && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === R * us && !this.attacked(s - 1, -us) && !this.attacked(s - 2, -us)) out.push(mk(s, s - 2, 0, F_CASTLE));
            }
          }
        } else {
          const d0 = pc === B ? 0 : pc === R ? 4 : 0, d1 = pc === B ? 4 : 8;
          const ray = rays[s];
          for (let d = d0; d < d1; d++) {
            const line = ray[d];
            for (let i = 0; i < line.length; i++) {
              const t = line[i], q = b[t] * us;
              if (q > 0) break;
              if (q < 0) { out.push(mk(s, t, 0, F_CAP)); break; }
              if (!caps) out.push(mk(s, t, 0, 0));
            }
          }
        }
      }
      return out;
    }
    make(m) {
      const b = this.b, from = mFrom(m), to = mTo(m), fl = mFlags(m), pr = mPromo(m), us = this.side;
      const pc = b[from];
      let cap = b[to], capSq = to;
      if (fl & F_EP) { capSq = to - (us === WHITE ? 8 : -8); cap = b[capSq]; }
      this.stack.push({ m, cap, castle: this.castle, ep: this.ep, half: this.half, ha: this.ha, hb: this.hb });
      this.hist.push(this.ha);
      let a = this.ha, h = this.hb;
      a ^= ZCA[this.castle]; h ^= ZCB[this.castle];
      if (this.ep >= 0) { a ^= ZEA[this.ep & 7]; h ^= ZEB[this.ep & 7]; }
      if (cap) { a ^= ZA[zi(cap, capSq)]; h ^= ZB[zi(cap, capSq)]; b[capSq] = 0; }
      a ^= ZA[zi(pc, from)]; h ^= ZB[zi(pc, from)];
      const np = pr ? pr * us : pc;
      b[from] = 0; b[to] = np;
      a ^= ZA[zi(np, to)]; h ^= ZB[zi(np, to)];
      if (fl & F_CASTLE) {
        const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1, rk = R * us;
        b[rf] = 0; b[rt] = rk;
        a ^= ZA[zi(rk, rf)] ^ ZA[zi(rk, rt)]; h ^= ZB[zi(rk, rf)] ^ ZB[zi(rk, rt)];
      }
      if (Math.abs(pc) === K) this.kings[us === WHITE ? 0 : 1] = to;
      // castling rights
      const lose = (sq) => sq === 4 ? 3 : sq === 60 ? 12 : sq === 7 ? 1 : sq === 0 ? 2 : sq === 63 ? 4 : sq === 56 ? 8 : 0;
      this.castle &= ~(lose(from) | lose(to));
      this.ep = fl & F_DOUBLE ? (from + to) >> 1 : -1;
      this.half = cap || Math.abs(pc) === P ? 0 : this.half + 1;
      if (us === BLACK) this.full++;
      this.side = -us;
      a ^= ZCA[this.castle]; h ^= ZCB[this.castle];
      if (this.ep >= 0) { a ^= ZEA[this.ep & 7]; h ^= ZEB[this.ep & 7]; }
      a ^= ZSA; h ^= ZSB;
      this.ha = a; this.hb = h;
    }
    unmake() {
      const u = this.stack.pop();
      this.hist.pop();
      const m = u.m, b = this.b, from = mFrom(m), to = mTo(m), fl = mFlags(m), pr = mPromo(m);
      this.side = -this.side;
      const us = this.side;
      if (us === BLACK) this.full--;
      const pc = pr ? P * us : b[to];
      b[from] = pc; b[to] = 0;
      if (fl & F_EP) b[to - (us === WHITE ? 8 : -8)] = u.cap; else b[to] = u.cap;
      if (fl & F_CASTLE) {
        const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
        b[rf] = R * us; b[rt] = 0;
      }
      if (Math.abs(pc) === K) this.kings[us === WHITE ? 0 : 1] = from;
      this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.ha = u.ha; this.hb = u.hb;
    }
    // a null move for the search (side to move passes)
    makeNull() {
      this.stack.push({ m: 0, cap: 0, castle: this.castle, ep: this.ep, half: this.half, ha: this.ha, hb: this.hb, nul: true });
      this.hist.push(this.ha);
      if (this.ep >= 0) { this.ha ^= ZEA[this.ep & 7]; this.hb ^= ZEB[this.ep & 7]; }
      this.ep = -1; this.side = -this.side; this.ha ^= ZSA; this.hb ^= ZSB; this.half++;
    }
    unmakeNull() {
      const u = this.stack.pop(); this.hist.pop();
      this.side = -this.side; this.ep = u.ep; this.half = u.half; this.ha = u.ha; this.hb = u.hb;
    }
    legal() {
      const out = [], us = this.side;
      for (const m of this.pseudo(false)) {
        this.make(m);
        if (!this.attacked(this.kings[us === WHITE ? 0 : 1], -us)) out.push(m);
        this.unmake();
      }
      return out;
    }
    isLegalAfter(m) { const us = this.side; this.make(m); const ok = !this.attacked(this.kings[us === WHITE ? 0 : 1], -us); this.unmake(); return ok; }
    repetitions() {
      let n = 0;
      for (let i = this.hist.length - 2, k = 0; i >= 0 && k < this.half; i -= 2, k += 2) if (this.hist[i] === this.ha) n++;
      return n;
    }
    insufficient() {
      let minors = 0, bishops = [];
      for (let s = 0; s < 64; s++) {
        const t = Math.abs(this.b[s]);
        if (!t || t === K) continue;
        if (t === P || t === R || t === Q) return false;
        minors++;
        if (t === B) bishops.push((fileOf(s) + rankOf(s)) & 1);
      }
      if (minors <= 1) return true;
      return minors === bishops.length && bishops.every((c) => c === bishops[0]);
    }
    // the game's state: null while it goes on, otherwise { result: '1-0' | '0-1' | '1/2-1/2', reason }
    status() {
      const moves = this.legal();
      if (!moves.length) return this.inCheck() ? { result: this.side === WHITE ? '0-1' : '1-0', reason: 'mate' } : { result: '1/2-1/2', reason: 'stalemate' };
      if (this.half >= 100) return { result: '1/2-1/2', reason: 'fifty' };
      if (this.repetitions() >= 2) return { result: '1/2-1/2', reason: 'repetition' };
      if (this.insufficient()) return { result: '1/2-1/2', reason: 'material' };
      return null;
    }
    san(m, legal) {
      legal = legal || this.legal();
      const from = mFrom(m), to = mTo(m), fl = mFlags(m), t = Math.abs(this.b[from]);
      let s;
      if (fl & F_CASTLE) s = to > from ? 'O-O' : 'O-O-O';
      else {
        s = '';
        if (t !== P) {
          s = LETTER[t];
          const others = legal.filter((o) => o !== m && mTo(o) === to && Math.abs(this.b[mFrom(o)]) === t);
          if (others.length) {
            const sameF = others.some((o) => fileOf(mFrom(o)) === fileOf(from)), sameR = others.some((o) => rankOf(mFrom(o)) === rankOf(from));
            if (!sameF) s += FILES[fileOf(from)]; else if (!sameR) s += rankOf(from) + 1; else s += sqName(from);
          }
        }
        if (fl & F_CAP) s += (t === P ? FILES[fileOf(from)] : '') + 'x';
        s += sqName(to);
        if (mPromo(m)) s += '=' + LETTER[mPromo(m)];
      }
      this.make(m);
      if (this.inCheck()) s += this.legal().length ? '+' : '#';
      this.unmake();
      return s;
    }
    uci(m) { return sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? 'nbrq'[mPromo(m) - 2] : ''); }
    parseUci(u) {
      const from = sqIndex(u.slice(0, 2)), to = sqIndex(u.slice(2, 4)), pr = u[4] ? 'nbrq'.indexOf(u[4]) + 2 : 0;
      return this.legal().find((m) => mFrom(m) === from && mTo(m) === to && mPromo(m) === pr) || 0;
    }
    parseSan(s) {
      const legal = this.legal(), clean = s.replace(/[+#!?]/g, '');
      return legal.find((m) => this.san(m, legal).replace(/[+#]/g, '') === clean) || 0;
    }
  }

  // ---------- evaluation: material and piece-square tables (middle game and end game, blended by material) ----------
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  // tables from White's side, a8 first (as printed); index with sq ^ 56 for white
  const PST = {
    1: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    2: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    3: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    4: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    5: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    6: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    7: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
  };
  const PAWN_EG = [0, 0, 0, 0, 0, 0, 0, 0, 80, 80, 80, 80, 80, 80, 80, 80, 50, 50, 50, 50, 50, 50, 50, 50, 30, 30, 30, 30, 30, 30, 30, 30, 15, 15, 15, 15, 15, 15, 15, 15, 5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  function evaluate(pos) {
    const b = pos.b;
    let mg = 0, eg = 0, phase = 0, wb = 0, bb = 0;
    const pawnFiles = [new Int8Array(8), new Int8Array(8)];
    for (let s = 0; s < 64; s++) {
      const pc = b[s];
      if (!pc) continue;
      const t = pc > 0 ? pc : -pc, w = pc > 0, idx = w ? s ^ 56 : s, sg = w ? 1 : -1;
      phase += PHASE[t];
      if (t === K) { mg += sg * PST[6][idx]; eg += sg * PST[7][idx]; continue; }
      const v = VAL[t] + PST[t][idx];
      mg += sg * v;
      eg += sg * (VAL[t] + (t === P ? PAWN_EG[idx] : PST[t][idx] * 0.5));
      if (t === B) { if (w) wb++; else bb++; }
      if (t === P) pawnFiles[w ? 0 : 1][s & 7]++;
    }
    // bishop pair, doubled and isolated pawns
    let st = (wb >= 2 ? 30 : 0) - (bb >= 2 ? 30 : 0);
    for (let c = 0; c < 2; c++) {
      const pf = pawnFiles[c], sg = c ? -1 : 1;
      for (let f = 0; f < 8; f++) {
        if (!pf[f]) continue;
        if (pf[f] > 1) st -= sg * 12 * (pf[f] - 1);
        if (!(f > 0 && pf[f - 1]) && !(f < 7 && pf[f + 1])) st -= sg * 10 * pf[f];
      }
    }
    phase = Math.min(24, phase);
    const score = ((mg * phase + eg * (24 - phase)) / 24) + st;
    return (score | 0) * pos.side;
  }

  // ---------- search ----------
  const MATE = 30000, INF = 32000;
  const TT_SIZE = 1 << 18;
  class Engine {
    constructor() {
      this.ttKey = new Int32Array(TT_SIZE); this.ttMove = new Int32Array(TT_SIZE); this.ttScore = new Int16Array(TT_SIZE);
      this.ttDepth = new Int8Array(TT_SIZE); this.ttFlag = new Int8Array(TT_SIZE);
      this.killers = []; this.history = new Int32Array(64 * 64);
    }
    clear() { this.ttKey.fill(0); this.ttDepth.fill(0); this.history.fill(0); }
    order(pos, moves, ttm, ply) {
      const b = pos.b, k = this.killers[ply] || [];
      const sc = moves.map((m) => {
        if (m === ttm) return 1e7;
        const fl = mFlags(m);
        if (fl & F_CAP) return 1e6 + VAL[Math.abs(b[mTo(m)]) || 1] * 10 - VAL[Math.abs(b[mFrom(m)])] / 10;
        if (mPromo(m)) return 9e5;
        if (m === k[0]) return 8e5; if (m === k[1]) return 7e5;
        return this.history[mFrom(m) * 64 + mTo(m)];
      });
      const idx = moves.map((_, i) => i).sort((a, c) => sc[c] - sc[a]);
      return idx.map((i) => moves[i]);
    }
    quiesce(pos, alpha, beta, ply) {
      this.nodes++;
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (ply > 40) return stand;
      const us = pos.side;
      for (const m of this.order(pos, pos.pseudo(true), 0, ply)) {
        // skip captures that can't raise alpha even when they win the piece outright
        if (!mPromo(m) && stand + VAL[Math.abs(pos.b[mTo(m)]) || 1] + 200 < alpha) continue;
        pos.make(m);
        if (pos.attacked(pos.kings[us === WHITE ? 0 : 1], -us)) { pos.unmake(); continue; }
        const s = -this.quiesce(pos, -beta, -alpha, ply + 1);
        pos.unmake();
        if (s >= beta) return s;
        if (s > alpha) alpha = s;
      }
      return alpha;
    }
    search(pos, depth, alpha, beta, ply, allowNull) {
      if (this.stop) return 0;
      if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) { this.stop = true; return 0; }
      if (ply && (pos.half >= 100 || pos.repetitions() >= 1)) return 0;
      const check = pos.inCheck();
      if (check) depth++;
      if (depth <= 0) return this.quiesce(pos, alpha, beta, ply);
      const i = pos.ha & (TT_SIZE - 1);
      let ttm = 0;
      if (this.ttKey[i] === pos.hb) {
        ttm = this.ttMove[i];
        if (ply && this.ttDepth[i] >= depth) {
          let s = this.ttScore[i];
          if (s > MATE - 500) s -= ply; else if (s < -MATE + 500) s += ply;
          const f = this.ttFlag[i];
          if (f === 0 || (f === 1 && s >= beta) || (f === 2 && s <= alpha)) return s;
        }
      }
      // null move: if passing still beats beta, this line is too good for the opponent to allow
      if (allowNull && !check && depth >= 3 && ply && this.hasPieces(pos)) {
        pos.makeNull();
        const s = -this.search(pos, depth - 3, -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (this.stop) return 0;
        if (s >= beta) return beta;
      }
      const us = pos.side, a0 = alpha;
      let best = -INF, bestM = 0, legalN = 0;
      const moves = this.order(pos, pos.pseudo(false), ttm, ply);
      for (const m of moves) {
        pos.make(m);
        if (pos.attacked(pos.kings[us === WHITE ? 0 : 1], -us)) { pos.unmake(); continue; }
        legalN++;
        let s;
        const quiet = !(mFlags(m) & F_CAP) && !mPromo(m);
        if (legalN === 1) s = -this.search(pos, depth - 1, -beta, -alpha, ply + 1, true);
        else {
          // late quiet moves are searched one ply shallower first
          const red = quiet && !check && legalN > 4 && depth >= 3 ? 1 : 0;
          s = -this.search(pos, depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
          if (s > alpha && s < beta) s = -this.search(pos, depth - 1, -beta, -alpha, ply + 1, true);
        }
        pos.unmake();
        if (this.stop) return 0;
        if (s > best) { best = s; bestM = m; }
        if (s > alpha) alpha = s;
        if (alpha >= beta) {
          if (quiet) {
            const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
            if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
            this.history[mFrom(m) * 64 + mTo(m)] += depth * depth;
          }
          break;
        }
      }
      if (!legalN) return check ? -MATE + ply : 0;
      let ss = best;
      if (ss > MATE - 500) ss += ply; else if (ss < -MATE + 500) ss -= ply;
      this.ttKey[i] = pos.hb; this.ttMove[i] = bestM; this.ttScore[i] = ss; this.ttDepth[i] = depth;
      this.ttFlag[i] = best >= beta ? 1 : best <= a0 ? 2 : 0;
      return best;
    }
    hasPieces(pos) {
      for (let s = 0; s < 64; s++) { const t = pos.b[s] * pos.side; if (t > 1 && t < 6) return true; }
      return false;
    }
    // every root move with a score (for the weaker levels, which pick among the good moves at random)
    rootScores(pos, depth, deadline) {
      this.deadline = deadline; this.stop = false; this.nodes = 0;
      const out = [];
      for (const m of pos.legal()) {
        pos.make(m);
        const s = -this.search(pos, depth - 1, -INF, INF, 1, true);
        pos.unmake();
        if (this.stop) break;
        out.push({ m, s });
      }
      return out;
    }
    // iterative deepening to maxDepth or until the time runs out
    think(pos, maxDepth, ms) {
      this.deadline = Date.now() + ms; this.stop = false; this.nodes = 0;
      let bestM = 0, bestS = 0, depthDone = 0;
      const legal = pos.legal();
      if (legal.length === 1) return { move: legal[0], score: 0, depth: 0 };
      for (let d = 1; d <= maxDepth; d++) {
        let alpha = -INF, beta = INF, m = 0, sBest = -INF;
        const ttm = bestM;
        for (const mv of this.order(pos, legal, ttm, 0)) {
          pos.make(mv);
          let s = m ? -this.search(pos, d - 1, -alpha - 1, -alpha, 1, true) : -this.search(pos, d - 1, -beta, -alpha, 1, true);
          if (m && s > alpha && !this.stop) s = -this.search(pos, d - 1, -beta, -alpha, 1, true);
          pos.unmake();
          if (this.stop) break;
          if (s > sBest) { sBest = s; m = mv; }
          if (s > alpha) alpha = s;
        }
        if (this.stop && !m) break;
        if (m) { bestM = m; bestS = sBest; depthDone = d; }
        if (this.stop || Math.abs(bestS) > MATE - 500) break;
      }
      return { move: bestM || legal[0], score: bestS, depth: depthDone };
    }
  }

  // ---------- the six strengths ----------
  // depth/time, how far from the best score a move may be and still be picked, and how often a plain random move slips in
  const LEVELS = [
    null,
    { depth: 1, ms: 300, spread: 260, blunder: 0.3 }, // 1 Beginner
    { depth: 2, ms: 400, spread: 140, blunder: 0.12 }, // 2 Casual
    { depth: 2, ms: 500, spread: 60, blunder: 0.04 }, // 3 Club
    { depth: 3, ms: 700, spread: 25, blunder: 0 }, // 4 Strong
    { depth: 6, ms: 900, spread: 0, blunder: 0 }, // 5 Expert
    { depth: 12, ms: 2200, spread: 0, blunder: 0 }, // 6 Master
  ];
  const engine = new Engine();
  function bestMove(fen, level, rng) {
    rng = rng || Math.random;
    const pos = new Position(fen);
    // a level like 2.5 plays halfway between 2 and 3
    const lv = Math.max(1, Math.min(6, +level || 1)), lo = LEVELS[Math.floor(lv)], hi = LEVELS[Math.ceil(lv)], k = lv - Math.floor(lv);
    const L = k === 0 ? lo : hi.spread === 0 && hi.blunder === 0 && k < 1 && lo.spread > 0
      ? { depth: lo.depth, ms: lo.ms, spread: lo.spread * (1 - k), blunder: lo.blunder * (1 - k) }
      : { depth: Math.round(lo.depth + (hi.depth - lo.depth) * k), ms: lo.ms + (hi.ms - lo.ms) * k, spread: lo.spread + (hi.spread - lo.spread) * k, blunder: lo.blunder + (hi.blunder - lo.blunder) * k };
    const legal = pos.legal();
    if (!legal.length) return null;
    let move;
    if (L.spread > 0 || L.blunder > 0) {
      if (rng() < L.blunder) move = legal[Math.floor(rng() * legal.length)];
      else {
        const sc = engine.rootScores(pos, L.depth, Date.now() + L.ms);
        if (!sc.length) move = legal[0];
        else {
          const top = Math.max(...sc.map((x) => x.s));
          // a mate is never missed, and losing the queen for nothing only at the lowest level
          const ok = sc.filter((x) => x.s >= top - L.spread && (top < MATE - 500 || x.s > MATE - 500));
          move = ok[Math.floor(rng() * ok.length)].m;
        }
      }
    } else move = engine.think(pos, L.depth, L.ms).move;
    return pos.uci(move);
  }
  // a hint for the player: the strongest move found in a short think
  function hintMove(fen, ms) { const pos = new Position(fen); const r = engine.think(pos, 10, ms || 900); return r.move ? pos.uci(r.move) : null; }

  // ---------- mate puzzles: can the side to move force mate in n of its own moves? ----------
  function mateIn(pos, n) {
    const us = pos.side;
    const moves = pos.pseudo(false);
    // at the last move only checks can mate
    for (const m of moves) {
      pos.make(m);
      if (pos.attacked(pos.kings[us === WHITE ? 0 : 1], -us)) { pos.unmake(); continue; }
      const check = pos.inCheck();
      if (n === 1 && !check) { pos.unmake(); continue; }
      const replies = pos.legal();
      let ok;
      if (!replies.length) ok = check;
      else if (n === 1) ok = false;
      else {
        ok = true;
        for (const r of replies) { pos.make(r); const w = mateIn(pos, n - 1); pos.unmake(); if (!w) { ok = false; break; } }
      }
      pos.unmake();
      if (ok) return m;
    }
    return 0;
  }
  // every first move that mates in n (to check that a puzzle has one answer)
  function matingMoves(pos, n) {
    const out = [], us = pos.side;
    for (const m of pos.legal()) {
      pos.make(m);
      const replies = pos.legal();
      let ok;
      if (!replies.length) ok = pos.inCheck();
      else if (n === 1) ok = false;
      else { ok = true; for (const r of replies) { pos.make(r); const w = mateIn(pos, n - 1); pos.unmake(); if (!w) { ok = false; break; } } }
      pos.unmake();
      if (ok) out.push(m);
    }
    void us;
    return out;
  }
  // the defence that holds out longest (or the engine's choice when all lose equally fast)
  function bestDefence(pos, n) {
    const replies = pos.legal();
    let best = null, bestN = -1;
    for (const r of replies) {
      pos.make(r);
      let k = 1;
      while (k < n && !mateIn(pos, k)) k++;
      pos.unmake();
      if (k > bestN) { bestN = k; best = r; }
    }
    return best;
  }

  const API = { Position, Engine, evaluate, bestMove, hintMove, mateIn, matingMoves, bestDefence, START, LEVELS, WHITE, BLACK, P, N, B, R, Q, K,
    mFrom, mTo, mPromo, mFlags, F_CAP, F_EP, F_CASTLE, F_DOUBLE, sqName, sqIndex, MATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NCH_CHESS = API;
})(typeof self !== 'undefined' ? self : this);
