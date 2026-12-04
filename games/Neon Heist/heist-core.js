/* Neon Heist rules, solver and level generator.
   Used by index.html (window.HeistCore) and by Node tests (module.exports).

   Level format:
     map    rows of text: # wall · . floor · S start · E exit · $ loot · a/b lasers
            (a is on during turns 0-1 of every 4, b during turns 2-3)
     guards [{ path: [[x,y], ...], loop }]  walk the path; loop = circuit, otherwise back and forth
     cams   [{ x, y, dirs: ["U","R",...], every }]  turn to the next direction every `every` turns
     walls  [[x,y], ...]  extra wall tiles (the camera mounts) */
(function (root) {
  "use strict";
  var DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function lcm(a, b) { return a / gcd(a, b) * b; }

  function compile(def) {
    var grid = def.map.map(function (r) { return r.split(""); });
    (def.walls || []).forEach(function (w) { grid[w[1]][w[0]] = "#"; });
    var H = grid.length, W = grid[0].length, start = null, exit = null, loot = [];
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var c = grid[y][x];
      if (c === "S") { start = [x, y]; grid[y][x] = "."; }
      else if (c === "E") { exit = [x, y]; grid[y][x] = "."; }
      else if (c === "$") { loot.push([x, y]); grid[y][x] = "."; }
    }
    var guards = (def.guards || []).map(function (g) {
      var tiles = [], pts = g.loop ? g.path.concat([g.path[0]]) : g.path;
      for (var i = 0; i < pts.length - 1; i++) {
        var px = pts[i][0], py = pts[i][1], tx = pts[i + 1][0], ty = pts[i + 1][1];
        while (px !== tx || py !== ty) { tiles.push([px, py]); px += Math.sign(tx - px); py += Math.sign(ty - py); }
      }
      if (!g.loop) { tiles.push(pts[pts.length - 1]); for (var k = tiles.length - 2; k > 0; k--) tiles.push(tiles[k]); }
      return { route: tiles };
    });
    var cams = (def.cams || []).map(function (c) { return { x: c.x, y: c.y, dirs: c.dirs, every: c.every || 1 }; });
    var period = 4;
    guards.forEach(function (g) { period = lcm(period, g.route.length); });
    cams.forEach(function (c) { period = lcm(period, c.dirs.length * c.every); });
    return { def: def, grid: grid, W: W, H: H, start: start, exit: exit, loot: loot, guards: guards, cams: cams, period: period, _danger: {} };
  }

  function isWall(L, x, y) { return x < 0 || y < 0 || x >= L.W || y >= L.H || L.grid[y][x] === "#"; }
  function laserOn(c, t) { return (c === "a" && t % 4 < 2) || (c === "b" && t % 4 >= 2); }
  function guardAt(g, t) {
    var n = g.route.length, p = g.route[t % n], q = g.route[(t - 1 + n) % n];
    var d = [p[0] - q[0], p[1] - q[1]];
    if (!d[0] && !d[1]) d = [1, 0];
    return { x: p[0], y: p[1], d: d };
  }
  function camDir(c, t) { return DIRS[c.dirs[Math.floor(t / c.every) % c.dirs.length]]; }
  function clearLine(L, x0, y0, x1, y1) {
    var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (var i = 1; i < n; i++) {
      var x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
      if (isWall(L, x, y)) return false;
    }
    return true;
  }
  // tiles seen by an observer at (x,y) facing d: a cone that widens with distance
  function vision(L, x, y, d, range, widen) {
    var seen = [];
    for (var dist = 1; dist <= range; dist++) {
      var w = Math.floor(dist / widen);
      for (var s = -w; s <= w; s++) {
        var tx = x + d[0] * dist + (d[1] ? s : 0), ty = y + d[1] * dist + (d[0] ? s : 0);
        if (isWall(L, tx, ty)) continue;
        if (clearLine(L, x, y, tx, ty)) seen.push(tx + "," + ty);
      }
    }
    return seen;
  }
  // everything on the map is periodic, so the danger zones are cached per turn of the cycle
  function dangerSet(L, t) {
    var k = t % L.period;
    if (L._danger[k]) return L._danger[k];
    var set = new Set();
    L.guards.forEach(function (g) {
      var p = guardAt(g, t); set.add(p.x + "," + p.y);
      vision(L, p.x, p.y, p.d, 4, 2).forEach(function (v) { set.add(v); });
    });
    L.cams.forEach(function (c) { vision(L, c.x, c.y, camDir(c, t), 4, 3).forEach(function (v) { set.add(v); }); });
    return (L._danger[k] = set);
  }
  function caughtAt(L, x, y, t) {
    if (laserOn(L.grid[y][x], t)) return "laser";
    return dangerSet(L, t).has(x + "," + y) ? "seen" : null;
  }

  // Breadth-first search over (position, turn in the cycle, loot taken): the fewest moves (par).
  // safe = false ignores guards, cameras and lasers (the length of the plain route).
  function solve(L, safe, limit) {
    limit = limit || 400;
    var period = safe ? 1 : L.period, full = (1 << L.loot.length) - 1;
    var lootAt = {};
    L.loot.forEach(function (l, i) { lootAt[l[0] + "," + l[1]] = 1 << i; });
    var key = function (x, y, t, m) { return ((y * L.W + x) * period + t) * 16 + m; };
    var seen = new Set([key(L.start[0], L.start[1], 0, 0)]);
    var frontier = [[L.start[0], L.start[1], 0, 0]];
    var steps = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var moves = 1; moves <= limit && frontier.length; moves++) {
      var next = [];
      for (var f = 0; f < frontier.length; f++) {
        var s = frontier[f];
        for (var d = safe ? 1 : 0; d < 5; d++) {
          var nx = s[0] + steps[d][0], ny = s[1] + steps[d][1], nt = (s[2] + 1) % period;
          if (isWall(L, nx, ny)) continue;
          if (!safe && caughtAt(L, nx, ny, nt)) continue;
          var nm = s[3] | (lootAt[nx + "," + ny] || 0);
          if (nm === full && nx === L.exit[0] && ny === L.exit[1]) return moves;
          var k = key(nx, ny, nt, nm);
          if (seen.has(k)) continue;
          seen.add(k); next.push([nx, ny, nt, nm]);
        }
      }
      frontier = next;
    }
    return null;
  }

  // ---------- generator ----------
  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function bfsDist(grid, W, H, sx, sy) {
    var dist = {}, q = [[sx, sy]]; dist[sx + "," + sy] = 0;
    for (var i = 0; i < q.length; i++) {
      var x = q[i][0], y = q[i][1];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || grid[ny][nx] === "#" || dist.hasOwnProperty(nx + "," + ny)) return;
        dist[nx + "," + ny] = dist[x + "," + y] + 1; q.push([nx, ny]);
      });
    }
    return dist;
  }
  function floorTiles(grid) {
    var out = [];
    grid.forEach(function (row, y) { row.forEach(function (c, x) { if (c !== "#") out.push([x, y]); }); });
    return out;
  }
  function connected(grid, W, H) {
    var f = floorTiles(grid);
    if (!f.length) return false;
    return Object.keys(bfsDist(grid, W, H, f[0][0], f[0][1])).length === f.length;
  }

  // One attempt: a braided maze (corridors with loops) plus a couple of open rooms,
  // then start, exit, loot and the security, scaled by d (0 = easy .. 1 = hard).
  function attempt(R, d) {
    var cw = 4 + Math.floor(R() * 2 + d * 1.6), ch = 3 + Math.floor(R() * 2 + d * 1.2); // maze cells
    var W = cw * 2 + 1, H = ch * 2 + 1, x, y, i;
    var grid = [];
    for (y = 0; y < H; y++) { grid.push([]); for (x = 0; x < W; x++) grid[y].push("#"); }
    // recursive backtracker
    var stack = [[0, 0]], vis = {}; vis["0,0"] = 1; grid[1][1] = ".";
    while (stack.length) {
      var c = stack[stack.length - 1];
      var opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (o) {
        var nx = c[0] + o[0], ny = c[1] + o[1];
        return nx >= 0 && ny >= 0 && nx < cw && ny < ch && !vis[nx + "," + ny];
      });
      if (!opts.length) { stack.pop(); continue; }
      var o = opts[Math.floor(R() * opts.length)], nx2 = c[0] + o[0], ny2 = c[1] + o[1];
      vis[nx2 + "," + ny2] = 1;
      grid[c[1] * 2 + 1 + o[1]][c[0] * 2 + 1 + o[0]] = ".";
      grid[ny2 * 2 + 1][nx2 * 2 + 1] = ".";
      stack.push([nx2, ny2]);
    }
    // braid: knock out inner walls between two corridors to make loops (stealth needs choices)
    var braid = 0.28 + R() * 0.2;
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      if (grid[y][x] !== "#" || (x % 2) === (y % 2)) continue;
      var horiz = grid[y][x - 1] !== "#" && grid[y][x + 1] !== "#", vert = grid[y - 1][x] !== "#" && grid[y + 1][x] !== "#";
      if ((horiz || vert) && R() < braid) grid[y][x] = ".";
    }
    // a room or two
    var rooms = 1 + Math.floor(R() * 2);
    for (i = 0; i < rooms; i++) {
      var rw = 2 + Math.floor(R() * 2), rh = 2 + Math.floor(R() * 2);
      var rx = 1 + Math.floor(R() * (W - rw - 2)), ry = 1 + Math.floor(R() * (H - rh - 2));
      for (y = ry; y < ry + rh; y++) for (x = rx; x < rx + rw; x++) grid[y][x] = ".";
    }
    // start in one corner area, exit far away, loot far from both
    var f = floorTiles(grid);
    var corner = [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]][Math.floor(R() * 4)];
    f.sort(function (a, b) { return (Math.abs(a[0] - corner[0]) + Math.abs(a[1] - corner[1])) - (Math.abs(b[0] - corner[0]) + Math.abs(b[1] - corner[1])); });
    var S = f[0];
    var dS = bfsDist(grid, W, H, S[0], S[1]);
    var byDist = f.slice().sort(function (a, b) { return dS[b[0] + "," + b[1]] - dS[a[0] + "," + a[1]]; });
    var E = byDist[Math.floor(R() * Math.min(3, byDist.length))];
    var dE = bfsDist(grid, W, H, E[0], E[1]);
    var nLoot = 1 + (R() < 0.35 + d * 0.4 ? 1 : 0) + (d > 0.7 && R() < 0.4 ? 1 : 0);
    var used = {}; used[S + ""] = used[E + ""] = 1;
    var loot = [];
    var lootCand = f.filter(function (p) { var k = p[0] + "," + p[1]; return dS[k] >= 4 && dE[k] >= 3; })
      .sort(function (a, b) {
        var ka = a[0] + "," + a[1], kb = b[0] + "," + b[1];
        return (Math.min(dS[kb], dE[kb]) - Math.min(dS[ka], dE[ka])) + (R() - 0.5) * 6;
      });
    for (i = 0; i < lootCand.length && loot.length < nLoot; i++) {
      var lp = lootCand[i];
      if (loot.some(function (q) { return Math.abs(q[0] - lp[0]) + Math.abs(q[1] - lp[1]) < 4; })) continue;
      loot.push(lp); used[lp + ""] = 1;
    }
    if (!loot.length) return null;

    var near = function (p, q, r) { return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) <= r; };
    // guards: back and forth along a straight run of floor (4+ tiles), away from the start
    var guards = [], nGuards = 1 + Math.floor(d * 2 + R() * 0.9);
    var runs = [];
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      if (grid[y][x] === "#") continue;
      [[1, 0], [0, 1]].forEach(function (dv) {
        if (grid[y - dv[1]][x - dv[0]] !== "#") return; // only from the start of a run
        var len = 0; while (grid[y + dv[1] * len][x + dv[0] * len] !== "#") len++;
        if (len >= 4) runs.push([x, y, dv, len]);
      });
    }
    for (i = 0; i < nGuards && runs.length; i++) {
      var ri = Math.floor(R() * runs.length), run = runs.splice(ri, 1)[0];
      var a = [run[0], run[1]], b = [run[0] + run[2][0] * (run[3] - 1), run[1] + run[2][1] * (run[3] - 1)];
      if (near(a, S, 3) || near(b, S, 3)) { i--; continue; }
      guards.push({ path: R() < 0.5 ? [a, b] : [b, a] });
    }
    // cameras: a wall tile next to 3+ floor tiles becomes a turning camera (it stays a wall)
    var cams = [], nCams = Math.floor(d * 1.6 + R() * 0.8);
    var camCand = [];
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      if (grid[y][x] !== "#") continue;
      var open = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (dv) { return grid[y + dv[1]][x + dv[0]] !== "#"; });
      if (open.length >= 2 && !near([x, y], S, 3)) camCand.push([x, y, open]);
    }
    for (i = 0; i < nCams && camCand.length; i++) {
      var cc = camCand.splice(Math.floor(R() * camCand.length), 1)[0];
      if (cams.some(function (q) { return near([q.x, q.y], cc, 3); })) continue;
      var names = cc[2].map(function (dv) { return dv[0] === 1 ? "R" : dv[0] === -1 ? "L" : dv[1] === 1 ? "D" : "U"; });
      if (names.length === 2) names = names.concat(names); // sweep back and forth
      cams.push({ x: cc[0], y: cc[1], dirs: names, every: R() < 0.6 ? 1 : 2 });
    }
    // lasers on corridor tiles (walls on both sides)
    var nLasers = Math.floor(d * 3 + R() * 2);
    var lasCand = f.filter(function (p) {
      var x0 = p[0], y0 = p[1];
      if (used[p + ""] || near(p, S, 2)) return false;
      return (grid[y0 - 1][x0] === "#" && grid[y0 + 1][x0] === "#") || (grid[y0][x0 - 1] === "#" && grid[y0][x0 + 1] === "#");
    });
    for (i = 0; i < nLasers && lasCand.length; i++) {
      var lc = lasCand.splice(Math.floor(R() * lasCand.length), 1)[0];
      grid[lc[1]][lc[0]] = R() < 0.5 ? "a" : "b";
    }
    grid[S[1]][S[0]] = "S"; grid[E[1]][E[0]] = "E";
    loot.forEach(function (p) { grid[p[1]][p[0]] = "$"; });
    var def = { map: grid.map(function (r) { return r.join(""); }), guards: guards, cams: cams };
    if (!guards.length && !cams.length) return null;
    return def;
  }

  // Keep trying until a level is solvable, safe at the start, and the security really changes the route.
  function generate(seed, d) {
    var R = rng(seed);
    for (var tries = 0; tries < 400; tries++) {
      var def = attempt(R, d);
      if (!def) continue;
      var L = compile(def);
      if (L.period > 240) continue;
      if (dangerSet(L, 0).has(L.start[0] + "," + L.start[1])) continue;
      var plain = solve(L, true);
      var par = solve(L, false, 120);
      if (par == null || plain == null) continue;
      var extra = par - plain;
      if (extra < 2 + Math.round(d * 4) || par > 34 + d * 30) continue;
      def.par = par;
      return def;
    }
    return null;
  }

  // the day number the leaderboards use (UTC)
  function utcDay(date) { var x = date || new Date(); return Math.floor(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()) / 864e5); }
  function daily(day) {
    var dd = day == null ? utcDay() : day;
    // gentle on Mondays, hardest at the weekend (Jan 1 1970 was a Thursday: day 4 is a Monday)
    var wd = ((dd - 4) % 7 + 7) % 7;
    var d = 0.45 + wd * 0.07;
    for (var s = 0; s < 20; s++) {
      var def = generate((dd * 7919 + s * 104729) >>> 0, d);
      if (def) { def.day = dd; return def; }
    }
    return null;
  }

  var api = { DIRS: DIRS, compile: compile, isWall: isWall, laserOn: laserOn, guardAt: guardAt, camDir: camDir,
    dangerSet: dangerSet, caughtAt: caughtAt, solve: solve, generate: generate, daily: daily, utcDay: utcDay, rng: rng };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HeistCore = api;
})(typeof window !== "undefined" ? window : this);
