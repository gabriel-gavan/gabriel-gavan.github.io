# 50 new game ideas for Neon Mini Game Hub

Genres the site doesn't have yet that are played a lot worldwide. Every game gets a **campaign with levels**, **real downloaded 3D models** and the **full hub package** (leaderboards, ads, 12 languages).

Every name here is a working title: each game is an original take on a common genre, with its own name and neon look, not a copy of a known game.

**Decision: build all 50, one at a time.**
- **First:** #1 Block Fit, #13 Klondike Solitaire, #21 Ludo, #35 Penalty Shootout 3D, #32 Neon Bubble Pop.
- **Then:** the rest in number order.
- **Each game is finished before the next one starts:** models, campaign and the full hub package.

**Status:** #1 Neon Block Fit, #13 Neon Solitaire, #21 Neon Ludo, #35 Neon Penalty, #32 Neon Bubble Pop, #2 Neon Hex Block Fit, #3 Neon 2048, #4 Neon Merge Drop, #5 Neon Trio Match, #6 Neon Mahjong Solitaire, #7 Neon Color Sort and #8 Neon Bolts & Nuts are done, plus the extra game Neon Downtown (open-city driving and action, not in the numbered list). Next: #9, then the rest in number order.

**Build log** (what is done and which models were chosen, so nothing is researched twice):
- **#1 Neon Block Fit: DONE (2026-12-09).** Folder `games/Neon Block Fit`, boards `neon-block-fit` and `neon-block-fit-daily`.
  - Models (all CC0): Kenney Brick Kit, Kenney Furniture Kit, Kenney Platformer Kit (bomb, lock, key, jewel), iPoly3D LowPoly Crystals Pack, Poly Haven HDRI "Metro Noord".
- **#13 Neon Solitaire: DONE (2026-12-11).** Folder `games/Neon Solitaire`, boards `neon-solitaire` and `neon-solitaire-daily`. Every deal is proven winnable by `scripts/solitaire_deals.js`.
  - Cards: Kenney Playing Cards Pack (CC0) faces on 3D cards. Room: Kenney Furniture Kit (CC0). City scenes on the table: Kenney City Kit Commercial, City Kit Suburban, Car Kit and Platformer Kit (CC0). Light: Poly Haven "Metro Noord" (CC0).
  - Rejected: the CGTrader "Playing Cards - Deck of 52 cards" (free, but CGTrader Royalty Free terms, not CC0/CC-BY). Do not suggest it again.
