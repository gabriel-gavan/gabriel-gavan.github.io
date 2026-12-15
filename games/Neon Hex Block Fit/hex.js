// Neon Hex Block Fit: the hexagon board and its pieces, without any graphics (main.js draws them; scripts can test them in Node).
// The board is a hexagon of radius 4: 61 cells in axial coordinates (q, r), with s = -q - r. Tiles are flat-topped.
// A line is every cell with the same q, the same r or the same s: 27 lines, 5 to 9 cells long. A full line is cleared.
(function (root) {
  'use strict';
  const R = 4;
  const CELLS = []; // index -> { q, r }
  const INDEX = new Map(); // 'q,r' -> index
  for (let q = -R; q <= R; q++) {
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) {
      INDEX.set(q + ',' + r, CELLS.length);
      CELLS.push({ q, r });
    }
  }
  const COUNT = CELLS.length;
  const at = (q, r) => { const i = INDEX.get(q + ',' + r); return i == null ? -1 : i; };

  // the 27 lines, each a list of cell indices in order along the line
  const LINES = [];
  const LINES_OF = CELLS.map(() => []);
  for (let axis = 0; axis < 3; axis++) {
    for (let v = -R; v <= R; v++) {
      const line = [];
      CELLS.forEach((c, i) => { const k = axis === 0 ? c.q : axis === 1 ? c.r : -c.q - c.r; if (k === v) line.push(i); });
      line.sort((a, b) => (axis === 0 ? CELLS[a].r - CELLS[b].r : CELLS[a].q - CELLS[b].q));
      for (const i of line) LINES_OF[i].push(LINES.length);
      LINES.push({ axis, v, cells: line });
    }
  }

  // the six neighbours in axial coordinates
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

  // flat-topped hexes: x along the board's width, z down the screen. size = centre-to-corner distance
  function toXZ(q, r, size) { return { x: size * 1.5 * q, z: size * Math.sqrt(3) * (r + q / 2) }; }
  function fromXZ(x, z, size) { // fractional axial, rounded to the nearest hex
    const q = (2 / 3) * x / size, r = (-1 / 3 * x + Math.sqrt(3) / 3 * z) / size;
    return roundAxial(q, r);
  }
  function roundAxial(q, r) {
    const s = -q - r;
    let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
    return { q: rq, r: rr };
  }

  // every fixed polyhex of 1 to 4 cells (1 + 3 + 11 + 44 shapes), each moved so its first cell is (0, 0)
  function norm(cells) {
    const sorted = cells.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const [q0, r0] = sorted[0];
    return sorted.map(([q, r]) => [q - q0, r - r0]);
  }
  const keyOf = (cells) => cells.map((c) => c.join(',')).join(';');
  const SHAPES = [];
  let level = [[[0, 0]]];
  for (let size = 1; size <= 4; size++) {
    const seen = new Map();
    for (const cells of level) seen.set(keyOf(norm(cells)), norm(cells));
    // weights: small pieces are rare, so the tray is mostly threes and fours
    const w = { 1: 4, 2: 3, 3: 2, 4: 0.6 }[size];
    for (const cells of seen.values()) SHAPES.push(makeShape(cells, w));
    if (size === 4) break;
    const next = [];
    for (const cells of seen.values()) {
      const have = new Set(cells.map((c) => c.join(',')));
      for (const [q, r] of cells) for (const [dq, dr] of DIRS) {
        const k = (q + dq) + ',' + (r + dr);
        if (!have.has(k)) next.push(cells.concat([[q + dq, r + dr]]));
      }
    }
    level = next;
  }
  function makeShape(cells, w) {
    // the centre of the piece (in the same units as toXZ with size 1), used to hold it by its middle
    let cx = 0, cz = 0;
    for (const [q, r] of cells) { const p = toXZ(q, r, 1); cx += p.x; cz += p.z; }
    cx /= cells.length; cz /= cells.length;
    let span = 0;
    for (const [q, r] of cells) { const p = toXZ(q, r, 1); span = Math.max(span, Math.hypot(p.x - cx, p.z - cz)); }
    return { cells, w, n: cells.length, cx, cz, span };
  }
  const SHAPE_W = SHAPES.reduce((a, s) => a + s.w, 0);

  // the cells a shape would cover with its first cell at (q, r), or null if any is off the board or taken
  function cover(occ, sh, q, r) {
    const out = [];
    for (const [dq, dr] of sh.cells) {
      const i = at(q + dq, r + dr);
      if (i < 0 || occ(i)) return null;
      out.push(i);
    }
    return out;
  }
  function placements(occ, sh) {
    const out = [];
    for (const c of CELLS) { const cov = cover(occ, sh, c.q, c.r); if (cov) out.push({ q: c.q, r: c.r, cells: cov }); }
    return out;
  }
  const fitsAnywhere = (occ, sh) => CELLS.some((c) => cover(occ, sh, c.q, c.r));
  // the lines that are full when the cells in `extra` are filled too
  function fullLines(occ, extra) {
    const set = extra ? new Set(extra) : null;
    const out = [];
    for (let k = 0; k < LINES.length; k++) if (LINES[k].cells.every((i) => occ(i) || (set && set.has(i)))) out.push(k);
    return out;
  }

  const api = { R, CELLS, COUNT, INDEX, at, LINES, LINES_OF, DIRS, toXZ, fromXZ, roundAxial, SHAPES, SHAPE_W, cover, placements, fitsAnywhere, fullLines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NHEX_CORE = api;
})(typeof window !== 'undefined' ? window : this);
