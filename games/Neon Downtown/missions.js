// Neon Downtown: the campaign. 5 chapters x 8 missions; each mission is a list of steps the game runs one after another.
// Places come from the city map (city.js) with a seeded random pick per mission, so every player gets the same missions.
// Step types: goto, getin, pickup, dropoff, checkpoints, race, chase, lose, stars, takedown, collect, deliverCar, survive, give.
(function () {
  'use strict';
  const C = window.NDT_CITY;
  const { nodes, NB, nodeId, lanePoint, seeded, blocks, pois, path } = C;

  const TH = C.THEME, NEON = C.NEON;
  const CHAPTERS = !NEON ? [{ id: 1, key: TH.key, icon: TH.icon, look: TH.look, needStars: 0, ach: 'city_' + TH.id }] : [
    { id: 1, key: 'ndt_ch1', icon: '🚕', look: 'day', needStars: 0 },
    { id: 2, key: 'ndt_ch2', icon: '🏁', look: 'evening', needStars: 12 },
    { id: 3, key: 'ndt_ch3', icon: '🔑', look: 'night', needStars: 12 },
    { id: 4, key: 'ndt_ch4', icon: '🔫', look: 'evening', needStars: 12 },
    { id: 5, key: 'ndt_ch5', icon: '💰', look: 'neon', needStars: 12 },
  ];
  const PER = 8;
  const CAR_SPEED = 15, FOOT_SPEED = 5; // average metres per second, for the par times

  // ---------- places ----------
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const nodeAt = (I, J) => nodes[nodeId(Math.max(0, Math.min(NB, I)), Math.max(0, Math.min(NB, J)))];
  // driving distance between two points on the road grid
  function roadDist(a, b) {
    const na = C.nearestNode(a.x, a.z), nb = C.nearestNode(b.x, b.z);
    return (path(na.id, nb.id).length - 1) * C.STEP * C.TILE + dist(a, na) + dist(b, nb);
  }
  // a point in the right lane somewhere on the road between node n and a neighbour
  function laneSpot(rng, n) {
    const m = n.nb[Math.floor(rng() * n.nb.length)];
    const p = lanePoint(n.id, m, 0.35 + rng() * 0.3);
    return { x: p.x, z: p.z, rot: Math.atan2(p.dx, p.dz) };
  }
  // a road point roughly `min`..`max` grid steps away from `from`
  function spotAway(rng, from, min, max) {
    const n0 = C.nearestNode(from.x, from.z);
    for (let k = 0; k < 60; k++) {
      const n = nodeAt(n0.I + Math.round((rng() * 2 - 1) * max), n0.J + Math.round((rng() * 2 - 1) * max));
      const d = Math.abs(n.I - n0.I) + Math.abs(n.J - n0.J);
      if (d >= min && d <= max * 2) return laneSpot(rng, n);
    }
    return laneSpot(rng, nodeAt(n0.I + min, n0.J));
  }
  // a kerb-side point by a block (where people wait, packages lie)
  function kerbSpot(rng, b) {
    const side = Math.floor(rng() * 4), t = 6 + rng() * 36;
    const p = side === 0 ? [b.x0 + t, b.z0 + 1.2] : side === 1 ? [b.x0 + t, b.z1 - 1.2] : side === 2 ? [b.x0 + 1.2, b.z0 + t] : [b.x1 - 1.2, b.z0 + t];
    return { x: p[0], z: p[1], rot: 0 };
  }
  const blockNear = (rng, from, min, max) => {
    const list = blocks.filter((b) => { const d = Math.hypot(b.cx - from.x, b.cz - from.z); return d >= min && d <= max; });
    return list[Math.floor(rng() * list.length)] || blocks[0];
  };
  // packages / stashes in a park or around blocks near a centre
  function scatter(rng, centre, n, radius) {
    const out = [];
    for (let k = 0; k < 200 && out.length < n; k++) {
      const a = rng() * Math.PI * 2, r = radius * (0.25 + rng() * 0.75);
      const p = { x: centre.x + Math.cos(a) * r, z: centre.z + Math.sin(a) * r };
      if (Math.abs(p.x) > C.EDGE2 - 8 || Math.abs(p.z) > C.EDGE2 - 8) continue;
      if (C.boxesNear(p.x, p.z, 2.5).some((bx) => p.x > bx.x0 - 1.5 && p.x < bx.x1 + 1.5 && p.z > bx.z0 - 1.5 && p.z < bx.z1 + 1.5)) continue;
      if (out.some((q) => dist(q, p) < radius / n)) continue;
      out.push(p);
    }
    return out;
  }
  // a chain of checkpoints along the roads, turning now and then: the route goes on from crossroad to crossroad
  // until the next checkpoint is at least opts.gap metres (about two blocks) from the last one
  function route(rng, start, count, opts = {}) {
    const gap = opts.gap || 85;
    let n = C.nearestNode(start.x, start.z), prev = null, last = start;
    const pts = [];
    for (let k = 0; k < count; k++) {
      let p;
      for (let hop = 0; hop < 6; hop++) {
        let choices = n.nb.filter((id) => id !== prev);
        if (!choices.length) choices = n.nb;
        const next = nodes[choices[Math.floor(rng() * choices.length)]];
        p = lanePoint(n.id, next.id, opts.mid ? 0.5 : 0.95);
        prev = n.id;
        n = next;
        if (dist(p, last) >= gap) break;
      }
      pts.push({ x: p.x, z: p.z });
      last = p;
    }
    return pts;
  }
  const stunt = blocks.filter((b) => b.kind === 'stunt' || b.kind === 'park');
  const parks = blocks.filter((b) => b.kind === 'park' || b.kind === 'plaza');
  const home = pois.home, garage = { x: pois.home.x, z: pois.home.z + 3, rot: 0 };

  // ---------- par time of a list of steps ----------
  function estimate(m) {
    let t = 0, at = m.start;
    for (const s of m.steps) {
      const legs = s.pts || (s.at ? [s.at] : []);
      for (const p of legs) {
        const onFoot = s.onFoot || (s.t === 'collect' && !m.start.car && !s.car);
        const d = onFoot ? dist(at, p) * 1.2 : roadDist(at, p);
        t += d / (onFoot ? FOOT_SPEED : CAR_SPEED);
        at = p;
      }
      if (s.t === 'pickup' || s.t === 'dropoff') t += 6;
      if (s.t === 'getin') t += 8 + dist(at, s.car) / FOOT_SPEED, at = s.car;
      if (s.t === 'chase') t += 35 + 10 * (s.hp || 1);
      if (s.t === 'lose') t += 18 + 8 * (s.n || m.stars || 1);
      if (s.t === 'takedown') t += 6 + 5 * s.n;
      if (s.t === 'catch') t += 20 + 14 * (s.n || 1);
      if (s.t === 'survive') t += s.s;
      if (s.t === 'race') t *= 1.05;
    }
    return Math.round(t);
  }

  // ---------- mission templates ----------
  const T = {
    // walk to the car, drive it to the garage
    tutorial(rng) {
      const start = { x: home.x - 6, z: home.z - 1.5, rot: Math.PI / 2, car: null };
      const car = { x: home.x + 4, z: home.z + 4, rot: Math.PI / 2, kind: 'sedan', id: 'mine' };
      const to = spotAway(rng, home, 2, 2);
      return { start, cars: [car], steps: [{ t: 'getin', car, hint: 'ndt_tut_getin' }, { t: 'goto', at: to, car: true, hint: 'ndt_tut_drive' }] };
    },
    deliveries(rng, o) {
      const start = Object.assign(laneSpotNearHome(rng), { car: o.car || 'delivery' });
      const steps = [];
      let at = start;
      for (let k = 0; k < o.n; k++) { const p = spotAway(rng, at, 2, 3); steps.push({ t: 'dropoff', at: p, cargo: true }); at = p; }
      return { start, steps };
    },
    taxi(rng, o) {
      const start = Object.assign(spotAway(rng, home, 2, 4), { car: 'taxi' });
      const steps = [];
      let at = start;
      for (let k = 0; k < o.n; k++) {
        const a = kerbSpot(rng, blockNear(rng, at, 30, 160)), b = kerbSpot(rng, blockNear(rng, a, 140, 320));
        steps.push({ t: 'pickup', at: a }, { t: 'dropoff', at: b });
        at = b;
      }
      return { start, steps };
    },
    checkpoints(rng, o) {
      const start = Object.assign(o.near ? spotAway(rng, o.near, 1, 2) : spotAway(rng, { x: 0, z: 0 }, 1, 4), { car: o.car || 'sedan-sports' });
      return { start, steps: [{ t: 'checkpoints', pts: route(rng, start, o.n, { mid: o.mid }) }] };
    },
    stuntRun(rng, o) {
      const p = stunt[Math.floor(rng() * stunt.length)];
      const ramps = C.ramps.filter((r) => Math.abs(r.x - p.cx) < 30 && Math.abs(r.z - p.cz) < 30);
      const start = Object.assign(spotAway(rng, { x: p.cx, z: p.cz }, 1, 1), { car: o.car || 'hatchback-sports' });
      const pts = [];
      for (const r of ramps) pts.push({ x: r.x + Math.cos(r.rot) * 16, z: r.z - Math.sin(r.rot) * 16, air: true });
      pts.push(...route(rng, pts[pts.length - 1] || start, o.n || 3, { mid: true }));
      return { start, steps: [{ t: 'checkpoints', pts, r: 9 }] };
    },
    collect(rng, o) {
      const park = o.park ? parks[Math.floor(rng() * parks.length)] : blockNear(rng, { x: 0, z: 0 }, 0, 260);
      const centre = { x: park.cx, z: park.cz };
      const start = Object.assign({ x: centre.x + 30, z: centre.z + 30, rot: 0 }, { car: o.car || null });
      const s = { t: 'collect', pts: scatter(rng, centre, o.n, o.radius || 60), car: !!o.car };
      return { start, steps: [s] };
    },
    race(rng, o) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 1, 4), { car: o.car || 'sedan-sports' });
      return { start, steps: [{ t: 'race', pts: route(rng, start, o.n, { mid: true }), rivals: o.rivals, rivalCar: o.rivalCar || 'sedan-sports', skill: o.skill || 0.8 }] };
    },
    chase(rng, o) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 1, 3), { car: o.car || 'sedan-sports' });
      const t = Object.assign(spotAway(rng, start, 1, 1), { kind: o.target || 'sedan', id: 'target' });
      return { start, cars: [t], steps: [{ t: 'chase', car: t, hp: o.hp || 1, speed: o.speed || 0.85, shooters: o.shooters || 0 }] };
    },
    heat(rng, o) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 0, 3), { car: o.car || 'sedan-sports' });
      return { start, steps: [{ t: 'stars', n: o.n }, { t: 'lose', n: o.n }].concat(o.after ? [{ t: 'goto', at: garage, car: true }] : []) };
    },
    steal(rng, o) {
      const start = { x: 0, z: 0, rot: 0, car: null };
      const free = C.parked.filter((p) => !p.kind && Math.abs(p.x) < C.EDGE2 - 30 && Math.abs(p.z) < C.EDGE2 - 30);
      rng(); const pk = free[Math.floor(rng() * free.length)];
      Object.assign(start, { x: pk.x + 14, z: pk.z + 2 });
      const fix = C.boxesNear(start.x, start.z, 3).some((b) => start.x > b.x0 - 1 && start.x < b.x1 + 1 && start.z > b.z0 - 1 && start.z < b.z1 + 1);
      if (fix) Object.assign(start, C.roadSpotNear(pk.x, pk.z));
      const car = { x: pk.x, z: pk.z, rot: pk.rot, kind: o.car || 'sedan-sports', id: 'steal', parkedIndex: C.parked.indexOf(pk) };
      return { start, cars: [car], steps: [{ t: 'getin', car }, { t: 'stars', n: o.n || 1 }, { t: 'lose', n: o.n || 1 }, { t: 'deliverCar', at: garage, maxDamage: o.maxDamage || 1 }] };
    },
    getaway(rng, o) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 1, 3), { car: o.car || 'suv' });
      const steps = [];
      let at = start;
      for (let k = 0; k < o.pickups; k++) { const p = kerbSpot(rng, blockNear(rng, at, 40, 160)); steps.push({ t: 'pickup', at: p, crew: true }); at = p; }
      steps.push({ t: 'stars', n: o.n }, { t: 'lose', n: o.n }, { t: 'dropoff', at: garage, crew: true });
      return { start, steps };
    },
    takedown(rng, o) {
      const b = o.block ? blocks.find((x) => x.kind === o.block) : blockNear(rng, { x: 0, z: 0 }, 60, 280);
      const at = kerbSpot(rng, b);
      const start = Object.assign(spotAway(rng, at, 2, 2), { car: o.car === undefined ? 'sedan' : o.car });
      const steps = [];
      if (o.give) steps.push({ t: 'give', w: o.give, ammo: o.ammo || 90 });
      steps.push({ t: 'goto', at, r: 22, hint: 'ndt_hint_gang' });
      steps.push({ t: 'takedown', at, n: o.n, weapon: o.enemyWeapon || 'pistol', boss: !!o.boss, hp: o.hp || 60 });
      if (o.collect) steps.push({ t: 'collect', pts: scatter(rng, at, o.collect, 18), car: false });
      if (o.lose) steps.push({ t: 'stars', n: o.lose }, { t: 'lose', n: o.lose });
      return { start, steps };
    },
    survive(rng, o) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 0, 3), { car: o.car || 'suv' });
      const steps = [];
      if (o.give) steps.push({ t: 'give', w: o.give, ammo: o.ammo || 150 });
      if (o.stars) steps.push({ t: 'stars', n: o.stars });
      steps.push({ t: 'survive', s: o.s, gang: !!o.gang, n: o.n || 0, weapon: o.enemyWeapon || 'pistol' });
      if (o.lose) steps.push({ t: 'lose', n: o.stars });
      if (o.finish) steps.push({ t: 'goto', at: garage, car: true });
      return { start, steps };
    },
    heist(rng, o) {
      const b = blocks.find((x) => x.district === 'downtown');
      const door = { x: b.cx, z: b.z0 - 1, rot: 0 };
      const start = Object.assign(spotAway(rng, door, 1, 2), { car: 'suv-luxury' });
      const car2 = Object.assign(spotAway(rng, door, 1, 1), { kind: o.escape || 'race-future', id: 'escape' });
      const steps = [{ t: 'give', w: 'smg', ammo: 240 }, { t: 'goto', at: door, r: 10, onFoot: true, hint: 'ndt_hint_onfoot' },
        { t: 'takedown', at: door, n: o.n, weapon: 'smg', hp: 70, guards: true }, { t: 'collect', pts: scatter(rng, door, 3, 14), car: false },
        { t: 'getin', car: car2 }, { t: 'stars', n: o.stars }, { t: 'lose', n: o.stars }, { t: 'deliverCar', at: garage, maxDamage: 1 }];
      return { start, cars: [car2], steps };
    },
    // ---- on foot (the mission fails if the player gets into a car) ----
    // a running course from kerb to kerb
    run(rng, o) {
      const start = Object.assign(kerbSpot(rng, blockNear(rng, { x: 0, z: 0 }, 0, 160)), { car: null });
      const pts = [];
      let at = start;
      for (let k = 0; k < o.n; k++) { const p = kerbSpot(rng, blockNear(rng, at, 45, 100)); pts.push(p); at = p; }
      return { start, foot: true, steps: [{ t: 'checkpoints', pts, r: 4, onFoot: true }] };
    },
    // parcels carried by hand: a pick-up, then the doors
    parcel(rng, o) {
      const start = Object.assign(kerbSpot(rng, blockNear(rng, home, 0, 90)), { car: null });
      const steps = [];
      let at = start;
      for (let k = 0; k < o.n; k++) { const p = kerbSpot(rng, blockNear(rng, at, 50, 120)); steps.push({ t: 'goto', at: p, r: 3.5, onFoot: true, parcel: true }); at = p; }
      return { start, foot: true, steps };
    },
    // a thief runs off with a bag: catch them (tackle or punch), bring it back
    thief(rng, o) {
      const b = blockNear(rng, { x: 0, z: 0 }, 20, 200);
      const at = kerbSpot(rng, b);
      const start = Object.assign({ x: at.x, z: at.z, rot: 0 }, { car: null });
      return { start, foot: true, steps: [{ t: 'catch', at, n: o.n || 1, speed: o.speed || 0.9 }, { t: 'goto', at, r: 4, onFoot: true }] };
    },
    footCollect(rng, o) {
      const park = o.park ? parks[Math.floor(rng() * parks.length)] : blockNear(rng, { x: 0, z: 0 }, 0, 220);
      const centre = { x: park.cx, z: park.cz };
      const start = { x: centre.x + 28, z: centre.z + 28, rot: 0, car: null };
      return { start, foot: true, steps: [{ t: 'collect', pts: scatter(rng, centre, o.n, o.radius || 55), car: false, onFoot: true }] };
    },
    footFight(rng, o) {
      const m = T.takedown(rng, Object.assign({}, o, { car: null }));
      m.foot = true;
      return m;
    },
    // get the police after you, then lose them on foot and walk home
    escape(rng, o) {
      const start = Object.assign(kerbSpot(rng, blockNear(rng, { x: 0, z: 0 }, 0, 160)), { car: null });
      const door = { x: home.x, z: home.z, rot: 0 };
      return { start, foot: true, steps: [{ t: 'stars', n: o.n }, { t: 'lose', n: o.n }, { t: 'goto', at: door, r: 5, onFoot: true }] };
    },
    finale(rng) {
      const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 0, 1), { car: 'race-future' });
      const pts = route(rng, start, 10, { mid: true });
      return { start, steps: [{ t: 'give', w: 'rifle', ammo: 300 }, { t: 'stars', n: 5 }, { t: 'survive', s: 45 }, { t: 'checkpoints', pts }, { t: 'lose', n: 5 }, { t: 'goto', at: garage, car: true }] };
    },
  };
  function laneSpotNearHome(rng) { return spotAway(rng, home, 1, 1); }

  // the 40 missions: [template, options, title key]
  const PLAN = [
    // 1 Rookie Driver: drive, deliver, taxi, the first race and the first police chase
    [['tutorial', {}], ['deliveries', { n: 3 }], ['taxi', { n: 2 }], ['checkpoints', { n: 8 }], ['collect', { n: 5, park: true }],
      ['race', { n: 8, rivals: 2, rivalCar: 'sedan', skill: 0.72 }], ['taxi', { n: 3 }], ['steal', { n: 1 }]],
    // 2 Street Racer: races, ramps, chases and getaways at dusk
    [['race', { n: 10, rivals: 3, skill: 0.8 }], ['stuntRun', { n: 3 }], ['chase', { target: 'sedan', hp: 1, speed: 0.82 }], ['deliveries', { n: 4, car: 'van' }],
      ['race', { n: 14, rivals: 3, skill: 0.85, car: 'hatchback-sports', rivalCar: 'hatchback-sports' }], ['heat', { n: 2, after: true }],
      ['chase', { target: 'sedan-sports', hp: 2, speed: 0.92, car: 'race' }], ['race', { n: 16, rivals: 4, skill: 0.92, car: 'race', rivalCar: 'race' }]],
    // 3 Fast Money: steal cars, courier runs, getaways at night
    [['steal', { n: 1, car: 'suv-luxury' }], ['collect', { n: 6, car: 'hatchback-sports', radius: 140 }], ['getaway', { pickups: 2, n: 2 }],
      ['steal', { n: 2, car: 'race' }], ['deliveries', { n: 4, car: 'truck' }], ['heat', { n: 3, after: true, car: 'suv' }],
      ['stuntRun', { n: 5, car: 'race' }], ['steal', { n: 3, car: 'race-future', maxDamage: 0.7 }]],
    // 4 Turf War: guns, gangs and shootouts
    [['takedown', { give: 'pistol', n: 3 }], ['takedown', { give: 'smg', n: 5, ammo: 180 }], ['chase', { target: 'suv', hp: 2, speed: 0.9, shooters: 2, car: 'suv' }],
      ['takedown', { give: 'shotgun', n: 4, collect: 3, ammo: 40 }], ['survive', { give: 'smg', s: 60, gang: true, n: 3 }],
      ['takedown', { give: 'rifle', n: 6, lose: 2, ammo: 200 }], ['chase', { target: 'truck', hp: 3, speed: 0.85, shooters: 2, car: 'suv-luxury' }],
      ['takedown', { give: 'rifle', n: 5, boss: true, lose: 3, hp: 80, enemyWeapon: 'smg' }]],
    // 5 Big Score: the heist and the finale
    [['checkpoints', { n: 6, mid: true, car: 'suv-luxury', near: { x: 0, z: 0 } }], ['chase', { target: 'truck-flat', hp: 4, speed: 0.8, shooters: 2, car: 'suv' }],
      ['takedown', { give: 'smg', n: 6, collect: 3, ammo: 240, enemyWeapon: 'smg', hp: 70 }], ['steal', { n: 2, car: 'race-future' }],
      ['survive', { give: 'rifle', stars: 4, s: 45, lose: true, ammo: 300 }], ['heist', { n: 6, stars: 4 }],
      ['chase', { target: 'race', hp: 3, speed: 0.98, shooters: 1, car: 'race-future' }], ['finale', {}]],
  ];

  // the other cities: 8 missions each, half behind the wheel, half on foot
  const CITY_PLANS = {
    brick: [['taxi', { n: 2 }], ['run', { n: 6 }], ['race', { n: 10, rivals: 3, skill: 0.82 }], ['thief', { n: 1 }],
      ['chase', { target: 'sedan-sports', hp: 2, speed: 0.9 }], ['footCollect', { n: 6, radius: 50 }], ['getaway', { pickups: 2, n: 2 }],
      ['footFight', { give: 'pistol', n: 5, boss: true, hp: 60 }]],
    sunny: [['deliveries', { n: 4, car: 'van' }], ['parcel', { n: 3 }], ['checkpoints', { n: 10, car: 'hatchback-sports' }], ['footCollect', { n: 7, radius: 55, park: true }],
      ['stuntRun', { n: 4 }], ['thief', { n: 2 }], ['race', { n: 12, rivals: 3, skill: 0.85, car: 'sedan-sports' }], ['escape', { n: 2 }]],
    retro: [['steal', { n: 1, car: 'race' }], ['run', { n: 8 }], ['chase', { target: 'van', hp: 2, speed: 0.85 }], ['footFight', { give: 'shotgun', n: 4, ammo: 40 }],
      ['heat', { n: 2, after: true }], ['thief', { n: 2 }], ['race', { n: 12, rivals: 3, skill: 0.86, car: 'race', rivalCar: 'race' }], ['escape', { n: 3 }]],
    harbor: [['deliveries', { n: 5, car: 'delivery' }], ['footCollect', { n: 6, radius: 50 }], ['taxi', { n: 3 }], ['parcel', { n: 4 }],
      ['chase', { target: 'truck', hp: 3, speed: 0.82 }], ['thief', { n: 1, speed: 1 }], ['getaway', { pickups: 2, n: 3 }], ['footFight', { give: 'smg', n: 6, ammo: 180, boss: true, hp: 60 }]],
    sprawl: [['race', { n: 12, rivals: 3, skill: 0.9, car: 'race-future', rivalCar: 'race-future' }], ['run', { n: 9 }], ['steal', { n: 2, car: 'race-future' }],
      ['footFight', { give: 'smg', n: 6, ammo: 200 }], ['stuntRun', { n: 5, car: 'race' }], ['escape', { n: 3 }],
      ['chase', { target: 'race', hp: 3, speed: 0.95, shooters: 1, car: 'race-future' }], ['thief', { n: 3, speed: 1.05 }]],
    ruins: [['footCollect', { n: 8, radius: 70 }], ['chase', { target: 'suv', hp: 2, speed: 0.85, shooters: 1, car: 'suv' }], ['footFight', { give: 'rifle', n: 6, ammo: 220 }],
      ['getaway', { pickups: 3, n: 2, car: 'suv' }], ['run', { n: 8 }], ['survive', { give: 'smg', s: 50, gang: true, n: 3 }], ['escape', { n: 3 }],
      ['heat', { n: 4, after: true, car: 'suv-luxury' }]],
    west: [['deliveries', { n: 3, car: 'van' }], ['thief', { n: 1 }], ['race', { n: 8, rivals: 2, skill: 0.8, car: 'suv', rivalCar: 'suv' }], ['footFight', { give: 'pistol', n: 4 }],
      ['stuntRun', { n: 3, car: 'suv' }], ['parcel', { n: 3 }], ['chase', { target: 'van', hp: 2, speed: 0.85, car: 'suv' }], ['escape', { n: 2 }]],
    old: [['taxi', { n: 2 }], ['parcel', { n: 4 }], ['checkpoints', { n: 9, car: 'compact' }], ['thief', { n: 2 }], ['run', { n: 8 }],
      ['chase', { target: 'micro', hp: 2, speed: 0.85, car: 'hatch' }], ['footCollect', { n: 7, radius: 50 }], ['footFight', { give: 'pistol', n: 5, boss: true, hp: 60 }]],
    frost: [['deliveries', { n: 4, car: 'suv' }], ['footCollect', { n: 8, radius: 60, park: true }], ['race', { n: 10, rivals: 3, skill: 0.83, car: 'suv', rivalCar: 'suv' }],
      ['run', { n: 7 }], ['chase', { target: 'van', hp: 2, speed: 0.82, car: 'suv' }], ['thief', { n: 2 }], ['steal', { n: 2, car: 'suv-luxury' }], ['escape', { n: 3 }]],
  };
  const MISSIONS = [];
  (NEON ? PLAN : [CITY_PLANS[TH.id]]).forEach((list, ci) => list.forEach(([tpl, opt], k) => {
    const ch = ci + 1, n = k + 1;
    const rng = seeded(NEON ? ch * 7919 + n * 104729 + 11 : TH.seed * 7919 + n * 104729 + 11);
    const m = T[tpl](rng, opt);
    m.id = NEON ? `${ch}-${n}` : `${TH.id}-${n}`;
    m.ch = ch;
    m.n = n;
    m.tpl = tpl;
    m.key = NEON ? `ndt_m${ch}_${n}` : `ndt_${TH.id}_m${n}`;
    m.cars = m.cars || [];
    m.par = estimate(m);
    // missions with a clock: everything that is about getting somewhere in time
    const timed = ['deliveries', 'taxi', 'checkpoints', 'stuntRun', 'collect', 'tutorial', 'run', 'parcel', 'footCollect'].includes(tpl);
    m.limit = timed ? Math.ceil(m.par * 1.9 + 25) : 0;
    MISSIONS.push(m);
  }));

  function starsFor(m, secs) {
    if (secs <= m.par) return 3;
    if (secs <= m.par * 1.4) return 2;
    return 1;
  }

  // the daily sprint: the same 10 checkpoints for everyone today
  function dailySprint(seed) {
    const rng = seeded(seed);
    const start = Object.assign(spotAway(rng, { x: 0, z: 0 }, 0, 4), { car: ['sedan-sports', 'hatchback-sports', 'race', 'suv-luxury'][Math.floor(rng() * 4)] });
    const pts = route(rng, start, 12, { mid: true });
    const m = { id: 'daily', ch: 0, n: 0, tpl: 'daily', key: 'ndt_daily_t', start, cars: [], steps: [{ t: 'checkpoints', pts }] };
    m.par = estimate(m);
    m.limit = Math.ceil(m.par * 2.5 + 30);
    return m;
  }

  window.NDT_MISSIONS = { CHAPTERS, MISSIONS, PER, starsFor, dailySprint, route, spotAway, kerbSpot, blockNear, scatter, laneSpot, garage };
})();
