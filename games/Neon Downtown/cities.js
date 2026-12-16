// Neon Downtown: the ten cities. Each one is the same road grid filled with its own buildings (models/bld-<id>.glb, made by
// scripts/ndt_cities_blender.py), its own light, ground and traffic, and its own 8 missions (missions.js).
// Neon Downtown itself keeps its fixed map (city.js, seed 7). The city comes from ?city=<id>, else the last one played.
// '@name' is a model of the city's own bundle (sizes in city-fp.js, metres); other names are the Kenney city kit (city.glb).
(function () {
  'use strict';
  const KHOUSES = 'abcdefghijklmnopqrstu'.split('').map((c) => 'building-type-' + c);
  const T = {
    neon: { NB: 10, seed: 7, icon: '🌃', look: 'neon', needStars: 0 },
    brick: {
      NB: 9, seed: 21, icon: '🧱', look: 'day', needStars: 15,
      rings: ['towers', 'rows', 'rows', 'rows', 'houses'],
      tall: ['@tower-1', '@tower-2', '@tower-3', '@block-5', '@block-4'],
      rows: ['@block-1', '@block-2', '@block-3', '@block-4', '@block-6', '@block-7', '@block-8'],
      houses: KHOUSES, lamp: 'light-square', trees: ['tree-large', 'tree-small'],
      decor: [['@planter_single', 1.4, 1.2], ['@bollard', 1.2, 0.3]],
      special: { '4,4': 'plaza', '2,5': 'park', '6,2': 'park', '1,1': 'stunt', '3,4': 'hospital', '5,5': 'police', '1,6': 'home', '6,6': 'parking', '2,2': 'parking' },
      ground: { pave: '#b8a99a', walk: '#cbbfb2', grass: '#6aa257', field: '#5d8a4f' }, traffic: 1.1, peds: 1.2, signals: true,
    },
    sunny: {
      NB: 7, seed: 33, icon: '☀️', look: 'day', needStars: 30,
      rings: ['rows', 'rows', 'houses', 'houses'],
      tall: ['@house-h', '@house-c', '@house-d'], rows: ['@house-a', '@house-b', '@house-c', '@house-d', '@house-e', '@house-f', '@house-g', '@house-h'],
      houses: KHOUSES, lamp: '@streetlight', trees: ['tree-large', 'tree-small'],
      decor: [['@bench', 1, 0.6], ['@bush', 1, 0.5], ['@firehydrant', 1, 0.3], ['@trash-a', 1, 0], ['@dumpster', 1, 1.4]],
      special: { '3,3': 'plaza', '1,4': 'park', '5,1': 'stunt', '2,3': 'hospital', '4,3': 'police', '1,5': 'home', '4,5': 'parking' },
      ground: { pave: '#d9cfc0', walk: '#e6ddd0', grass: '#7cc061', field: '#71b259' }, traffic: 0.8, peds: 1.1,
    },
    retro: {
      NB: 8, seed: 45, icon: '📼', look: 'evening', needStars: 45,
      rings: ['rows', 'rows', 'rows', 'houses'],
      tall: ['@block-4', '@block-6', '@block-2'], rows: ['@block-1', '@block-2', '@block-3', '@block-4', '@block-5', '@block-6', '@block-7', '@block-8'],
      houses: ['@block-1', '@block-7', '@block-3'], lamp: 'light-curved', trees: ['tree-large', 'tree-small'],
      decor: [['@detail-dumpster-closed', 1, 1.2], ['@detail-bench', 1, 0.5], ['@pallet', 1, 0.9], ['@scaffolding-structure', 1, 1.6], ['@detail-barrier-type-a', 1.3, 0.4]],
      special: { '3,3': 'plaza', '1,5': 'park', '6,1': 'stunt', '2,4': 'hospital', '5,4': 'police', '1,1': 'home', '6,6': 'parking', '4,1': 'parking' },
      ground: { pave: '#9c9488', walk: '#b3aa9c', grass: '#7f9a4e', field: '#6f8a45' }, road: { tint: '#c9b9a0' }, traffic: 1, peds: 1,
    },
    harbor: {
      NB: 8, seed: 57, icon: '⚓', look: 'day', needStars: 60,
      rings: ['towers', 'rows', 'rows', 'houses'],
      tall: ['@6story-stack', '@4story', '@4story-center', '@3story-balcony'],
      rows: ['@2story', '@2story-2', '@2story-balcony', '@2story-center', '@2story-columns', '@2story-double', '@2story-gableroof', '@2story-roundroof',
        '@2story-sidehouse', '@2story-sign', '@2story-slim', '@2story-stairs', '@2story-wide', '@2story-wide-2doors', '@3story-slim', '@3story-small',
        '@4story-wide-2doors', '@4story-wide-2doors-roof'],
      houses: ['@1story', '@1story-gableroof', '@1story-roundroof', '@1story-sign', '@2story-gableroof'], lamp: 'light-curved', trees: ['tree-large', 'tree-small'],
      decor: [],
      special: { '3,3': 'plaza', '1,4': 'park', '6,5': 'park', '5,1': 'stunt', '2,3': 'hospital', '4,4': 'police', '1,1': 'home', '6,2': 'parking' },
      ground: { pave: '#cfc7b8', walk: '#e2dbcd', grass: '#79b264', field: '#3f86b8' }, traffic: 0.9, peds: 1.2,
    },
    sprawl: {
      NB: 9, seed: 69, icon: '🌆', look: 'neon', needStars: 75,
      rings: ['towers', 'towers', 'rows', 'rows', 'rows'],
      tall: ['@tower-5', '@tower-6', '@tower-7', '@tower-8', '@4-story'],
      rows: ['@tower-1', '@tower-2', '@tower-3', '@tower-4', '@2-story', '@2story-long', '@4-story-long', '@4-story'],
      houses: ['@tower-1', '@tower-2', '@2-story'], lamp: 'light-square-double', trees: ['tree-small'],
      decor: [],
      special: { '4,4': 'plaza', '2,6': 'park', '1,1': 'stunt', '7,7': 'stunt', '3,4': 'hospital', '5,3': 'police', '1,6': 'home', '6,2': 'parking', '7,5': 'parking' },
      ground: { pave: '#4a4a5c', walk: '#5b5b70', grass: '#3d6b52', field: '#252536' }, road: { tint: '#8a86a8' }, traffic: 1.2, peds: 1.1, signals: true,
    },
    ruins: {
      NB: 8, seed: 81, icon: '☢️', look: 'smog', needStars: 90,
      rings: ['rows', 'rows', 'rows', 'houses'],
      tall: ['@ruin-1', '@ruin-5'], rows: ['@ruin-1', '@ruin-2', '@ruin-5', '@ruin-6', '@ruin-7'],
      houses: ['@ruin-1', '@ruin-5'], lamp: 'light-curved', trees: ['tree-small'],
      decor: [['@wreckage-3-types', 0.5, 2.5], ['@billboards-4-types', 1, 1], ['@fire-stairs', 1, 1.5]],
      special: { '3,4': 'plaza', '1,5': 'park', '6,1': 'stunt', '2,2': 'hospital', '5,5': 'police', '1,1': 'home', '6,6': 'parking' },
      ground: { pave: '#7d776c', walk: '#8f887c', grass: '#7a7a4c', field: '#6b6650' }, road: { tint: '#8c8578' }, traffic: 0.45, peds: 0.5,
    },
    west: {
      NB: 6, seed: 93, icon: '🌵', look: 'desert', needStars: 105,
      rings: ['rows', 'rows', 'houses'],
      tall: ['@shop-4', '@shop-7'], rows: ['@shop-1', '@shop-2', '@shop-3', '@shop-4', '@shop-5', '@shop-6', '@shop-7', '@shop-8'],
      houses: ['@shop-6', '@shop-5', '@shop-2'], lamp: '@lantern', trees: ['@cactus-a', '@cactus-b', '@cactus-d'],
      decor: [['@barrel-a', 1, 0.5], ['@crate', 1, 0.5], ['@trough-a', 1, 0.6], ['@hitching-post', 1, 0.3], ['@cart-a', 1, 1.2], ['@water-tank', 1, 1.6],
        ['@windmill', 1, 1.6], ['@tumbleweed', 1, 0], ['@wheel-a', 1, 0.3]],
      special: { '2,2': 'plaza', '0,4': 'park', '4,0': 'stunt', '3,2': 'hospital', '2,3': 'police', '0,0': 'home', '5,4': 'parking' },
      ground: { pave: '#c9a77a', walk: '#d6b88e', grass: '#b99a66', field: '#d2ad78' }, road: { tint: '#d8b98a', plain: true }, traffic: 0.55, peds: 0.8,
    },
    old: {
      NB: 7, seed: 105, icon: '🏰', look: 'golden', needStars: 120,
      rings: ['rows', 'rows', 'rows', 'houses'],
      tall: ['@house-5', '@house-2'], rows: ['@house-1', '@house-2', '@house-3', '@house-4', '@house-5', '@house-6', '@house-7', '@house-8'],
      houses: ['@house-1', '@house-3', '@house-4', '@house-7'], lamp: 'light-curved', trees: ['tree-large', 'tree-small'],
      decor: [['@wagon', 1, 1.2], ['@crate', 1, 0.6], ['@vine2', 1, 0]],
      special: { '3,3': 'plaza', '1,4': 'park', '5,1': 'stunt', '2,3': 'hospital', '4,3': 'police', '1,1': 'home', '5,5': 'parking' },
      ground: { pave: '#a99a86', walk: '#bcae99', grass: '#74a35a', field: '#689650' }, road: { tint: '#9d958a', plain: true }, traffic: 0.6, peds: 1.3,
    },
    frost: {
      NB: 7, seed: 117, icon: '❄️', look: 'snow', needStars: 135,
      rings: ['rows', 'houses', 'houses', 'houses'],
      tall: ['@cabin-4', '@cabin-2'], rows: ['@cabin-1', '@cabin-2', '@cabin-3', '@cabin-4', '@cabin-5', '@cabin-6'],
      houses: ['@cabin-1', '@cabin-3', '@cabin-5', '@cabin-6', '@cabin-2'], lamp: '@lantern', trees: ['@tree-snow-a', '@tree-snow-b', '@tree-snow-c', '@tree-decorated-snow'],
      decor: [['@snowman', 0.7, 0.6], ['@snowman-hat', 0.7, 0.6], ['@bench', 0.6, 0.6], ['@snow-pile', 1, 0], ['@sled', 0.6, 0], ['@present-a-cube', 0.5, 0.3], ['@rocks-large', 0.5, 1.5]],
      special: { '3,3': 'plaza', '1,4': 'park', '5,1': 'stunt', '2,3': 'hospital', '4,3': 'police', '1,1': 'home', '5,5': 'parking' },
      ground: { pave: '#e6ebf2', walk: '#f2f5fa', grass: '#f4f7fb', field: '#eef2f8' }, road: { tint: '#c6cdd8' }, traffic: 0.6, peds: 0.8,
    },
  };
  const ORDER = ['neon', 'brick', 'sunny', 'retro', 'harbor', 'sprawl', 'ruins', 'west', 'old', 'frost'];
  let id = null;
  try { id = new URLSearchParams(location.search).get('city'); } catch (e) { /* no URL */ }
  if (!T[id]) { try { id = localStorage.getItem('ndt_city'); } catch (e) { id = null; } }
  if (!T[id]) id = 'neon';
  for (const k of ORDER) Object.assign(T[k], { id: k, key: 'ndt_city_' + k, bundle: k === 'neon' ? null : 'bld-' + k });
  window.NDT_CITIES = { ORDER, T };
  window.NDT_THEME = T[id];
})();
