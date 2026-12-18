// Neon Jigsaw: the cutting rules. A picture of W x H world units is cut into cols x rows pieces with round tabs; every inner edge is
// shared by two pieces (one gets the tab, the other the hole). Also used by scripts/jigsaw_sim.js in node.
(function () {
  'use strict';

  function seeded(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // the grid for about n pieces of a picture with this aspect (width / height), with pieces as square as possible
  function grid(n, aspect) {
    let best = null;
    for (let rows = 2; rows <= 14; rows++) {
      for (let cols = 2; cols <= 16; cols++) {
        const cell = (aspect * rows) / cols; // the width of a piece over its height
        const score = Math.abs(cols * rows - n) * 1.5 + Math.abs(Math.log(cell)) * 6;
        if (!best || score < best.score) best = { cols, rows, score };
      }
    }
    return { cols: best.cols, rows: best.rows };
  }

  // one tab edge from a to b (10 points: 3 cubic curves), its tab on the side of the normal times flip
  function tabEdge(ax, ay, bx, by, size, flip, rng) {
    const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy * flip, ny = ux * flip;
    const t = 0.1, j = 0.045, r = () => (rng() * 2 - 1) * j;
    const a = r(), b = r(), c = r(), d = r(), e = r();
    // along the edge (fraction of L), across it (fraction of size)
    const P = [[0, 0], [0.2, a], [0.5 + b + d, -t + c], [0.5 - t + b, t + c], [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c],
      [0.5 + t + b, t + c], [0.5 + b + d, -t + c], [0.8, e], [1, 0]];
    return P.map(([l, w]) => [ax + ux * l * L + nx * w * size, ay + uy * l * L + ny * w * size]);
  }

  // the whole cut: edges, and for every piece its outline (picture coordinates: x right, y up, the picture from (0,0) to (W,H))
  function cut(cols, rows, W, H, seed) {
    const rng = seeded(seed);
    const cw = W / cols, ch = H / rows, size = Math.min(cw, ch);
    const top = (r) => H - r * ch; // y of the line above row r
    // h[r][c]: the line above row r (r = 1 .. rows-1), from left to right; v[r][c]: the line left of column c, from top to bottom
    const h = [], v = [];
    for (let r = 1; r < rows; r++) { h[r] = []; for (let c = 0; c < cols; c++) h[r][c] = tabEdge(c * cw, top(r), (c + 1) * cw, top(r), size, rng() < 0.5 ? 1 : -1, rng); }
    for (let r = 0; r < rows; r++) { v[r] = []; for (let c = 1; c < cols; c++) v[r][c] = tabEdge(c * cw, top(r), c * cw, top(r + 1), size, rng() < 0.5 ? 1 : -1, rng); }
    const pieces = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = c * cw, x1 = (c + 1) * cw, y0 = top(r), y1 = top(r + 1);
        // clockwise from the top left corner: top, right, bottom, left; each side either a straight line or a tab edge
        const sides = [
          r === 0 ? [[x0, y0], [x1, y0]] : h[r][c],
          c === cols - 1 ? [[x1, y0], [x1, y1]] : v[r][c + 1],
          r === rows - 1 ? [[x1, y1], [x0, y1]] : h[r + 1][c].slice().reverse(),
          c === 0 ? [[x0, y1], [x0, y0]] : v[r][c].slice().reverse(),
        ];
        const edge = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
        pieces.push({ i: r * cols + c, r, c, cx: x0 + cw / 2, cy: y0 - ch / 2, sides, edge, corner: (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1) });
      }
    }
    return { cols, rows, W, H, cw, ch, pieces };
  }

  // places for the loose pieces: a shuffled grid of slots in the given rectangles (x0, z0, x1, z1), jittered; more pieces than
  // slots stack on top of each other
  function scatter(n, rects, cell, seed) {
    const rng = seeded(seed), slots = [];
    for (const R of rects) {
      const nx = Math.max(1, Math.floor((R.x1 - R.x0) / cell)), nz = Math.max(1, Math.floor((R.z1 - R.z0) / cell));
      const sx = (R.x1 - R.x0) / nx, sz = (R.z1 - R.z0) / nz;
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) slots.push([R.x0 + (i + 0.5) * sx, R.z0 + (k + 0.5) * sz, sx, sz]);
    }
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const out = [];
    for (let i = 0; i < n; i++) {
      const [x, z, sx, sz] = slots[i % slots.length], layer = Math.floor(i / slots.length);
      out.push({ x: x + (rng() - 0.5) * sx * (layer ? 0.6 : 0.3), z: z + (rng() - 0.5) * sz * (layer ? 0.6 : 0.3), turn: (rng() - 0.5) * 0.5 });
    }
    return out;
  }

  const api = { seeded, grid, cut, tabEdge, scatter };
  (typeof window !== 'undefined' ? window : globalThis).NJG_CORE = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
