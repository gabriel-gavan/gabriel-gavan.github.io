// Neon Trio Match: the rules, with no 3D. Used by main.js in the page and by scripts/trio_sim.js in Node.
// A pile of tiles in layers. Each tile has one item on it; a tile is free when no tile of a higher layer overlaps it.
// Tap a free tile: its item flies into the tray (7 slots). Three equal items in the tray clear. A full tray loses.
// Positions are in half-tiles: a tile at (x, z) covers x..x+2, z..z+2, so upper layers can sit half a tile over.
(function (root) {
  'use strict';
  const TRAY = 7;

  function seeded(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const overlap = (a, b) => Math.abs(a.x - b.x) < 2 && Math.abs(a.z - b.z) < 2;
  const area = (a, b) => Math.max(0, 2 - Math.abs(a.x - b.x)) * Math.max(0, 2 - Math.abs(a.z - b.z));

  // ---------- the pile ----------
  // spec: { w, h, layers, fill, up, target } -> [{ x, z, l }], symmetric left to right
  function genLayout(rng, spec) {
    const { w, h } = spec;
    const tiles = [];
    const mid = w - 1; // the mirror line, in half-tiles
    // the bottom layer: a symmetric mask with most cells filled, never an empty row or column
    const half = Math.ceil(w / 2);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < half; i++) {
        const edge = (i === 0 || j === 0 || j === h - 1) ? spec.fill - 0.15 : spec.fill + 0.1;
        if (rng() > edge && !(j === Math.floor(h / 2))) continue;
        tiles.push({ x: 2 * i, z: 2 * j, l: 0 });
        if (2 * i !== mid) tiles.push({ x: 2 * mid - 2 * i, z: 2 * j, l: 0 });
      }
    }
    for (let l = 1; l < spec.layers + 2 && tiles.length < spec.target; l++) {
      const below = tiles.filter((t) => t.l === l - 1);
      // odd layers sit half a tile over (both ways or one way), even layers straight on top
      const pat = l % 2 ? [[1, 1], [1, 0], [0, 1]][Math.floor(rng() * 3)] : [0, 0];
      const cand = [];
      for (let z = pat[1]; z <= 2 * (h - 1); z += 2) {
        for (let x = pat[0]; x <= mid; x += 2) {
          const p = { x, z, l };
          const sup = below.reduce((s, b) => s + area(p, b), 0);
          const mx = 2 * mid - x;
          const q = { x: mx, z, l };
          const supQ = below.reduce((s, b) => s + area(q, b), 0);
          if (sup >= 2 && supQ >= 2) cand.push(x === mx ? [p] : [p, q]);
        }
      }
      shuffle(cand, rng);
      const want = Math.max(1, Math.round(cand.length * spec.up));
      for (const c of cand.slice(0, want)) tiles.push(...c);
    }
    // trim tiles from the top until the count is the target and a multiple of 3
    let goal = Math.min(spec.target, tiles.length);
    goal -= goal % 3;
    while (tiles.length > goal) {
      const top = Math.max(...tiles.map((t) => t.l));
      const tops = tiles.filter((t) => t.l === top);
      // take from the edges first, so the pile stays tidy
      tops.sort((a, b) => Math.abs(b.x - mid) - Math.abs(a.x - mid) + (rng() - 0.5) * 0.5);
      tiles.splice(tiles.indexOf(tops[0]), 1);
    }
    return tiles;
  }

  // which tiles lie on top of each tile
  function linkAbove(tiles) {
    for (const t of tiles) t.above = [];
    for (const t of tiles) for (const u of tiles) if (u.l > t.l && overlap(t, u)) t.above.push(u.id);
  }
  const isFree = (st, t) => !t.gone && t.above.every((id) => st.tiles[id].gone);

  // ---------- a level: layout, items, cages, bombs ----------
  // opt: { seed, w, h, layers, fill, up, trios, types, window, cages, bombs, slack }
  function build(opt) {
    const rng = seeded(opt.seed);
    const layout = genLayout(rng, { w: opt.w, h: opt.h, layers: opt.layers, fill: opt.fill, up: opt.up, target: opt.trios * 3 });
    const tiles = layout.map((p, id) => ({ id, x: p.x, z: p.z, l: p.l, t: 0, cage: 0, fuse: 0, gone: false }));
    const st = { tiles, tray: [], shelf: [], picks: 0, cleared: 0 };
    linkAbove(tiles);
    // a removal order that always works: take free tiles at random
    const order = [];
    const done = new Set();
    while (order.length < tiles.length) {
      const free = tiles.filter((t) => !done.has(t.id) && t.above.every((id) => done.has(id)));
      const t = free[Math.floor(rng() * free.length)];
      done.add(t.id);
      order.push(t.id);
    }
    // items: each window of the order holds whole trios, shuffled inside the window (a tray of 7 is always enough)
    const n = tiles.length / 3;
    const types = Math.min(opt.types, n);
    const seq = [];
    for (let k = 0; k < n; k++) seq.push(k % types);
    shuffle(seq, rng);
    const W = opt.window || 6;
    for (let ws = 0; ws < tiles.length; ws += W) {
      const ids = order.slice(ws, ws + W);
      const items = [];
      for (let k = ws / 3; k < Math.min(n, (ws + W) / 3); k++) items.push(seq[k], seq[k], seq[k]);
      shuffle(items, rng);
      ids.forEach((id, i) => { tiles[id].t = items[i]; tiles[id].win = ws; tiles[id].winEnd = Math.min(tiles.length, ws + W); });
    }
    // cages: closed until N trios are cleared (never more than the order clears before the tile's window)
    const pos = new Map(order.map((id, i) => [id, i]));
    if (opt.cages) {
      const cand = shuffle(tiles.filter((t) => t.win >= 6), rng);
      for (const t of cand.slice(0, opt.cages)) t.cage = Math.max(1, Math.min(6, Math.floor(t.win / 3) - Math.floor(rng() * 2)));
    }
    // bombs: go off after N taps unless their trio is cleared first
    if (opt.bombs) {
      const late = Math.floor(tiles.length * 0.7);
      const cand = shuffle(tiles.filter((t) => !t.cage && pos.get(t.id) < late && pos.get(t.id) >= 3), rng);
      const slack = opt.slack != null ? opt.slack : Math.max(8, Math.round(tiles.length * 0.25));
      for (const t of cand.slice(0, opt.bombs)) t.fuse = t.winEnd + slack;
    }
    st.order = order;
    st.types = types;
    return st;
  }

  // ---------- play ----------
  // can this tile be tapped now?
  const canPick = (st, t) => isFree(st, t) && !t.inTray && !t.cage;
  // tap: the item goes into the tray next to its twins; returns { cleared: [ids] | null, lost, slot }
  function pick(st, id) {
    const t = st.tiles[id];
    if (!canPick(st, t)) return null;
    t.gone = true;
    st.picks++;
    return insert(st, id);
  }
  // put a tile's item into the tray (from the pile, the shelf or the magnet); three equal ones clear
  function insert(st, id) {
    const t = st.tiles[id];
    t.inTray = true;
    t.onShelf = false;
    let at = st.tray.length;
    for (let i = st.tray.length - 1; i >= 0; i--) if (st.tiles[st.tray[i]].t === t.t) { at = i + 1; break; }
    st.tray.splice(at, 0, id);
    const same = st.tray.filter((x) => st.tiles[x].t === t.t);
    let cleared = null;
    if (same.length >= 3) {
      cleared = same.slice(0, 3);
      st.tray = st.tray.filter((x) => !cleared.includes(x));
      for (const c of cleared) st.tiles[c].inTray = false;
      st.cleared++;
      // every cleared trio counts down the cages
      for (const u of st.tiles) if (u.cage > 0 && !u.gone) u.cage--;
    }
    return { cleared, slot: at, lost: !cleared && st.tray.length >= TRAY };
  }
  // the rescue: the first n items of the tray go up onto the shelf, where they can be tapped back later
  function toShelf(st, n = 3) {
    st.shelf = st.shelf || [];
    const moved = st.tray.splice(0, Math.min(n, st.tray.length));
    for (const id of moved) { st.tiles[id].inTray = false; st.tiles[id].onShelf = true; st.shelf.push(id); }
    return moved;
  }
  function fromShelf(st, id) {
    st.shelf = (st.shelf || []).filter((x) => x !== id);
    st.picks++;
    return insert(st, id);
  }
  // the magnet: the tiles that finish a trio (of the item most often in the tray, else the most common item left)
  function magnet(st) {
    const avail = (k) => st.tiles.filter((t) => t.t === k && !t.gone && !t.cage)
      .sort((a, b) => (isFree(st, b) ? 1 : 0) - (isFree(st, a) ? 1 : 0) || b.l - a.l);
    const have = {};
    for (const id of st.tray) { const k = st.tiles[id].t; have[k] = (have[k] || 0) + 1; }
    const kinds = Object.keys(have).map(Number).sort((a, b) => have[b] - have[a]);
    for (const k of kinds) { const a = avail(k); if (a.length >= 3 - have[k]) return a.slice(0, 3 - have[k]).map((t) => t.id); }
    const left = {};
    for (const t of st.tiles) if (!t.gone && !t.cage) left[t.t] = (left[t.t] || 0) + 1;
    const best = Object.keys(left).map(Number).filter((k) => left[k] >= 3).sort((a, b) => left[b] - left[a])[0];
    return best == null ? [] : avail(best).slice(0, 3).map((t) => t.id);
  }
  // take a tile even when it is covered (the magnet)
  function grab(st, id) {
    st.tiles[id].gone = true;
    return insert(st, id);
  }
  // the shuffle: the items left in the pile change places
  function shuffleItems(st, rng) {
    const rest = st.tiles.filter((t) => !t.gone);
    const ts = shuffle(rest.map((t) => t.t), rng);
    rest.forEach((t, i) => { t.t = ts[i]; });
  }
  // the bombs still ticking: the ones whose trio is not cleared yet
  function bombs(st) {
    return st.tiles.filter((t) => t.fuse > 0 && (!t.gone || t.inTray || t.onShelf)).map((t) => ({ id: t.id, left: t.fuse - st.picks }));
  }
  const boomed = (st) => bombs(st).some((b) => b.left <= 0);
  const won = (st) => st.tiles.every((t) => t.gone) && st.tray.length === 0 && !(st.shelf && st.shelf.length);
  const left = (st) => st.tiles.filter((t) => !t.gone).length;
  function clone(st) {
    return { tiles: st.tiles.map((t) => Object.assign({}, t)), tray: st.tray.slice(), shelf: (st.shelf || []).slice(), picks: st.picks, cleared: st.cleared, order: st.order, types: st.types };
  }

  // a good next tap (the hint and the test bot): finish a trio, else add to a pair, else the most common free item
  function bestPick(st) {
    const free = st.tiles.filter((t) => canPick(st, t));
    if (!free.length) return -1;
    const inTray = {};
    for (const id of st.tray) { const k = st.tiles[id].t; inTray[k] = (inTray[k] || 0) + 1; }
    const freeOf = {};
    for (const t of free) freeOf[t.t] = (freeOf[t.t] || 0) + 1;
    // ticking bombs first when they are close
    const urgent = bombs(st).filter((b) => b.left <= 6).sort((a, b) => a.left - b.left);
    for (const b of urgent) {
      const k = st.tiles[b.id].t;
      const f = free.find((t) => t.t === k);
      if (f && (inTray[k] || 0) + (freeOf[k] || 0) >= 2) return f.id;
    }
    let best = null, score = -1e9;
    for (const t of free) {
      const k = t.t, have = inTray[k] || 0, avail = freeOf[k] || 0;
      let s = have * 10 + avail * 3;
      if (have + avail >= 3) s += 20;
      if (have === 2) s += 100;
      // it opens tiles underneath
      s += st.tiles.filter((u) => !u.gone && u.above.includes(t.id)).length * 0.5;
      if (st.tray.length >= TRAY - 2 && have === 0) s -= 40;
      if (s > score) { score = s; best = t; }
    }
    return best.id;
  }

  const api = { TRAY, seeded, shuffle, genLayout, build, isFree, canPick, pick, insert, toShelf, fromShelf, magnet, grab, shuffleItems, bombs, boomed, won, left, clone, bestPick, overlap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NTM_CORE = api;
})(typeof window !== 'undefined' ? window : globalThis);
