// Neon Car Escape: the rules. A parking lot of W x H cells. Every car points one way along its length; tapped, it drives that way
// and leaves the lot if nothing is in the way, else it bumps into what blocks it and rolls back (the move still counts).
// Cars only ever leave, so a lot is clearable exactly when taking out any free car again and again empties it.
(function (root) {
  'use strict';
  function seeded(seed) {
    let a = seed >>> 0 || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // directions: 0 = north (to the back, -y), 1 = east, 2 = south (to the front, +y), 3 = west
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  // the cells of a car, from its head (x, y) back along its length
  function cells(c) {
    const r = [];
    for (let k = 0; k < c.len; k++) r.push([c.x - DX[c.dir] * k, c.y - DY[c.dir] * k]);
    return r;
  }
  // who stands on each cell: a car id, -2 for a cone or barrier, -1 for nothing
  function grid(st) {
    const g = new Int16Array(st.W * st.H).fill(-1);
    for (const b of st.blocks) g[b[1] * st.W + b[0]] = -2;
    for (const c of st.cars) if (!c.out) for (const [x, y] of cells(c)) g[y * st.W + x] = c.id;
    return g;
  }
  const fenced = (st, side, i) => st.fences.includes(side + ':' + i);
  // where a car's drive ends: { free } when it gets out of the lot, else { by: car id | -2 (cone) | -3 (fence), dist: free cells before it }
  function path(st, c, g) {
    g = g || grid(st);
    let x = c.x, y = c.y, dist = 0;
    for (;;) {
      x += DX[c.dir];
      y += DY[c.dir];
      if (x < 0 || y < 0 || x >= st.W || y >= st.H) {
        if (fenced(st, c.dir, c.dir % 2 ? c.y : c.x)) return { free: false, by: -3, dist };
        return { free: true, dist };
      }
      const v = g[y * st.W + x];
      if (v !== -1) return { free: false, by: v, dist };
      dist++;
    }
  }
  const left = (st) => st.cars.filter((c) => !c.out).length;
  const won = (st) => st.cars.every((c) => c.out);
  // the cars that can drive out now (sleeping drivers included: they only need waking first)
  function freeCars(st) {
    const g = grid(st);
    return st.cars.filter((c) => !c.out && path(st, c, g).free).map((c) => c.id);
  }
  // tap a car: wake its driver, drive it out, or bump. Returns what happened.
  function tap(st, id) {
    const c = st.cars[id];
    if (!c || c.out) return null;
    st.moves++;
    if (c.sleep) { c.sleep = false; return { woke: true }; }
    const p = path(st, c);
    if (p.free) { c.out = true; return { out: true, dist: p.dist }; }
    st.bumps++;
    return { bump: true, by: p.by, dist: p.dist };
  }
  // the crane lifts any car out
  function lift(st, id) { const c = st.cars[id]; if (c && !c.out) c.out = true; }
  // take free cars out round by round: { ok, rounds, stuck: ids left }
  function solve(st) {
    const out = st.cars.map((c) => c.out);
    const g = grid(st);
    let rounds = 0;
    for (;;) {
      const free = [];
      for (const c of st.cars) if (!out[c.id] && path(st, c, g).free) free.push(c);
      if (!free.length) break;
      rounds++;
      for (const c of free) { out[c.id] = true; for (const [x, y] of cells(c)) g[y * st.W + x] = -1; }
    }
    const stuck = st.cars.filter((c) => !out[c.id]).map((c) => c.id);
    return { ok: !stuck.length, rounds, stuck };
  }
  // a good next tap: a free car whose driver is awake, else a sleeping one that is free
  function hint(st) {
    const g = grid(st);
    const free = st.cars.filter((c) => !c.out && path(st, c, g).free);
    const awake = free.find((c) => !c.sleep);
    return awake ? awake.id : free.length ? free[0].id : -1;
  }
  function clone(st) { return JSON.parse(JSON.stringify(st)); }

  // ---------- building a lot ----------
  const CAR_KINDS = ['t00', 't01', 't02', 't03', 't04', 't05', 't06', 't07', 't08', 't09', 't10', 'taxi', 'police-sedan', 'postvan', 'rdservtruck'];
  const TRUCK_KINDS = ['ambulance', 'fire-truck', 'garbage-truck', 'school-bus', 'towtruck', 'citybus'];
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // spec: { W, H, seed, density (share of cells under cars), long (share of 3-cell trucks), blocks, fences, sleepers, depth (wanted rounds) }
  function build(spec) {
    const rng = seeded(spec.seed);
    const W = spec.W, H = spec.H;
    let best = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const st = { W, H, cars: [], blocks: [], fences: [], moves: 0, bumps: 0, par: 0 };
      const used = new Uint8Array(W * H);
      // cones and barriers inside the lot, not on its edge
      for (let k = 0, tries = 0; k < (spec.blocks || 0) && tries < 200; tries++) {
        const x = 1 + Math.floor(rng() * (W - 2)), y = 1 + Math.floor(rng() * (H - 2));
        if (used[y * W + x]) continue;
        used[y * W + x] = 1;
        st.blocks.push([x, y]);
        k++;
      }
      // fences close 2 or 3 cells of the lot's edge
      for (let k = 0; k < (spec.fences || 0); k++) {
        const side = Math.floor(rng() * 4), n = side % 2 ? H : W, run = 2 + Math.floor(rng() * 2), at = Math.floor(rng() * (n - run + 1));
        for (let i = at; i < at + run; i++) if (!st.fences.includes(side + ':' + i)) st.fences.push(side + ':' + i);
      }
      // cars on free cells until the lot is full enough
      const want = Math.round(W * H * (spec.density || 0.8));
      let filled = 0;
      const order = shuffle([...Array(W * H).keys()], rng);
      for (let pass = 0; pass < 2 && filled < want; pass++) {
        for (const i of order) {
          if (filled >= want) break;
          if (used[i]) continue;
          const x0 = i % W, y0 = Math.floor(i / W);
          const len = rng() < (spec.long || 0) ? 3 : 2;
          const horiz = rng() < 0.5;
          const opts = horiz ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]];
          for (const [ax, ay] of opts) {
            const cs = [];
            for (let k = 0; k < len; k++) cs.push([x0 + ax * k, y0 + ay * k]);
            if (cs.some(([x, y]) => x >= W || y >= H || used[y * W + x])) continue;
            // point it one way along its length: the head is the end it drives toward
            const fwd = rng() < 0.5;
            const dir = ax ? (fwd ? 1 : 3) : (fwd ? 2 : 0);
            const head = fwd ? cs[len - 1] : cs[0];
            for (const [x, y] of cs) used[y * W + x] = 1;
            st.cars.push({ id: st.cars.length, x: head[0], y: head[1], len, dir, kind: '', sleep: false, out: false });
            filled += len;
            break;
          }
        }
      }
      // make it clearable: turn a stuck car round when that frees more cars, else take it away
      for (let guard = 0; guard < 400; guard++) {
        st.cars.forEach((c, i) => { c.id = i; });
        const r = solve(st);
        if (r.ok) break;
        const id = r.stuck[Math.floor(rng() * r.stuck.length)];
        const c = st.cars[id];
        const flip = () => { const t = cells(c)[c.len - 1]; c.x = t[0]; c.y = t[1]; c.dir = (c.dir + 2) % 4; };
        flip();
        if (solve(st).stuck.length < r.stuck.length) continue;
        flip();
        st.cars.splice(id, 1);
      }
      st.cars.forEach((c, i) => { c.id = i; });
      const r = solve(st);
      if (!r.ok || st.cars.length < 2) continue;
      const score = r.rounds * 10 + st.cars.length;
      if (!best || score > best.score) best = { st, score, rounds: r.rounds };
      if (r.rounds >= (spec.depth || 0)) break;
    }
    if (!best) return null;
    const st = best.st;
    // what each car is: trucks for the long ones, everyday cars (and the odd taxi or van) for the others
    for (const c of st.cars) c.kind = c.len === 3 ? TRUCK_KINDS[Math.floor(rng() * TRUCK_KINDS.length)] : CAR_KINDS[Math.floor(rng() * CAR_KINDS.length)];
    // sleeping drivers in random cars: a tap wakes one (it costs a move), the next tap drives
    const sl = shuffle(st.cars.slice(), rng).slice(0, Math.min(spec.sleepers || 0, st.cars.length));
    for (const c of sl) c.sleep = true;
    st.par = st.cars.length + sl.length;
    st.rounds = best.rounds;
    return st;
  }

  const API = { seeded, DX, DY, cells, grid, path, left, won, freeCars, tap, lift, solve, hint, clone, build, CAR_KINDS, TRUCK_KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NCE_CORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
