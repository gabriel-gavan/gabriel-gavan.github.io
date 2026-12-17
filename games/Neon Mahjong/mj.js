// Neon Mahjong Solitaire: the rules, the layouts and the deals. Used by the game (window.NMJ_CORE) and by scripts/mahjong_sim.js (node).
// A tile covers 2 x 2 grid units (x across, z down the screen) on layer l. It is free when no tile on a higher layer overlaps it
// and its left or its right side is open. Two free tiles with the same face (or two lucky red fives) are a pair.
(function (root) {
  'use strict';

  // faces: 0-8 characters 1-9, 9-17 circles 1-9, 18-26 bamboo 1-9, 27-30 winds, 31-33 dragons, 34-36 the lucky red fives
  const FACES = 37, PLAIN = 34, LUCKY = 34;
  const matchClass = (f) => (f >= LUCKY ? LUCKY : f);

  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---------- layouts: lists of {x, z, l} ----------
  // a w x h block of tiles centred on (cx, cz)
  function rect(out, w, h, l, cx = 0, cz = 0) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.push({ x: cx - w + 2 * i, z: cz - h + 2 * j, l });
    return out;
  }
  // rows of different lengths, centred, one under the other
  function rows(out, lens, l, cx = 0, cz = 0) {
    const h = lens.length;
    lens.forEach((n, j) => { for (let i = 0; i < n; i++) out.push({ x: cx - n + 2 * i, z: cz - h + 2 * j, l }); });
    return out;
  }
  const LAYOUTS = {
    // a stepped pyramid: each layer `step` half tiles smaller on every side
    pyramid(p) {
      const o = [];
      for (let k = 0; k < p.layers; k++) {
        const w = p.w - k * p.step, h = p.h - k * p.step;
        if (w < 1 || h < 1) break;
        rect(o, w, h, k);
      }
      return o;
    },
    // a diamond of rows, then smaller diamonds on top
    diamond(p) {
      const o = [];
      for (let k = 0; k < p.layers; k++) {
        const n = p.n - 2 * k;
        if (n < 1) break;
        const lens = [];
        for (let j = 0; j < n; j++) lens.push(Math.max(1, n - Math.abs(j - (n - 1) / 2) * 2 | 0));
        rows(o, lens, k);
      }
      return o;
    },
    // the turtle: a long shell of rows, a stack of squares on its back, a head and a tail
    turtle(p) {
      const o = [];
      rows(o, p.rows, 0);
      const h = p.rows.length, wmax = Math.max(...p.rows);
      if (p.wings) {
        o.push({ x: -wmax - 2, z: -1, l: 0 });
        o.push({ x: wmax, z: -1, l: 0 });
        if (p.wings > 1) o.push({ x: wmax + 2, z: -1, l: 0 });
      }
      p.shell.forEach((n, k) => rect(o, n, Math.min(n, h - 2 * k), k + 1));
      if (p.cap) o.push({ x: -1, z: -1, l: p.shell.length + 1 });
      return o;
    },
    // a base with 2 x 2 towers standing on it
    towers(p) {
      const o = [];
      rect(o, p.w, p.h, 0);
      for (const [tx, tz] of p.at) for (let k = 1; k <= p.height; k++) rect(o, 2, 2, k, tx, tz);
      if (p.mid) for (let k = 1; k <= p.mid; k++) rect(o, Math.max(1, 4 - k * 2 + 2), Math.max(1, 4 - k * 2 + 2), k);
      return o;
    },
    // two pyramids joined by a bridge of single tiles with an arch over it
    bridges(p) {
      const o = [];
      for (const s of [-1, 1]) for (let k = 0; k < p.layers; k++) {
        const n = p.n - k;
        if (n < 1) break;
        rect(o, n, n, k, s * p.gap, 0);
      }
      const from = -p.gap + p.n, to = p.gap - p.n;
      for (let x = from; x < to; x += 2) o.push({ x, z: -1, l: 0 });
      if (p.arch) for (let x = from + 1; x < to - 2; x += 2) o.push({ x, z: -1, l: 1 });
      if (p.rails) for (let x = from; x < to; x += 2) { o.push({ x, z: -5, l: 0 }); o.push({ x, z: 3, l: 0 }); }
      return o;
    },
    // a dragon: a winding body of 2-wide segments that rises and falls, a big head and a thin tail
    dragon(p) {
      const o = [];
      const n = p.len;
      for (let i = 0; i < n; i++) {
        const x = -n + 2 * i;
        const z = Math.round(Math.sin(i / n * Math.PI * p.waves) * p.amp) * 2 - 2;
        const hgt = Math.max(1, Math.round(1 + Math.sin(i / n * Math.PI) * (p.height - 1)));
        for (let k = 0; k < hgt; k++) {
          o.push({ x, z, l: k });
          if (i > 1 && k < hgt - 1) o.push({ x, z: z + 2, l: k });
        }
      }
      const hx = n + 2, hz = Math.round(Math.sin(Math.PI * p.waves) * p.amp) * 2 - 2;
      for (let k = 0; k < p.head; k++) rect(o, Math.max(1, 3 - k), Math.max(1, 3 - k), k, hx + 2, hz + 1);
      return o;
    },
    // a fortress: a ring wall, corner keeps and a hall in the middle
    fortress(p) {
      const o = [];
      for (let i = 0; i < p.w; i++) for (let j = 0; j < p.h; j++) {
        if (i === 0 || j === 0 || i === p.w - 1 || j === p.h - 1) o.push({ x: -p.w + 2 * i, z: -p.h + 2 * j, l: 0 });
      }
      for (const sx of [0, p.w - 1]) for (const sz of [0, p.h - 1]) for (let k = 1; k <= p.keep; k++) o.push({ x: -p.w + 2 * sx, z: -p.h + 2 * sz, l: k });
      for (let k = 0; k < p.hall; k++) rect(o, Math.max(1, p.w - 4 - k), Math.max(1, p.h - 4 - k), k);
      return o;
    },
    // a butterfly: two wings of rows and a body down the middle
    butterfly(p) {
      const o = [];
      for (const s of [-1, 1]) for (let k = 0; k < p.layers; k++) {
        const lens = p.wing.map((n) => Math.max(0, n - k));
        lens.forEach((n, j) => { for (let i = 0; i < n; i++) o.push({ x: s * (3 + 2 * i) - 1, z: -lens.length + 2 * j, l: k }); });
      }
      for (let j = 0; j < p.body; j++) for (let k = 0; k <= p.layers; k++) o.push({ x: -1, z: -p.body + 2 * j, l: k });
      return o;
    },
  };

  // no two tiles in one place, an even number, sorted bottom up
  function normalize(list) {
    const out = [];
    for (const t of list) {
      if (out.some((u) => u.l === t.l && Math.abs(u.x - t.x) < 2 && Math.abs(u.z - t.z) < 2)) continue;
      out.push({ x: t.x, z: t.z, l: t.l });
    }
    out.sort((a, b) => a.l - b.l || a.z - b.z || a.x - b.x);
    if (out.length % 2) {
      // drop the highest tile that covers nothing important: the last one on the top layer
      out.pop();
    }
    return out;
  }
  function makeLayout(name, p) { return normalize(LAYOUTS[name](p)); }

  // ---------- freedom ----------
  // for each tile: the tiles above it and its left and right neighbours, worked out once per layout
  function link(tiles) {
    for (const t of tiles) { t.above = []; t.left = []; t.right = []; }
    for (const a of tiles) for (const b of tiles) {
      if (a === b || Math.abs(a.z - b.z) >= 2) continue;
      if (b.l === a.l + 1 && Math.abs(a.x - b.x) < 2) a.above.push(b.id);
      else if (b.l === a.l && b.x - a.x === 2) a.right.push(b.id);
      else if (b.l === a.l && a.x - b.x === 2) a.left.push(b.id);
      else if (b.l === a.l && Math.abs(b.x - a.x) < 2) { /* overlapping on one layer: normalize() prevents this */ }
    }
    return tiles;
  }
  const gone = (st, id) => st.tiles[id].gone;
  function isFree(st, t) {
    if (t.gone) return false;
    if (t.above.some((id) => !gone(st, id))) return false;
    return t.left.every((id) => gone(st, id)) || t.right.every((id) => gone(st, id));
  }
  const canMatch = (a, b) => a !== b && matchClass(a.f) === matchClass(b.f);

  // ---------- deals that can always be finished ----------
  // take free pairs off a full layout at random until it is empty; the order played backwards is a solution
  function removalOrder(tiles, rng) {
    const st = { tiles: tiles.map((t) => Object.assign({}, t, { gone: false })) };
    const pairs = [];
    for (let left = st.tiles.length; left > 0; left -= 2) {
      const free = st.tiles.filter((t) => isFree(st, t));
      if (free.length < 2) return null;
      // prefer high tiles and tiles that hold others down, so deals don't leave one tall stack for the end
      free.sort((a, b) => (b.l - a.l) + (rng() - 0.5) * 2.2);
      const a = free[0], rest = free.slice(1);
      const b = rest[Math.floor(rng() * Math.min(rest.length, 4))];
      a.gone = b.gone = true;
      pairs.push([a.id, b.id]);
    }
    return pairs;
  }
  // faces for the pairs: `types` kinds, each used by whole pairs; `lucky` pairs get the red fives
  function assignFaces(tiles, pairs, types, lucky, rng) {
    const kinds = shuffle(Array.from({ length: PLAIN }, (_, i) => i), rng).slice(0, Math.max(1, Math.min(PLAIN, types)));
    const order = shuffle(pairs.slice(), rng);
    let k = 0;
    order.forEach((pr, i) => {
      if (i < lucky) {
        for (const id of pr) tiles[id].f = LUCKY + Math.floor(rng() * 3);
        return;
      }
      const f = kinds[k++ % kinds.length];
      for (const id of pr) tiles[id].f = f;
    });
  }
  // a level: { layout, p, seed, types, lucky }
  function build(spec) {
    const base = makeLayout(spec.layout, spec.p).map((t, id) => Object.assign(t, { id, f: 0, gone: false }));
    link(base);
    for (let tries = 0; tries < 400; tries++) {
      const rng = seeded((spec.seed >>> 0) + tries * 7919);
      const pairs = removalOrder(base, rng);
      if (!pairs) continue;
      const tiles = base.map((t) => Object.assign({}, t));
      assignFaces(tiles, pairs, spec.types || 18, spec.lucky || 0, rng);
      return { tiles, picks: 0, cleared: 0, solution: pairs };
    }
    throw new Error('no deal for ' + spec.layout);
  }
  // shuffle: the faces still on the table get new places, again in pairs that can all be taken
  function reshuffle(st, rng) {
    const live = st.tiles.filter((t) => !t.gone);
    if (live.length < 2) return false;
    // the faces left, paired by match class (counts are always even)
    const byClass = new Map();
    for (const t of live) { const c = matchClass(t.f); if (!byClass.has(c)) byClass.set(c, []); byClass.get(c).push(t.f); }
    const facePairs = [];
    for (const fs of byClass.values()) { shuffle(fs, rng); for (let i = 0; i + 1 < fs.length; i += 2) facePairs.push([fs[i], fs[i + 1]]); }
    for (let tries = 0; tries < 200; tries++) {
      const sub = { tiles: st.tiles.map((t) => Object.assign({}, t, { gone: t.gone })) };
      const pairs = [];
      let ok = true;
      for (let left = live.length; left > 0; left -= 2) {
        const free = sub.tiles.filter((t) => isFree(sub, t));
        if (free.length < 2) { ok = false; break; }
        free.sort((a, b) => (b.l - a.l) + (rng() - 0.5) * 2.2);
        const a = free[0], rest = free.slice(1), b = rest[Math.floor(rng() * Math.min(rest.length, 4))];
        a.gone = b.gone = true;
        pairs.push([a.id, b.id]);
      }
      if (!ok) continue;
      shuffle(facePairs, rng);
      pairs.forEach((pr, i) => { st.tiles[pr[0]].f = facePairs[i][0]; st.tiles[pr[1]].f = facePairs[i][1]; });
      return true;
    }
    return false;
  }

  // ---------- play ----------
  function freeTiles(st) { return st.tiles.filter((t) => isFree(st, t)); }
  function freePairs(st) {
    const free = freeTiles(st), out = [];
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) if (canMatch(free[i], free[j])) out.push([free[i].id, free[j].id]);
    return out;
  }
  function match(st, a, b) {
    const A = st.tiles[a], B = st.tiles[b];
    if (!isFree(st, A) || !isFree(st, B) || !canMatch(A, B)) return false;
    A.gone = B.gone = true;
    st.cleared += 2;
    st.picks++;
    return true;
  }
  const left = (st) => st.tiles.filter((t) => !t.gone).length;
  const won = (st) => left(st) === 0;
  const stuck = (st) => !won(st) && freePairs(st).length === 0;
  function clone(st) {
    return { tiles: st.tiles.map((t) => Object.assign({}, t)), picks: st.picks, cleared: st.cleared, solution: st.solution };
  }
  // how much a tile holds back: tiles above it and the row it ends
  function weight(st, t) {
    let w = t.l * 3;
    for (const u of st.tiles) if (!u.gone && u !== t && u.l < t.l && Math.abs(u.x - t.x) < 2 && Math.abs(u.z - t.z) < 2) w += 2;
    w += t.left.filter((id) => !gone(st, id)).length + t.right.filter((id) => !gone(st, id)).length;
    return w;
  }
  // the hint (and the bot): a pair that opens the most; with 3 free of one kind, take the two that block more
  function bestPair(st) {
    const pairs = freePairs(st);
    if (!pairs.length) return null;
    let best = null, bw = -1e9;
    for (const [a, b] of pairs) {
      const w = weight(st, st.tiles[a]) + weight(st, st.tiles[b]);
      if (w > bw) { bw = w; best = [a, b]; }
    }
    return best;
  }

  const API = { FACES, PLAIN, LUCKY, matchClass, seeded, shuffle, LAYOUTS, makeLayout, link, isFree, canMatch, build, reshuffle,
    freeTiles, freePairs, match, left, won, stuck, clone, bestPair };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NMJ_CORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
