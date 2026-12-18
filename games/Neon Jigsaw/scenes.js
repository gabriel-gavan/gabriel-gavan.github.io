// Neon Jigsaw: the 60 dioramas behind the pictures. Each one is built from the chapter's models (see scripts/pack_models.py njg):
// a base (a grass slab, a hex island, a dungeon room, a sand island in the sea, moon tiles), the models that make the picture,
// fillers scattered around them, a light and a camera angle. build() returns the group; the game renders it into the puzzle's picture
// and puts the same diorama on the table when the puzzle is solved.
(function () {
  'use strict';

  // light presets: sky gradient (top, bottom), sun colour and strength, hemisphere sky / ground and strength, sun height (degrees)
  const LIGHTS = {
    day: { sky: ['#6fbdf7', '#e4f4ff'], sun: '#fff3e0', sunI: 1.9, hs: '#d4ecff', hg: '#6e6248', hI: 0.75, alt: 52 },
    morning: { sky: ['#8fd2ff', '#fff1f2'], sun: '#ffe8d4', sunI: 1.8, hs: '#e6f0ff', hg: '#6e6a5a', hI: 0.75, alt: 34 },
    gold: { sky: ['#ff9f5a', '#ffe6bd'], sun: '#ffc87e', sunI: 2.0, hs: '#ffe0b8', hg: '#6a4a3a', hI: 0.6, alt: 22 },
    dusk: { sky: ['#2f2466', '#ff8d6a'], sun: '#ff9a70', sunI: 1.5, hs: '#9b8ae0', hg: '#3a2a40', hI: 0.6, alt: 16 },
    night: { sky: ['#0a0f2e', '#26377a'], sun: '#a9c0ff', sunI: 0.9, hs: '#7f90d8', hg: '#1d2038', hI: 0.45, alt: 48, lamps: true },
    dungeon: { sky: ['#140e1c', '#33223a'], sun: '#ffd2a0', sunI: 0.35, hs: '#a58fc0', hg: '#2a1f26', hI: 0.35, alt: 60, lamps: true },
    space: { sky: ['#04031a', '#2c1756'], sun: '#ecebff', sunI: 1.7, hs: '#9aa4ff', hg: '#2a2238', hI: 0.45, alt: 40, stars: true },
  };

  // [name, size, x, z, turn (degrees), y, mode]: mode 'h' scales to a height (default), 'n' keeps the pack's own scale times size,
  // 'm' scales the largest side to size
  const FOREST = [
    { size: [5, 4], heroes: [['Fox', 0.55, 0.2, 0.4, 210], ['Mushroom_Common', 0.16, -0.5, 0.7, 0], ['Mushroom_Common', 0.12, -0.75, 0.45, 40], ['stump_old', 0.3, 1.1, 0.1, 0, 0, 'h']],
      trees: ['CommonTree_1', 'CommonTree_2', 'Pine_1'], fill: ['Flower_3_Group', 'Flower_4_Group', 'Grass_Common_Tall', 'Bush_Common_Flowers', 'Clover_1'], nTrees: 6, nFill: 16, light: 'day', az: 20, el: 34 },
    { size: [5, 5], river: 'x', heroes: [['Deer', 0.95, -0.4, 1.1, 160], ['lily_large', 0.05, 1.2, 0, 0], ['lily_large', 0.05, 1.5, 0.2, 60]],
      trees: ['Pine_1', 'Pine_2', 'CommonTree_2'], fill: ['Grass_Wispy_Tall', 'Fern_1', 'Bush_Common', 'Flower_3_Group'], nTrees: 6, nFill: 12, light: 'morning', az: 30, el: 32 },
    { size: [5, 4], heroes: [['stump_old', 0.4, 0, 0.2, 0], ...[0, 1, 2, 3, 4, 5, 6].map((k) => [k % 2 ? 'Mushroom_Common' : 'Mushroom_Laetiporus', 0.2, Math.cos(k * 0.9) * 0.85, 0.2 + Math.sin(k * 0.9) * 0.7, k * 50]), ['Fox', 0.45, 1.5, 0.9, 250]],
      trees: ['TwistedTree_1', 'CommonTree_3', 'Pine_4'], fill: ['Fern_1', 'Grass_Common_Tall', 'mushroom_redGroup', 'Plant_7_Big'], nTrees: 5, nFill: 12, light: 'gold', az: -15, el: 36 },
    { size: [5, 4], heroes: [['Rock_Medium_3', 0.9, -0.2, 0, 20], ['Wolf', 0.6, 0.9, 0.7, 230], ['Rock_Medium_1', 0.5, -1.4, 0.8, 0]],
      trees: ['Pine_1', 'Pine_2', 'Pine_4', 'DeadTree_1'], fill: ['Grass_Wispy_Tall', 'Pebble_Round_1', 'Pebble_Round_2', 'Fern_1'], nTrees: 7, nFill: 12, light: 'dusk', az: 25, el: 30 },
    { size: [6, 4], path: 'x', heroes: [['Stag', 1.15, 0.3, 0.05, 270], ['RockPath_Round_Small_1', 0.05, -1.6, 0.9, 0]],
      trees: ['CommonTree_1', 'CommonTree_2', 'CommonTree_3'], fill: ['Bush_Common', 'Flower_4_Group', 'Grass_Common_Tall', 'Clover_1'], nTrees: 7, nFill: 14, light: 'day', az: 10, el: 30 },
    { size: [5, 5], pond: true, heroes: [['Deer', 0.9, -0.9, 0.9, 135], ['Fox', 0.45, 1.3, 1.2, 200], ['lily_large', 0.05, 0.3, 0.2, 0]],
      trees: ['Pine_1', 'Pine_2', 'Pine_4'], fill: ['Grass_Wispy_Tall', 'Fern_1', 'Rock_Medium_2', 'Flower_3_Group'], nTrees: 8, nFill: 12, light: 'morning', az: 35, el: 38 },
    { size: [5, 5], river: 'z', heroes: [['bridge_wood', 1.0, 0, 0, 90, 0, 'm'], ['Fox', 0.45, 0, 0, 90, 0.12], ['log', 0.12, 1.4, 1.2, 30]],
      trees: ['CommonTree_1', 'CommonTree_3', 'Pine_2'], fill: ['Bush_Common_Flowers', 'Grass_Common_Tall', 'Flower_4_Group', 'Mushroom_Common'], nTrees: 6, nFill: 14, light: 'day', az: 40, el: 36 },
    { size: [5, 4], heroes: [['TwistedTree_1', 2.6, 0, -0.3, 0], ['Fox', 0.45, 1.0, 1.0, 220], ['Mushroom_Laetiporus', 0.22, -0.9, 0.8, 0], ['Plant_1_Big', 0.6, -1.6, 0.2, 0]],
      trees: ['CommonTree_2', 'Pine_1'], fill: ['Flower_3_Group', 'Flower_4_Group', 'Clover_1', 'Grass_Wispy_Tall'], nTrees: 3, nFill: 16, light: 'gold', az: 15, el: 26 },
    { size: [5, 4], heroes: [['Wolf', 0.6, -0.6, 0.6, 140], ['Wolf', 0.55, 0.5, 0.9, 200], ['Stag', 1.1, 0.1, -0.6, 180], ['DeadTree_1', 2.1, -1.8, -1.2, 0]],
      trees: ['Pine_2', 'Pine_4', 'DeadTree_1'], fill: ['Rock_Medium_2', 'Grass_Wispy_Tall', 'Pebble_Round_1', 'Fern_1'], nTrees: 6, nFill: 10, light: 'night', az: 20, el: 32 },
    { size: [6, 5], river: 'x', heroes: [['Stag', 1.15, -1.2, 1.4, 150], ['Deer', 0.9, 0.9, 1.5, 210], ['Fox', 0.45, 2.0, 1.9, 250], ['bridge_wood', 1.0, -0.5, 0, 0, 0, 'm']],
      trees: ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'Pine_1', 'TwistedTree_1'], fill: ['Flower_3_Group', 'Flower_4_Group', 'Bush_Common_Flowers', 'Clover_1', 'Grass_Common_Tall'], nTrees: 8, nFill: 20, light: 'morning', az: 25, el: 34 },
  ];

  const COUNTRY = [
    { size: [5, 4], river: 'x', riverAt: 1, heroes: [['tent_detailedOpen', 1, -0.6, -0.6, 20, 0, 'n'], ['campfire_logs', 1, 0.6, -0.2, 0, 0, 'n'], ['log_stack', 1, 1.6, -0.8, 80, 0, 'n'], ['canoe', 1, 0.8, 1.0, 80, 0.02, 'n']],
      trees: ['tree_pineTallA_detailed', 'tree_pineRoundC', 'tree_default'], fill: ['grass_large', 'flower_redA', 'flower_yellowB', 'plant_bush'], nTrees: 7, nFill: 12, light: 'dusk', az: 20, el: 34 },
    { size: [5, 4], crops: 'corn', heroes: [['Cow', 0.5, 1.4, 0.9, 230], ['fence_simple', 1, -1.5, 1.45, 0, 0, 'n'], ['fence_simple', 1, -0.5, 1.45, 0, 0, 'n'], ['fence_gate', 1, 0.5, 1.45, 0, 0, 'n']],
      trees: ['tree_oak', 'tree_default'], fill: ['grass_large', 'flower_yellowB', 'plant_bush'], nTrees: 5, nFill: 10, light: 'day', az: 15, el: 38 },
    { size: [5, 4], heroes: [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ['crop_pumpkin', 1, -1.6 + (k % 4) * 0.7, -0.1 + Math.floor(k / 4) * 0.7, k * 40, 0, 'n']), ['Horse', 0.55, 1.4, 0.8, 220], ['fence_simple', 1, 0, -0.9, 0, 0, 'n']],
      trees: ['tree_oak_fall', 'tree_default_fall'], fill: ['grass_large', 'plant_bushLarge', 'crop_melon'], nTrees: 6, nFill: 8, light: 'gold', az: 25, el: 36 },
    { size: [5, 5], river: 'z', heroes: [['bridge_wood', 1, 0, 0.3, 90, 0, 'n'], ['Donkey', 0.45, -1.1, 0.9, 120], ['sign', 1, 1.0, 0.9, -20, 0, 'n']],
      trees: ['tree_default', 'tree_fat', 'tree_pineRoundC'], fill: ['grass_large', 'flower_purpleC', 'flower_redA', 'rock_largeA'], nTrees: 7, nFill: 12, light: 'day', az: 35, el: 34 },
    { size: [5, 5], waterfall: true, heroes: [['rock_tallB', 1, 1.5, 0.6, 0, 0, 'n'], ['Alpaca', 0.5, -1.3, 1.2, 150], ['lily_large', 1, 0.2, 1.4, 0, 0.03, 'n']],
      trees: ['tree_pineTallA_detailed', 'tree_default'], fill: ['grass_large', 'plant_bush', 'flower_yellowB', 'stone_tallC'], nTrees: 5, nFill: 10, light: 'morning', az: 15, el: 28 },
    { size: [5, 4], heroes: [...[0, 1, 2, 3, 4, 5].map((k) => [k % 2 ? 'statue_obelisk' : 'statue_column', 1, Math.cos(k * 1.047) * 1.1, 0.1 + Math.sin(k * 1.047) * 0.85, k * 30, 0, 'n']), ['stone_tallC', 1, 0, 0.1, 0, 0, 'n']],
      trees: ['tree_pineRoundC', 'tree_fat'], fill: ['grass_large', 'flower_purpleC', 'mushroom_redTall', 'rock_largeA'], nTrees: 6, nFill: 12, light: 'night', az: 20, el: 34 },
    { size: [5, 5], pond: true, heroes: [['canoe', 1, 0.2, 0.1, 30, 0.02, 'n'], ['tent_smallClosed', 1, -1.5, 1.3, 40, 0, 'n'], ['Horse', 0.55, 1.5, 1.4, 200], ['lily_large', 1, -0.4, -0.3, 0, 0.03, 'n']],
      trees: ['tree_pineTallA_detailed', 'tree_oak'], fill: ['grass_large', 'plant_bush', 'flower_redA'], nTrees: 7, nFill: 10, light: 'gold', az: 30, el: 36 },
    { size: [6, 4], path: 'x', heroes: [['Donkey', 0.45, 0.4, 0.05, 270], ['sign', 1, -1.6, 0.8, 10, 0, 'n'], ['log', 1, 1.8, 0.9, 40, 0, 'n']],
      trees: ['tree_oak_fall', 'tree_default_fall', 'tree_fat'], fill: ['plant_bushLarge', 'grass_large', 'mushroom_redTall', 'flower_yellowB'], nTrees: 8, nFill: 12, light: 'gold', az: 10, el: 32 },
    { size: [5, 4], heroes: [...[0, 1, 2, 3, 4, 5].map((k) => ['tree_oak', 1, -1.5 + (k % 3) * 1.5, -0.9 + Math.floor(k / 3) * 1.1, k * 60, 0, 'n']), ['Alpaca', 0.5, 0.7, 1.2, 220], ['pot_large', 1, -0.8, 1.2, 0, 0, 'n']],
      trees: [], fill: ['flower_redA', 'flower_yellowB', 'flower_purpleC', 'grass_large'], nTrees: 0, nFill: 18, light: 'day', az: 20, el: 40 },
    { size: [6, 5], heroes: [['Cow', 0.5, -1.2, 0.2, 120], ['Bull', 0.55, 0.6, -0.4, 200], ['Horse', 0.55, 1.5, 0.9, 240], ['Donkey', 0.45, -0.3, 1.3, 160],
      ...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => ['fence_simple', 1, x, 2.45, 0, 0, 'n'])],
      trees: ['tree_default', 'tree_oak', 'tree_fat'], fill: ['grass_large', 'flower_yellowB', 'plant_bush'], nTrees: 7, nFill: 14, light: 'morning', az: 20, el: 36 },
  ];

  // hex islands: rings of tiles around (0, 0); water: tiles that are water; place: [name, q, r, turn (sixths), dx, dz]
  const VILLAGE = [
    { rings: 2, water: [], place: [['building_windmill_blue', 0, 0, 0], ['building_home_A_blue', 1, -1, 2], ['building_home_B_red', -1, 1, 4], ['trees_A_large', 2, -1, 0], ['tree_single_A', -2, 1, 0], ['building_grain', 1, 0, 0], ['building_grain', 0, 1, 0]],
      fill: ['tree_single_A', 'tree_single_B', 'barrel', 'sack'], light: 'day', az: 25, el: 38 },
    { rings: 2, water: [], place: [['building_castle_blue', 0, 0, 0], ['building_tower_A_blue', 2, -1, 0], ['building_tower_A_blue', -2, 1, 0], ['wall_straight', 1, 1, 0], ['wall_straight', -1, -1, 0], ['flag_red', 1, -1, 0]],
      fill: ['trees_A_medium', 'tree_single_B', 'rock_single_A'], light: 'gold', az: 20, el: 36 },
    { rings: 2, water: [], place: [['building_market_blue', 0, 0, 0], ['building_well_blue', 1, 0, 0], ['building_tavern_red', -1, 0, 2], ['building_home_A_red', 0, -1, 3], ['building_home_B_blue', 1, -1, 1], ['building_home_A_blue', -1, 1, 5], ['tree_single_B', 0, 1, 0]],
      fill: ['barrel', 'crate_A_big', 'sack', 'tree_single_A'], light: 'day', az: 30, el: 40 },
    { rings: 2, water: [[0, 0], [1, 0], [-1, 0], [2, 0], [-2, 0]], place: [['building_watermill_blue', 0, -1, 0], ['building_bridge_A', 1, 0, 1], ['building_home_B_red', -1, 1, 4], ['trees_B_large', 1, 1, 0], ['waterlily_A', -1, 0, 0], ['waterlily_A', 0, 0, 0]],
      fill: ['tree_single_A', 'tree_single_B', 'barrel'], light: 'morning', az: 15, el: 38 },
    { rings: 2, water: [], place: [['building_church_blue', 0, 0, 0], ['building_home_A_blue', 1, 0, 1], ['building_home_B_blue', -1, 0, 5], ['building_home_A_red', 0, 1, 3], ['trees_A_large', -1, -1, 0], ['trees_A_medium', 2, -2, 0]],
      fill: ['tree_single_A', 'tree_single_B', 'flag_red'], light: 'dusk', az: 25, el: 34 },
    { rings: 2, water: [], place: [['building_lumbermill_blue', 0, 0, 0], ['resource_lumber', 1, 0, 0], ['resource_lumber', 1, -1, 2], ['tent', -1, 1, 0], ['trees_A_large', -1, 0, 0], ['trees_B_large', 0, -1, 0], ['trees_A_medium', 2, -1, 0], ['trees_B_large', -2, 1, 0]],
      fill: ['tree_single_A', 'tree_single_B', 'wheelbarrow'], light: 'day', az: 35, el: 38 },
    { rings: 2, water: [], place: [['mountain_A_grass_trees', 0, -1, 0], ['building_mine_blue', 0, 0, 0], ['mountain_B', 1, -1, 0], ['hills_A_trees', -1, 0, 0], ['crate_A_big', 1, 0, 0], ['wheelbarrow', 0, 1, 1]],
      fill: ['rock_single_A', 'tree_single_B', 'crate_A_big', 'barrel'], light: 'gold', az: 20, el: 32 },
    { rings: 2, water: [], place: [['building_barracks_blue', 0, 0, 0], ['building_archeryrange_blue', 1, -1, 1], ['building_tower_A_blue', -1, 1, 0], ['wall_straight', 1, 0, 1], ['wall_straight', -1, 0, 1], ['flag_red', 0, 1, 0], ['tent', 1, 1, 0]],
      fill: ['barrel', 'crate_A_big', 'tree_single_A'], light: 'day', az: 25, el: 40 },
    { rings: 2, water: [[0, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 0], [-1, 1]], place: [['building_home_A_blue', 2, -1, 2], ['building_home_B_red', -2, 1, 5], ['building_home_A_red', 1, 1, 3], ['building_tavern_blue', -1, -1, 0], ['building_windmill_red', 2, -2, 1],
      ['waterlily_A', 0, 0, 0], ['waterlily_A', 1, -1, 0], ['waterlily_A', -1, 1, 0]], fill: ['tree_single_A', 'tree_single_B', 'trees_A_medium'], light: 'morning', az: 20, el: 44 },
    { rings: 3, water: [], place: [['building_castle_blue', 0, 0, 0], ['building_church_blue', 2, -1, 0], ['building_tavern_red', -2, 1, 2], ['building_windmill_blue', 1, 1, 0], ['building_home_A_red', -1, 2, 4], ['building_home_B_blue', 2, -2, 1],
      ['building_market_blue', -1, -1, 0], ['building_well_blue', 0, 1, 0], ['building_tower_A_blue', 3, -2, 0], ['trees_A_large', -3, 1, 0], ['trees_B_large', 0, -2, 0], ['mountain_A_grass_trees', -2, -1, 0]],
      fill: ['tree_single_A', 'tree_single_B', 'barrel', 'flag_red'], light: 'gold', az: 25, el: 40 },
  ];

  // dungeon rooms: 3 x 3 floor tiles, walls behind and to the left; place: [name, x, z, turn (degrees), y, size]
  const DUNGEON = [
    { floor: 'floor_tile_large', walls: ['wall', 'wall_arched', 'wall'], left: ['wall', 'wall', 'wall'], place: [['chest_gold', 0, -2, 0], ['coin_stack_large', 1.8, -1.4, 20], ['coin_stack_large', -1.6, -1.2, -30], ['barrel_large', -4.4, -4.2, 0], ['barrel_small_stack', 3.6, -4.6, 0]],
      torches: [[-3, -5.45], [3, -5.45], [-5.45, 0]], light: 'dungeon', az: 30, el: 38 },
    { floor: 'floor_tile_large', walls: ['wall', 'wall_window_open', 'wall'], left: ['wall', 'wall', 'wall'], place: [['table_long_decorated_A', 0, -0.5, 90], ['chair', -1.4, 0.6, 180], ['chair', 0, 0.6, 180], ['chair', 1.4, 0.6, 180], ['banner_patternA_red', 0, -5.3, 0, 0.8], ['candle_triple', -3.8, -3.8, 0]],
      torches: [[-3.5, -5.45], [3.5, -5.45]], light: 'dungeon', az: 25, el: 36 },
    { floor: 'floor_tile_large', walls: ['wall', 'wall', 'wall_window_open'], left: ['wall', 'wall', 'wall'], place: [['bed_decorated', -2.8, -3.6, 0], ['shelf_small_candles', 1.2, -5.2, 0], ['trunk_large_A', -2.8, -0.9, 0], ['stool', 2.4, -1.4, 0], ['table_medium_tablecloth_decorated_B', 2.6, -3.2, 0]],
      torches: [[-0.5, -5.45], [-5.45, 1.5]], light: 'dungeon', az: 35, el: 40 },
    { floor: 'floor_tile_large_rocks', walls: ['wall', 'wall', 'wall'], left: ['wall', 'wall_arched', 'wall'], place: [['sword_shield', -2.5, -5.2, 0, 1.5], ['sword_shield_gold', 0.5, -5.2, 0, 1.5], ['sword_shield', 3.4, -5.2, 0, 1.5], ['crates_stacked', -4.2, -2.8, 15], ['barrel_large', 3.8, -1.2, 0], ['box_stacked', 2.6, -3.6, 0]],
      torches: [[-1, -5.45], [-5.45, -2]], light: 'dungeon', az: 20, el: 38 },
    { floor: 'floor_dirt_large', walls: ['wall', 'wall_doorway', 'wall'], left: ['wall', 'wall', 'wall'], place: [['keg_decorated', -3, -4, 0], ['barrel_large', 2.6, -4.2, 0], ['barrel_small_stack', 4.2, -2, 90], ['barrel_large', -4.4, -0.8, 0], ['bottle_A_green', 0.2, -1.8, 0], ['table_medium_tablecloth_decorated_B', 0.5, -1.2, 0]],
      torches: [[-4.5, -5.45], [4.5, -5.45]], light: 'dungeon', az: 30, el: 36 },
    { floor: 'floor_tile_large', walls: ['wall', 'wall', 'wall'], left: ['wall', 'wall', 'wall'], place: [['shelves', -3, -5.1, 0], ['shelves', 0, -5.1, 0], ['shelves', 3, -5.1, 0], ['shelves', -5.1, -2.5, 90], ['table_medium_tablecloth_decorated_B', 0.4, -1.5, 0], ['chair', 0.4, 0.2, 180], ['candle_triple', 2.4, -1.6, 0]],
      torches: [[4.8, -5.45], [-5.45, 1.8]], light: 'dungeon', az: 25, el: 38 },
    { floor: 'floor_tile_large_rocks', walls: ['wall_broken', 'wall', 'wall_broken'], left: ['wall', 'wall_broken', 'wall'], place: [['rubble_large', 0.5, -3.6, 10], ['pillar', -3.5, -1.5, 0], ['column', 2.8, 0.6, 30], ['column', -1.5, 1.2, 80]],
      torches: [[-5.45, -3.5]], light: 'dungeon', az: 15, el: 40 },
    { floor: 'floor_tile_large', walls: ['wall', 'wall_arched', 'wall'], left: ['wall', 'wall', 'wall'], place: [['pillar_decorated', -3, -2.5, 0], ['pillar_decorated', 3, -2.5, 0], ['banner_shield_blue', 0, -5.3, 0, 0.8], ['chest', 0, -3.2, 0], ['banner_patternA_red', -5.3, -1.5, 90, 0.8]],
      torches: [[-1.8, -5.45], [1.8, -5.45]], light: 'dungeon', az: 0, el: 30 },
    { floor: 'floor_tile_large', walls: ['wall', 'wall', 'wall'], left: ['wall', 'wall_doorway', 'wall'], place: [['stairs', 2.5, -3.5, 0], ['crates_stacked', -3.8, -3.8, 0], ['keyring_hanging', -1.2, -5.3, 0, 2.2], ['barrel_large', -1.5, -0.8, 0], ['trunk_large_A', 1, 0.8, 30]],
      torches: [[-1.5, -5.45], [-5.45, 2]], light: 'dungeon', az: 30, el: 36 },
    { floor: 'floor_tile_large', walls: ['wall_arched', 'wall', 'wall_arched'], left: ['wall_arched', 'wall', 'wall_arched'], place: [['chest_gold', -1.2, -3.2, 0], ['chest_gold', 1.6, -3.4, -15], ['chest', 3.8, -1, -70], ['coin_stack_large', 0, -1, 0], ['coin_stack_large', -3, -0.5, 40], ['pillar_decorated', -3.8, -3.8, 0],
      ['sword_shield_gold', 0.2, -5.2, 0, 1.5], ['candle_triple', 3.8, -4, 0]], torches: [[-2, -5.45], [2.5, -5.45], [-5.45, 0.5]], light: 'dungeon', az: 30, el: 38 },
  ];

  // islands: sand patches on the sea; place: [name, x, z, turn, y, size (pack scale)]
  const PIRATE = [
    { islands: [[0, 0, 1]], place: [['chest', 0.4, 0.2, -20], ['hole', -1.4, 0.4, 0], ['tool-shovel', -1.6, 1.2, 20, 0, 1, 'lean'], ['palm-detailed-bend', -2.2, -1.6, 30], ['palm-straight', 2.4, -1.4, 0], ['rocks-sand-c', 2.6, 1.2, 0, 0, 0.5]],
      light: 'day', az: 20, el: 34 },
    { islands: [[-3, -1, 0.8]], place: [['ship-wreck', 2.6, 0.5, 60, -0.8, 0.8], ['rocks-a', -0.8, 1.8, 0, -0.4, 0.6], ['barrel', -2.4, 0, 30], ['crate', -3.4, 0.6, 10], ['palm-bend', -4, -2, 0]],
      light: 'dusk', az: 15, el: 30 },
    { islands: [[-4.2, -2, 0.6]], place: [['ship-pirate-large', 0.8, 0.4, 70, -0.6, 0.8], ['palm-straight', -4.4, -2.6, 0], ['boat-row-small', -2.4, 1.6, 40, -0.2]],
      light: 'day', az: 25, el: 28 },
    { islands: [[-1.5, -1.5, 0.9]], place: [['structure-platform-dock', 1.6, 0.5, 0, -0.3], ['structure-platform-dock-small', 1.6, 2.9, 0, -0.3], ['boat-row-large', 3.8, 1.4, 90, -0.25], ['crate', 1.4, 0.2, 10, 0.95], ['barrel', 2.1, 0.9, 0, 0.95], ['palm-detailed-straight', -2.4, -2.4, 0], ['crate-bottles', -1, -0.6, 30]],
      light: 'morning', az: 30, el: 36 },
    { islands: [[0, 0, 1]], place: [['tower-watch', -0.6, -0.8, 20], ['cannon', 1.4, 1.2, -40], ['cannon-ball', 0.6, 1.6, 0], ['cannon-ball', 0.9, 1.9, 0], ['palm-bend', -2.6, 0.6, 60], ['palm-straight', 2.4, -1.6, 0]],
      light: 'gold', az: 25, el: 34 },
    { islands: [[-1.8, -0.8, 0.8]], place: [['rocks-b', -1.8, -0.8, 0, 0, 0.9], ['tower-complete-large', -1.8, -1.0, 0, 2.9, 0.5], ['ship-medium', 3.2, 0.8, -60, -0.6, 0.6], ['rocks-sand-c', 0.4, 1.5, 0, 0, 0.5]],
      light: 'dusk', az: 20, el: 28 },
    { islands: [[0, -0.5, 1.1]], place: [['castle-gate', 0, -1.6, 0, 0, 0.8], ['castle-wall', -2.4, -1.6, 0, 0, 0.8], ['castle-window', 2.4, -1.6, 0, 0, 0.8], ['cannon-mobile', -1.4, 0.8, -20], ['cannon-mobile', 1.4, 0.8, 20], ['flag-pirate-high', 0, -2.4, 0, 3.4, 0.8]],
      light: 'day', az: 10, el: 32 },
    { islands: [[-3.6, 1.6, 0.6]], place: [['ship-ghost', 0.6, -0.6, 60, -0.6, 0.85], ['rocks-a', -3.8, 1.6, 0, -0.4, 0.5], ['rocks-b', 3.6, 1.8, 0, -0.6, 0.45]],
      light: 'night', az: 20, el: 26 },
    { islands: [[0, 0, 1.1]], place: [['structure', -0.8, -0.6, 0], ['structure-roof', -0.8, -0.6, 0, 2.15], ['barrel', 1.2, -0.8, 0], ['barrel', 1.8, -0.2, 40], ['crate', 1.4, 0.8, 10], ['flag-pirate-high', -2.6, -1.4, 0], ['palm-detailed-bend', 2.6, -1.8, 200], ['bottle-large', 0.6, 0.4, 0]],
      light: 'gold', az: 30, el: 36 },
    { islands: [[0, 1.4, 0.7]], place: [['ship-pirate-medium', -3.2, -1.4, 100, -0.6, 0.6], ['ship-medium', 3.2, -1.6, -80, -0.6, 0.6], ['cannon', -0.6, 1.4, -10], ['cannon', 0.8, 1.6, 15], ['palm-straight', 0, 0.6, 0], ['flag-pirate-high', 1.8, 1.2, 0]],
      light: 'dusk', az: 15, el: 30 },
  ];

  // moon bases: size x size terrain tiles; place: [name, x, z, turn, y, size (pack scale, or 'm' size for the big ships)]
  const SPACE = [
    { size: [5, 4], place: [['platform_large', 0, 0, 0], ['rocket_baseA', 0, 0, 0, 0.1], ['rocket_fuelA', 0, 0, 0, 1.7], ['rocket_sidesA', 0, 0, 0, 2.2], ['rocket_topA', 0, 0, 0, 3.2], ['astronautA', 1.5, 0.9, 200], ['barrels', -1.6, 0.8, 30]],
      fill: ['rock_largeA', 'rocks_smallA', 'crater'], light: 'space', az: 25, el: 26 },
    { size: [5, 4], place: [['hangar_largeA', -0.6, -0.6, 90], ['craft_cargoA', 1.4, 0.6, -30], ['barrels', -1.8, 1.1, 0], ['astronautB', 0.2, 1.1, 160]],
      fill: ['rock_largeB', 'rocks_smallA', 'crater', 'meteor_detailed'], light: 'space', az: 30, el: 34 },
    { size: [5, 4], place: [['craterLarge', 0, 0, 0, 0, 2.2], ['rover', 0.3, 0.1, 40, 0.02, 2], ['astronautB', -1.2, 0.9, 120], ['rock_crystalsLargeA', 1.6, -0.9, 0]],
      fill: ['rock_largeA', 'rocks_smallA', 'crater'], light: 'space', az: 20, el: 36 },
    { size: [6, 4], place: [...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => ['monorail_trackStraight', x, 0, 90, 0]), ['monorail_trainFront', 1.05, 0, 90, 0.1], ['monorail_trainPassenger', 0, 0, 90, 0.1], ['monorail_trainPassenger', -1, 0, 90, 0.1], ['structure_detailed', -2, -1.3, 0]],
      fill: ['rock_largeB', 'rocks_smallA', 'crater'], light: 'space', az: 15, el: 30 },
    { size: [5, 4], place: [['satelliteDish_large', 0, -0.4, 30, 0, 1.8], ['machine_wireless', 1.3, 0.4, -20], ['machine_generatorLarge', -1.4, 0.3, 20], ['astronautA', 0.4, 1.1, 180]],
      fill: ['rock_largeA', 'rock_crystalsLargeA', 'rocks_smallA'], light: 'space', az: 25, el: 32 },
    { size: [5, 4], place: [['alien', -0.5, 0.2, 60, 0, 1.4], ['astronautA', 0.6, 0.3, 250, 0, 1.4], ['rock_crystalsLargeA', -1.6, -0.8, 0, 0, 1.4], ['meteor_detailed', 1.6, -0.9, 0], ['rock_crystalsLargeA', 1.8, 1.1, 90]],
      fill: ['crater', 'rocks_smallA', 'rock_largeB'], light: 'space', az: 20, el: 30 },
    { size: [5, 4], place: [['gate_complex', 0, -1.2, 0, 0, 1.6], ['turret_double', -1.6, 0.2, 30, 0, 1.4], ['turret_double', 1.6, 0.2, -30, 0, 1.4], ['craft_speederA', 0.1, 0.8, 10]],
      fill: ['rock_largeA', 'crater', 'barrels'], light: 'space', az: 10, el: 32 },
    { size: [5, 4], place: [['hangar_roundGlass', -0.4, -0.5, 0], ['craft_racer', 1.6, 0.9, -40], ['pipe_straight', 1.6, -0.8, 0], ['machine_generatorLarge', -2, 0.8, 0]],
      fill: ['rock_largeB', 'rocks_smallA', 'crater'], light: 'space', az: 30, el: 32 },
    { size: [5, 4], place: [['Striker', 2.2, -0.8, -40, 1.6, 'm'], ['Bob', 2.6, 0.6, 30, 1.0, 'm'], ['platform_large', 0, 0.3, 0], ['craft_miner', 0.1, 0.3, 30, 0.1], ['astronautB', -1.6, 1, 140]],
      fill: ['rock_largeA', 'crater', 'rocks_smallA'], light: 'space', az: 25, el: 28 },
    { size: [6, 5], place: [['hangar_largeA', -1.8, -1.2, 90], ['hangar_roundGlass', 1.6, -1.4, 0], ['platform_large', 0, 0.8, 0], ['rocket_baseA', 0, 0.8, 0, 0.1], ['rocket_sidesA', 0, 0.8, 0, 1.7], ['rocket_topA', 0, 0.8, 0, 2.7],
      ['Zenith', 0.6, -2.8, -30, 3.0, 'm'], ['craft_cargoA', -2, 1.4, 20], ['satelliteDish_large', 2.4, 1.4, -30], ['astronautA', 1.0, 2.0, 200]], fill: ['rock_largeA', 'crater', 'barrels'], light: 'space', az: 20, el: 30 },
  ];

  const TINTS = new Map();
  const LISTS = { forest: FOREST, country: COUNTRY, village: VILLAGE, dungeon: DUNGEON, pirate: PIRATE, space: SPACE };

  // env: { THREE, K (models by name), copy(src, size, opts) (the game's modelCopy), seeded }
  function build(env, bundle, idx, seed) {
    const { THREE, K, copy } = env;
    const R = LISTS[bundle][idx];
    const rng = env.seeded(seed || 1);
    const root = new THREE.Group();
    const lamps = []; // points that glow (torches, lamps)
    const taken = []; // footprints to keep free: { x, z, r }
    const free = (x, z, r) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
    function put(name, size, x, z, turn = 0, y = 0, mode = 'h', parent = root) {
      const src = K[name];
      if (!src) { if (env.warn) env.warn(name); return null; }
      const o = mode === 'n' ? copy(src, 1, { scale: size || 1 }) : mode === 'm' ? copy(src, size, { byMax: true }) : copy(src, size, { byHeight: true });
      o.position.set(x, y, z);
      o.rotation.y = THREE.MathUtils.degToRad(turn);
      parent.add(o);
      const s = o.userData.size;
      taken.push({ x, z, r: Math.max(s.x, s.z) * 0.45 });
      return o;
    }
    // the pack's grass is a yellow green: a greener copy of its material for the tiles only
    function tint(o, r, g, b) {
      o.traverse((m) => {
        if (!m.isMesh) return;
        const key = m.material.uuid + r + g + b;
        if (!TINTS.has(key)) { const c = m.material.clone(); c.color.multiply(new THREE.Color(r, g, b)); TINTS.set(key, c); }
        m.material = TINTS.get(key);
      });
    }
    // scatter: models from list placed at random free spots of the rectangle; back = prefer the back and the sides
    function scatter(list, n, w, d, sizeOf, opts = {}) {
      for (let i = 0, tries = 0; i < n && tries < 300 && list.length; tries++) {
        const name = list[Math.floor(rng() * list.length)];
        const x = (rng() - 0.5) * w, z = (rng() - 0.5) * d;
        if (opts.back && z > -d * 0.15 && Math.abs(x) < w * 0.32) continue;
        const sz = sizeOf(name);
        if (!free(x, z, opts.r || sz * 0.3)) continue;
        put(name, sz * (0.8 + rng() * 0.4), x, z, rng() * 360, opts.y || 0, opts.mode || 'h');
        i++;
      }
    }

    if (bundle === 'forest' || bundle === 'country') {
      const [w, d] = R.size;
      // the ground: grass tiles (a river, a path or a pond where the recipe says) over a block of earth
      const mid = Math.min(d - 1, Math.floor(d / 2) + (R.riverAt || 0));
      for (let i = 0; i < w; i++) {
        for (let k = 0; k < d; k++) {
          const x = i - (w - 1) / 2, z = k - (d - 1) / 2;
          let tile = 'ground_grass', turn = 0, wet = false;
          if (R.river === 'x' && k === mid) { tile = 'ground_riverStraight'; turn = 90; wet = true; }
          if ((R.river === 'z' || (R.waterfall && k < d - 1)) && i === Math.floor(w / 2)) { tile = 'ground_riverStraight'; wet = true; }
          if (R.path === 'x' && k === Math.floor(d / 2)) { tile = 'ground_pathStraight'; turn = 90; }
          if (R.pond && Math.abs(x) <= 0.6 && Math.abs(z + 0.2) <= 0.8) { tile = 'ground_riverTile'; wet = true; }
          put(tile, 1, x, z, turn, 0, 'n');
          taken.pop();
          if (wet) taken.push({ x, z, r: 0.42 });
          if (R.path === 'x' && k === Math.floor(d / 2)) taken.push({ x, z, r: 0.3 });
          if (R.crops === 'corn' && k < 2 && i > 0) {
            put('crops_dirtRow', 1, x, z - 0.2, 0, 0, 'n'); taken.pop();
            put('crops_cornStageD', 0.8, x - 0.22, z - 0.2, i * 40, 0, 'n');
            put('crops_cornStageD', 0.8, x + 0.22, z - 0.2, i * 70, 0, 'n');
          }
        }
      }
      const slab = K.cliff_block_rock && copy(K.cliff_block_rock, 1, { scale: 1 });
      if (slab) { slab.scale.set(w, 0.55, d); slab.position.y = -0.55; root.add(slab); }
      if (R.waterfall) {
        for (let i = 0; i < w; i++) { const c = put('cliff_block_rock', 1, i - (w - 1) / 2, -d / 2 - 0.5, 0, 0, 'n'); if (c) { c.scale.y = 1.3; taken.pop(); } }
        const f = put('cliff_waterfall_rock', 1, 0, -d / 2 + 0.09, 0, 0, 'n'); if (f) { f.scale.y = 1.3; taken.pop(); }
      }
      const nature = bundle === 'forest';
      for (const h of R.heroes) put(h[0], h[1], h[2], h[3], h[4] || 0, h[5] || 0, h[6] || 'h');
      const treeH = (n) => (nature ? (n.startsWith('Pine') ? 2.3 : n.startsWith('Twisted') ? 2.4 : n.startsWith('Dead') ? 1.9 : 2.0) : 1);
      const fillH = (n) => (nature ? ({ Fern_1: 0.35, Plant_7_Big: 0.06, Rock_Medium_2: 0.35, Pebble_Round_1: 0.04, Pebble_Round_2: 0.04, mushroom_redGroup: 0.12, Clover_1: 0.18,
        Bush_Common: 0.4, Bush_Common_Flowers: 0.4 }[n] || 0.3) : 1);
      if (nature) {
        scatter(R.trees, R.nTrees, w - 0.4, d - 0.4, treeH, { back: true, r: 0.45 });
        scatter(R.fill, R.nFill, w - 0.3, d - 0.3, fillH, { r: 0.12 });
      } else {
        scatter(R.trees, R.nTrees, w - 0.4, d - 0.4, treeH, { back: true, r: 0.35, mode: 'n' });
        scatter(R.fill, R.nFill, w - 0.3, d - 0.3, fillH, { r: 0.12, mode: 'n' });
      }
    } else if (bundle === 'village') {
      const HW = 2, HZ = 1.732; // pointy-top hex tiles: 2 wide, rows 1.732 apart
      const at = (q, r) => [HW * (q + r / 2), HZ * r];
      const water = new Set(R.water.map(([q, r]) => q + ',' + r));
      const tiles = [];
      for (let q = -R.rings; q <= R.rings; q++) for (let r = Math.max(-R.rings, -q - R.rings); r <= Math.min(R.rings, -q + R.rings); r++) tiles.push([q, r]);
      for (const [q, r] of tiles) {
        const [x, z] = at(q, r), wet = water.has(q + ',' + r);
        const t = put(wet ? 'hex_water' : 'hex_grass', 1, x, z, 0, -1, 'n');
        if (t) { taken.pop(); if (!wet) tint(t, 0.3, 0.95, 0.5); }
        if (wet) taken.push({ x, z, r: 0.9 });
      }
      // the tops of the tiles are at y = 0
      for (const [name, q, r, turn = 0, dx = 0, dz = 0] of R.place) {
        const [x, z] = at(q, r);
        if (water.has(q + ',' + r)) taken.pop();
        put(name, 1, x + dx, z + dz, turn * 60, water.has(q + ',' + r) && !name.startsWith('building_bridge') ? -0.2 : 0, 'n');
      }
      // fillers: small things on the free grass tiles
      const dry = tiles.filter(([q, r]) => !water.has(q + ',' + r));
      for (let i = 0, tries = 0; i < dry.length * 0.7 && tries < 200; tries++) {
        const [q, r] = dry[Math.floor(rng() * dry.length)], [x, z] = at(q, r);
        const px = x + (rng() - 0.5) * 1.2, pz = z + (rng() - 0.5) * 1.2;
        if (!free(px, pz, 0.3)) continue;
        put(R.fill[Math.floor(rng() * R.fill.length)], 1, px, pz, rng() * 360, 0, 'n');
        i++;
      }
      if (R.light !== 'dusk') { const c = put('cloud_small', 0.7, -HW * R.rings * 0.6, -HZ * R.rings - 0.6, 0, 3.0, 'n'); if (c) { taken.pop(); c.userData.noFit = true; } }
    } else if (bundle === 'dungeon') {
      for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) { const t = put(R.floor, 1, i * 4, k * 4, 0, 0, 'n'); if (t) { t.position.y = -t.userData.size.y; taken.pop(); } }
      R.walls.forEach((n, i) => put(n, 1, (i - 1) * 4, -6.5, 0, 0, 'n'));
      R.left.forEach((n, i) => put(n, 1, -6.5, (i - 1) * 4, 90, 0, 'n'));
      put('wall_corner', 1, -6.75, -6.75, 0, 0, 'n');
      for (const [name, x, z, turn = 0, y = 0, size = 1] of R.place) put(name, size, x, z, turn, y, 'n');
      for (const [x, z] of R.torches) {
        const back = z < -5;
        const tx = back ? x : -5.7, tz = back ? -5.7 : z;
        const o = put('torch_mounted', 1, tx, tz, back ? 0 : 90, 2.0, 'n');
        if (o) lamps.push(new THREE.Vector3(tx + (back ? 0 : 0.5), 3.1, tz + (back ? 0.5 : 0)));
      }
      for (const [name, x, z, , y = 0] of R.place) if (name.startsWith('candle')) lamps.push(new THREE.Vector3(x, y + 1.2, z));
    } else if (bundle === 'pirate') {
      for (const [x, z, s] of R.islands) { const p = put('patch-sand-foliage', s, x, z, 0, 0, 'n'); if (p) { p.position.y = -0.1; taken.pop(); } }
      for (const [name, x, z, turn = 0, y = 0, size = 1, lean] of R.place) {
        const o = put(name, size, x, z, turn, y, 'n');
        if (o && lean === 'lean') o.rotation.z = 0.5;
      }
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), new THREE.MeshStandardMaterial({ color: 0x1b8fb0, roughness: 0.25, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2; sea.position.y = 0.05; sea.receiveShadow = true; sea.userData.noFit = true; sea.userData.sea = true;
      root.add(sea);
    } else if (bundle === 'space') {
      const [w, d] = R.size;
      for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) { const t = put('terrain', 1, i - (w - 1) / 2, k - (d - 1) / 2, 0, 0, 'n'); if (t) taken.pop(); }
      const slab = K.cliff_block_rock && copy(K.cliff_block_rock, 1, { scale: 1 });
      if (slab) { slab.scale.set(w, 0.5, d); slab.position.y = -0.5; root.add(slab); }
      for (const [name, x, z, turn = 0, y = 0, size = 1] of R.place) {
        if (size === 'm') put(name, y, x, z, turn, 0.9 + y * 0.2, 'm');
        else put(name, size, x, z, turn, y, 'n');
      }
      // the big ships fly: their height is set by their size
      scatter(R.fill, 10, w - 0.4, d - 0.4, () => 1, { r: 0.35, mode: 'n' });
    }
    root.userData.lamps = lamps;
    return { root, light: LIGHTS[R.light] || LIGHTS.day, lightName: R.light, az: R.az || 20, el: R.el || 34 };
  }

  const api = { build, LIGHTS, LISTS };
  (typeof window !== 'undefined' ? window : globalThis).NJG_SCENES = api;
})();
