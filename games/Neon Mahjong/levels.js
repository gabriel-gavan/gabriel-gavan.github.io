// Neon Mahjong Solitaire: 5 chapters x 20 layouts. Checked by scripts/mahjong_sim.js (every deal can be finished).
(function (root) {
  'use strict';
  const CHAPTERS = [
    { id: 1, key: 'nmj_ch1', look: 'teahouse', needStars: 0, icon: '🏮', shape: 'pyramid' },
    { id: 2, key: 'nmj_ch2', look: 'garden', needStars: 30, icon: '🐢', shape: 'turtle' },
    { id: 3, key: 'nmj_ch3', look: 'courtyard', needStars: 30, icon: '🗼', shape: 'towers' },
    { id: 4, key: 'nmj_ch4', look: 'night', needStars: 30, icon: '🌉', shape: 'bridges' },
    { id: 5, key: 'nmj_ch5', look: 'temple', needStars: 30, icon: '🐉', shape: 'dragon' },
  ];
  const PER = 20;

  // the layouts of each chapter, easy to hard: [layout, params, kinds of faces]
  const PLAN = {
    1: [
      ['pyramid', { w: 4, h: 2, layers: 2, step: 2 }, 3],
      ['pyramid', { w: 4, h: 3, layers: 2, step: 1 }, 4],
      ['pyramid', { w: 5, h: 3, layers: 2, step: 1 }, 5],
      ['diamond', { n: 5, layers: 1 }, 5],
      ['pyramid', { w: 5, h: 4, layers: 3, step: 1 }, 6],
      ['pyramid', { w: 6, h: 4, layers: 3, step: 2 }, 7],
      ['diamond', { n: 5, layers: 2 }, 7],
      ['pyramid', { w: 6, h: 4, layers: 3, step: 1 }, 8],
      ['pyramid', { w: 6, h: 5, layers: 3, step: 1 }, 9],
      ['diamond', { n: 7, layers: 2 }, 10],
      ['pyramid', { w: 7, h: 5, layers: 3, step: 1 }, 11],
      ['pyramid', { w: 8, h: 5, layers: 4, step: 1 }, 12],
      ['diamond', { n: 7, layers: 3 }, 13],
      ['pyramid', { w: 8, h: 6, layers: 4, step: 2 }, 14],
      ['pyramid', { w: 8, h: 5, layers: 4, step: 1 }, 16],
      ['diamond', { n: 9, layers: 3 }, 17],
      ['pyramid', { w: 9, h: 5, layers: 4, step: 1 }, 18],
      ['pyramid', { w: 10, h: 5, layers: 4, step: 1 }, 20],
      ['diamond', { n: 9, layers: 4 }, 21],
      ['pyramid', { w: 9, h: 6, layers: 4, step: 1 }, 22],
    ],
    2: [
      ['turtle', { rows: [4, 6, 6, 4], shell: [2], cap: false, wings: 0 }, 8],
      ['butterfly', { wing: [2, 3, 3, 2], body: 3, layers: 1 }, 9],
      ['turtle', { rows: [4, 6, 6, 6, 4], shell: [2], cap: true, wings: 1 }, 10],
      ['turtle', { rows: [6, 6, 6, 6], shell: [4, 2], cap: false, wings: 0 }, 11],
      ['butterfly', { wing: [2, 3, 4, 3, 2], body: 4, layers: 1 }, 12],
      ['turtle', { rows: [6, 8, 8, 8, 6], shell: [4, 2], cap: true, wings: 1 }, 13],
      ['turtle', { rows: [4, 8, 8, 8, 8, 4], shell: [4, 2], cap: false, wings: 2 }, 14],
      ['butterfly', { wing: [3, 4, 4, 4, 3], body: 4, layers: 2 }, 15],
      ['turtle', { rows: [6, 8, 10, 10, 8, 6], shell: [4, 2], cap: true, wings: 1 }, 16],
      ['turtle', { rows: [8, 6, 8, 8, 6, 8], shell: [4, 4, 2], cap: false, wings: 2 }, 17],
      ['butterfly', { wing: [2, 4, 5, 5, 4, 2], body: 5, layers: 2 }, 18],
      ['turtle', { rows: [8, 8, 10, 10, 8, 8], shell: [6, 4, 2], cap: true, wings: 1 }, 19],
      ['turtle', { rows: [10, 6, 8, 10, 10, 8, 6, 10], shell: [4, 2], cap: true, wings: 2 }, 20],
      ['butterfly', { wing: [3, 4, 5, 5, 5, 4, 3], body: 6, layers: 2 }, 21],
      ['turtle', { rows: [10, 8, 10, 10, 8, 10], shell: [6, 4, 2], cap: true, wings: 2 }, 22],
      ['turtle', { rows: [12, 8, 10, 12, 12, 10, 8, 12], shell: [4, 2], cap: true, wings: 2 }, 24],
      ['butterfly', { wing: [2, 4, 5, 5, 5, 4, 2], body: 6, layers: 2 }, 26],
      ['turtle', { rows: [10, 8, 10, 10, 10, 10, 8, 10], shell: [6, 4, 2], cap: true, wings: 2 }, 28],
      ['turtle', { rows: [10, 8, 10, 12, 12, 10, 8, 10], shell: [6, 4], cap: true, wings: 2 }, 30],
      ['turtle', { rows: [12, 8, 10, 12, 12, 10, 8, 12], shell: [6, 4, 2], cap: true, wings: 2 }, 34],
    ],
    3: [
      ['towers', { w: 6, h: 4, height: 1, at: [[-4, -2], [4, 2]] }, 10],
      ['fortress', { w: 6, h: 4, keep: 1, hall: 1 }, 10],
      ['towers', { w: 6, h: 4, height: 2, at: [[-4, -2], [4, 2]] }, 11],
      ['towers', { w: 7, h: 5, height: 2, at: [[-5, -3], [5, -3], [0, 3]] }, 12],
      ['fortress', { w: 7, h: 5, keep: 2, hall: 1 }, 13],
      ['towers', { w: 8, h: 4, height: 2, at: [[-6, -2], [-2, 2], [2, -2], [6, 2]] }, 14],
      ['towers', { w: 8, h: 6, height: 3, at: [[-6, -4], [6, -4], [-6, 4], [6, 4]] }, 15],
      ['fortress', { w: 8, h: 6, keep: 2, hall: 2 }, 16],
      ['towers', { w: 8, h: 6, height: 2, at: [[-4, -2], [4, -2], [0, 4]], mid: 1 }, 17],
      ['towers', { w: 9, h: 5, height: 3, at: [[-7, -3], [-2, 3], [2, -3], [7, 3]] }, 18],
      ['fortress', { w: 9, h: 6, keep: 3, hall: 2 }, 19],
      ['towers', { w: 10, h: 6, height: 3, at: [[-8, -4], [8, -4], [-8, 4], [8, 4], [0, 0]] }, 20],
      ['towers', { w: 10, h: 6, height: 2, at: [[-6, -2], [-2, 2], [2, -2], [6, 2]], mid: 1 }, 21],
      ['fortress', { w: 10, h: 7, keep: 3, hall: 3 }, 22],
      ['towers', { w: 10, h: 7, height: 3, at: [[-8, -5], [8, -5], [-8, 5], [8, 5], [-3, 0], [3, 0]] }, 24],
      ['towers', { w: 11, h: 6, height: 4, at: [[-9, -4], [9, -4], [-9, 4], [9, 4], [0, 0]] }, 26],
      ['fortress', { w: 11, h: 7, keep: 4, hall: 3 }, 28],
      ['towers', { w: 12, h: 6, height: 3, at: [[-10, -4], [-5, 4], [0, -4], [5, 4], [10, -4]] }, 30],
      ['towers', { w: 10, h: 6, height: 3, at: [[-8, -4], [8, -4], [-8, 4], [8, 4], [-3, 0], [3, 0]] }, 32],
      ['fortress', { w: 12, h: 8, keep: 4, hall: 4 }, 34],
    ],
    4: [
      ['bridges', { n: 3, layers: 2, gap: 8, arch: false, rails: true }, 10],
      ['bridges', { n: 3, layers: 2, gap: 8, arch: true, rails: true }, 11],
      ['bridges', { n: 3, layers: 3, gap: 10, arch: false, rails: true }, 12],
      ['bridges', { n: 3, layers: 3, gap: 10, arch: true, rails: true }, 13],
      ['bridges', { n: 4, layers: 2, gap: 7, arch: false, rails: true }, 14],
      ['bridges', { n: 4, layers: 2, gap: 11, arch: true, rails: false }, 15],
      ['bridges', { n: 4, layers: 3, gap: 7, arch: false, rails: true }, 16],
      ['bridges', { n: 4, layers: 2, gap: 11, arch: false, rails: true }, 17],
      ['bridges', { n: 4, layers: 4, gap: 9, arch: false, rails: true }, 18],
      ['bridges', { n: 4, layers: 3, gap: 11, arch: false, rails: true }, 19],
      ['bridges', { n: 4, layers: 3, gap: 11, arch: true, rails: true }, 20],
      ['bridges', { n: 5, layers: 2, gap: 12, arch: false, rails: false }, 21],
      ['bridges', { n: 5, layers: 2, gap: 8, arch: true, rails: true }, 22],
      ['bridges', { n: 5, layers: 2, gap: 12, arch: false, rails: true }, 23],
      ['bridges', { n: 5, layers: 3, gap: 12, arch: false, rails: false }, 24],
      ['bridges', { n: 5, layers: 3, gap: 8, arch: true, rails: true }, 26],
      ['bridges', { n: 5, layers: 3, gap: 10, arch: true, rails: true }, 28],
      ['bridges', { n: 5, layers: 4, gap: 10, arch: false, rails: true }, 30],
      ['bridges', { n: 5, layers: 3, gap: 12, arch: true, rails: true }, 32],
      ['bridges', { n: 5, layers: 4, gap: 12, arch: true, rails: true }, 34],
    ],
    5: [
      ['dragon', { len: 8, waves: 1, amp: 1, height: 2, head: 2 }, 12],
      ['dragon', { len: 9, waves: 1.5, amp: 1, height: 2, head: 2 }, 13],
      ['dragon', { len: 10, waves: 1, amp: 2, height: 3, head: 2 }, 14],
      ['dragon', { len: 11, waves: 2, amp: 1, height: 3, head: 3 }, 15],
      ['dragon', { len: 12, waves: 1.5, amp: 2, height: 3, head: 3 }, 16],
      ['dragon', { len: 12, waves: 2, amp: 2, height: 3, head: 3 }, 17],
      ['dragon', { len: 13, waves: 1, amp: 2, height: 4, head: 3 }, 18],
      ['dragon', { len: 14, waves: 2, amp: 2, height: 3, head: 3 }, 19],
      ['dragon', { len: 14, waves: 1.5, amp: 3, height: 4, head: 3 }, 20],
      ['dragon', { len: 15, waves: 2, amp: 2, height: 4, head: 3 }, 21],
      ['dragon', { len: 16, waves: 2.5, amp: 2, height: 4, head: 3 }, 22],
      ['dragon', { len: 16, waves: 1.5, amp: 3, height: 4, head: 3 }, 23],
      ['dragon', { len: 17, waves: 2, amp: 3, height: 4, head: 3 }, 24],
      ['dragon', { len: 18, waves: 2.5, amp: 2, height: 4, head: 3 }, 25],
      ['dragon', { len: 18, waves: 2, amp: 3, height: 5, head: 3 }, 26],
      ['dragon', { len: 19, waves: 3, amp: 2, height: 4, head: 3 }, 28],
      ['dragon', { len: 20, waves: 2, amp: 3, height: 5, head: 3 }, 30],
      ['dragon', { len: 20, waves: 2.5, amp: 3, height: 5, head: 3 }, 31],
      ['dragon', { len: 21, waves: 3, amp: 3, height: 5, head: 3 }, 32],
      ['dragon', { len: 22, waves: 2.5, amp: 3, height: 5, head: 3 }, 34],
    ],
  };

  // seconds for 3 stars, and the limit of the timed levels
  const parTime = (tiles) => Math.round(tiles * 1.9 + 10);
  const limitTime = (tiles) => Math.round(tiles * 3.6 + 30);
  function starsFor(tiles, secs) {
    const par = parTime(tiles);
    return secs <= par ? 3 : secs <= par * 1.7 ? 2 : 1;
  }

  const LEVELS = [];
  for (const c of CHAPTERS) {
    PLAN[c.id].forEach(([layout, p, types], i) => {
      const n = i + 1;
      const L = { id: `${c.id}-${n}`, ch: c.id, n, layout, p, types, seed: 1009 * c.id + 7919 * n + 17, lucky: 0, storm: 0, timer: false };
      // what each chapter adds: lucky red fives, shuffle storms, time limits, then all of them
      if (c.id === 2 || (c.id === 5 && n % 3 !== 0)) L.lucky = n < 8 ? 1 : 2;
      if (c.id === 3) L.storm = n < 10 ? 10 : 8;
      if (c.id === 5 && n % 2 === 0) L.storm = 9;
      if (c.id === 4 || (c.id === 5 && n % 3 === 0)) L.timer = true;
      if (c.id === 1 && n === 1) L.tutorial = true;
      LEVELS.push(L);
    });
  }

  const API = { CHAPTERS, LEVELS, PER, parTime, limitTime, starsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NMJ_LEVELS = API;
})(typeof window !== 'undefined' ? window : globalThis);
