// Neon Bubble Pop: the rules without any graphics (also used by scripts/bubble_sim.js in Node).
// The board is a hex grid of orbs, COLS wide; rows alternate between COLS and COLS - 1 cells. One orb is 1 unit wide.
// x runs from -COLS/2 to COLS/2, the top of the board is y = 0 and rows go down (negative y). The launcher sits below the dead line.
(function (root) {
  'use strict';
  const COLS = 11, R = 0.5, H = Math.sqrt(3) / 2, W = COLS, DEAD = 13, LAUNCH_Y = -(DEAD * H) - 1.6;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function seeded(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // ---------- the grid ----------
  // a cell: null, or { k: 'orb' | 'bomb' | 'rainbow' | 'stone' | 'boss', col, critter }
  // G.par flips when the ceiling drops one row, so that the rows keep their places on screen
  const indent = (G, r) => (r + G.par) & 1;
  const rowLen = (G, r) => COLS - indent(G, r);
  const cellX = (G, r, c) => -W / 2 + R + c + indent(G, r) * R;
  const cellY = (G, r) => -R - r * H - G.top;
  const get = (G, r, c) => (r >= 0 && r < G.cells.length && c >= 0 && c < rowLen(G, r) ? G.cells[r][c] : null);
  function neighbours(G, r, c) {
    const out = [[r, c - 1], [r, c + 1]], i = indent(G, r);
    for (const rr of [r - 1, r + 1]) for (const cc of i ? [c, c + 1] : [c - 1, c]) out.push([rr, cc]);
    return out.filter(([rr, cc]) => rr >= 0 && cc >= 0 && cc < rowLen(G, rr));
  }
  function ensureRows(G, n) { while (G.cells.length < n) G.cells.push(new Array(rowLen(G, G.cells.length)).fill(null)); }
  function each(G, f) { G.cells.forEach((row, r) => row.forEach((cell, c) => { if (cell) f(cell, r, c); })); }
  const count = (G, test = () => true) => { let n = 0; each(G, (cell) => { if (test(cell)) n++; }); return n; };
  // the colours still on the board: the launcher only loads these
  function colours(G) {
    const s = new Set();
    each(G, (cell) => { if (cell.k === 'orb') s.add(cell.col); });
    return [...s].sort((a, b) => a - b);
  }
  function lowestRow(G) { let lo = -1; each(G, (cell, r) => { if (r > lo) lo = r; }); return lo; }

  // ---------- making a board ----------
  const SHAPES = ['full', 'pyramid', 'valley', 'stripes', 'checker', 'holes', 'columns', 'diamond', 'zigzag', 'heart'];
  function shapeHas(shape, r, c, len, rows) {
    const mid = (len - 1) / 2, d = Math.abs(c - mid);
    switch (shape) {
      case 'pyramid': return d <= (r + 1) * 0.75 + 0.5;
      case 'valley': return d >= mid - (rows - r) * 0.9 - 0.5 || r < 2;
      case 'columns': return (Math.floor(c / 2) % 2 === 0) || r < 2;
      case 'holes': return !((r % 3 === 1) && (c % 4 === 2));
      case 'diamond': return d <= Math.min(r, rows - 1 - r) * 1.1 + 1.6 || r === 0;
      case 'zigzag': return Math.abs(((c + r * 2) % 10) - 5) < 3.6 || r < 1;
      case 'heart': return r < 2 ? d > 0.8 || r > 0 : d <= mid - (r - 2) * 0.85 + 0.6;
      default: return true;
    }
  }
  function colourFor(shape, r, c, nCol, rng) {
    if (shape === 'stripes') return (r + Math.floor(rng() * 1.25)) % nCol;
    if (shape === 'checker') return (Math.floor(c / 2) + Math.floor(r / 2) + (rng() < 0.15 ? 1 : 0)) % nCol;
    return Math.floor(rng() * nCol);
  }
  // spec: { rows, colours, shape, bombs, rainbows, stones, critters, boss, drop, blocks, seed }
  function create(spec) {
    const rng = seeded(spec.seed || 1);
    const G = { cells: [], par: 0, top: 0, shots: 0, score: 0, popped: 0, dropped: 0, freed: 0, critters: 0, combo: 0, blocks: [], boss: null, spec, rng };
    const rows = spec.rows || 6, nCol = clamp(spec.colours || 4, 2, 6), shape = spec.shape || 'full';
    ensureRows(G, rows);
    for (let r = 0; r < rows; r++) {
      const len = rowLen(G, r);
      for (let c = 0; c < len; c++) {
        if (!shapeHas(shape, r, c, len, rows)) continue;
        let col = colourFor(shape, r, c, nCol, rng);
        // small clumps of the same colour make it fair: copy a neighbour above or to the left now and then
        if (shape !== 'stripes' && shape !== 'checker' && rng() < (spec.clump == null ? 0.3 : spec.clump)) {
          const nb = neighbours(G, r, c).filter(([rr, cc]) => (rr < r || (rr === r && cc < c)) && get(G, rr, cc));
          if (nb.length) col = get(G, ...nb[Math.floor(rng() * nb.length)]).col;
        }
        G.cells[r][c] = { k: 'orb', col };
      }
    }
    // the boss sits at the top in the middle; orbs hang from it as from the ceiling
    if (spec.boss) {
      G.boss = { hp: spec.boss, max: spec.boss, r: 0, c: 4, kind: spec.bossKind || 0, every: spec.bossEvery || 4 };
      for (const [r, c] of bossCells(G)) G.cells[r][c] = { k: 'boss' };
    }
    const free = () => { const list = []; each(G, (cell, r, c) => { if (cell.k === 'orb' && !cell.critter) list.push([r, c, cell]); }); return list; };
    const place = (n, f, test = () => true) => {
      for (let i = 0; i < n; i++) {
        const list = free().filter(([r, c]) => test(r, c));
        if (!list.length) return;
        const [r, c, cell] = list[Math.floor(rng() * list.length)];
        f(cell, r, c);
      }
    };
    place(spec.stones || 0, (cell) => { cell.k = 'stone'; delete cell.col; }, (r) => r > 0);
    place(spec.bombs || 0, (cell) => { cell.k = 'bomb'; delete cell.col; }, (r) => r > 0);
    place(spec.rainbows || 0, (cell) => { cell.k = 'rainbow'; delete cell.col; });
    place(spec.critters || 0, (cell) => { cell.critter = 1 + Math.floor(rng() * 5); }, (r) => r >= 1);
    G.critters = count(G, (cell) => !!cell.critter);
    for (let i = 0; i < (spec.blocks || 0); i++) G.blocks.push({ y: -(rows + 2.6 + i * 2.2) * H, w: 2.2, amp: 3.2, ph: i * 2.1 + rng() * 2, speed: 0.8 + i * 0.25 });
    return G;
  }
  function bossCells(G) {
    const b = G.boss, out = [];
    for (let r = b.r; r < b.r + 2; r++) for (let c = b.c; c < b.c + 3 - (r - b.r); c++) out.push([r, c]);
    return out;
  }
  // where a moving block is: it slides a step between shots, so the aim guide is always right
  const blockX = (b, shots) => Math.sin(shots * b.speed + b.ph) * b.amp;

  // ---------- a shot ----------
  // the path of an orb fired from (x0, y0) at angle a (0 = straight up, + = right); returns the points (bounces) and the cell it sticks to
  function trace(G, a, x0 = 0, y0 = LAUNCH_Y) {
    const pts = [[x0, y0]], step = 0.06, lim = W / 2 - R;
    let x = x0, y = y0, vx = Math.sin(a), vy = Math.cos(a), hitBlock = -1;
    for (let i = 0; i < 3000; i++) {
      x += vx * step; y += vy * step;
      if (x < -lim) { x = -lim * 2 - x; vx = -vx; pts.push([-lim, y]); } else if (x > lim) { x = lim * 2 - x; vx = -vx; pts.push([lim, y]); }
      for (let k = 0; k < G.blocks.length; k++) { // the moving blocks bounce the orb back
        const b = G.blocks[k], bx = blockX(b, G.shots), hw = b.w / 2 + R * 0.85, hh = 0.3 + R * 0.85;
        if (Math.abs(x - bx) < hw && Math.abs(y - b.y) < hh) {
          const ox = hw - Math.abs(x - bx), oy = hh - Math.abs(y - b.y);
          if (oy < ox) { vy = -vy; y += Math.sign(y - b.y || 1) * oy; } else { vx = -vx; x += Math.sign(x - bx || 1) * ox; }
          pts.push([x, y]);
          hitBlock = k;
        }
      }
      if (vy < 0 && y < y0 - 0.5) return { pts: pts.concat([[x, y]]), cell: null, lost: true, hitBlock }; // bounced back down: wasted
      const top = cellY(G, 0) + R;
      let hit = y >= top - 0.02;
      if (!hit) {
        const rr = Math.round((-y - R - G.top) / H);
        for (let r = Math.max(0, rr - 1); r <= rr + 1 && !hit; r++) {
          if (r >= G.cells.length) continue;
          const cy = cellY(G, r);
          for (let c = 0; c < rowLen(G, r); c++) {
            if (!G.cells[r][c]) continue;
            const dx = cellX(G, r, c) - x, dy = cy - y;
            if (dx * dx + dy * dy < 0.82 * 0.82) { hit = true; break; }
          }
        }
      }
      if (hit) {
        const cell = snap(G, x, y);
        pts.push([x, y]);
        return { pts, cell, hitBlock, end: [x, y] };
      }
    }
    return { pts, cell: null, lost: true };
  }
  // the empty cell nearest to where the orb stopped, touching the ceiling or another orb
  function snap(G, x, y) {
    let best = null, bd = 1e9;
    const rr = Math.max(0, Math.round((-y - R - G.top) / H));
    for (let r = Math.max(0, rr - 1); r <= rr + 1; r++) {
      ensureRows(G, r + 1);
      for (let c = 0; c < rowLen(G, r); c++) {
        if (G.cells[r][c]) continue;
        if (r > 0 && !neighbours(G, r, c).some(([a, b]) => get(G, a, b))) continue;
        const d = (cellX(G, r, c) - x) ** 2 + (cellY(G, r) - y) ** 2;
        if (d < bd) { bd = d; best = [r, c]; }
      }
    }
    if (!best && rr > 0) return snap(G, x, y + H); // nothing to stick to here: try a row higher
    return best;
  }

  // ---------- what a shot does ----------
  // kind: 'orb' (with col), 'bomb' or 'rainbow'; returns every change, in order, for the animation
  function place(G, r, c, shot) {
    ensureRows(G, r + 1);
    const ev = { at: [r, c], pop: [], drop: [], blast: [], boss: 0, freed: 0, points: 0, rainbowCol: null };
    G.shots++;
    let col = shot.col;
    if (shot.kind === 'rainbow') { // takes the colour that makes the biggest group
      let best = -1, size = 0;
      for (const k of new Set(neighbours(G, r, c).map(([a, b]) => get(G, a, b)).filter((x) => x && x.k === 'orb').map((x) => x.col))) {
        G.cells[r][c] = { k: 'orb', col: k };
        const n = group(G, r, c).length;
        if (n > size) { size = n; best = k; }
      }
      col = best < 0 ? Math.floor(G.rng() * 4) : best;
      ev.rainbowCol = col;
    }
    G.cells[r][c] = shot.kind === 'bomb' ? { k: 'bomb' } : { k: 'orb', col };
    const gone = new Set(), key = (a, b) => a + ',' + b;
    const boom = (a, b) => { // a bomb clears everything round it (stones too), and sets off other bombs
      const q = [[a, b]];
      gone.add(key(a, b));
      while (q.length) {
        const [br, bc] = q.shift(), bx = cellX(G, br, bc), by = cellY(G, br);
        ev.blast.push([br, bc]);
        for (let rr = br - 2; rr <= br + 2; rr++) for (let cc = bc - 2; cc <= bc + 2; cc++) {
          const cell = get(G, rr, cc);
          if (!cell || cell.k === 'boss' || gone.has(key(rr, cc))) continue;
          if ((cellX(G, rr, cc) - bx) ** 2 + (cellY(G, rr) - by) ** 2 > 1.75 * 1.75) continue;
          gone.add(key(rr, cc));
          if (cell.k === 'bomb') q.push([rr, cc]); else ev.pop.push([rr, cc, cell]);
        }
      }
    };
    if (shot.kind === 'bomb') boom(r, c);
    else {
      const g = group(G, r, c);
      if (g.length >= 3) {
        for (const [a, b] of g) { gone.add(key(a, b)); ev.pop.push([a, b, G.cells[a][b]]); }
        // bombs next to a popped group go off
        for (const [a, b] of g) for (const [na, nb] of neighbours(G, a, b)) { const cell = get(G, na, nb); if (cell && cell.k === 'bomb' && !gone.has(key(na, nb))) boom(na, nb); }
      }
    }
    // the boss: hurt by every orb popped next to it, and by a direct hit
    if (G.boss) {
      const bset = new Set(bossCells(G).map(([a, b]) => key(a, b)));
      const touches = (a, b) => neighbours(G, a, b).some(([x, y]) => bset.has(key(x, y)));
      if (touches(r, c) && (gone.size || shot.kind === 'bomb')) ev.boss += 2;
      for (const [a, b] of ev.pop) if (touches(a, b)) ev.boss += 1;
      for (const [a, b] of ev.blast) if (touches(a, b)) ev.boss += 2;
    }
    for (const [a, b] of ev.pop) G.cells[a][b] = null;
    for (const [a, b] of ev.blast) G.cells[a][b] = null;
    // everything no longer hanging from the ceiling (or the boss) falls
    const seen = new Set(), q = [];
    for (let cc = 0; cc < rowLen(G, 0); cc++) if (get(G, 0, cc)) { seen.add(key(0, cc)); q.push([0, cc]); }
    while (q.length) {
      const [a, b] = q.pop();
      for (const [na, nb] of neighbours(G, a, b)) if (get(G, na, nb) && !seen.has(key(na, nb))) { seen.add(key(na, nb)); q.push([na, nb]); }
    }
    each(G, (cell, a, b) => { if (!seen.has(key(a, b))) { ev.drop.push([a, b, cell]); G.cells[a][b] = null; } });
    // points: popped orbs, then a bonus that grows fast with the number that fall
    const nPop = ev.pop.length + ev.blast.length, nDrop = ev.drop.length;
    ev.freed = [...ev.pop, ...ev.drop].filter(([, , cell]) => cell && cell.critter).length;
    G.combo = nPop ? G.combo + 1 : 0;
    ev.points = nPop * 10 * Math.min(4, G.combo || 1) + nDrop * 20 + (nDrop >= 4 ? nDrop * nDrop * 3 : 0) + ev.freed * 250 + ev.boss * 60;
    G.score += ev.points;
    G.popped += nPop;
    G.dropped += nDrop;
    G.freed += ev.freed;
    if (G.boss && ev.boss) G.boss.hp = Math.max(0, G.boss.hp - ev.boss);
    ev.combo = G.combo;
    trim(G);
    return ev;
  }
  // a group of the same colour: rainbow orbs on the board join any group
  function group(G, r, c) {
    const start = get(G, r, c);
    if (!start || start.k !== 'orb') return [];
    const col = start.col, seen = new Set([r + ',' + c]), out = [[r, c]], q = [[r, c]];
    while (q.length) {
      const [a, b] = q.pop();
      for (const [na, nb] of neighbours(G, a, b)) {
        const cell = get(G, na, nb), k = na + ',' + nb;
        if (!cell || seen.has(k)) continue;
        if ((cell.k === 'orb' && cell.col === col) || cell.k === 'rainbow') { seen.add(k); out.push([na, nb]); q.push([na, nb]); }
      }
    }
    return out;
  }
  function trim(G) { while (G.cells.length && G.cells[G.cells.length - 1].every((x) => !x)) G.cells.pop(); }
  // the ceiling comes down one row; endless mode also adds a new row of orbs at the top
  function dropCeiling(G, fill) {
    if (!fill) { G.top += H; return; } // levels: nothing new, the ceiling and everything on it move down a row
    G.par ^= 1;
    const row = new Array(rowLen(G, 0)).fill(null);
    for (let c = 0; c < row.length; c++) row[c] = { k: 'orb', col: fill(c) };
    G.cells.unshift(row);
  }
  // in levels, the ceiling is a line that moves down: rows below it count for the dead line
  const deadRow = (G) => DEAD - Math.round(G.top / H);
  const lost = (G) => lowestRow(G) >= deadRow(G);
  const cleared = (G) => !count(G, (cell) => cell.k !== 'boss');
  // the boss strikes back: it fires orbs onto the board
  function bossAttack(G) {
    const out = [], cols = colours(G).length ? colours(G) : [0, 1, 2];
    const n = 2 + Math.floor(G.rng() * 2);
    for (let i = 0; i < n; i++) {
      const spots = [];
      each(G, (cell, r, c) => { for (const [a, b] of neighbours(G, r, c)) if (!get(G, a, b) && a < deadRow(G) - 2) spots.push([a, b]); });
      if (!spots.length) break;
      const [a, b] = spots[Math.floor(G.rng() * spots.length)];
      ensureRows(G, a + 1);
      if (G.cells[a][b]) continue;
      G.cells[a][b] = { k: 'orb', col: cols[Math.floor(G.rng() * cols.length)] };
      out.push([a, b, G.cells[a][b]]);
    }
    return out;
  }

  // ---------- after each shot ----------
  // the ceiling drops every spec.drop shots, the boss strikes every few shots
  function turnEnd(G) {
    const sp = G.spec, ev = { ceiling: false, attack: [] };
    if (sp.drop && G.shots % sp.drop === 0) { dropCeiling(G); ev.ceiling = true; }
    if (G.boss && G.boss.hp > 0 && G.shots % G.boss.every === 0) ev.attack = bossAttack(G);
    return ev;
  }
  // 'win', 'lose' or null; left = shots left
  function result(G, kind, left) {
    const win = kind === 'boss' ? G.boss.hp <= 0 : kind === 'free' ? G.freed >= G.critters : cleared(G);
    if (win) return 'win';
    if (lost(G) || left <= 0) return 'lose';
    return null;
  }
  // a win: every shot left is worth 150, and whatever is still on the board falls for 20 each
  const winBonus = (G, left) => left * 150 + count(G, (c) => c.k !== 'boss') * 20;

  // ---------- the launcher's next orbs ----------
  function nextShot(G, specials) {
    const cols = colours(G), rng = G.rng;
    if (specials && specials.bomb && rng() < specials.bomb) return { kind: 'bomb' };
    if (specials && specials.rainbow && rng() < specials.rainbow) return { kind: 'rainbow' };
    return { kind: 'orb', col: cols.length ? cols[Math.floor(rng() * cols.length)] : Math.floor(rng() * 4) };
  }

  // ---------- a bot, to balance the levels ----------
  // skill 0..1: looks at more angles and makes fewer mistakes as it rises
  function copy(G) {
    return Object.assign({}, G, { cells: G.cells.map((row) => row.map((x) => (x ? Object.assign({}, x) : null))), boss: G.boss && Object.assign({}, G.boss), rng: () => 0.5 });
  }
  function botAim(G, shot, skill, rng) {
    const n = Math.round(24 + skill * 56);
    let best = 0, bv = -1e9;
    for (let i = 0; i < n; i++) {
      const a = (-1.35 + 2.7 * (i + rng() * 0.5) / n);
      const t = trace(G, a);
      if (!t.cell) continue;
      const H2 = copy(G), ev = place(H2, t.cell[0], t.cell[1], shot);
      let v = ev.pop.length * 3 + ev.blast.length * 3 + ev.drop.length * 5 + ev.freed * 12 + ev.boss * 6 - t.cell[0] * 0.15;
      if (!ev.pop.length && !ev.blast.length) { // a good spot to wait: next to the same colour
        v = neighbours(H2, ...t.cell).filter(([a, b]) => { const c = get(H2, a, b); return c && c.k === 'orb' && shot.kind === 'orb' && c.col === shot.col; }).length * 0.8 - t.cell[0] * 0.3;
      }
      v += (rng() - 0.5) * (1 - skill) * 6;
      if (v > bv) { bv = v; best = a; }
    }
    return best + (rng() - 0.5) * (1 - skill) * 0.04;
  }

  const api = { COLS, R, H, W, DEAD, LAUNCH_Y, SHAPES, clamp, seeded, indent, rowLen, cellX, cellY, get, neighbours, each, count, colours, lowestRow, create, bossCells, blockX, trace, snap, place, group, trim, dropCeiling, deadRow, lost, cleared, bossAttack, nextShot, copy, botAim, turnEnd, result, winBonus };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BUB = api;
})(typeof window !== 'undefined' ? window : globalThis);