- **#21 Neon Ludo: DONE (2026-12-11).** Folder `games/Neon Ludo`, boards `neon-ludo` (wins) and `neon-ludo-daily` (fewest rolls). Rules and bots in `ludo.js`; the goals of the 30 matches come from `scripts/ludo_sim.js`.
  - Board: [Ludo model on OpenGameArt](https://opengameart.org/content/ludo-0) (CC0). Pawns, dice, tokens and portraits: [KayKit Board Game Bits](https://kaylousberg.itch.io/board-game-bits), FREE version (CC0). The EXTRA version ($4.99+) adds chess, checkers and cards for later games.
  - Table and worlds: Kenney Furniture Kit, Platformer Kit, City Kit Commercial, City Kit Suburban, Car Kit and Space Kit (CC0). Light: Poly Haven "Metro Noord" (CC0).
- **#35 Neon Penalty: DONE (2026-12-11).** Folder `games/Neon Penalty`, boards `neon-penalty` (goals in Sudden Death) and `neon-penalty-daily` (Daily Cup points). Ball flight, keepers and bot kickers in `penalty.js`; the star limits of the 48 matches come from `scripts/penalty_sim.js` and `scripts/penalty_need.js`.
  - Players and keepers: [KayKit Adventurers](https://kaylousberg.itch.io/kaykit-adventurers) FREE (CC0), dressed in football kits by `scripts/penalty_models.py` (Blender). The kick and the dives are posed in code, so the KayKit Character Animations pack was not needed.
  - Pitch and bleachers: [Soccer Field by tiko479](https://opengameart.org/content/soccer-field) (CC0).
  - CC-BY 3.0, credited in the menu, the settings and `models/CREDITS.txt`: [Football stadium](https://poly.pizza/m/6TZCkGh76m5), [Soccer goal](https://poly.pizza/m/7t4hmicGHV4) and [Soccer ball](https://poly.pizza/m/fnDmeCySRhV), all by Poly by Google via Poly Pizza.
  - Trees, buildings and the target star: Kenney City Kit Commercial, City Kit Suburban and Platformer Kit (CC0). Light: Poly Haven "Metro Noord" (CC0).
- **#32 Neon Bubble Pop: DONE (2026-12-14).** Folder `games/Neon Bubble Pop`, boards `neon-bubble-pop` (Endless score) and `neon-bubble-pop-daily` (Daily Puzzle points). Rules, shots, bombs, bosses and the balancing bot in `bubble.js`; shots and star scores of the 160 levels come from `scripts/bubble_sim.js` (`--write`, `--kind=boss`).
  - Bubbles: glass shells drawn in code with a gem inside from the iPoly3D LowPoly Crystals Pack (CC0, already in the repo from Block Fit). Bombs, rainbow jewel, star and the critters (characters oobi/oodi/ooli/oopi/oozi): Kenney Platformer Kit (CC0).
  - Launchers: Kenney Pirate Kit (cannon, cannon-mobile), Kenney Tower Defense Kit (weapon-cannon, -turret, -ballista, -catapult) and Kenney Space Kit (turret_single, turret_double), all CC0. UFO bosses: Kenney Tower Defense Kit (enemy-ufo-a..d, enemy-ufo-beam). Stone bubbles: Tower Defense detail-rocks.
  - The 8 worlds: Kenney Tower Defense Kit (tiles, trees, snow, crystals), Pirate Kit (ships, palms, sand, castle, towers), Platformer Kit, Space Kit, City Kit Commercial, City Kit Suburban and Car Kit (CC0). Light: Poly Haven "Metro Noord" (CC0).
  - The packs are in `games/Assets for Games` (kenney_pirate-kit.zip, kenney_tower-defense-kit.zip) and packed by `scripts/pack_models.py nbub`.
- **#2 Neon Hex Block Fit: DONE (2026-12-14).** Folder `games/Neon Hex Block Fit`, boards `neon-hex-block-fit` (Endless score) and `neon-hex-block-fit-daily` (Daily Board score). The hex board (61 cells, 27 lines in 3 directions) and all 59 pieces of 1 to 4 hexes are in `hex.js`; the move limits of the 80 levels come from the bot in `scripts/hex_sim.js` (`--free --table`). Chapters: Stone Fields (stones), Honey Meadow (honey: a hex on it needs two clears), Frozen Lake (ice with 1 or 2 hits), Portal Isles (portals copy a hex to their twin; jewels are collected by clearing lines over them).
  - Pieces, board and the island around it: [Kenney Hexagon Kit](https://kenney.nl/assets/hexagon-kit) (CC0): tiles tinted with the piece colours, plus its terrain tiles, buildings and units for the 4 chapter islands. Snow tiles and trees: Kenney Platformer Kit (CC0). Portals: Kenney Space Kit gate_simple (CC0). Ice: iPoly3D LowPoly Crystals Pack (CC0). Light: Poly Haven "Metro Noord" (CC0).
  - The pack is in `games/Assets for Games` (kenney_hexagon-kit.zip) and packed by `scripts/pack_models.py nhex`.
- **#3 Neon 2048: DONE (2026-12-14).** Folder `games/Neon 2048`, boards `neon-2048` (Endless score, 4×4) and `neon-2048-daily` (Daily Board score: the same 5×5 board with 3 stones and the same new tiles for everyone). Rules, stones, ×2 tiles and the expectimax bot are in `g2048.js`; the 60 levels (`levels.js`) start from a prefilled chain of tiles so runs stay short, and their par (median bot moves) comes from `scripts/g2048_sim.js` (`--table`). Chapters: Arcade Hall (3×3 and 4×4), Stone Yard (stones), Double Trouble (×2 tiles on 5×5), Race Clock (move limits), Grand Finale (6×6, up to 4096). Stars for finishing near par; boosters Undo and Hammer.
  - Tiles: [KayKit Block Bits](https://kaylousberg.itch.io/kaykit-block-bits) (CC0), coloured blocks greyed and tinted per number, glass/striped/decorative styles, stone blocks. Table and props: [KayKit Prototype Bits](https://kaylousberg.itch.io/prototype-bits) (CC0). Arcade room: [Kenney Mini Arcade](https://kenney.nl/assets/mini-arcade) (CC0). Party chapter: [Kenney Toy Car Kit](https://kenney.nl/assets/toy-car-kit) (CC0) cars racing round a track. Light: Poly Haven "Metro Noord" (CC0).
  - The packs are in `games/Assets for Games` (KayKit_BlockBits_1.0_FREE.zip, KayKit_Prototype_Bits_1.1_FREE.zip, kenney_mini-arcade.zip, kenney_toy-car-kit.zip) and packed by `scripts/pack_models.py n2k`.
- **#4 Neon Merge Drop: DONE (2026-12-15).** Folder `games/Neon Merge Drop`, boards `neon-merge-drop` (Endless score, 5×7) and `neon-merge-drop-daily` (Daily Machine score: the same 5×7 machine with 3 crates and the same blocks for everyone). Rules (drop, chain merges, crates, walls, gravity flip) and the 2-ply bot are in `md.js`; the 60 levels (`levels.js`) start with a few blocks on the floor, and their par and drop limits come from `scripts/merge_drop_sim.js` (`--table`). Chapters: Assembly Line (basics), Crate Depot (crates break when blocks merge next to them), Narrow Shafts (machine walls make some columns shorter), Gravity Lab (gravity flips every 12 to 6 drops). Stars for few drops; boosters Undo and Hammer; rescue clears the 5 smallest blocks.
  - Factory room, machines, robot arms, conveyors and crates: [Kenney Factory Kit](https://kenney.nl/assets/factory-kit) (CC0). Blocks: [KayKit Block Bits](https://kaylousberg.itch.io/kaykit-block-bits) (CC0), tinted per number. Light: Poly Haven "Metro Noord" (CC0).
  - The pack is in `games/Assets for Games` (kenney_factory-kit_3.0.zip) and packed by `scripts/pack_models.py nmd`.
- **#5 Neon Trio Match: DONE (2026-12-16).** Folder `games/Neon Trio Match`, boards `neon-trio-match` (Rush score: clear pile after pile against the clock) and `neon-trio-match-daily` (Daily Pile: seconds to clear the same 66-tile pile for everyone, lower wins). Rules (half-unit grid with layers, free tiles, 7-slot tray, cages, bombs, hidden boxes, undo, magnet, shuffle, 3-slot rescue shelf) are in `tm.js`; levels are built from a random removal order with items handed out in windows of whole trios, so every level is solvable with a 7-slot tray. The 150 levels are in `levels.js`; `scripts/trio_sim.js` checks each one and runs a greedy bot (`--table`). Chapters (25 levels each): Kitchen (basics), Toy Box (cages that open after N trios), Tool Shed (time limits), Space Station (bombs that go off after N taps), Animal Farm (covered tiles hide their item in a box), Sweet Shop (everything). Stars for time; boosters Undo, Magnet and Shuffle; one free rescue per run moves 3 tray items to a shelf. Add `?debug` for `window.NTM_DEBUG`.
- **#6 Neon Mahjong Solitaire: DONE (2026-12-17).** Folder `games/Neon Mahjong`, boards `neon-mahjong` (Rush score: clear layout after layout against the clock, +3 s per pair, +15 s per layout) and `neon-mahjong-daily` (Daily Deal: seconds to clear the same layout for everyone, lower wins). Rules (half-unit grid with layers, a tile is free when nothing lies on it and its left or right side is open, solvable deals from a random removal order, solvable reshuffles, hint heuristic) are in `mj.js`; the 100 levels are in `levels.js`; `scripts/mahjong_sim.js` checks every deal and runs a greedy bot (`--table`). Chapters (20 levels each): Tea House (pyramids and diamonds, basics), Turtle Garden (turtles and butterflies; lucky red fives that all match each other for triple points, used instead of the planned flowers and seasons), Pagoda Court (towers; shuffle storms every 8-10 pairs), Lantern Night (bridges; time limits), Dragon Temple (dragons; everything). Layouts are 8 to 150 tiles. Stars for time; boosters Hint, Undo and Shuffle; one free shuffle per run when no pairs are left. Own menu style (lacquer sign and a column of tile-shaped buttons, layout shown to the left). On phones held upright, wide layouts turn a quarter turn with the pictures kept upright. Add `?debug` for `window.NMJ_DEBUG`. Models: tiles are KayKit Block Bits blocks (CC0) with faces from FluffyStuff riichi-mahjong-tiles (CC0, packed into `faces.png`); Kay Lousberg lanterns (CC0); Kenney Furniture, Platformer, Survival and Holiday Kits (CC0); Pagoda and Bamboo by Poly by Google, Japanese Torii by Jacques Fourie, red lantern by Sophie Kim (CC BY 3.0, via Poly Pizza, credited in the game and in `models/CREDITS.txt`).
- **#7 Neon Color Sort: DONE (2026-12-17).** Folder `games/Neon Color Sort`, boards `neon-color-sort` (Rush score: sort set after set against the clock, 120 s to start, +25 s per set, +2 s per filled tube) and `neon-color-sort-daily` (Daily Mix: pours to sort the same 10-colour set for everyone, lower wins). Rules (pour, reveal, locks, a best-first solver that sets par and the hint) are in `cs.js`; the 180 levels are in `levels.js`; `scripts/colorsort_sim.js` builds every level and replays its solution (`--table`). Chapters (30 levels each, 4 units per tube): Science Lab (2 to 10 colours, basics), Juice Bar (hidden colours shown only on top), Alchemist Tower (locked tubes that open after N filled tubes), Space Station (small spare tubes that must end empty), Pirate Cove (move limit, par + 40%), Winter Workshop (everything mixed). Stars for moves; boosters Hint, Undo and Extra tube; one free extra tube per run when stuck; colour-blind symbols in Settings; shop of 4 colour sets and 5 rack colours. Own menu style: the title spelled with element tiles ([Ne]on [Co]lor [S]ort) and every button an element of a periodic table, with quests and gifts on a clipboard of lab notes. Add `?debug` for `window.NCS_DEBUG`. Models (all via Poly Pizza): test tube glass by Jakob Hippe, potion holder rack by CreativeTechLab, lab desks/tables/equipment by Colonel Cthulu, Ali12, Username12, Don Carson and matt bower, science tubes by Ryan Donaldson, flasks and beaker by Poly by Google, vial by Zsky, wizard table by mario tofani, magic potions by MiniPoly (CC BY 3.0, credited in the game and in `models/CREDITS.txt`); potion bottles and cauldron by Quaternius, jars by Kay Lousberg (CC0); Kenney Furniture, Food, Space, Pirate and Holiday Kits (CC0). The liquid is drawn in code.
  - Items (15 per chapter) and scenes: [Kenney Food Kit](https://kenney.nl/assets/food-kit) and [Kenney Survival Kit](https://kenney.nl/assets/survival-kit) (CC0, downloaded for this game), plus Kenney Furniture Kit, Toy Car Kit, Mini Arcade, Space Kit, Holiday Kit and Platformer Kit (lock, bomb, key, flowers), KayKit Board Game Bits and Block Bits, and Quaternius Ultimate Spaceships (Bob, Spitfire), all CC0. Animals: Quaternius Ultimate Animated Animals (CC0), posed in Idle and made static by `scripts/ntm_animals_blender.py` (Blender 5, output `extracted/ntm-animals/`). Light: Poly Haven "Metro Noord" (CC0).
  - The packs are in `games/Assets for Games` (kenney_food-kit.zip, kenney_survival-kit.zip, extracted to `extracted/kenney-food` and `extracted/kenney-survival`) and packed by `scripts/pack_models.py ntm` into one bundle per chapter plus `common` (loaded when a chapter starts).
- **#8 Neon Bolts & Nuts: DONE (2026-12-17).** Folder `games/Neon Bolts and Nuts`, boards `neon-bolts-nuts` (Rush score: sort set after set against the clock) and `neon-bolts-nuts-daily` (Daily Bolt-Up: moves to sort the same 10-colour set for everyone, lower wins). Rules (move the top run of nuts, steel plates that drop after N filled bolts, colour padlocks that open when that colour's bolt is done, short screws, rusty hidden nuts, a best-first solver for par and the hint) are in `bn.js`; the 125 levels are in `levels.js`; `scripts/boltsnuts_sim.js` builds every level and replays its solution (`--table`). Chapters (25 levels each, 4 nuts per bolt): Garage (2 to 9 colours, basics), Assembly Line (plates over loaded bolts), Shipyard (short screws and rusty nuts), Space Dock (padlocks), Toy Workshop (move limit plus everything mixed). Nuts spin up off a bolt, fly over and spin down the target. Boosters Hint, Undo and Extra bolt; shop of 4 nut finishes and 5 base plates. Own menu style: a workshop pegboard with the title on a screwed steel plate, a hex-nut PLAY button and hanging tool tags, quests and gift on a yellow work order. Add `?debug` for `window.NBN_DEBUG`. Models: nut and bolt from Kenney Car Kit (`debris-nut`, `debris-bolt`) as a stand-in; the chosen nut-and-bolt model is "Nuts And Bolts" by Ryan King Art (CC BY, sketchfab.com/3d-models/12be63d7149444a69ccc6ab81f52439d), to be swapped in when downloaded (put it first in `NBN_NUT` in `scripts/pack_models.py`, named `Nut` and `Bolt`, and credit it). Scenes: Kenney Survival, Factory, Car, Pirate, Space, Toy Car, Holiday, Furniture and Platformer Kits, Kay Lousberg Board Game Bits and Block Bits (all CC0), packed by `scripts/pack_models.py nbn`.
- **Extra: Neon Downtown: DONE (2026-12-15).** An open-city driving and action game (not a numbered idea; built on request). Folder `games/Neon Downtown`, boards `neon-downtown` (Street Hustle score: 8 minutes of free roam with jobs, jumps, near misses and police escapes) and `neon-downtown-daily` (Daily Sprint: the same checkpoint route for everyone, score from the time). The city layout is in `city.js`, the 40 missions in `missions.js` (5 chapters: Rookie Driver, Street Racer, Fast Money, Turf War, Big Score; step types drive/walk/collect/deliver/taxi/race/chase/takedown/survive/lose stars) and all game code in `main.js`. Wanted stars 1 to 5 with police cars and officers on foot; you escape by staying out of sight. No blood: people are knocked down and fade out, police are stunned. Stars for a fast time; boosters Armor and Repair; the Shop sells cars, outfits and weapons. Add `?debug` to the URL for `window.NDT_DEBUG` (teleport, `sim()`, give weapons).
  - City: [Kenney City Kit Commercial, Suburban and Roads](https://kenney.nl/assets?q=city) (CC0). Cars (changed on request from Kenney Car Kit to more realistic models): [Traffic Car Pack by MaG80](https://sketchfab.com/3d-models/traffic-car-pack-5e795b0adcda455d9f64cb02b83f8f90) (11 everyday cars, CC BY 4.0) and [Generic civil service vehicles pack by Comrade1280](https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465) (police, taxi, ambulance, fire truck, buses, trucks; CC BY 4.0), credited in the game menu and `models/CREDITS.txt`. Avoid branded real cars (trademarks) and uploads of other games' cars. People (changed on request from Kenney Animated Characters to realistic ones): 21 avatars from the [Microsoft Rocketbox library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT; everyday adults, police, SWAT, business, construction), animated with the [Quaternius Universal Animation Library](https://quaternius.com) (CC0) retargeted onto them by `scripts/ndt_people_blender.py` (separate male and female clip sets). The MIT notice is in `models/CREDITS.txt`. The avatars are downloaded straight from GitHub into `extracted/rocketbox/` (`selection.json` maps the game's skin ids to avatars); avoid the avatars in religious dress, since people get knocked down. Guns: [Quaternius Ultimate Gun Pack](https://quaternius.com/packs/ultimategun.html) (CC0), converted from OBJ. Light: Poly Haven "Metro Noord" (CC0).
  - The packs are in `games/Assets for Games` and packed by `scripts/pack_models.py ndt`. The two car zips are FBX: unzip them to `extracted/traffic-car-pack` and `extracted/civil-service-pack`, then run `scripts/ndt_cars_blender.py` with Blender (it turns, scales and splits them, names the wheels, cuts the traffic cars to about 8k triangles and Draco-compresses them; the game loads the Draco decoder from the jsDelivr CDN). Which model each car kind uses is `CAR_MODEL` in `main.js`. `models/kit-data.js` (about 15 MB) is only the fallback for opening the game from a file:// path; the website loads the .glb files.
  - **10 cities (added 2026-12-15, on request).** Neon Downtown is city 1; 9 more cities each have their own buildings, light, ground, traffic and 8 missions (4 by car, 4 on foot), unlocked by total stars (15, 30, … 135). One page: `?city=<id>`, else the last city played (`localStorage ndt_city`). Themes, block plans and unlock stars are in `cities.js`; the city missions are `CITY_PLANS` in `missions.js` (new on-foot steps: running courses, parcels by hand, catch the thief, foot collect, foot fights, escape and walk home; getting into a car fails them). Neon Downtown keeps seed 7, its map and its 40 missions. The Daily Sprint always runs in Neon Downtown (other cities send you there with `?city=neon&daily=1`).
  - City packs (all in `games/Assets for Games`, extracted to `extracted/cities/<k>`), turned into buildings by `scripts/ndt_cities_blender.py` (Blender 5, output `extracted/ndt-cities/<city>/`) and packed into `models/bld-<city>.glb` plus `city-fp.js` (sizes) by `scripts/pack_models.py ndt`:
    - Brick Borough: Quaternius Downtown City MegaKit (CC0), blocks assembled from wall pieces. Sunny Hills: KayKit City Builder Bits (CC0). Retro Row: Kenney Retro Urban Kit (CC0). Harbor Bay: Quaternius Ultimate Textured Building Pack (CC0), recoloured. Neon Sprawl: [Cyber City by papptimus](https://papptimus.itch.io/cyber-city) (**CC BY 4.0**, credited), sections stacked into towers. Dust City: Majadroid LowPoly Apocalyptic Buildings (CC0). Frontier Town: Low Poly Wild West by lowpolyassets (CC0). Old Town: Quaternius Medieval Village MegaKit (CC0). Frost Valley: Kenney Holiday Kit (CC0).
    - Kenney Modular Buildings was not downloaded; the Quaternius textured buildings are used for Harbor Bay instead. Retro Urban's own trees are cards with see-through leaves: the city uses the Kenney city trees.
  - **Horses and carriages in Frontier Town (added 2026-12-15, on request).** No cars there: every car is a riding horse, taxis, vans and trucks a one-horse cart (`@cart-a`), buses, fire trucks and ambulances a two-horse stagecoach (`@stagecoach`, scale 0.75); built in `makeMount` in `main.js`, 20% slower top speed, no sirens. The horses walk, gallop or stand with the speed, and fall (death clip, a puff of dust) instead of exploding. The rider is visible: on the horse astride (the `sit` clip, the thighs turned down the flanks), on the cart or coach on the box. The prompt says "Press F / E to ride" (`ndt_ride_key`, `ndt_ride_touch`). Model: Quaternius Ultimate Animated Animals (CC0, `Horse.gltf`), converted by `scripts/ndt_horse_glb.py` into `extracted/ndt-cities/west/horse.glb` (clips `horse_idle`, `horse_walk`, `horse_gallop`, `horse_death` …); the `sit` clip was added to `scripts/ndt_people_blender.py` (`CLIPS_ONLY=1` rebuilds only the clips). The wheels of the stagecoach and the cart are cut out into their own nodes by `scripts/ndt_wheels_blender.py` (run it after `ndt_cities_blender.py`, before packing) and turn with the speed.

---

## Rules for every game

### 1. 3D models: downloaded, never built in code
- **Downloaded models only.** Everything you see in the game (pieces, boards, characters, props, rooms) is a downloaded 3D model. Only effects are made in code: particles, glow, trails, highlights and liquid shaders.
- **Licenses:** only **CC0** (no credit needed) or **CC-BY** (the author is credited in `CREDITS.txt` and in the game's footer, as with the V12 Goblin in Neon Hover Drift).
- **When to choose:** at the start of each build I list every model the game needs, with candidate links and their licenses. You pick, download them (Sketchfab needs your login), and I pack them with `scripts/pack_models.py`.
- **Usual sources:**
  - [Kenney](https://kenney.nl/assets) (CC0);
  - [Quaternius](https://quaternius.com) (CC0, animated characters);
  - [KayKit](https://kaylousberg.itch.io) (CC0);
  - [Poly Pizza](https://poly.pizza) (CC0 or CC-BY per model);
  - [Poly Haven](https://polyhaven.com) (CC0 models and HDRI skies);
  - [Sketchfab](https://sketchfab.com/search?features=downloadable&licenses=7c23a1ba438d4306920229c12afcb5f9&licenses=322a749bcfa841b29dff1e8a1bb74b0b&type=models) (filtered to downloadable CC-BY / CC0);
  - [ambientCG](https://ambientcg.com) (CC0 textures).

### 2. Campaign and levels: the same systems as Neon Hover Drift
- **Chapters and stars:** chapters of levels, with **1–3 stars** per level. A chapter opens at a star total in the one before it.
- **Shared systems:** coins, XP and levels, daily gift, 3 daily and 3 weekly quests, achievements, a daily challenge, and a tutorial as level 1.
- **Something to spend on:** each game has a coin sink, such as skins, card backs, boards, balls or cars.
- **Content in data files:** levels are generated or stored in a data file (like `missions.js`), so adding chapters later is easy.

### 3. Hub package: same as the other games
- **Listing:** a `games.json` entry and thumbnails `images/<id>_{200,400,800}.webp`.
- **Translations:** every string in all 12 `lang/*.json` files, game UI included.
- **About and SEO:** `seo_meta.py`, then `game_about.py` (the page goes in `BELOW`).
- **Leaderboards:** `LB_GAMES` (and `LB_EXTRA`) in `js/neon-progress.js`, plus `GAMES` in `workers/leaderboard/worker.js`. Then **redeploy the worker in Cloudflare**.
- **Progress:** `NeonProgress.report()` with score, stars and wins, and a 🏆 button on the result screen.
- **Ads:** `/js/ads.js` and `NeonAds.breakPoint()` at the end of a level, never during play. The page banner goes below the screen on full-screen pages.

### 4. A main menu of its own
- **Unique menu UI:** from #6 Neon Mahjong Solitaire on, every game gets a main menu with its own layout and style that fits its theme (Mahjong: a lacquer sign and a column of tile-shaped buttons beside the 3D layout). Do not reuse the shared look of the earlier games (centred title, big PLAY button, nav bar, side cards).
- **Same functions:** the menu still has play (next level), the extra modes, levels, quests, shop, awards, leaderboard, settings, daily gift and coins, and it works on phones held upright.

### Column guide
- **Popular:** ★★★ played worldwide by all ages · ★★ big audience · ★ smaller but loyal.
- **Effort** (including models, campaign and hub package):
  - **M** 3–5 days;
  - **L** 1–2 weeks;
  - **XL** 2+ weeks.
- **Leaderboards:** board ids. `-daily` is the daily challenge board.
- **Pick:** put an `x` in the brackets to choose a game.

---

## A. Puzzle (12)

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 1 | [x] | **Neon Block Fit**: drag shapes onto an 8×8 board and clear rows and columns | **5 chapters × 20 levels.** Goals: clear N lines, break crystals, or reach a score in N moves. New per chapter: crystal blocks (2 hits), locked cells, bombs with a countdown, ice, colour bonuses. Stars for moves left. Endless mode too. | Block/gem cube set, board base, a room or table scene per chapter | `neon-block-fit` (endless score), `-daily` | ★★★ | M |
| 2 | [x] | Hex Block Fit: the same on a hexagon board | **4 chapters × 20 levels.** Clear lines in 3 directions; new per chapter: stone hexes, honey (sticky), ice, portals. Stars for moves left. | Hexagon tile kit, crystal props, scene | `hex-block-fit`, `-daily` | ★★ | M |
| 3 | [x] | Neon 2048: slide and merge number tiles | **5 chapters × 12 levels.** Board size grows from 3×3 to 6×6 and the goal tile from 256 to 4096. New per chapter: stone tiles, ×2 tiles, move limits. Stars for moves. Endless mode. | Numbered tiles or crates, board tray, desk scene | `neon-2048` (score) | ★★★ | M |
| 4 | [x] | Neon Merge Drop: drop number blocks; neighbours merge | **4 chapters × 15 levels.** Target number in N drops; new per chapter: blockers, narrow columns, gravity flips. | Block/crate set, machine frame, factory scene | `merge-drop`, `-daily` | ★★ | M |
| 5 | [x] | Neon Trio Match: pick 3 matching items into a 7-slot tray | **6 themed chapters × 25 levels** (food, toys, tools, space, animals, sweets). Piles get deeper; new per chapter: locked items, timers, bombs. Stars for time. | A themed 3D object pack per chapter (about 15 items each), tray, table | `trio-match-daily` (time) | ★★★ | L |
| 6 | [x] | Neon Mahjong Solitaire: match free tile pairs | **5 chapters × 20 layouts** (pyramid, turtle, towers, bridges, dragon). New per chapter: flowers and seasons, shuffles, time. Stars for time. | Mahjong tile model (we add the face textures), lantern room scene | `neon-mahjong-daily` (time, lower wins) | ★★★ | L |
| 7 | [x] | Neon Color Sort: pour liquid between tubes until each holds one colour | **6 chapters × 30 levels.** More colours and tubes; new per chapter: hidden colours, locked tubes, small tubes. Stars for moves. | Glass tube/bottle models, lab table scene (the liquid is a shader) | `color-sort-daily` (moves) | ★★★ | M |
| 8 | [x] | Bolts & Nuts: sort coloured nuts onto bolts | **5 chapters × 25 levels.** New per chapter: metal plates that fall, screws, locked bolts. Stars for moves. | Bolt, nut and plate hardware pack, workbench | `bolts-nuts-daily` (moves) | ★★ | M |
| 9 | [ ] | Neon Car Escape: slide cars out of a packed lot | **6 chapters × 20 lots.** New per chapter: trucks, one-way lanes, a timer, a sleeping driver. Stars for moves. | **Car kit (Kenney, already in Neon Hover Drift)**, parking lot props | `car-escape-daily` (moves) | ★★ | M |
| 10 | [ ] | Neon Nonogram: fill cells from number clues | **6 chapters × 15 puzzles,** from 5×5 to 15×15. Each solved puzzle reveals a 3D model that spins as a reward. Stars for no mistakes. | One 3D model per puzzle (animals, vehicles, buildings packs) | `nonogram-daily` (time) | ★★ | L |
| 11 | [ ] | Daily Jigsaw: drag pieces onto a table | **6 chapters × 10 pictures,** from 16 to 100 pieces. The pictures are renders of 3D scenes. Stars for time. | Table/room scene and the 3D scenes behind each picture | `jigsaw-daily` (time) | ★★ | M |
| 12 | [ ] | Voxel Paint: colour a 3D voxel model by numbers | **8 themed chapters × 10 models.** Bigger models later. Stars for no misses. | CC0 voxel model packs (MagicaVoxel `.vox` turned into GLB) | none (progress only) | ★★ | M |

## B. Cards: a 3D table with real cards (6)

Shared models for this section: a playing-card model (we add our neon card-face textures), a card table, chips, and a room scene per chapter. Build #13 first: its card engine makes #14–16 quick.

| # | Pick | Game | Campaign and levels | Extra 3D models | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 13 | [x] | **Neon Solitaire (Klondike)**: Draw 1 / Draw 3, undo, hints | **World Tour: 6 city lounges × 15 deals.** Goals: win, win under N moves, win with no undo, or win in time. Chapter 4 brings Draw 3. Stars for the goals met. Classic mode too. | Lounge props per city | `neon-solitaire-daily` (moves), `neon-solitaire` (wins) | ★★★ | L |
| 14 | [ ] | Spider Solitaire | **3 chapters (1, 2 and 4 suits) × 15 deals.** Stars for moves. | (shared) | `spider-daily` (moves) | ★★★ | M |
| 15 | [ ] | FreeCell | **6 chapters × 15 numbered deals;** fewer free cells in later chapters. Stars for moves. | (shared) | `freecell-daily` (moves) | ★★ | M |
| 16 | [ ] | TriPeaks: play one card higher or lower to clear 3 peaks | **8 chapters × 15 levels;** new per chapter: locked cards, wild cards, bombs. Stars for cards left. | (shared) | `tripeaks` (score), `-daily` | ★★ | M |
| 17 | [ ] | Crazy Eights: match colour or number vs AI players | **Ladder: 6 opponents × 5 matches;** new per chapter: action cards, 3 opponents, stacking. Stars for winning margin. | Animated characters for opponents (Quaternius) | `crazy-eights` (wins) | ★★★ | L |
| 18 | [ ] | Blackjack (play-money chips only) | **6 tables × 5 goals** (reach N chips). Higher tables have bigger minimum bets. No purchases and no real money; check AdSense rules first. | Chips, casino table, dealer character | `blackjack` (chips) | ★★ | M |

## C. Board games vs AI: real 3D sets (8)

Shared setup for this section: an AI ladder of opponents with personalities, plus puzzle chapters. #19–25 share one board/AI framework.

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 19 | [ ] | Neon Chess | **Ladder: 6 opponents × 5 games,** plus **puzzle chapters** (mate in 1, 2 and 3; 100 puzzles). Stars for the result and hints used. Use an MIT-licensed engine. | Chess set and board, a room per opponent | `chess-daily` (puzzle time), `chess` (ladder wins) | ★★★ | L |
| 20 | [ ] | Checkers | **Ladder: 5 opponents × 5 games** and 40 "win in N" puzzles. | Checkers board and pieces | `checkers` (wins) | ★★ | M |
| 21 | [x] | **Neon Ludo**: 2–4 players, bots or pass-and-play | **World Tour: 6 boards × 5 matches;** new per chapter: safe stars, forced captures, 2 dice, team play. Stars for finishing place. Huge in India (the site already has Hindi) and in the Middle East. | Ludo board, pawns, dice, table scene | `neon-ludo` (wins), `neon-ludo-daily` (rolls) | ★★★ | L |
| 22 | [ ] | Neon Four in a Row | **Ladder: 5 opponents × 5 games** and 40 "win in N" puzzles. | Four-in-a-row frame and discs | `four-in-a-row` (wins) | ★★ | M |
| 23 | [ ] | Reversi | **Ladder: 5 opponents × 5 games** and 30 puzzles. | Board and two-colour discs | `reversi` (wins) | ★★ | M |
| 24 | [ ] | Backgammon | **Ladder: 5 opponents × 5 matches;** doubling cube from chapter 3. | Backgammon board, checkers, dice, doubling cube | `backgammon` (wins) | ★★ | L |
| 25 | [ ] | Mancala | **Ladder: 5 opponents × 5 games;** rule variants Kalah and Oware. | Wooden mancala board and stones | `mancala` (wins) | ★★ | M |
| 26 | [ ] | Neon Fleet Strike: hunt the hidden ships | **5 seas × 6 battles;** new per chapter: islands, special shots, mines, subs. Stars for shots used. | Ship models (Kenney Pirate / Watercraft kit), ocean props | `fleet-strike` (fewest shots) | ★★ | M |

## D. Word games: 3D letter tiles (4)

Word lists are needed per language. Start with English and add the other 11 languages later, chapter by chapter. The UI is translated from day one.

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 27 | [ ] | Daily Word Search | **10 themed chapters × 20 grids;** bigger grids and diagonal or backwards words later. Stars for time. | Letter blocks/tiles, desk scene | `word-search-daily` (time) | ★★★ | M |
| 28 | [ ] | Letter Wheel: swipe letters to fill a small crossword | **10 chapters × 20 levels,** with a new place in the world each chapter. Stars for not using hints. | Wooden letter tiles, a landmark scene per chapter | `letter-wheel-daily` (time) | ★★★ | L |
| 29 | [ ] | Neon 5×5 Crossword: one small crossword a day | **Weekly packs of 7 puzzles,** plus an archive. Stars for no hints. | Letter tiles, paper/desk scene | `crossword-5x5-daily` (time) | ★★ | L |
| 30 | [ ] | Letter Hive: as many words as you can from 7 letters | **Daily hive** with ranks from Beginner to Genius, plus 100 practice hives. | Hexagonal letter tiles, honeycomb scene | `letter-hive-daily` (points) | ★★ | M |

## E. Matching and bubble games (4)

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 31 | [ ] | Neon Gems (match-3) | **Map campaign: 10 worlds × 20 levels.** Goals: score, collect N, clear the jelly, drop items to the bottom. Specials from 4 and 5 in a row. Stars for score. | Gem set (6 colours), world-map props, a scene per world | `neon-gems` (total stars), `-daily` | ★★★ | XL |
| 32 | [x] | **Neon Bubble Pop**: aim and pop groups of 3 or more | **8 worlds × 20 levels;** new per world: bombs, rainbow orbs, moving walls, a ceiling drop, then bosses. Stars for score. Endless mode. | Orb/gem set, cannon model, a scene per world | `bubble-pop` (endless score), `-daily` | ★★★ | L |
| 33 | [ ] | Marble Chain: shoot marbles into a rolling chain | **6 temples × 12 tracks;** new per temple: double tracks, tunnels, power marbles. Stars for score. | Turret/idol model, marbles, temple props | `marble-chain` (score) | ★★ | L |
| 34 | [ ] | Pair Connect: link two equal tiles with a path of at most 2 turns | **6 chapters × 20 levels;** after each match the tiles slide (down, left, to the centre). Stars for time. | Item set on tiles (animals or fruit pack) | `pair-connect-daily` (time) | ★★ | M |

## F. Sports: full 3D (7)

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 35 | [x] | **Neon Penalty** (Penalty Shootout 3D): swipe to shoot and curl, dive as keeper | **6 tournaments × 8 matches** (league to world final). Keeper mode from the 2nd tournament; wind, walls and free kicks later. Stars for goals. Endless sudden death. | Animated players and keeper, ball, goal, stadium | `penalty` (sudden-death goals), `-daily` | ★★★ | L |
| 36 | [ ] | Neon Hoops: arcade basketball | **5 courts × 10 challenges:** moving hoop, time attack, distance, swish-only. Stars for points. | Ball, hoop, court/arena | `neon-hoops` (60 s score) | ★★★ | M |
| 37 | [ ] | Neon Bowling 3D | **6 alleys × 10 challenges:** spare setups, splits, targets. Spin control. Stars for pins. | Pins, ball, alley, bowling hall | `bowling` (game score, max 300) | ★★ | L |
| 38 | [ ] | Neon Billiards: 8-ball vs AI | **Ladder: 6 opponents × 3 frames** plus **50 trick-shot levels.** Stars for shots. | Pool table, balls, cue, bar room | `pool-tricks` (stars) | ★★★ | XL |
| 39 | [ ] | Cricket Blast: time your shots against bowlers | **5 tours × 6 matches,** chasing targets. New per tour: spin bowlers, bouncers, field placements. Stars for the margin. Huge in India, Pakistan, the UK and Australia. | Animated batter and bowler, bat, ball, stumps, stadium | `cricket` (runs), `-daily` | ★★★ | L |
| 40 | [ ] | Neon Darts | **Ladder: 6 opponents × 3 legs** plus **checkout challenges** (120, 100, 81…). Stars for darts used. | Dartboard, darts, pub scene | `darts` (fewest darts for 501) | ★★ | M |
| 41 | [ ] | Air Hockey vs AI | **Ladder: 8 opponents;** later tables add bumpers, multi-puck and small goals. Stars for the margin. | Table, mallets, puck, arcade hall | `air-hockey` (wins) | ★★ | M |

## G. One-tap arcade: short rounds, many replays (6)

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 42 | [ ] | Stack Tower: drop moving floors and build a skyscraper | **5 cities × 20 towers** (target heights, wind, moving cranes). Endless mode. The floors come from a city building kit. | City kit building floors (Kenney), crane, city scene | `stack-tower` (height) | ★★★ | M |
| 43 | [ ] | Spiral Drop: rotate a tower so the ball falls through the gaps | **10 worlds × 20 levels;** new per world: moving parts, lasers, breakable floors. Stars for combos. | Tower platform pieces, ball and characters, a scene per world | `spiral-drop` (endless floors) | ★★★ | M |
| 44 | [ ] | Knife Throw: hit a spinning target without touching the other knives | **8 worlds × 10 targets** with a boss target each world. Unlock knives with coins. | Knife/weapon pack, wooden targets, fruit | `knife-throw` (stage) | ★★ | M |
| 45 | [ ] | Neon Slice: swipe to slice flying food and avoid bombs | **6 worlds × 15 goals** (slice N, combos, time). Endless mode. | Food pack (Kenney Food Kit), bombs, a kitchen scene per world | `neon-slice` (score) | ★★ | M |
| 46 | [ ] | Neon Hop: hop across roads, rivers and rails | **6 worlds × 10 missions,** plus endless runs with characters to unlock. | Kenney city/nature/car kits, animated characters | `neon-hop` (distance) | ★★★ | L |
| 47 | [ ] | Archer Duel: turn-based bow duels | **6 worlds × 10 duels plus a boss each;** wind, moving platforms and shields later. Stars for HP left. | Animated characters (Quaternius), bows, arena props | `archer-duel` (wins in a row) | ★★ | M |

## H. .io and idle games (3)

| # | Pick | Game | Campaign and levels | 3D models needed | Leaderboards | Popular | Effort |
|---|---|---|---|---|---|---|---|
| 48 | [ ] | Neon Serpent .io: grow by eating and cut off rivals | **Endless arena** plus **5 arenas × 10 goal levels** (reach a length, eat N rivals, survive). Bots, labelled as bots: real multiplayer needs a server. | Serpent head and body segments, orbs/gems, arena | `serpent` (length) | ★★★ | L |
| 49 | [ ] | Territory .io: draw loops to claim land | **5 worlds × 10 levels** (claim N %, beat N bots). Bots, labelled as bots. | Animated characters, ground tiles per world | `territory` (% claimed) | ★★★ | L |
| 50 | [ ] | Idle Neon Factory: build, automate and prestige | **5 planets** as prestige stages, each with 10 goals. Earns while you're away. | Factory/conveyor kit, robots, planet scenes | `idle-factory` (total produced) | ★★ | L |

---

## Notes before building

- **Names.** The titles avoid known trademarks and existing game names. Renamed for that reason:
  - "Connect Four" (Hasbro) is now Four in a Row;
  - "Battleship" (Hasbro) is now Fleet Strike;
  - "8 Ball Pool" (Miniclip) is now Neon Billiards;
  - "Bubble Shooter" (a registered trademark) is now Neon Bubble Pop;
  - "Triple Tile", "Parking Jam" and "Helix Jump" (existing games) are now Trio Match, Car Escape and Spiral Drop;
  - "Mini Crossword" (too close to NYT's The Mini) is now 5×5 Crossword.
- **Names you can use freely:** generic game names such as Solitaire, Klondike, Spider, FreeCell, Mahjong, Ludo, Chess, Checkers, Reversi, Backgammon, Mancala, Crazy Eights, Darts, Air Hockey and 2048.
- **Names to avoid:** UNO, Scrabble, Wordle, Othello, Picross, Candy Crush, Block Blast, Fruit Ninja, Knife Hit, slither.io and Monopoly, and look-alike art or logos.
- **Before publishing each game,** search its final name in the app stores, on Poki and CrazyGames, and in the [EUIPO](https://euipo.europa.eu/eSearch/) and [USPTO](https://tmsearch.uspto.gov/) trademark searches.
- **Shared engines:** a card engine (#13–18), a board/AI framework (#19–25), and the level/star/coin systems from Neon Hover Drift. Share them as one module rather than copy-pasting into every game.
- **Worker score ranges:** each new board needs `min`/`max`/`lower` values in the worker's `GAMES` list. "lower" is true for time, moves, shots and darts.
- **Order:** build one game end to end (models, campaign and hub package) before starting the next.
