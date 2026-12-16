// Neon Downtown: the map of the city as plain data (no Three.js): road tiles, blocks with their buildings and props,
// collision boxes, the road graph cars drive on, the sidewalk loops people walk on, ramps and the special places.
// Neon Downtown is one fixed city (seed 7) so every player knows the same streets; the other cities (cities.js) are the same
// road grid filled by buildThemed() with their own buildings ('@name' models, sizes in metres from city-fp.js).
(function () {
  'use strict';
  const THEME = window.NDT_THEME || { id: 'neon', NB: 10, seed: 7 };
  const NEON = THEME.id === 'neon';
  const TILE = 12;            // one Kenney road tile in metres
  const LOT = 4;              // a block is 4 x 4 tiles
  const NB = THEME.NB;        // blocks a side (Neon Downtown: 10)
  const STEP = LOT + 1;       // a road every 5 tiles
  const N = NB * STEP + 1;    // 51 tiles a side
  const HALF = (N - 1) / 2;
  const SIZE = N * TILE;      // 612 m
  const LANE = 1.85;          // lane centre from the road's middle (right-hand traffic)
  const CURB = 0.24;          // blocks are raised pavement
  const ROAD_Y = 0.12;        // the top of the road tiles (asphalt and markings)
  const tc = (i) => (i - HALF) * TILE; // the centre of tile i

  function seeded(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = seeded(THEME.seed);
  const pick = (a) => a[Math.floor(rng() * a.length)];

  // footprints of the models (Kenney units: width x, depth z, height), front towards +z
  const FP = {
    'building-a': [0.88, 0.94, 1.29], 'building-b': [0.97, 0.94, 1.29], 'building-c': [0.88, 1.09, 0.89], 'building-d': [0.84, 0.9, 1.29],
    'building-e': [1.64, 1.01, 0.89], 'building-f': [0.84, 1.03, 1.69], 'building-g': [0.97, 0.92, 1.69], 'building-h': [0.88, 1.01, 1.29],
    'building-i': [1.24, 1.3, 1.68], 'building-j': [2.08, 1.34, 1.69], 'building-k': [2.08, 0.94, 1.47], 'building-l': [1.37, 1.4, 2.27],
    'building-m': [1.24, 1.24, 3.15], 'building-n': [2.32, 1.82, 2.48],
    'building-skyscraper-a': [1.36, 1.36, 2.88], 'building-skyscraper-b': [1.36, 1.36, 4.48], 'building-skyscraper-c': [1.28, 1.39, 4.08],
    'building-skyscraper-d': [1.28, 1.39, 5.47], 'building-skyscraper-e': [1.29, 1.24, 4.08],
  };
  'abcdefghijklmnopqrstu'.split('').forEach((c, k) => {
    FP['building-type-' + c] = [[1.3, 1.03, 0.83], [1.83, 1.14, 1.14], [1.29, 1.03, 1.03], [1.76, 1.03, 1.24], [1.3, 1.03, 1.14], [1.43, 1.41, 1.14],
      [1.45, 1.18, 0.77], [1.3, 0.92, 0.74], [1.29, 1.03, 0.74], [1.37, 0.92, 1.04], [0.92, 1.02, 1.15], [1.03, 1.02, 1.05], [1.43, 1.43, 0.74],
      [1.78, 1.38, 1.14], [1.27, 1.03, 1.14], [1.24, 0.99, 0.92], [1.24, 0.89, 0.92], [1.03, 1.02, 1.14], [1.41, 1.09, 1.14], [1.31, 1.41, 1.16],
      [1.43, 1.09, 1.14]][k];
  });
  const SMALL = ['building-a', 'building-b', 'building-c', 'building-d', 'building-f', 'building-g', 'building-h'];
  const WIDE = ['building-e', 'building-k', 'building-j'];
  const TOWER = ['building-i', 'building-l', 'building-m'];
  const SKY = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e'];
  const HOUSES = 'abcdefghijklmnopqrstu'.split('').map((c) => 'building-type-' + c);
  // the city's own models, in metres
  if (!NEON && window.NDT_FP) for (const [k, v] of Object.entries(window.NDT_FP[THEME.id] || {})) FP['@' + k] = v;
  const own = (m) => m[0] === '@';

  const tiles = [];      // road and ground tiles: { m, x, z, rot }
  const objects = [];    // buildings and props: { m, x, z, rot, s, y }
  const boxes = [];      // collision: { x0, z0, x1, z1, h, kind }
  const ramps = [];      // { x, z, rot, len, w, h }: rising along +x when rot = 0
  const parked = [];     // parking spots: { x, z, rot, kind }
  const blocks = [];     // { bi, bj, x0, z0, x1, z1, kind, district }
  const pois = {};       // special places
  const lights = [];     // where the street lamps' light falls (for the night glow)

  // a building or prop; `box` adds a collision box (its footprint, rotated by quarter turns)
  function place(m, x, z, rot, s, box = true, kind = 'b', shrink = 1) {
    objects.push({ m, x, z, rot, s, y: CURB });
    const fp = FP[m];
    if (box && fp) {
      const q = Math.round(rot / (Math.PI / 2)) & 1;
      const w = (q ? fp[1] : fp[0]) * s * shrink, d = (q ? fp[0] : fp[1]) * s * shrink;
      boxes.push({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h: fp[2] * s, kind });
    }
  }
  function prop(m, x, z, rot, s, r) {
    objects.push({ m, x, z, rot, s, y: CURB });
    if (r) boxes.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r, h: 4, kind: 'p' });
  }
  const face = (dx, dz) => Math.atan2(dx, dz); // the rotation that turns a model's front (+z) towards (dx, dz)

  // ---------- roads ----------
  const isRoad = (i, j) => i >= 0 && j >= 0 && i < N && j < N && (i % STEP === 0 || j % STEP === 0);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const ri = i % STEP === 0, rj = j % STEP === 0;
      if (!ri && !rj) continue;
      const x = tc(i), z = tc(j);
      if (ri && rj) {
        const edgeI = i === 0 || i === N - 1, edgeJ = j === 0 || j === N - 1;
        if (edgeI && edgeJ) { tiles.push({ m: 'road-crossroad', x, z, rot: 0 }); continue; }
        if (edgeJ) { tiles.push({ m: 'road-intersection', x, z, rot: j === 0 ? 0 : Math.PI }); continue; }
        if (edgeI) { tiles.push({ m: 'road-intersection', x, z, rot: i === 0 ? Math.PI / 2 : -Math.PI / 2 }); continue; }
        const bi = i / STEP, bj = j / STEP, central = Math.abs(bi - NB / 2) <= 2 && Math.abs(bj - NB / 2) <= 2;
        tiles.push({ m: central ? 'road-crossroad-path' : 'road-crossroad', x, z, rot: 0 });
      } else {
        // straight pieces; zebra crossings next to the busier crossroads
        const along = (rj ? i : j) % STEP;
        const zebra = (along === 1 || along === 4) && rng() < 0.25;
        tiles.push({ m: zebra ? 'road-crossing' : 'road-straight', x, z, rot: rj ? 0 : Math.PI / 2 });
      }
    }
  }

  // ---------- the road graph: crossroads are nodes, roads between them are edges ----------
  const nodes = [];
  const nodeId = (I, J) => J * (NB + 1) + I;
  for (let J = 0; J <= NB; J++) for (let I = 0; I <= NB; I++) {
    const nb = [];
    if (I > 0) nb.push(nodeId(I - 1, J));
    if (I < NB) nb.push(nodeId(I + 1, J));
    if (J > 0) nb.push(nodeId(I, J - 1));
    if (J < NB) nb.push(nodeId(I, J + 1));
    nodes.push({ id: nodeId(I, J), I, J, x: tc(I * STEP), z: tc(J * STEP), nb });
  }
  function nearestNode(x, z) {
    const I = Math.max(0, Math.min(NB, Math.round((x / TILE + HALF) / STEP)));
    const J = Math.max(0, Math.min(NB, Math.round((z / TILE + HALF) / STEP)));
    return nodes[nodeId(I, J)];
  }
  // shortest path of nodes on the grid (A*, Manhattan distance)
  function path(fromId, toId) {
    if (fromId === toId) return [fromId];
    const open = [fromId], came = new Map(), g = new Map([[fromId, 0]]);
    const h = (id) => Math.abs(nodes[id].I - nodes[toId].I) + Math.abs(nodes[id].J - nodes[toId].J);
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (g.get(open[k]) + h(open[k]) < g.get(open[bi]) + h(open[bi])) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (cur === toId) {
        const out = [cur];
        let c = cur;
        while (came.has(c)) { c = came.get(c); out.unshift(c); }
        return out;
      }
      for (const n of nodes[cur].nb) {
        const ng = g.get(cur) + 1;
        if (!g.has(n) || ng < g.get(n)) { g.set(n, ng); came.set(n, cur); if (!open.includes(n)) open.push(n); }
      }
    }
    return [fromId];
  }

  // ---------- blocks ----------
  const C = (NB - 1) / 2;
  const special = !NEON ? THEME.special : {
    '4,4': 'plaza', '2,6': 'park', '7,2': 'park', '6,7': 'park', '1,1': 'stunt', '8,8': 'stunt',
    '3,4': 'hospital', '6,5': 'police', '1,7': 'home', '5,2': 'parking', '7,6': 'parking', '3,8': 'parking',
  };
  // the four sides of a block: the road is outside, `out` points at it
  function sides(b) {
    return [
      { out: [0, -1], along: [1, 0], edge: b.z0 }, { out: [0, 1], along: [1, 0], edge: b.z1 },
      { out: [-1, 0], along: [0, 1], edge: b.x0 }, { out: [1, 0], along: [0, 1], edge: b.x1 },
    ];
  }
  // a point on side `sd` at distance `t` (0..48) along it, `inset` metres in from the road
  function sidePoint(b, sd, t, inset) {
    if (sd.out[1] !== 0) return [b.x0 + t, sd.edge - sd.out[1] * inset];
    return [sd.edge - sd.out[0] * inset, b.z0 + t];
  }
  function streetLights(b, kind) {
    for (const sd of sides(b)) {
      for (const t of [6, 30]) {
        const [x, z] = sidePoint(b, sd, t, 0.9);
        prop(kind, x, z, face(sd.out[0], sd.out[1]) - Math.PI / 2, TILE, 0.25);
        lights.push({ x: x + sd.out[0] * 3.2, z: z + sd.out[1] * 3.2 });
      }
    }
  }

  function buildBlock(b) {
    const k = b.kind;
    if (k === 'park' || k === 'plaza' || k === 'stunt') { buildPark(b); return; }
    if (k === 'parking') { buildParking(b); return; }
    if ((b.district === 'suburb' || k === 'home') && k !== 'hospital' && k !== 'police') { buildSuburb(b); return; }
    if (b.district === 'downtown' || (b.district === 'city' && rng() < 0.5 && k === 'city')) { buildTowers(b); return; }
    buildCommercial(b);
  }

  // shops and offices along the two z sides (their backs meet a court in the middle), props on the x sides
  function buildCommercial(b) {
    streetLights(b, b.district === 'industrial' ? 'light-curved' : 'light-square');
    const ss = sides(b);
    const special = b.kind === 'hospital' || b.kind === 'police';
    [ss[0], ss[1]].forEach((sd, si) => {
      let t = 0;
      while (t < 4) {
        let m;
        if (special && si === 1 && t === 1) m = b.kind === 'hospital' ? 'building-n' : 'building-k';
        else if (si === 0 && t === 1 && rng() < 0.6) { t++; continue; } // a way into the court
        else m = b.district === 'industrial' ? pick(WIDE) : rng() < 0.3 && t <= 2 ? pick(WIDE) : pick(SMALL);
        const span = FP[m][0] > 1.2 ? 2 : 1;
        if (t + span > 4) m = pick(SMALL);
        const sp = FP[m][0] > 1.2 ? 2 : 1;
        const s = Math.min(TILE, (sp * TILE - 1) / FP[m][0], 16 / FP[m][1]);
        const depth = FP[m][1] * s;
        const [x, z] = sidePoint(b, sd, (t + sp / 2) * TILE, 2.2 + depth / 2);
        place(m, x, z, face(sd.out[0], sd.out[1]), s);
        if (rng() < 0.3 && b.district !== 'industrial') {
          const [ax, az] = sidePoint(b, sd, (t + sp / 2) * TILE + (rng() < 0.5 ? -3 : 3), 2.2);
          objects.push({ m: pick(['detail-awning', 'detail-awning-wide']), x: ax, z: az, rot: face(sd.out[0], sd.out[1]), s: TILE * 0.9, y: CURB + 0.5 });
        }
        if (special && si === 1 && t === 1) pois[b.kind] = { x, z: b.z1 + 1.5, rot: 0, block: b };
        t += sp;
      }
    });
    // the x sides: planters and bins
    for (const sd of [ss[2], ss[3]]) {
      const [x, z] = sidePoint(b, sd, 24, 3);
      if (rng() < 0.5) prop('planter', x, z, face(sd.out[0], sd.out[1]), TILE * 0.9, 1.6);
      else prop('dumpster', x, z, face(sd.out[0], sd.out[1]), TILE * 0.9, 1.6);
    }
    // the court: parked cars (ambulances at the hospital, police cars at the station), boxes in the industrial park
    const vehicle = b.kind === 'hospital' ? 'ambulance' : b.kind === 'police' ? 'police' : null;
    for (let k = 0; k < 4; k++) {
      if (!vehicle && rng() < 0.35) continue;
      parked.push({ x: b.x0 + 9 + k * 10, z: b.cz, rot: Math.PI / 2 * (rng() < 0.5 ? 1 : -1), kind: vehicle || (b.district === 'industrial' ? pick(['truck', 'truck-flat', 'delivery', 'van']) : null) });
    }
    if (b.district === 'industrial') for (let k = 0; k < 3; k++) prop('box', b.x0 + 6 + rng() * 36, b.cz + (rng() < 0.5 ? -4.5 : 4.5), rng() * 6, 2.6, 1.0);
  }

  // downtown: four skyscrapers on a raised plaza
  function buildTowers(b) {
    streetLights(b, 'light-square-double');
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const m = b.district === 'downtown' ? pick(SKY) : rng() < 0.5 ? pick(SKY) : pick(TOWER);
      const s = m.includes('sky') ? 14 : 12.5;
      const x = b.cx + qx * 12, z = b.cz + qz * 12;
      place(m, x, z, rng() < 0.5 ? face(qx, 0) : face(0, qz), s);
    }
    for (const sd of sides(b)) {
      const [x, z] = sidePoint(b, sd, 24, 2.0);
      prop('planter', x, z, face(sd.out[0], sd.out[1]), TILE * 0.9, 1.6);
    }
  }

  // houses with front yards, trees and driveways on the two z sides; trees along the x sides; parked cars in some driveways
  function buildSuburb(b) {
    streetLights(b, 'light-curved');
    const ss = sides(b);
    [ss[0], ss[1]].forEach((sd) => {
      for (const t of [12, 36]) {
        const m = pick(HOUSES);
        const s = Math.min(11, 19 / FP[m][0], 15 / FP[m][1]);
        const depth = FP[m][1] * s;
        const [x, z] = sidePoint(b, sd, t, 6 + depth / 2);
        place(m, x, z, face(sd.out[0], sd.out[1]), s);
        const dside = rng() < 0.5 ? -1 : 1;
        const [dx, dz] = sidePoint(b, sd, t + dside * 10.5, 3.6);
        if (rng() < 0.45) parked.push({ x: dx, z: dz, rot: face(sd.out[0], sd.out[1]) + Math.PI, kind: null });
        const [tx, tz] = sidePoint(b, sd, t - dside * 10.5, 3.2);
        prop(rng() < 0.5 ? 'tree-large' : 'tree-small', tx, tz, rng() * 6, TILE * 0.9, 0.5);
      }
    });
    for (const sd of [ss[2], ss[3]]) for (const t of [16, 32]) {
      const [x, z] = sidePoint(b, sd, t, 4);
      prop(rng() < 0.5 ? 'tree-large' : 'tree-small', x, z, rng() * 6, TILE * (0.8 + rng() * 0.3), 0.5);
    }
    if (b.kind === 'home') pois.home = { x: b.cx, z: b.z1 + 1.5, rot: 0, block: b };
  }

  // parks, the plaza and the stunt parks: grass, trees, planters and ramps
  function buildPark(b) {
    streetLights(b, 'light-curved-double');
    const n = b.kind === 'plaza' ? 6 : 14;
    for (let k = 0; k < n; k++) {
      const x = b.x0 + 5 + rng() * (LOT * TILE - 10), z = b.z0 + 5 + rng() * (LOT * TILE - 10);
      if (b.kind === 'stunt' && Math.abs(x - b.cx) < 14 && Math.abs(z - b.cz) < 14) continue;
      prop(rng() < 0.6 ? 'tree-large' : 'tree-small', x, z, rng() * 6, TILE * (0.8 + rng() * 0.4), 0.5);
    }
    if (b.kind === 'plaza') {
      for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) prop('planter', b.cx + dx, b.cz + dz, 0, TILE, 1.8);
      for (const [dx, dz] of [[0, -14], [0, 14], [-14, 0], [14, 0]]) objects.push({ m: pick(['detail-parasol-a', 'detail-parasol-b']), x: b.cx + dx, z: b.cz + dz, rot: 0, s: TILE, y: CURB });
    }
    if (b.kind === 'stunt' || b.kind === 'park') {
      // ramps: drive up and fly
      const list = b.kind === 'stunt' ? [[-12, 0, 0], [12, 0, Math.PI], [0, -12, Math.PI / 2], [0, 12, -Math.PI / 2]] : [[0, 0, rng() < 0.5 ? 0 : Math.PI / 2]];
      for (const [dx, dz, rot] of list) {
        const high = b.kind === 'stunt' && rng() < 0.5;
        objects.push({ m: high ? 'tile-slantHigh' : 'tile-slant', x: b.cx + dx, z: b.cz + dz, rot, s: TILE, y: CURB });
        ramps.push({ x: b.cx + dx, z: b.cz + dz, rot, len: TILE, w: TILE, h: (high ? 0.52 : 0.27) * TILE });
      }
    }
  }

  // a car park: rows of parked cars with lamps
  function buildParking(b, themed) {
    if (!themed) streetLights(b, 'light-square');
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      if (rng() < 0.4) continue;
      parked.push({ x: b.x0 + 8 + c * 6.4, z: b.z0 + 10 + r * 14, rot: r % 2 ? Math.PI : 0, kind: null });
    }
    for (const [dx, dz] of [[-20, -20], [20, -20], [-20, 20], [20, 20]]) {
      if (themed) decorT(b.cx + dx, b.cz + dz, 0);
      else prop('dumpster', b.cx + dx, b.cz + dz, 0, TILE * 0.9, 1.6);
    }
  }

  // ---------- the other cities: rows of shops, towers, houses with yards, parks, all from the city's own models ----------
  const scaleOf = (m, k = 1) => (own(m) ? k : TILE * k);
  function lampsT(b) {
    const m = THEME.lamp;
    for (const sd of sides(b)) {
      for (const t of [6, 30]) {
        const [x, z] = sidePoint(b, sd, t, 0.9);
        prop(m, x, z, face(sd.out[0], sd.out[1]) - (own(m) ? 0 : Math.PI / 2), scaleOf(m), 0.25);
        lights.push({ x: x + sd.out[0] * 3.2, z: z + sd.out[1] * 3.2 });
      }
    }
  }
  function treeT(x, z, big = 1) {
    const m = pick(THEME.trees);
    prop(m, x, z, rng() * 6, scaleOf(m, own(m) ? big : 0.85 * big), 0.5);
  }
  function decorT(x, z, rot) {
    if (!THEME.decor || !THEME.decor.length) { treeT(x, z); return; }
    const [m, s, r] = pick(THEME.decor);
    prop(m, x, z, rot, s, r);
  }
  // a model with its footprint turned so it fits `maxD` deep (quarter turn when that helps); returns [w, d, extraRot]
  function fit(m, maxD) {
    const f = FP[m];
    if (f[1] <= maxD) return [f[0], f[1], 0];
    if (f[0] <= maxD) return [f[1], f[0], Math.PI / 2];
    return null;
  }
  // buildings shoulder to shoulder along the two z sides, fronts to the street; the court between them gets parked cars
  function rowsT(b, list) {
    lampsT(b);
    const ss = sides(b);
    const maxD = 21.5;
    const spec = b.kind === 'hospital' || b.kind === 'police';
    [ss[0], ss[1]].forEach((sd, si) => {
      let t = 0.6 + rng() * 1.5, first = true;
      for (let guard = 0; guard < 24 && t < 46; guard++) {
        const room = LOT * TILE - 0.6 - t;
        const ok = list.filter((n) => { const g = fit(n, maxD); return g && g[0] <= room; });
        if (!ok.length) break;
        const m = pick(ok), [w, dd, extra] = fit(m, maxD);
        const [x, z] = sidePoint(b, sd, t + w / 2, 2.3 + dd / 2);
        place(m, x, z, face(sd.out[0], sd.out[1]) + extra, 1);
        if (spec && si === 1 && first) pois[b.kind] = { x, z: b.z1 + 1.5, rot: 0, block: b };
        first = false;
        t += w + 0.3 + rng() * 1.6;
      }
    });
    for (const sd of [ss[2], ss[3]]) {
      const [x, z] = sidePoint(b, sd, 24, 3);
      decorT(x, z, face(sd.out[0], sd.out[1]));
    }
    const vehicle = b.kind === 'hospital' ? 'ambulance' : b.kind === 'police' ? 'police' : null;
    for (let k = 0; k < 4; k++) {
      if (!vehicle && rng() < 0.45) continue;
      parked.push({ x: b.x0 + 9 + k * 10, z: b.cz, rot: Math.PI / 2 * (rng() < 0.5 ? 1 : -1), kind: vehicle });
    }
  }
  // four tall buildings, one in each quarter
  function towersT(b, list) {
    lampsT(b);
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const ok = list.filter((n) => FP[n][0] <= 21 && FP[n][1] <= 21);
      const m = pick(ok.length ? ok : list);
      place(m, b.cx + qx * 12, b.cz + qz * 12, rng() < 0.5 ? face(qx, 0) : face(0, qz), 1);
    }
    for (const sd of sides(b)) {
      const [x, z] = sidePoint(b, sd, 24, 2.0);
      decorT(x, z, face(sd.out[0], sd.out[1]));
    }
  }
  // two houses a side with yards, trees and driveways
  function housesT(b) {
    lampsT(b);
    const ss = sides(b);
    [ss[0], ss[1]].forEach((sd) => {
      for (const t of [12, 36]) {
        const m = pick(THEME.houses);
        const s = own(m) ? Math.min(1, 19 / FP[m][0], 15 / FP[m][1]) : Math.min(11, 19 / FP[m][0], 15 / FP[m][1]);
        const depth = FP[m][1] * s;
        const [x, z] = sidePoint(b, sd, t, 5 + depth / 2);
        place(m, x, z, face(sd.out[0], sd.out[1]), s);
        const dside = rng() < 0.5 ? -1 : 1;
        const [dx, dz] = sidePoint(b, sd, t + dside * 10.5, 3.6);
        if (rng() < 0.45) parked.push({ x: dx, z: dz, rot: face(sd.out[0], sd.out[1]) + Math.PI, kind: null });
        const [tx, tz] = sidePoint(b, sd, t - dside * 10.5, 3.2);
        treeT(tx, tz);
      }
    });
    for (const sd of [ss[2], ss[3]]) for (const t of [16, 32]) {
      const [x, z] = sidePoint(b, sd, t, 4);
      if (rng() < 0.5) treeT(x, z); else decorT(x, z, rng() * 6);
    }
    if (b.kind === 'home') pois.home = { x: b.cx, z: b.z1 + 1.5, rot: 0, block: b };
  }
  function parkT(b) {
    lampsT(b);
    const n = b.kind === 'plaza' ? 6 : 14;
    for (let k = 0; k < n; k++) {
      const x = b.x0 + 5 + rng() * (LOT * TILE - 10), z = b.z0 + 5 + rng() * (LOT * TILE - 10);
      if (b.kind === 'stunt' && Math.abs(x - b.cx) < 14 && Math.abs(z - b.cz) < 14) continue;
      if (rng() < 0.75) treeT(x, z, 0.9 + rng() * 0.3); else decorT(x, z, rng() * 6);
    }
    if (b.kind === 'plaza') for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) decorT(b.cx + dx, b.cz + dz, 0);
    if (b.kind === 'stunt' || b.kind === 'park') {
      const list = b.kind === 'stunt' ? [[-12, 0, 0], [12, 0, Math.PI], [0, -12, Math.PI / 2], [0, 12, -Math.PI / 2]] : [[0, 0, rng() < 0.5 ? 0 : Math.PI / 2]];
      for (const [dx, dz, rot] of list) {
        const high = b.kind === 'stunt' && rng() < 0.5;
        objects.push({ m: high ? 'tile-slantHigh' : 'tile-slant', x: b.cx + dx, z: b.cz + dz, rot, s: TILE, y: CURB });
        ramps.push({ x: b.cx + dx, z: b.cz + dz, rot, len: TILE, w: TILE, h: (high ? 0.52 : 0.27) * TILE });
      }
    }
  }
  function buildThemed(b) {
    const k = b.kind;
    if (k === 'park' || k === 'plaza' || k === 'stunt') { parkT(b); return; }
    if (k === 'parking') { lampsT(b); buildParking(b, true); return; }
    if (k === 'home' || (b.district === 'houses' && k !== 'hospital' && k !== 'police')) { housesT(b); return; }
    if (b.district === 'towers' && k === 'towers') { towersT(b, THEME.tall); return; }
    rowsT(b, THEME.rows);
  }

  for (let bj = 0; bj < NB; bj++) for (let bi = 0; bi < NB; bi++) {
    const d = Math.max(Math.abs(bi - C), Math.abs(bj - C));
    const x0 = tc(bi * STEP + 1) - TILE / 2, z0 = tc(bj * STEP + 1) - TILE / 2;
    const x1 = x0 + LOT * TILE, z1 = z0 + LOT * TILE;
    let district = d < 1 ? 'downtown' : d < 2 ? 'city' : d < 3 ? 'commercial' : 'suburb';
    if (NEON && bi >= 7 && bj <= 2 && d >= 3) district = 'industrial';
    if (!NEON) district = THEME.rings[Math.min(Math.floor(d), THEME.rings.length - 1)];
    const kind = special[`${bi},${bj}`] || district;
    const b = { bi, bj, x0, z0, x1, z1, kind, district, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    blocks.push(b);
    if (NEON) buildBlock(b);
    else buildThemed(b);
  }

  // traffic lights at the downtown crossroads
  if (NEON || THEME.signals) for (const n of nodes) {
    const dI = Math.abs(n.I - NB / 2), dJ = Math.abs(n.J - NB / 2);
    if (dI > 2 || dJ > 2) continue;
    for (const [sx, sz] of [[-1, -1], [1, 1]]) prop('traffic-light', n.x + sx * 6.6, n.z + sz * 6.6, face(-sx, -sz), TILE, 0.3);
  }

  // the city's edge: a wall of trees and invisible walls past the ring road
  const EDGE = tc(0) - TILE / 2, EDGE2 = tc(N - 1) + TILE / 2;
  for (let k = 0; k < 64; k++) {
    const t = EDGE + (k + 0.5) * (SIZE / 64);
    if (NEON) for (const [x, z] of [[t, EDGE - 4], [t, EDGE2 + 4], [EDGE - 4, t], [EDGE2 + 4, t]]) prop(k % 3 ? 'tree-large' : 'tree-small', x, z, k, TILE * 1.1, 0);
    else for (const [x, z] of [[t, EDGE - 4], [t, EDGE2 + 4], [EDGE - 4, t], [EDGE2 + 4, t]]) { const m = THEME.trees[k % THEME.trees.length]; prop(m, x, z, k, own(m) ? 1.3 : TILE * 1.1, 0); }
  }
  boxes.push({ x0: EDGE - 30, z0: EDGE - 30, x1: EDGE2 + 30, z1: EDGE - 1, h: 50, kind: 'w' });
  boxes.push({ x0: EDGE - 30, z0: EDGE2 + 1, x1: EDGE2 + 30, z1: EDGE2 + 30, h: 50, kind: 'w' });
  boxes.push({ x0: EDGE - 30, z0: EDGE - 30, x1: EDGE - 1, z1: EDGE2 + 30, h: 50, kind: 'w' });
  boxes.push({ x0: EDGE2 + 1, z0: EDGE - 30, x1: EDGE2 + 30, z1: EDGE2 + 30, h: 50, kind: 'w' });

  // ---------- lookups ----------
  // collision boxes by tile, for quick queries
  const grid = new Map();
  const cellOf = (v) => Math.floor(v / TILE);
  boxes.forEach((bx, idx) => {
    for (let gx = cellOf(bx.x0); gx <= cellOf(bx.x1); gx++) for (let gz = cellOf(bx.z0); gz <= cellOf(bx.z1); gz++) {
      if (Math.abs(gx) > 40 || Math.abs(gz) > 40) continue;
      const key = gx * 1000 + gz;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(idx);
    }
  });
  const seen = new Set();
  function boxesNear(x, z, r) {
    const out = [];
    seen.clear();
    for (let gx = cellOf(x - r); gx <= cellOf(x + r); gx++) for (let gz = cellOf(z - r); gz <= cellOf(z + r); gz++) {
      const l = grid.get(gx * 1000 + gz);
      if (l) for (const i of l) if (!seen.has(i)) { seen.add(i); out.push(boxes[i]); }
    }
    // the outer walls are huge: always test them near the edge
    if (x - r < EDGE + 2 || x + r > EDGE2 - 2 || z - r < EDGE + 2 || z + r > EDGE2 - 2) for (const b of boxes) if (b.kind === 'w' && !out.includes(b)) out.push(b);
    return out;
  }
  const tileOf = (v) => Math.round(v / TILE + HALF);
  function onRoad(x, z) { return isRoad(tileOf(x), tileOf(z)); }
  // the ground's height: 0 on roads, the kerb on blocks, more on ramps
  function groundY(x, z) {
    let y = onRoad(x, z) ? ROAD_Y : CURB;
    for (const r of ramps) {
      const dx = x - r.x, dz = z - r.z;
      const c = Math.cos(r.rot), s = Math.sin(r.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c; // into the ramp's frame (it rises along its +x)
      if (Math.abs(lx) <= r.len / 2 && Math.abs(lz) <= r.w / 2) y = Math.max(y, CURB + (lx + r.len / 2) / r.len * r.h);
    }
    return y;
  }
  function blockAt(x, z) {
    for (const b of blocks) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
    return null;
  }
  // a point on a sidewalk ring (people walk around blocks, 2 m in from the kerb)
  function sidewalkRing(b) {
    const i = 2.2;
    return [[b.x0 + i, b.z0 + i], [b.x1 - i, b.z0 + i], [b.x1 - i, b.z1 - i], [b.x0 + i, b.z1 - i]];
  }
  // the lane point on a road edge between two nodes, t = 0..1
  function lanePoint(a, b, t) {
    const A = nodes[a], B = nodes[b];
    const dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z);
    // right-hand traffic: the lane is on the right of the direction of travel
    const rx = -dz, rz = dx;
    return { x: A.x + (B.x - A.x) * t + rx * LANE, z: A.z + (B.z - A.z) * t + rz * LANE, dx, dz };
  }
  // the default spot (lane) to drop a car near a point
  function roadSpotNear(x, z) {
    const n = nearestNode(x, z);
    let best = null, bd = 1e9;
    for (const m of n.nb) {
      for (const t of [0.3, 0.5, 0.7]) {
        const p = lanePoint(n.id, m, t);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) { bd = d; best = { x: p.x, z: p.z, rot: Math.atan2(p.dx, p.dz), from: n.id, to: m, t }; }
      }
    }
    return best;
  }

  window.NDT_CITY = {
    THEME, NEON, TILE, LOT, NB, N, STEP, SIZE, LANE, CURB, ROAD_Y, EDGE, EDGE2, tc,
    tiles, objects, boxes, ramps, parked, blocks, pois, nodes, lights, FP,
    nodeId, nearestNode, path, boxesNear, onRoad, groundY, blockAt, sidewalkRing, lanePoint, roadSpotNear, seeded,
  };
})();
