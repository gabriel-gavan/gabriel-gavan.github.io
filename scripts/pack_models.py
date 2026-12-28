"""Bundle the free CC0 models the games use into small, self-contained .glb files.

Source packs (downloaded to games/Assets for Games/, not committed; zips extracted to its extracted/ folder):
  Kenney: City Kit Commercial, City Kit Roads, City Kit Suburban, Car Kit, Platformer Kit, Space Kit,
          Brick Kit, Furniture Kit (kenney.nl, CC0)
  Kenney: Pirate Kit, Tower Defense Kit, Hexagon Kit, Mini Arcade, Toy Car Kit (kenney.nl, CC0)
  KayKit: Block Bits, Prototype Bits (FREE versions, kaylousberg.itch.io, CC0)
  Kenney: Playing Cards Pack (2D card faces, made into a texture atlas for the 3D cards of Neon Solitaire)
  iPoly3D: LowPoly Crystals Pack (opengameart.org/content/lowpoly-crystals-pack, CC0)
  Quaternius: Sci-Fi Essentials Kit (free version), Ultimate Spaceships (quaternius.com, CC0)
  Sketchfab cars (CC BY, credited in CREDITS.txt and the game): see CC_BY below

Usage: python scripts/pack_models.py [game ...]   (games: nhd = Neon Hover Drift, nbf = Neon Block Fit, nsol = Neon Solitaire, nludo = Neon Ludo, npen = Neon Penalty, nbub = Neon Bubble Pop, nhex = Neon Hex Block Fit, n2k = Neon 2048, nmd = Neon Merge Drop, ntm = Neon Trio Match, nmj = Neon Mahjong Solitaire, ncs = Neon Color Sort, ndt = Neon Downtown; default all)
Writes each game's models folder: *.glb and kit-data.js (the same files as base64, used only when
the page is opened from disk). Each bundle holds several models as named top-level nodes; textures are
embedded once and shrunk to at most MAX_TEX pixels. Needs Pillow (pip install pillow).
"""
import base64
import copy
import hashlib
import io
import json
import os
import struct

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "games", "Assets for Games", "extracted")
MAX_TEX = 1024
RECOMPRESS = False

KC = "kenney-city-commercial/Models/GLB format/"
KR = "kenney-city-roads/Models/GLB format/"
KS = "kenney-city-suburban/Models/GLB format/"
KCAR = "kenney-car-kit/Models/GLB format/"
KP = "kenney-platformer/Models/GLB format/"
QS = "quaternius-scifi-essentials/glTF/"
QSHIP = "quaternius-spaceships/Ultimate Spaceships - May 2021/"
KSP = "kenney-space/Models/GLTF format/"
KB = "kenney-brick/Models/GLB format/"
KF = "kenney-furniture/Models/GLTF format/"
CRY = "crystals/glTF/"
KBG = "kaykit-boardgame/KayKit_BoardGameBits_1.0_FREE/Assets/gltf/"
OGL = "oga-ludo/"
KCARDS = "kenney-playing-cards/PNG/Cards (large)/"
KPIR = "kenney-pirate/Models/GLB format/"
KTD = "kenney-tower-defense/Models/GLB format/"
KHEX = "kenney-hexagon/Models/GLB format/"
KBB = "kaykit-blockbits/KayKit_BlockBits_1.0_FREE/Assets/gltf/"
KPB = "kaykit-prototype/KayKit_Prototype_Bits_1.1_FREE/Assets/gltf/"
KARC = "kenney-mini-arcade/Models/GLB format/"
KTOY = "kenney-toy-car/Models/GLB format/"
KFAC = "kenney-factory/Models/GLB format/"


class Car:
    """A realistic car downloaded from Sketchfab, rebuilt by clean_car() into the Kenney car layout."""

    def __init__(self, path, name, skip=(), length=2.7):
        self.path, self.name, self.skip, self.length = path, name, skip, length


# CC BY models: they must be credited (CREDITS.txt, and the game's credits screen)
CC_BY = [
    ('"Fictional supercar - V12 Goblin" by ollitei', "https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786"),
]


def ship(name, colour):
    """A Quaternius ship with one of its colour textures swapped in."""
    return (QSHIP + f"{name}/glTF/{name}.gltf", QSHIP + f"{name}/Textures/{name}_{colour}.png")

NHD_BUNDLES = {
    "city": [KC + f"building-{c}.glb" for c in "abcdefghijklmn"]
    + [KC + f"building-skyscraper-{c}.glb" for c in "abcde"]
    + [KC + f"low-detail-building-{c}.glb" for c in "abcdefghijklmn"]
    + [KC + "low-detail-building-wide-a.glb", KC + "low-detail-building-wide-b.glb"]
    + [KR + n + ".glb" for n in ("road-straight", "road-crossroad-path", "tile-low", "light-square", "light-square-double",
                                 "traffic-light", "dumpster", "construction-cone", "construction-barrier", "road-sign-stop")]
    + [KS + n + ".glb" for n in ("tree-large", "tree-small", "planter")],
    "cars": [KCAR + n + ".glb" for n in ("sedan", "sedan-sports", "hatchback-sports", "taxi", "police", "suv", "suv-luxury",
                                        "van", "truck", "delivery", "ambulance", "firetruck", "garbage-truck", "race-future", "race",
                                        "kart-oozi", "kart-oobi", "kart-oopi")]
    + [KSP + "craft_speederD.glb"]
    + [Car("../goblin-supercar/fictional_supercar_-_v12_goblin.glb", "goblin", skip=("clearcoat", "shadow"))],
    "pickups": [KP + n + ".glb" for n in ("jewel", "star", "heart", "bomb", "coin-gold")],
    "drone": [QS + "Enemy_EyeDrone.gltf"],
    "titan": [QS + "Enemy_Trilobite.gltf"],
    # the spaceships ship with a blue texture; the red/orange/purple variants sit next to them
    "hunter": [(QSHIP + "Striker/glTF/Striker.gltf", QSHIP + "Striker/Textures/Striker_Red.png")],
    "hunter2": [(QSHIP + "Dispatcher/glTF/Dispatcher.gltf", QSHIP + "Dispatcher/Textures/Dispatcher_Purple.png")],
    # later-wave enemy ships and the mothership boss (Imperial)
    "ships": [ship("Spitfire", "Red"), ship("Omen", "Green"), ship("Zenith", "Orange"), ship("Executioner", "Red"),
              ship("Insurgent", "Orange"), ship("Imperial", "Purple")],
    "quadshell": [QS + "Enemy_QuadShell.gltf"],
    # crash debris, knock-over street props, mines, turrets, ramps and mission pickups
    "props": [KCAR + n + ".glb" for n in ("debris-tire", "debris-bumper", "debris-door", "debris-spoiler-a", "debris-plate-a", "box", "cone")]
    + [KP + n + ".glb" for n in ("barrel", "crate", "crate-strong")]
    + [KR + n + ".glb" for n in ("road-slant", "construction-light", "electricity-pole")]
    + [QS + n + ".gltf" for n in ("Prop_Mine", "Prop_HealthPack", "Prop_KeyCard")]
    + [KSP + n + ".glb" for n in ("turret_single", "turret_double")],
    # the suburbs around downtown
    "suburb": [KS + f"building-type-{c}.glb" for c in "abcdefghijklmnopqrstu"] + [KS + "fence-1x4.glb"],
    # the monorail that loops over the streets
    "rail": [KSP + n + ".glb" for n in ("monorail_trackStraight", "monorail_trackSupport", "monorail_trainFront",
                                         "monorail_trainPassenger", "monorail_trainEnd")],
}


# Neon Block Fit: toy bricks on a baseplate, crystal/lock/bomb/jewel cells, and a desk in a room around the board
NBF_BUNDLES = {
    "bricks": [KB + f"{style}-hq-brick-1x1.glb" for style in ("bevel", "round", "square", "none")]
    + [KB + f"{style}-hq-plate-1x1.glb" for style in ("bevel", "round", "square", "none")]
    + [KB + f"{style}-hq-brick-1x1-round.glb" for style in ("bevel", "none")]
    + [KB + "bevel-hq-plate-4x8.glb", KB + "bevel-hq-plate-1x8.glb", KB + "bevel-hq-plate-2x2.glb"],
    "cells": [CRY + "cristals.glb"] + [KP + n + ".glb" for n in ("bomb", "lock", "key", "jewel", "star", "coin-gold", "heart", "chest")],
    "room": [KF + n + ".glb" for n in ("table", "desk", "lampSquareTable", "lampRoundTable", "lampRoundFloor", "lampWall", "books",
                                       "plantSmall1", "plantSmall2", "pottedPlant", "computerScreen", "computerKeyboard", "computerMouse",
                                       "laptop", "speaker", "speakerSmall", "radio", "bookcaseOpen", "bookcaseOpenLow", "wall", "wallWindow",
                                       "floorFull", "rugRound", "rugRectangle", "chairDesk", "loungeSofa", "sideTable", "cardboardBoxOpen",
                                       "televisionModern", "bear", "pillow", "kitchenCoffeeMachine", "tableCoffee")],
}

# Neon Solitaire: a card lounge (the felt is the Furniture Kit's rectangle rug) and coins/stars for rewards
NSOL_BUNDLES = {
    "room": [KF + n + ".glb" for n in ("table", "rugRectangle", "rugRound", "rugRounded", "floorFull", "wall", "wallWindow",
                                       "loungeSofa", "loungeChair", "loungeDesignSofa", "loungeChairRelax", "sideTable", "tableCoffee",
                                       "lampRoundFloor", "lampSquareFloor", "lampSquareTable", "lampRoundTable", "plantSmall1", "plantSmall2",
                                       "plantSmall3", "pottedPlant", "bookcaseOpen", "books", "kitchenBar", "stoolBar", "speaker", "radio",
                                       "televisionVintage", "coatRackStanding", "kitchenCoffeeMachine", "ceilingFan", "pillow", "bear")],
    "pickups": [KP + n + ".glb" for n in ("coin-gold", "star", "jewel", "heart", "chest")],
    # the small scenes on the table, one per city
    "props": [KC + n + ".glb" for n in ("building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c",
                                        "building-skyscraper-e", "building-c", "detail-parasol-a", "detail-parasol-b")]
             + [KS + n + ".glb" for n in ("building-type-a", "building-type-c", "building-type-g", "building-type-n", "tree-large", "tree-small")]
             + [KCAR + n + ".glb" for n in ("taxi",)]
             + [KP + n + ".glb" for n in ("barrel", "crate", "flag", "flowers", "flowers-tall", "rocks", "stones", "tree-pine", "mushrooms", "key")],
}


COLOURS = ("red", "green", "yellow", "blue")
NLUDO_BUNDLES = {
    "ludo": [OGL + "ludo_board.glb"]
            + [KBG + f"{n}_{c}.gltf" for n in ("pawn_A", "pawn_B", "meeple", "building", "flag_A", "token") for c in COLOURS]
            + [KBG + n + ".gltf" for n in ("D6_A", "D6_A_red", "D6_A_green", "D6_A_yellow", "D6_A_blue", "D6_C_red", "D6_C_blue")]
            + [KP + n + ".glb" for n in ("chest", "star")] + [KF + n + ".glb" for n in ("table", "floorFull")],
    # the scenes round the board, one per world of the tour (loaded after the game starts)
    "props": [KP + n + ".glb" for n in ("tree", "tree-pine", "tree-snow", "tree-pine-snow", "hedge", "flowers", "flowers-tall", "mushrooms", "rocks",
                                        "stones", "barrel", "crate", "coin-gold", "jewel", "key", "sign")]
             + [KC + n + ".glb" for n in ("building-skyscraper-a", "building-skyscraper-c", "building-skyscraper-e", "building-c", "detail-parasol-a", "detail-parasol-b")]
             + [KS + n + ".glb" for n in ("building-type-a", "building-type-c")] + [KCAR + "taxi.glb"]
             + [KSP + n + ".glb" for n in ("astronautA", "alien", "craft_racer", "craft_speederA", "rover", "satelliteDish", "rock_crystals", "rock_crystalsLargeA", "meteor")]
             + [KBG + n + ".gltf" for n in ("hourglass", "coin_gold", "D20_red", "D20_blue", "domino_tile_5-6", "domino_tile_2-3", "domino_tile_6-6")],
}


def nludo_badges(out_dir):
    """The KayKit character portraits in one picture: columns knight, mage, rogue, barbarian; rows red, green, yellow, blue."""
    cell = 128
    sheet = Image.new("RGBA", (4 * cell, 4 * cell), (0, 0, 0, 0))
    for y, c in enumerate(COLOURS):
        for x, n in enumerate(("Knight", "Mage", "Rogue", "Barbarian")):
            im = Image.open(os.path.join(SRC, KBG, f"{c.capitalize()}_{n}_Badge.png")).convert("RGBA")
            im.thumbnail((cell, cell), Image.LANCZOS)
            sheet.paste(im, (x * cell + (cell - im.size[0]) // 2, y * cell + (cell - im.size[1]) // 2))
    path = os.path.join(out_dir, "badges.webp")
    sheet.save(path, "WEBP", quality=86, method=6)
    print(f"nludo/badges.webp  {os.path.getsize(path) / 1024:.0f} KB")
    return open(path, "rb").read()


# Neon Penalty: scripts/penalty_models.py (Blender) builds the players, goal, pitch and stadium; this adds the scenery and the animations
KADV = "kaykit-adventurers/KayKit_Adventurers_2.0_FREE/"
NPEN_BUNDLES = {
    "props": [KP + f"{n}.glb" for n in ("tree", "tree-pine", "tree-snow", "tree-pine-snow", "hedge", "flowers", "star", "coin-gold")]
    + [KC + f"{n}.glb" for n in ("building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c", "building-skyscraper-e", "building-c")]
    + [KS + f"{n}.glb" for n in ("building-type-a", "building-type-c", "building-type-g", "building-type-n")],
}
NPEN_CLIPS = {"General": ("Idle_A", "Idle_B", "Hit_A", "Death_A", "PickUp"), "MovementBasic": ("Running_A", "Walking_A", "Jump_Full_Short", "Jump_Idle")}


def npen_clips(part):
    """an animation file without its mannequin: only the bones and the named clips"""
    def build(out_dir):
        raw = open(os.path.join(SRC, KADV, "Animations/gltf/Rig_Medium", f"Rig_Medium_{part}.glb"), "rb").read()
        n = struct.unpack("<I", raw[12:16])[0]
        g, data = json.loads(raw[20:20 + n]), raw[28 + n:]
        out, views, accs, seen = bytearray(), [], [], {}

        def keep(i):
            if i not in seen:
                a = dict(g["accessors"][i])
                v = g["bufferViews"][a["bufferView"]]
                at, size = v.get("byteOffset", 0), v["byteLength"]
                while len(out) % 4: out.append(0)
                views.append({"buffer": 0, "byteOffset": len(out), "byteLength": size})
                out.extend(data[at:at + size])
                a["bufferView"] = len(views) - 1
                accs.append(a)
                seen[i] = len(accs) - 1
            return seen[i]
        anims = []
        for a in g["animations"]:
            if a["name"] not in NPEN_CLIPS[part]: continue
            used, samplers, channels = {}, [], []
            for c in a["channels"]:
                if c["target"]["path"] == "scale": continue
                s = a["samplers"][c["sampler"]]
                samplers.append({"input": keep(s["input"]), "output": keep(s["output"]), "interpolation": s.get("interpolation", "LINEAR")})
                channels.append({"sampler": len(samplers) - 1, "target": c["target"]})
            anims.append({"name": a["name"], "samplers": samplers, "channels": channels})
        nodes = [{k: v for k, v in x.items() if k not in ("mesh", "skin")} for x in g["nodes"]]
        j = {"asset": g["asset"], "scene": 0, "scenes": g["scenes"], "nodes": nodes, "animations": anims, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(out)}]}
        while len(out) % 4: out.append(0)
        text = json.dumps(j, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        glb = struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out)
        return save_file(out_dir, f"clips-{part}.glb", glb)
    return build


def save_file(out_dir, name, data):
    with open(os.path.join(out_dir, name), "wb") as f:
        f.write(data)
    print(f"  {name}  {len(data) / 1024:.0f} KB")
    return data


def built(name):
    return lambda out_dir: save_file(out_dir, name + ".glb", open(os.path.join(SRC, "penalty-built", name + ".glb"), "rb").read())


def nsol_back(im):
    """The card back made tintable: its pale blue fill becomes dark grey with a light pixel lattice (the game colours
    it with the chosen back's colour), its white frame stays white."""
    px = im.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b, a = px[x, y]
            if a and b > 200 and r < 225 and b - r > 15:   # the pale blue fill
                lat = (x + y) % 6 == 0 or (x - y) % 6 == 0
                px[x, y] = (150, 150, 160, a) if lat else (70, 70, 80, a)
    return im


def nsol_cards(out_dir):
    """The 52 Kenney card faces, the back and the empty slot in one atlas: 13 columns x 5 rows (clubs, diamonds, hearts,
    spades by rank A..K, then back, empty, black joker, red joker). The pixel art is cropped to the card, scaled up 4x
    with nearest neighbour (so it stays crisp) and padded with its own edge pixels (so mipmaps don't bleed)."""
    scale, pad = 4, 4
    box = (11, 2, 53, 62)  # the card inside each 64x64 picture
    cw, ch = (box[2] - box[0]) * scale, (box[3] - box[1]) * scale
    sw, shh = cw + 2 * pad, ch + 2 * pad
    atlas = Image.new("RGBA", (13 * sw, 5 * shh), (0, 0, 0, 0))
    ranks = ["A", "02", "03", "04", "05", "06", "07", "08", "09", "10", "J", "Q", "K"]
    names = [[f"card_{s}_{r}" for r in ranks] for s in ("clubs", "diamonds", "hearts", "spades")]
    names.append(["card_back", "card_empty", "card_joker_black", "card_joker_red"])
    for row, line in enumerate(names):
        for col, n in enumerate(line):
            im = Image.open(os.path.join(SRC, KCARDS + n + ".png")).convert("RGBA").crop(box)
            if n == "card_back":
                im = nsol_back(im)
            im = im.resize((cw, ch), Image.NEAREST)
            x, y = col * sw + pad, row * shh + pad
            atlas.paste(im.resize((cw + 2 * pad, ch + 2 * pad), Image.NEAREST), (x - pad, y - pad))
            atlas.paste(im, (x, y))
    buf = io.BytesIO()
    atlas.save(buf, "PNG", optimize=True)
    data = buf.getvalue()
    with open(os.path.join(out_dir, "cards.png"), "wb") as f:
        f.write(data)
    print(f"nsol/cards.png  {atlas.size[0]}x{atlas.size[1]}  {len(data) / 1024:.0f} KB  (cell {sw}x{shh}, card {cw}x{ch}, pad {pad})")
    return data


# Neon Bubble Pop: crystal gems inside the bubbles, bombs, rainbow jewels, stones and the critters to rescue,
# launchers for the shop, UFO bosses, and the scenery of the 8 worlds (loaded after the game starts)
NBUB_BUNDLES = {
    "orbs": [CRY + "cristals.glb"] + [KP + n + ".glb" for n in ("bomb", "jewel", "star", "coin-gold", "heart", "chest", "key", "lock", "block-moving-blue", "block-moving-large")]
            + [KP + f"character-{n}.glb" for n in ("oobi", "oodi", "ooli", "oopi", "oozi")] + [KTD + "detail-rocks.glb", KPIR + "cannon-ball.glb"],
    "launchers": [KPIR + n + ".glb" for n in ("cannon", "cannon-mobile")] + [KTD + n + ".glb" for n in ("weapon-cannon", "weapon-turret", "weapon-ballista", "weapon-catapult")]
                 + [KSP + n + ".glb" for n in ("turret_single", "turret_double")],
    "bosses": [KTD + f"enemy-ufo-{n}.glb" for n in ("a", "b", "c", "d")] + [KTD + "enemy-ufo-beam.glb"],
    "props": [KTD + n + ".glb" for n in ("tile", "tile-tree", "tile-tree-quad", "tile-rock", "tile-crystal", "detail-tree", "detail-tree-large", "detail-rocks-large",
                                         "detail-crystal-large", "snow-tile", "snow-tile-tree-quad", "snow-detail-tree-large", "snow-detail-rocks-large",
                                         "snow-detail-crystal-large", "snow-wood-structure-high", "tower-round-crystals", "wood-structure-high")]
             + [KPIR + n + ".glb" for n in ("ship-pirate-large", "ship-pirate-medium", "ship-wreck", "palm-detailed-bend", "palm-straight", "patch-sand",
                                            "rocks-sand-a", "barrel", "chest", "flag-pirate-high", "structure-platform-dock", "tower-complete-large",
                                            "tower-complete-small", "tower-watch", "castle-wall", "castle-gate", "castle-window", "flag-high-pennant")]
             + [KP + n + ".glb" for n in ("tree", "tree-pine", "tree-pine-snow", "tree-snow", "flowers", "flowers-tall", "mushrooms", "fence-straight", "crate", "rocks")]
             + [KC + n + ".glb" for n in ("building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c", "building-skyscraper-e", "building-c")]
             + [KS + n + ".glb" for n in ("building-type-a", "building-type-c")] + [KCAR + "taxi.glb"]
             + [KSP + n + ".glb" for n in ("alien", "astronautA", "craft_racer", "craft_speederA", "rover", "satelliteDish_large", "rock_crystals",
                                           "rock_crystalsLargeA", "rock_largeA", "meteor_detailed", "hangar_roundGlass", "rocket_baseA", "rocket_fuelA", "rocket_topA")],
}

# Neon Hex Block Fit: hexagon tiles for the pieces and the board (tinted in the game), ice crystals, jewels and portal gates,
# and the island around the board: terrain tiles, buildings and units of the Hexagon Kit, plus snowy tiles for the frozen lake
NHEX_BUNDLES = {
    "tiles": [KHEX + n + ".glb" for n in ("grass", "grass-hill", "stone-rocks", "grass-forest", "sand", "stone", "water")],
    "cells": [CRY + "cristals.glb"] + [KP + n + ".glb" for n in ("jewel", "star", "coin-gold", "heart", "chest", "flowers")]
             + [KSP + n + ".glb" for n in ("gate_simple", "gate_complex")],
    "world": [KHEX + n + ".glb" for n in ("grass", "grass-forest", "grass-hill", "dirt", "dirt-lumber", "sand", "sand-desert", "sand-rocks", "stone",
                                         "stone-hill", "stone-mountain", "stone-rocks", "water", "water-island", "water-rocks", "river-straight",
                                         "river-corner", "bridge", "path-straight", "path-corner",
                                         "building-archery", "building-cabin", "building-castle", "building-dock", "building-farm", "building-house",
                                         "building-market", "building-mill", "building-mine", "building-port", "building-sheep", "building-smelter",
                                         "building-tower", "building-village", "building-wall", "building-walls", "building-watermill",
                                         "building-wizard-tower", "unit-house", "unit-mansion", "unit-mill", "unit-ship", "unit-ship-large",
                                         "unit-tower", "unit-tree", "unit-wall-tower")]
             + [KP + n + ".glb" for n in ("block-snow-hexagon", "block-snow-low-hexagon", "tree-snow", "tree-pine-snow")],
}

# Neon 2048: Block Bits cubes for the number tiles (tinted in the game), stones and x2 tiles; Prototype Bits table, crates
# and coins; a Mini Arcade room around the board; toy cars and a track for the last chapter
N2K_BUNDLES = {
    "tiles": [KBB + n + ".gltf" for n in ("colored_block_blue", "striped_block_blue", "decorative_block_blue", "glass", "prototype", "stone",
                                         "stone_dark", "metal", "stone_with_gold", "lava", "bricks_A")],
    "room": [KARC + n + ".glb" for n in ("floor", "wall", "wall-window", "wall-corner", "wall-door-rotate", "column", "arcade-machine", "air-hockey",
                                         "basketball-game", "claw-machine", "dance-machine", "gambling-machine", "pinball", "prize-wheel", "prizes",
                                         "ticket-machine", "vending-machine", "cash-register", "character-employee", "character-gamer")]
            + [KPB + n + ".gltf" for n in ("table_medium_long", "table_medium", "Box_A", "Box_B", "Barrel_A", "Coin_A", "Pallet_Large")]
            + [KTOY + n + ".glb" for n in ("vehicle-racer", "vehicle-speedster", "vehicle-monster-truck", "track-wide-straight", "track-wide-corner-large",
                                           "item-box", "item-coin-gold", "gate-finish", "tree")],
}

NMD_BUNDLES = {
    "tiles": [KBB + n + ".gltf" for n in ("colored_block_blue", "striped_block_blue", "decorative_block_blue", "glass", "prototype", "metal",
                                         "bricks_A", "stone_dark")],
    "factory": [KFAC + n + ".glb" for n in ("box-small", "box-large", "box-long", "box-wide", "hopper-square", "hopper-high-square", "hopper-round",
                                            "structure-wall", "structure-tall", "structure-high", "structure-medium", "structure-short",
                                            "structure-yellow-tall", "structure-yellow-high", "structure-yellow-medium", "structure-window",
                                            "structure-window-wide", "structure-doorway-wide", "structure-corner-outer", "top", "top-large",
                                            "top-large-checkerboard", "floor", "floor-large", "machine", "machine-fortified", "machine-window",
                                            "machine-window-bar", "machine-bed", "conveyor-long-stripe-sides", "conveyor-stripe-sides",
                                            "conveyor-long-sides", "conveyor-bars-stripe-high", "robot-arm-a", "robot-arm-b", "crane", "crane-magnet",
                                            "crane-lift", "pipe-large", "pipe-large-long", "pipe-large-bend", "pipe-large-curve", "pipe-glass-large-long",
                                            "pipe-glass-large-curve", "cog-a", "cog-b", "cog-c", "screen-wide", "screen-hanging-wide", "screen-panel-wide",
                                            "scanner-high", "piston-round", "piston-square", "warning-orange", "warning-traffic", "lever-double",
                                            "arrow", "arrow-basic", "indicator-special-arrow", "indicator-special-lines", "catwalk-straight",
                                            "catwalk-stairs", "door-wide-closed", "cone", "button-floor-round", "oopi")],
}


# Neon Trio Match: 6 themed sets of items (15 each) plus a scene per chapter
KFOOD = "kenney-food/Models/GLB format/"
KSURV = "kenney-survival/Models/GLB format/"
KHOL = "cities/holiday/Models/GLB format/"
NTMA = "ntm-animals/"  # made by scripts/ntm_animals_blender.py


def _ntm(prefix, names, ext=".glb"):
    return [prefix + n + ext for n in names]


NTM_BUNDLES = {
    "common": [KBB + n + ".gltf" for n in ("colored_block_blue", "glass", "metal")]
    + _ntm(KP, ("lock", "bomb", "star", "coin-gold", "key"))
    + _ntm(KSURV, ("box", "box-open")),
    "food": _ntm(KFOOD, ("apple", "banana", "burger", "pizza", "hot-dog", "fries", "taco", "sandwich", "carrot", "tomato", "cheese",
                         "watermelon", "strawberry", "pineapple", "croissant",
                         "plate-dinner", "cutting-board", "pot-stew", "bowl", "loaf-baguette", "pan", "cup-coffee"))
    + _ntm(KF, ("floorFull", "kitchenCabinet", "kitchenCabinetUpper", "kitchenFridgeLarge", "kitchenStove", "kitchenSink",
                "kitchenCoffeeMachine", "toaster", "kitchenBlender", "chair", "pottedPlant", "wall", "wallWindow", "kitchenBar")),
    "toys": _ntm(KTOY, ("vehicle-racer", "vehicle-monster-truck", "vehicle-suv", "vehicle-truck", "vehicle-vintage-racer",
                        "track-road-wide-curve", "track-road-wide-straight", "track-road-wide-straight-hill-complete"))
    + [KF + "bear.glb"] + [KBG + n + ".gltf" for n in ("D20_red", "D6_A_blue", "meeple_yellow", "pawn_A_green", "hourglass")]
    + _ntm(KHOL, ("train-locomotive", "nutcracker", "sled", "train-wagon", "trainset-rail-straight"))
    + _ntm(KP, ("character-oobi",))
    + _ntm(KF, ("floorFull", "rugRound", "bedSingle", "bookcaseOpen", "books", "pillowBlue", "lampRoundFloor", "wall", "wallWindow",
                "tableCoffee", "cardboardBoxOpen"))
    + _ntm(KARC, ("claw-machine",)),
    "tools": _ntm(KSURV, ("tool-axe", "tool-hammer", "tool-hoe", "tool-pickaxe", "tool-shovel", "bucket", "chest", "barrel"))
    + _ntm(KFOOD, ("frying-pan", "whisk", "rollingPin", "cooking-spatula", "pepper-mill"))
    + _ntm(KHOL, ("lantern",)) + _ntm(KP, ("key",))
    + _ntm(KSURV, ("grass-large", "patch-grass-large", "tree", "tree-tall", "tree-autumn", "tent", "campfire-pit", "workbench", "workbench-anvil",
                   "workbench-grind", "fence", "rock-a", "rock-b", "resource-wood", "resource-planks", "box-large", "signpost", "tree-log")),
    "space": _ntm(KSP, ("astronautA", "astronautB", "alien", "rover", "craft_speederA", "craft_speederD", "craft_cargoA", "craft_miner",
                        "craft_racer", "satelliteDish", "meteor_detailed", "rock_crystals", "machine_generator"))
    + [QSHIP + "Bob/glTF/Bob.gltf", QSHIP + "Spitfire/glTF/Spitfire.gltf"]
    + _ntm(KSP, ("terrain", "craterLarge", "crater", "hangar_largeA", "hangar_roundGlass", "rocket_baseA", "rocket_fuelA", "rocket_sidesA",
                 "rocket_topA", "satelliteDish_large", "rock_largeA", "rock_largeB", "rocks_smallA", "machine_wireless", "structure_detailed",
                 "rock_crystalsLargeA")),
    "animals": [NTMA + n + ".glb" for n in ("Alpaca", "Bull", "Cow", "Deer", "Donkey", "Fox", "Horse", "Husky", "ShibaInu", "Wolf", "Stag")]
    + _ntm(KSURV, ("fish-large",))
    + _ntm(KSURV, ("grass-large", "patch-grass-large", "tree", "tree-autumn", "tree-tall", "fence", "fence-doorway", "rock-flat-grass", "barrel",
                   "resource-wood", "bucket"))
    + _ntm(KP, ("flowers", "flowers-tall", "hedge", "mushrooms")),
    "sweets": _ntm(KFOOD, ("cake-birthday", "cupcake", "donut-sprinkles", "donut-chocolate", "ice-cream-cne", "popsicle", "lollypop",
                           "candy-bar", "cookie-chocolate", "muffin", "sundae", "waffle", "pudding"))
    + _ntm(KHOL, ("candy-cane-red", "gingerbread-man",
                  "floor-wood-snow", "snow-flat-large", "tree-decorated-snow", "tree-snow-a", "tree-snow-b", "snowman-hat", "present-a-cube",
                  "present-b-round", "present-a-rectangle", "lantern", "lights-colored", "sled-long", "cabin-wall", "cabin-window-large",
                  "cabin-wall-wreath", "candy-cane-green", "gingerbread-woman", "rocks-medium")),
}


# Neon Downtown: an open city of Kenney City Kits, Car Kit vehicles, Kenney Animated Characters people and Quaternius guns
KCH = "kenney-chars-protagonists/"
QGUN = "quaternius-guns/OBJ/"
NDT_GUNS = ("Pistol_1", "Revolver_1", "SubmachineGun_1", "Shotgun_1", "AssaultRifle2_1", "SniperRifle_1")
NDT_CLIPS = ("idle", "walk", "run", "jump", "shoot", "punch", "kick", "death", "crouch", "attack")


# Neon Mahjong Solitaire: the tile body (a KayKit block), lanterns, a tea room and the outdoor scenes of chapters 2-5,
# plus the 37 tile faces (riichi-mahjong-tiles by FluffyStuff, CC0) as one atlas
PPM = "polypizza-mahjong/"
RIICHI = "riichi/riichi-mahjong-tiles-master/Export/Regular/"
NMJ_FACE_NAMES = ([f"Man{i}" for i in range(1, 10)] + [f"Pin{i}" for i in range(1, 10)] + [f"Sou{i}" for i in range(1, 10)]
                  + ["Ton", "Nan", "Shaa", "Pei", "Haku", "Hatsu", "Chun", "Man5-Dora", "Pin5-Dora", "Sou5-Dora"])
NMJ_BUNDLES = {
    "common": [KBB + "colored_block_blue.gltf", PPM + "Lantern_KayLousberg.glb", PPM + "HangingLantern_KayLousberg.glb", PPM + "RedLantern_SophieKim.glb"]
    + _ntm(KP, ("star", "coin-gold")),
    "room": _ntm(KF, ("floorFull", "wall", "wallWindow", "wallDoorway", "rugRectangle", "rugRound", "pottedPlant", "plantSmall1", "plantSmall2", "bookcaseOpenLow",
                      "books", "lampRoundFloor", "benchCushionLow", "tableCoffee", "pillow", "pillowLong", "sideTable", "lampSquareTable"))
    + [PPM + "Bamboo_PolyByGoogle.glb"],
    "outdoor": [PPM + n + ".glb" for n in ("Pagoda_PolyByGoogle", "JapaneseTorii_JacquesFourie", "Bamboo_PolyByGoogle")]
    + _ntm(KP, ("flowers", "flowers-tall", "hedge", "tree", "tree-pine", "rocks", "stones", "grass", "plant", "fence-straight"))
    + _ntm(KSURV, ("rock-a", "rock-b", "rock-c", "rock-flat-grass", "tree-tall", "tree-autumn", "patch-grass-large"))
    + _ntm(KHOL, ("rocks-large", "rocks-medium", "lights-red", "lights-colored", "lantern-hanging", "bench", "floor-stone")),
}


# Neon Color Sort: the glass test tube and its rack, and one scene per chapter (lab, juice bar, alchemist, space, pirate, winter)
PPC = "polypizza-colorsort/"
NCS_BUNDLES = {
    "common": [PPC + n + ".glb" for n in ("TestTubeBlue_JakobHippe", "PotionHolder_CreativeTechLab")]
    + _ntm(KP, ("star", "coin-gold", "lock", "key")) + [KBB + "colored_block_blue.gltf"],
    "lab": [PPC + n + ".glb" for n in ("LabTable_Ali12", "LabDesk_ColonelCthulu", "Microscope_Username12", "BlocksLabEquipment_DonCarson",
                                        "LabEquipment_MattBower", "ErlenmeyerFlask2_PolyByGoogle", "ErlenmeyerFlask_PolyByGoogle", "Beaker_PolyByGoogle",
                                        "ScienceTubes_RyanDonaldson", "Vial_Zsky", "PotionGreen_CreativeTechLab")]
    + _ntm(KF, ("floorFull", "wall", "wallWindow", "bookcaseClosed", "books", "pottedPlant", "chairDesk")),
    "juice": _ntm(KFOOD, ("apple", "banana", "lemon", "orange", "strawberry", "pineapple", "watermelon", "coconut", "grapes", "cherries", "cocktail",
                          "glass", "frappe", "cup", "mug", "cutting-board"))
    + _ntm(KF, ("floorFull", "wall", "wallWindow", "kitchenBar", "kitchenBarEnd", "kitchenBlender", "kitchenFridgeLarge", "kitchenCabinet",
                "kitchenCabinetUpper", "stoolBar", "pottedPlant", "plantSmall1", "lampRoundTable")),
    "alchemy": [PPC + n + ".glb" for n in ("PotionBottle_Quaternius", "PotionBottle2_Quaternius", "Cauldron_Quaternius", "Jars_KayLousberg",
                                            "JarShelf_DonCarson", "WizardTable_MarioTofani", "MagicPotions_MiniPoly")]
    + _ntm(KF, ("floorFull", "wall", "wallWindow", "bookcaseOpen", "books", "rugRound", "chair"))
    + _ntm(KHOL, ("lantern", "hanukkah-menorah-candles")),
    "space": _ntm(KSP, ("corridor", "corridor_window", "corridor_wall", "desk_computer", "desk_computerScreen", "desk_chair", "machine_generator",
                        "machine_wireless", "machine_barrel", "astronautA", "astronautB", "alien", "barrels", "pipe_straight", "pipe_ring", "rover",
                        "rock_crystals", "platform_large", "structure_detailed")),
    "pirate": _ntm(KPIR, ("barrel", "chest", "crate", "crate-bottles", "bottle", "bottle-large", "palm-detailed-bend", "palm-straight", "ship-pirate-medium",
                          "cannon", "rocks-sand-a", "rocks-sand-b", "patch-sand", "patch-sand-foliage", "platform-planks", "structure-platform-dock", "flag-pirate",
                          "tower-complete-small")),
    "winter": _ntm(KHOL, ("floor-wood-snow", "snow-flat-large", "tree-decorated-snow", "tree-snow-a", "tree-snow-b", "snowman-hat", "present-a-cube",
                          "present-b-round", "present-a-rectangle", "lantern", "lights-colored", "cabin-wall", "cabin-window-large", "cabin-wall-wreath",
                          "candy-cane-red", "gingerbread-man", "sled-long", "rocks-medium", "wreath-decorated", "bench")),
}


def nmj_faces(out_dir):
    """The 37 faces in one atlas, 8 columns x 5 rows of 192 x 256: each symbol drawn on the ivory of the tile top."""
    cw, ch, cols = 192, 256, 8
    atlas = Image.new("RGB", (cols * cw, 5 * ch), (244, 239, 230))
    for i, n in enumerate(NMJ_FACE_NAMES):
        im = Image.open(os.path.join(SRC, RIICHI + n + ".png")).convert("RGBA")
        # the whole 600 x 800 picture, with a margin of ivory round it
        m = 14
        im = im.resize((cw - 2 * m, ch - 2 * m), Image.LANCZOS)
        cell = Image.new("RGBA", (cw, ch), (244, 239, 230, 255))
        cell.alpha_composite(im, (m, m))
        if n == "Haku":
            # the white dragon is blank in this set: give it the usual blue frame
            from PIL import ImageDraw
            d = ImageDraw.Draw(cell)
            d.rounded_rectangle((40, 52, cw - 40, ch - 52), radius=10, outline=(40, 70, 170, 255), width=12)
            d.rounded_rectangle((62, 74, cw - 62, ch - 74), radius=6, outline=(40, 70, 170, 255), width=5)
        atlas.paste(cell.convert("RGB"), ((i % cols) * cw, (i // cols) * ch))
    buf = io.BytesIO()
    atlas.save(buf, "PNG", optimize=True)
    data = buf.getvalue()
    with open(os.path.join(out_dir, "faces.png"), "wb") as f:
        f.write(data)
    print(f"nmj/faces.png  {atlas.size[0]}x{atlas.size[1]}  {len(data) / 1024:.0f} KB")
    return data


def obj_glb(name):
    """A Quaternius OBJ (flat colours from its .mtl) converted to a .glb in extracted/quaternius-guns/glb/; returns its path under SRC."""
    rel = f"quaternius-guns/glb/{name}.glb"
    dst = os.path.join(SRC, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    mats, cur = {}, None
    for line in open(os.path.join(SRC, QGUN, name + ".mtl"), encoding="utf-8"):
        p = line.split()
        if not p: continue
        if p[0] == "newmtl": cur = p[1]; mats[cur] = [0.5, 0.5, 0.5]
        elif p[0] == "Kd" and cur: mats[cur] = [float(x) for x in p[1:4]]
    vs, ns, groups, mat = [], [], {}, None
    for line in open(os.path.join(SRC, QGUN, name + ".obj"), encoding="utf-8"):
        p = line.split()
        if not p: continue
        if p[0] == "v": vs.append([float(x) for x in p[1:4]])
        elif p[0] == "vn": ns.append([float(x) for x in p[1:4]])
        elif p[0] == "usemtl": mat = p[1]; groups.setdefault(mat, [])
        elif p[0] == "f":
            idx = [(int(c.split("/")[0]) - 1, int(c.split("/")[2]) - 1) for c in p[1:]]
            for k in range(1, len(idx) - 1):  # a fan of triangles
                groups.setdefault(mat, []).extend([idx[0], idx[k], idx[k + 1]])
    blob, views, accs, prims, materials = bytearray(), [], [], [], []

    def add(data, target, comp, count, typ, mn=None, mx=None):
        while len(blob) % 4: blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": count, "type": typ}
        if mn is not None: a["min"], a["max"] = mn, mx
        accs.append(a)
        return len(accs) - 1
    for m, tris in groups.items():
        if not tris: continue
        keys, remap, index = [], {}, []
        for t in tris:
            if t not in remap: remap[t] = len(keys); keys.append(t)
            index.append(remap[t])
        pos = [vs[v] for v, _ in keys]
        nor = [ns[n] for _, n in keys]
        mn = [min(p[i] for p in pos) for i in range(3)]
        mx = [max(p[i] for p in pos) for i in range(3)]
        pa = add(b"".join(struct.pack("<3f", *p) for p in pos), 34962, 5126, len(pos), "VEC3", mn, mx)
        na = add(b"".join(struct.pack("<3f", *n) for n in nor), 34962, 5126, len(nor), "VEC3")
        ia = add(b"".join(struct.pack("<I", i) for i in index), 34963, 5125, len(index), "SCALAR")
        metal = "metal" in m.lower()
        materials.append({"name": m, "pbrMetallicRoughness": {"baseColorFactor": mats.get(m, [0.5, 0.5, 0.5]) + [1],
                          "metallicFactor": 0.6 if metal else 0.1, "roughnessFactor": 0.45 if metal else 0.7}})
        prims.append({"attributes": {"POSITION": pa, "NORMAL": na}, "indices": ia, "material": len(materials) - 1})
    g = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": name, "mesh": 0}],
         "meshes": [{"primitives": prims}], "materials": materials, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    while len(blob) % 4: blob.append(0)
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js
                          + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    return rel


def ndt_clips(out_dir):
    """All the Animated Characters clips in one file: the bones (no mesh) and one named clip per animation file."""
    out, views, accs, anims, nodes = bytearray(), [], [], [], None
    for clip in NDT_CLIPS:
        raw = open(os.path.join(SRC, KCH, "Animations/GLB format", clip + ".glb"), "rb").read()
        n = struct.unpack("<I", raw[12:16])[0]
        g, data = json.loads(raw[20:20 + n]), raw[28 + n:]
        if nodes is None:
            nodes = [{k: v for k, v in x.items() if k not in ("mesh", "skin")} for x in g["nodes"]]
            scenes = g["scenes"]
        seen = {}

        def keep(i):
            if i not in seen:
                a = dict(g["accessors"][i])
                v = g["bufferViews"][a["bufferView"]]
                at, size = v.get("byteOffset", 0), v["byteLength"]
                while len(out) % 4: out.append(0)
                views.append({"buffer": 0, "byteOffset": len(out), "byteLength": size})
                out.extend(data[at:at + size])
                a["bufferView"] = len(views) - 1
                accs.append(a)
                seen[i] = len(accs) - 1
            return seen[i]
        for a in g["animations"]:
            if a["name"].startswith("0."): continue  # the T-pose
            samplers, channels = [], []
            for c in a["channels"]:
                if c["target"]["path"] == "scale": continue
                s = a["samplers"][c["sampler"]]
                samplers.append({"input": keep(s["input"]), "output": keep(s["output"]), "interpolation": s.get("interpolation", "LINEAR")})
                channels.append({"sampler": len(samplers) - 1, "target": c["target"]})
            anims.append({"name": clip, "samplers": samplers, "channels": channels})
    j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": scenes, "nodes": nodes, "animations": anims, "accessors": accs,
         "bufferViews": views, "buffers": [{"byteLength": len(out)}]}
    while len(out) % 4: out.append(0)
    text = json.dumps(j, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    glb = struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out)
    return save_file(out_dir, "clips.glb", glb)


# people's outfits: the pack's skins, plus copies with recoloured clothes (the head block of the texture, skin and dark lines stay)
NDT_SKIN_SRC = {
    "adventurer": "kenney-chars-protagonists/Skins/adventurer.png", "criminal": "kenney-chars-protagonists/Skins/criminal-masculine.png",
    "cyborg": "kenney-chars-protagonists/Skins/cyborg-feminine.png", "skaterF": "kenney-chars-protagonists/Skins/skater-feminine.png",
    "skaterM": "kenney-chars-protagonists/Skins/skater-masculine.png", "humanF": "kenney-chars-retro/Skins/humanFemaleA.png",
    "humanM": "kenney-chars-retro/Skins/humanMaleA.png", "survivor": "kenney-chars-survivors/Skins/survivorMaleB.png",
}
# id: (source, clothes colour or hue turn, skin tone factor)
NDT_SKINS = {
    "adventurer": ("adventurer", None, 1), "criminal": ("criminal", None, 1), "cyborg": ("cyborg", None, 1),
    "skaterF": ("skaterF", None, 1), "skaterM": ("skaterM", None, 1), "humanF": ("humanF", None, 1), "humanM": ("humanM", None, 1),
    "police": ("criminal", "#22336b", 1), "police2": ("humanM", "#22336b", 0.62), "swat": ("criminal", "#2a2e36", 0.8),
    "gangRed": ("skaterM", "#b0242c", 0.62), "gangPurple": ("criminal", "#5d2a96", 1), "gangGreen": ("survivor", "#2f7a3a", 0.75),
    "civ1": ("humanM", 0.33, 0.62), "civ2": ("humanM", 0.62, 1), "civ3": ("humanF", 0.45, 0.62), "civ4": ("humanF", 0.8, 1),
    "civ5": ("skaterF", 0.5, 0.7), "civ6": ("skaterM", 0.25, 1), "civ7": ("adventurer", 0.55, 0.65), "civ8": ("cyborg", 0.3, 1),
}


def ndt_skin(sid):
    import colorsys
    src, clothes, tone = NDT_SKINS[sid]

    def build(out_dir):
        im = Image.open(os.path.join(SRC, NDT_SKIN_SRC[src])).convert("RGB").resize((256, 256), Image.LANCZOS)
        if clothes is not None or tone != 1:
            px = im.load()
            target = None
            if isinstance(clothes, str):
                c = clothes.lstrip("#")
                target = colorsys.rgb_to_hsv(*(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)))
            for y in range(256):
                for x in range(256):
                    r, g, b = (v / 255 for v in px[x, y])
                    h, s, v = colorsys.rgb_to_hsv(r, g, b)
                    skin = (h < 0.11 or h > 0.97) and 0.2 < s < 0.75 and v > 0.45
                    head = x < 0.62 * 256 and y < 0.47 * 256
                    if skin:
                        if tone != 1: r, g, b = colorsys.hsv_to_rgb(h, min(1, s * 1.08), v * tone)
                    elif not head and v > 0.12 and clothes is not None:
                        if target: r, g, b = colorsys.hsv_to_rgb(target[0], target[1] * (0.5 + 0.5 * s), min(1, target[2] * (0.45 + 0.9 * v)))
                        else: r, g, b = colorsys.hsv_to_rgb((h + clothes) % 1, max(s, 0.35), v)
                    px[x, y] = (round(r * 255), round(g * 255), round(b * 255))
        buf = io.BytesIO()
        im.save(buf, "PNG", optimize=True)
        return save_file(out_dir, f"skin-{sid}.png", buf.getvalue())
    return build


# vehicles: GLBs made from two Sketchfab packs by scripts/ndt_cars_blender.py (run it with Blender first)
NDT_VEHICLES = tuple(f"t{i:02d}" for i in range(11)) + ("police-sedan", "taxi", "ambulance", "fire-truck", "garbage-truck", "postvan",
                                                        "rdservtruck", "towtruck", "citybus", "school-bus")
NDT_PEOPLE = ("adventurer", "criminal", "cyborg", "skaterF", "skaterM", "humanF", "humanM", "police", "police2", "swat", "gangRed",
              "gangPurple", "gangGreen", "civ1", "civ2", "civ3", "civ4", "civ5", "civ6", "civ7", "civ8")
ROCKETBOX_MIT = """
People: Microsoft Rocketbox avatar library (https://github.com/microsoft/Microsoft-Rocketbox), MIT License,
cut down, re-textured and re-rigged for the game by scripts/ndt_people_blender.py:

MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""
NDT_BUNDLES = {
    "city": [KC + f"building-{c}.glb" for c in "abcdefghijklmn"]
    + [KC + f"building-skyscraper-{c}.glb" for c in "abcde"]
    + [KC + n + ".glb" for n in ("detail-awning", "detail-awning-wide", "detail-parasol-a", "detail-parasol-b")]
    + [KS + f"building-type-{c}.glb" for c in "abcdefghijklmnopqrstu"]
    + [KS + n + ".glb" for n in ("fence-1x3", "fence-2x2", "fence-low", "tree-large", "tree-small", "planter", "driveway-short", "path-short")]
    + [KR + n + ".glb" for n in ("road-straight", "road-crossroad", "road-crossroad-path", "road-intersection", "road-intersection-path", "road-bend",
                                 "road-crossing", "road-end", "road-side", "tile-low", "tile-high", "tile-slant", "tile-slantHigh",
                                 "light-square", "light-square-double", "light-curved", "light-curved-double", "traffic-light",
                                 "road-sign-stop", "road-sign-street", "road-sign-warning", "construction-cone", "construction-barrier",
                                 "construction-fence", "construction-light", "dumpster", "electricity-pole", "bridge-pillar")],
    "cars": ["ndt-cars/glb/" + n + ".glb" for n in NDT_VEHICLES],
    # people: Rocketbox avatars made by scripts/ndt_people_blender.py (run it with Blender first); one file per skin id
    "people": ["ndt-people/" + n + ".glb" for n in NDT_PEOPLE],
    "clips": ["ndt-people/clips-m.glb", "ndt-people/clips-f.glb"],
    "guns": lambda: [obj_glb(n) for n in NDT_GUNS],  # converted from OBJ when packing
}
# the other cities' buildings and props: GLBs made by scripts/ndt_cities_blender.py (run it with Blender first); one bundle per city,
# loaded only when that city is played; their file:// copies go to models/kit-bld-<city>.js
NDT_CITIES = ("brick", "sunny", "retro", "harbor", "sprawl", "ruins", "west", "old", "frost")
for _c in NDT_CITIES:
    NDT_BUNDLES["bld-" + _c] = (lambda c=_c: sorted("ndt-cities/" + c + "/" + f for f in os.listdir(os.path.join(SRC, "ndt-cities", c)) if f.endswith(".glb")))


def ndt_city_fp(out_dir):
    """footprints (width, depth, height in metres) of every city model, for city.js: games/Neon Downtown/city-fp.js"""
    fp = {c: json.load(open(os.path.join(SRC, "ndt-cities", c, "fp.json"))) for c in NDT_CITIES}
    with open(os.path.join(os.path.dirname(out_dir), "city-fp.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by scripts/pack_models.py from scripts/ndt_cities_blender.py: size of each city model in metres [width, depth, height].\n")
        f.write("window.NDT_FP = " + json.dumps(fp, separators=(",", ":")) + ";\n")


CREDIT_HEAD = "3D models in this folder are CC0 (public domain, https://creativecommons.org/publicdomain/zero/1.0/):\n"
# Neon Bolts & Nuts: the nut and bolt, plates, padlocks, and one scene per chapter (garage, factory, shipyard, space dock, toy workshop)
# "Nuts And Bolts" by Ryan King Art (CC-BY 4.0): one hex nut and one hex bolt, split out of its scene.gltf as Nut.glb and Bolt.glb
NBN_NUT = ["ryanking-nuts-bolts/Nut.glb", "ryanking-nuts-bolts/Bolt.glb"]
NBN_BUNDLES = {
    "common": NBN_NUT + _ntm(KSURV, ("metal-panel-screws",)) + _ntm(KP, ("star", "coin-gold", "lock", "key")) + [KBB + "colored_block_blue.gltf"],
    "garage": _ntm(KSURV, ("workbench", "workbench-anvil", "workbench-grind", "tool-hammer", "tool-axe", "tool-shovel", "tool-pickaxe", "barrel",
                           "box-large", "box", "metal-panel", "metal-panel-screws-narrow", "structure-metal-wall", "bucket"))
    + _ntm(KCAR, ("sedan", "hatchback-sports", "wheel-default", "debris-tire", "cone", "box"))
    + _ntm(KFAC, ("floor-large", "lever-single", "door-wide-closed")) + _ntm(KF, ("wall", "wallWindow", "bookcaseClosed")),
    "factory": _ntm(KFAC, ("floor-large", "conveyor-long", "conveyor-long-stripe-sides", "machine", "machine-fortified", "robot-arm-a", "robot-arm-b",
                           "crane", "hopper-high-round", "pipe-large-long", "pipe-large-bend", "cog-a", "cog-b", "cog-c", "structure-yellow-tall",
                           "structure-wall", "structure-window", "scanner-high", "box-large", "box-small", "screen-hanging-wide", "warning-orange"))
    + _ntm(KF, ("wall", "wallWindow")),
    "shipyard": _ntm(KPIR, ("ship-pirate-medium", "ship-small", "barrel", "crate", "crate-bottles", "structure-platform-dock", "platform-planks",
                            "rocks-sand-a", "patch-sand", "flag")) + _ntm(KFAC, ("crane", "crane-magnet", "box-large", "box-long"))
    + _ntm(KSURV, ("resource-planks", "barrel", "bucket")),
    "space": _ntm(KSP, ("corridor_window", "desk_computer", "desk_computerScreen", "desk_chair", "machine_generator", "machine_wireless",
                        "astronautA", "astronautB", "alien", "barrels", "rover", "rock_crystals", "platform_large", "rocket_baseA", "rocket_fuelA",
                        "rocket_sidesA", "rocket_topA", "satelliteDish")),
    "toys": _ntm(KTOY, ("vehicle-racer", "vehicle-monster-truck", "vehicle-truck", "vehicle-vintage-racer", "track-road-wide-straight",
                        "track-road-wide-curve", "item-box", "gate"))
    + _ntm(KHOL, ("train-locomotive", "train-wagon", "trainset-rail-straight", "nutcracker", "present-a-cube", "present-b-round", "tree-decorated-snow",
                  "lights-colored"))
    + _ntm(KF, ("floorFull", "wall", "wallWindow", "bear", "rugRound", "bookcaseOpen", "books", "lampRoundFloor"))
    + [KBG + n + ".gltf" for n in ("D20_red", "D6_A_blue", "meeple_yellow")],
}


# Neon Car Escape: the Traffic Car Pack cars and the civil service trucks (as converted for Neon Downtown), Kenney's road tiles, and a scene per chapter
NCE_CARS = ["t%02d" % i for i in range(11)] + ["taxi", "police-sedan", "postvan", "rdservtruck"]
NCE_TRUCKS = ["ambulance", "fire-truck", "garbage-truck", "school-bus", "towtruck", "citybus"]
_sunny = lambda *n: ["ndt-cities/sunny/" + x + ".glb" for x in n]
_retro = lambda *n: ["ndt-cities/retro/" + x + ".glb" for x in n]
_harbor = lambda *n: ["ndt-cities/harbor/" + x + ".glb" for x in n]
NCE_BUNDLES = {
    "common": ["ndt-cars/glb/" + n + ".glb" for n in NCE_CARS]
    + _ntm(KR, ("road-straight", "road-crossroad", "road-square", "tile-low", "construction-cone", "construction-barrier", "construction-fence", "light-square"))
    + [KBB + "colored_block_blue.gltf"],
    "trucks": ["ndt-cars/glb/" + n + ".glb" for n in NCE_TRUCKS],
    "mall": _ntm(KC, ("building-a", "building-b", "building-c", "building-d", "building-e", "building-f", "building-g", "building-h", "detail-parasol-a",
                      "detail-parasol-b")) + _ntm(KS, ("tree-large", "tree-small", "planter")) + _sunny("bench", "bush", "streetlight", "trash-a"),
    "depot": _ntm(KFAC, ("crane", "hopper-high-round", "machine", "box-large", "box-long", "structure-yellow-tall", "structure-tall", "structure-wall"))
    + _ntm(KC, ("low-detail-building-wide-a", "low-detail-building-wide-b", "low-detail-building-c")) + _ntm(KR, ("electricity-pole",))
    + _sunny("dumpster", "watertower", "streetlight"),
    "site": _ntm(KR, ("construction-light", "electricity-pole")) + _ntm(KFAC, ("crane", "box-large", "box-long"))
    + _retro("scaffolding-structure", "pallet", "detail-barrier-type-a") + _ntm(KC, ("building-skyscraper-a", "building-c", "building-e", "low-detail-building-d"))
    + _sunny("dumpster", "streetlight"),
    "downtown": _ntm(KC, ("building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c", "building-skyscraper-d", "building-skyscraper-e",
                          "building-i", "building-j", "building-k", "building-l", "building-m", "building-n"))
    + _ntm(KR, ("traffic-light", "light-square-double")) + _sunny("bench", "firehydrant", "trash-a"),
    "night": _ntm(KS, ("building-type-a", "building-type-b", "building-type-c", "building-type-d", "building-type-e", "building-type-f", "building-type-g",
                       "building-type-h", "tree-large", "tree-small", "fence-1x3", "planter")) + _sunny("streetlight", "firehydrant", "bush"),
    "harbor": _harbor("2story-balcony", "2story-wide", "3story-slim", "4story", "1story-sign", "2story-gableroof")
    + _ntm(KPIR, ("ship-small", "ship-medium", "boat-row-large", "crate", "barrel", "structure-platform-dock", "flag-high"))
    + _ntm(KFAC, ("crane",)) + _sunny("streetlight", "bench"),
}


# Neon Nonogram: every puzzle's picture is the silhouette of one model, which appears when the puzzle is solved (15 per chapter),
# plus the table, the cell block and a few props around the table per chapter
NNG_MODELS = {
    "meadow": [NTMA + n + ".glb" for n in ("Fox", "Cow", "Horse", "Wolf", "Deer", "Alpaca", "Bull", "Donkey", "Husky", "ShibaInu", "Stag")]
    + [KSURV + "fish-large.glb", KSURV + "tree-autumn.glb", KF + "bear.glb", KHOL + "reindeer.glb"],
    "snack": _ntm(KFOOD, ("apple", "cherries", "banana", "carrot", "donut-sprinkles", "cupcake", "ice-cream", "burger", "pineapple", "watermelon",
                          "cake-birthday", "croissant", "hot-dog", "fries", "sundae")),
    "road": _ntm(KCAR, ("sedan", "taxi", "police", "ambulance", "firetruck", "garbage-truck", "tractor", "truck", "van", "race", "suv", "delivery"))
    + ["ndt-cars/glb/" + n + ".glb" for n in ("school-bus", "citybus", "towtruck")],
    "pirate": _ntm(KPIR, ("ship-pirate-large", "ship-ghost", "ship-wreck", "boat-row-large", "cannon", "chest", "barrel", "palm-detailed-bend",
                          "tower-complete-large", "flag-pirate-high", "bottle-large", "castle-gate", "crate-bottles", "tower-watch", "cannon-mobile")),
    "holiday": _ntm(KHOL, ("snowman", "tree-decorated", "present-a-round", "nutcracker", "gingerbread-man", "candy-cane-red", "sled",
                           "train-locomotive", "lantern", "wreath-decorated", "sock-red-cane", "hanukkah-dreidel", "snowflake-a",
                           "hanukkah-menorah-candles", "snowman-hat")),
    "space": [ship("Bob", "Blue"), ship("Challenger", "Red"), ship("Dispatcher", "Purple"), ship("Executioner", "Red"), ship("Imperial", "Purple"),
              ship("Insurgent", "Orange"), ship("Omen", "Green"), ship("Pancake", "Blue"), ship("Spitfire", "Red"), ship("Striker", "Orange"),
              ship("Zenith", "Orange")] + _ntm(KSP, ("astronautA", "alien", "rover", "satelliteDish")),
}
NNG_PROPS = {
    "meadow": _ntm(KSURV, ("tree", "tree-tall", "rock-a", "rock-b", "grass-large", "fence", "tent", "campfire-pit", "resource-wood")),
    "snack": _ntm(KF, ("kitchenCabinet", "kitchenFridge", "kitchenStove", "kitchenCoffeeMachine", "stoolBar", "kitchenBar"))
    + _ntm(KFOOD, ("plate", "cup-coffee", "cutting-board", "pot-stew", "mug", "bottle-ketchup")),
    "road": _ntm(KR, ("road-straight", "construction-cone", "construction-barrier", "light-square")) + _ntm(KCAR, ("cone", "box", "debris-tire")),
    "pirate": _ntm(KPIR, ("barrel", "crate", "palm-straight", "rocks-sand-a", "rocks-sand-b", "structure-platform-dock", "patch-sand", "cannon-ball")),
    "holiday": _ntm(KHOL, ("tree-snow-a", "tree-snow-b", "tree-snow-c", "snow-pile", "rocks-small", "present-b-cube", "lantern-hanging", "bench")),
    "space": _ntm(KSP, ("rock_largeA", "rock_largeB", "crater", "rocks_smallA", "barrels", "machine_generator", "platform_large", "rock_crystals")),
}
NNG_BUNDLES = {
    "common": _ntm(KF, ("table", "lampRoundTable", "books", "plantSmall1", "rugRound")) + [KBB + "colored_block_blue.gltf"],
    **{ch: NNG_MODELS[ch] + NNG_PROPS[ch] for ch in NNG_MODELS},
}


# Neon Jigsaw: every picture is a render of a small 3D diorama, built from these models when the puzzle starts (one bundle per chapter)
KN = "kenney-nature/Models/GLTF format/"
QNM = "quaternius-nature-mega/glTF/"
KHX = "kaykit-hexagon/KayKit_Medieval_Hexagon_Pack_1.0_FREE/Assets/gltf/"
KDG = "kaykit-dungeon/KayKit_Dungeon_Pack_1.1_FREE/Assets/gltf/"
NJG_BUNDLES = {
    "common": _ntm(KF, ("table", "lampRoundTable", "books", "plantSmall1", "rugRound"))
    + _ntm(KN, ("platform_grass", "platform_beach", "platform_stone", "ground_grass", "ground_pathStraight", "ground_pathBend", "ground_pathCross",
                "ground_pathEnd", "ground_riverStraight", "ground_riverBend", "ground_riverTile", "ground_riverEnd", "cliff_block_rock")),
    "forest": _ntm(QNM, ["CommonTree_1", "CommonTree_2", "CommonTree_3", "Pine_1", "Pine_2", "Pine_4", "TwistedTree_1"]  # the trees are dense meshes: only 8 of them
                   + ["DeadTree_1", "Bush_Common", "Bush_Common_Flowers", "Fern_1", "Flower_3_Group", "Flower_4_Group",
                      "Grass_Common_Tall", "Grass_Wispy_Tall", "Mushroom_Common", "Mushroom_Laetiporus", "Rock_Medium_1", "Rock_Medium_2",
                      "Rock_Medium_3", "Pebble_Round_1", "Pebble_Round_2", "Plant_1_Big", "Plant_7_Big", "Clover_1", "RockPath_Round_Wide",
                      "RockPath_Round_Small_1"], ".gltf")
    + [NTMA + n + ".glb" for n in ("Fox", "Deer", "Stag", "Wolf")]
    + _ntm(KN, ("log", "stump_old", "mushroom_redGroup", "bridge_wood", "lily_large")),
    "country": _ntm(KN, ("tent_detailedOpen", "tent_smallClosed", "campfire_logs", "canoe", "log_stack", "bridge_wood", "fence_simple", "fence_gate",
                         "crops_cornStageD", "crops_wheatStageB", "crop_pumpkin", "crop_melon", "crops_dirtRow", "tree_oak", "tree_default", "tree_fat",
                         "tree_pineTallA_detailed", "tree_pineRoundC", "tree_oak_fall", "tree_default_fall", "plant_bushLarge", "plant_bush",
                         "flower_redA", "flower_yellowB", "flower_purpleC", "grass_large", "rock_largeA", "rock_tallB", "stone_tallC", "lily_large",
                         "statue_obelisk", "statue_column", "sign", "pot_large", "mushroom_redTall", "cliff_waterfall_rock", "log"))
    + [NTMA + n + ".glb" for n in ("Cow", "Horse", "Donkey", "Bull", "Alpaca")],
    "village": _ntm(KHX + "tiles/base/", ("hex_grass", "hex_water"), ".gltf")
    + _ntm(KHX + "tiles/roads/", ("hex_road_A",), ".gltf")
    + _ntm(KHX + "buildings/blue/", [f"building_{n}_blue" for n in ("castle", "church", "home_A", "home_B", "tavern", "windmill", "watermill",
                                                                    "well", "market", "blacksmith", "lumbermill", "tower_A", "archeryrange",
                                                                    "barracks", "mine")], ".gltf")
    + _ntm(KHX + "buildings/red/", ("building_home_A_red", "building_home_B_red", "building_tavern_red", "building_windmill_red"), ".gltf")
    + _ntm(KHX + "buildings/neutral/", ("building_bridge_A", "building_stage_A", "fence_wood_straight", "wall_straight", "building_grain"), ".gltf")
    + _ntm(KHX + "decoration/nature/", ("trees_A_large", "trees_A_medium", "trees_B_large", "tree_single_A", "tree_single_B", "hills_A_trees",
                                        "mountain_A_grass_trees", "mountain_B", "rock_single_A", "cloud_big", "cloud_small", "waterlily_A"), ".gltf")
    + _ntm(KHX + "decoration/props/", ("barrel", "crate_A_big", "sack", "tent", "flag_red", "wheelbarrow", "resource_lumber"), ".gltf"),
    "dungeon": _ntm(KDG, ("floor_tile_large", "floor_tile_large_rocks", "floor_dirt_large", "wall", "wall_arched", "wall_window_open", "wall_corner",
                          "wall_doorway", "wall_broken", "pillar", "pillar_decorated", "column", "stairs", "torch_mounted", "torch_lit",
                          "candle_triple", "chest", "chest_gold", "coin_stack_large", "barrel_large", "barrel_small_stack", "box_stacked",
                          "crates_stacked", "table_long_decorated_A", "table_medium_tablecloth_decorated_B", "chair", "stool", "shelves",
                          "shelf_small_candles", "bed_decorated", "banner_patternA_red", "banner_shield_blue", "keg_decorated", "sword_shield",
                          "sword_shield_gold", "rubble_large", "trunk_large_A", "keyring_hanging", "plate_food_A", "bottle_A_green"), ".gltf"),
    "pirate": _ntm(KPIR, ("ship-pirate-large", "ship-pirate-medium", "ship-pirate-small", "ship-ghost", "ship-wreck", "ship-medium", "boat-row-large",
                          "boat-row-small", "palm-bend", "palm-detailed-bend", "palm-detailed-straight", "palm-straight", "patch-sand",
                          "patch-sand-foliage", "patch-grass-foliage", "rocks-a", "rocks-b", "rocks-sand-a", "rocks-sand-b", "rocks-sand-c", "chest",
                          "barrel", "crate", "crate-bottles", "cannon", "cannon-mobile", "cannon-ball", "flag-pirate-high", "structure-platform-dock",
                          "structure-platform-dock-small", "structure", "structure-roof", "tower-complete-large", "tower-complete-small", "tower-watch",
                          "castle-gate", "castle-wall", "castle-window", "bottle-large", "grass-plant", "hole", "tool-shovel")),
    "space": _ntm(KSP, ("terrain", "terrain_ramp", "terrain_side", "terrain_sideCorner", "terrain_roadStraight", "craft_cargoA", "craft_racer",
                        "craft_speederA", "craft_miner", "hangar_largeA", "hangar_roundGlass", "hangar_smallA", "rocket_baseA", "rocket_fuelA",
                        "rocket_sidesA", "rocket_finsA", "rocket_topA", "satelliteDish_large", "machine_generatorLarge", "machine_wireless",
                        "turret_double", "rover", "astronautA", "astronautB", "alien", "rock_crystalsLargeA", "rock_largeA", "rock_largeB",
                        "rocks_smallA", "crater", "craterLarge", "meteor_detailed", "structure_detailed", "monorail_trackStraight",
                        "monorail_trainFront", "monorail_trainPassenger", "platform_large", "pipe_straight", "barrels", "gate_complex"))
    + [ship("Bob", "Blue"), ship("Striker", "Orange"), ship("Zenith", "Orange"), ship("Spitfire", "Red")],
}


# Neon Spider Solitaire: a haunted manor. The Poly Haven round table (converted for Neon Chess by scripts/nch_table_blender.py),
# the spider (scripts/nsp_spider_blender.py, CC BY 3.0) and KayKit Dungeon props: candles on the table, a cellar and a crypt round it
NSP_BUNDLES = {
    "manor": ["../../Neon Chess/models/table.glb", "oga-spider/spider.glb"]
    + _ntm(KDG, ("candle_triple", "candle_lit", "candle_melted", "candle_thin_lit", "bottle_A_green", "bottle_B_brown", "bottle_A_labeled_brown",
                 "coin_stack_small", "coin_stack_medium", "keyring", "plate_small", "chest", "chest_gold", "shelf_small_candles", "torch_lit",
                 "torch_mounted", "floor_tile_large", "floor_tile_large_rocks", "wall", "wall_arched", "wall_window_closed", "wall_cracked",
                 "pillar", "pillar_decorated", "column", "barrel_large", "barrel_small_stack", "keg_decorated", "crates_stacked", "shelves",
                 "banner_patternA_red", "banner_thin_white", "rubble_large", "trunk_large_A", "table_long_decorated_A", "sword_shield",
                 "keyring_hanging", "box_stacked", "stool"), ".gltf"),
}

NFC_BUNDLES = {
    "voyage": ["polypizza-parrots/" + n + ".glb" for n in ("scarlet", "macaw", "blue", "green")]
    + _ntm(KPIR, ("barrel", "boat-row-large", "boat-row-small", "bottle", "bottle-large", "cannon", "cannon-ball", "cannon-mobile", "chest",
                  "crate", "crate-bottles", "flag-pirate", "flag-pirate-high", "flag-high-pennant", "mast", "mast-ropes", "palm-bend",
                  "palm-detailed-bend", "palm-detailed-straight", "palm-straight", "patch-grass", "patch-sand", "patch-sand-foliage",
                  "rocks-a", "rocks-b", "rocks-c", "rocks-sand-a", "rocks-sand-b", "rocks-sand-c", "ship-ghost", "ship-large", "ship-medium",
                  "ship-pirate-large", "ship-pirate-medium", "ship-pirate-small", "ship-small", "ship-wreck", "structure-platform-dock",
                  "structure-platform-dock-small", "structure", "structure-roof", "tower-complete-large", "tower-complete-small", "tower-watch",
                  "castle-wall", "castle-gate", "tool-paddle", "tool-shovel", "hole")),
}

NBW_BUNDLES = {
    # made by scripts/nbw_models_blender.py (pin, ball) and scripts/nbw_club_blender.py (the hall)
    "hall": ["nbw-models/pin.glb", "nbw-models/ball.glb", "nbw-models/club.glb"],
}


NAH_BUNDLES = {
    # made by scripts/nah_models_blender.py
    "kit": ["nah-models/items.glb", "nah-models/table_lady.glb", "nah-models/table_diwad.glb", "nah-models/table_cosimo.glb"],
    "hall": ["nah-models/club.glb", "nah-models/claw.glb", "nah-models/arcade.glb"],
}

GAMES = {
    "njg": {"out": os.path.join(ROOT, "games", "Neon Jigsaw", "models"), "var": "NJG_KIT", "bundles": NJG_BUNDLES, "max_tex": 512, "cc_by": [],
            "cc0": "- Nature Kit, Pirate Kit, Space Kit, Furniture Kit by Kenney (www.kenney.nl)\n"
                   "- Stylized Nature MegaKit, Ultimate Animated Animals and Ultimate Spaceships by Quaternius (quaternius.com), the animals posed by scripts/ntm_animals_blender.py\n"
                   "- Medieval Hexagon Pack and Dungeon Pack (Remastered) by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nng": {"out": os.path.join(ROOT, "games", "Neon Nonogram", "models"), "var": "NNG_KIT", "bundles": NNG_BUNDLES, "cc_version": "4.0",
            "cc_by": [("Generic civil service vehicles pack by Comrade1280 [CC-BY 4.0] via Sketchfab, converted by scripts/ndt_cars_blender.py",
                       "https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465")],
            "cc0": "- Food Kit, Car Kit, Pirate Kit, Holiday Kit, Space Kit, Survival Kit, Furniture Kit, City Kit Roads by Kenney (www.kenney.nl)\n"
                   "- Ultimate Animated Animals and Ultimate Spaceships by Quaternius (quaternius.com), the animals posed by scripts/ntm_animals_blender.py\n"
                   "- Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nce": {"out": os.path.join(ROOT, "games", "Neon Car Escape", "models"), "var": "NCE_KIT", "bundles": NCE_BUNDLES, "cc_version": "4.0",
            "cc_by": [("Traffic Car Pack by MaG80 [CC-BY 4.0] via Sketchfab, converted by scripts/ndt_cars_blender.py",
                       "https://sketchfab.com/3d-models/traffic-car-pack-5e795b0adcda455d9f64cb02b83f8f90"),
                      ("Generic civil service vehicles pack by Comrade1280 [CC-BY 4.0] via Sketchfab, converted by scripts/ndt_cars_blender.py",
                       "https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465")],
            "cc0": "- City Kit Roads, City Kit Commercial, City Kit Suburban, Factory Kit, Pirate Kit by Kenney (www.kenney.nl)\n"
                   "- Ultimate Textured Building Pack by Quaternius (quaternius.com), recoloured by scripts/ndt_cities_blender.py\n"
                   "- Retro Urban Kit by Kenney (www.kenney.nl), put together by scripts/ndt_cities_blender.py\n"
                   "- City Builder Bits and Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nbn": {"out": os.path.join(ROOT, "games", "Neon Bolts and Nuts", "models"), "var": "NBN_KIT", "bundles": NBN_BUNDLES, "cc_version": "4.0",
            "cc_by": [("Nuts And Bolts by Ryan King Art [CC-BY 4.0] via Sketchfab (the nut and the bolt)",
                       "https://sketchfab.com/3d-models/nuts-and-bolts-12be63d7149444a69ccc6ab81f52439d")],
            "cc0": "- Survival Kit, Car Kit, Factory Kit, Pirate Kit, Space Kit, Toy Car Kit, Holiday Kit, Furniture Kit, Platformer Kit\n"
                   "  by Kenney (www.kenney.nl)\n"
                   "- Board Game Bits and Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "ndt": {"out": os.path.join(ROOT, "games", "Neon Downtown", "models"), "var": "NDT_KIT", "bundles": NDT_BUNDLES,
            "cc_by": [("Traffic Car Pack by MaG80 [CC-BY 4.0] via Sketchfab, converted by scripts/ndt_cars_blender.py",
                       "https://sketchfab.com/3d-models/traffic-car-pack-5e795b0adcda455d9f64cb02b83f8f90"),
                      ("Generic civil service vehicles pack by Comrade1280 [CC-BY 4.0] via Sketchfab, converted by scripts/ndt_cars_blender.py",
                       "https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465"),
                      ("Cyber City by papptimus [CC-BY 4.0] via itch.io, sections stacked into towers by scripts/ndt_cities_blender.py",
                       "https://papptimus.itch.io/cyber-city")],
            "extra_credits": ROCKETBOX_MIT,
            "split": "bld-", "post": ndt_city_fp,
            "cc0": "- City Kit Commercial, City Kit Suburban, City Kit Roads, Retro Urban Kit, Holiday Kit by Kenney (www.kenney.nl)\n"
                   "- Downtown City MegaKit, Medieval Village MegaKit, Ultimate Textured Building Pack by Quaternius (quaternius.com),\n"
                   "  the modular pieces put together into buildings by scripts/ndt_cities_blender.py\n"
                   "- City Builder Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- LowPoly Apocalyptic Buildings by Majadroid (majadroid.itch.io)\n"
                   "- Low Poly Wild West by lowpolyassets (lowpolyassets.itch.io)\n"
                   "- Horse: Ultimate Animated Animals by Quaternius (quaternius.com), clips renamed by scripts/ndt_horse_glb.py\n"
                   "- Animations: Universal Animation Library by Quaternius (quaternius.com), retargeted by scripts/ndt_people_blender.py\n"
                   "- Guns: Ultimate Gun Pack by Quaternius (quaternius.com), converted from OBJ by this script\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nmd": {"out": os.path.join(ROOT, "games", "Neon Merge Drop", "models"), "var": "NMD_KIT", "bundles": NMD_BUNDLES, "cc_by": [],
            "cc0": "- Factory Kit by Kenney (www.kenney.nl)\n"
                   "- Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nmj": {"out": os.path.join(ROOT, "games", "Neon Mahjong", "models"), "var": "NMJ_KIT", "bundles": NMJ_BUNDLES, "cc_version": "3.0",
            "cc_by": [("Pagoda by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/1zS7ucaAd4J"),
                      ("Bamboo by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/auVD_m-ugF0"),
                      ("Japanese Torii by Jacques Fourie [CC-BY] via Poly Pizza", "https://poly.pizza/m/cXyQGUwmlA5"),
                      ("red lantern by Sophie Kim [CC-BY] via Poly Pizza", "https://poly.pizza/m/7PZhxLFiGc2")],
            "images": {"faces.png": nmj_faces},
            "cc0": "- Lantern and Hanging Lantern by Kay Lousberg (poly.pizza/m/CtHBJ1ufeW, poly.pizza/m/3jzk3YShv1), Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- Furniture Kit, Platformer Kit, Survival Kit, Holiday Kit by Kenney (www.kenney.nl)\n"
                   "- faces.png: riichi-mahjong-tiles by FluffyStuff (github.com/FluffyStuff/riichi-mahjong-tiles, public domain / CC0)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "ncs": {"out": os.path.join(ROOT, "games", "Neon Color Sort", "models"), "var": "NCS_KIT", "bundles": NCS_BUNDLES, "cc_version": "3.0",
            "cc_by": [("Test tube by Jakob Hippe [CC-BY] via Poly Pizza", "https://poly.pizza/m/1F33UFXOEau"),
                      ("Potion Holder by CreativeTechLab [CC-BY] via Poly Pizza", "https://poly.pizza/m/ofsMZsx7Lj"),
                      ("Lab Table by Ali12 [CC-BY] via Poly Pizza", "https://poly.pizza/m/NyeiCAto3N"),
                      ("Lab Desk by Colonel Cthulu [CC-BY] via Poly Pizza", "https://poly.pizza/m/6KxaD6I6I48"),
                      ("Microscope by Username12 [CC-BY] via Poly Pizza", "https://poly.pizza/m/q9zNs4U5NG"),
                      ("Blocks Lab Equipment by Don Carson [CC-BY] via Poly Pizza", "https://poly.pizza/m/atB26Z6BPd0"),
                      ("Lab Equipment by matt bower [CC-BY] via Poly Pizza", "https://poly.pizza/m/fSWYfMERNak"),
                      ("Erlenmeyer flask by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/eqIGxcsBe1V"),
                      ("Erlenmeyer flask by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/advGpqPqy0P"),
                      ("Beaker by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/a6fAmpBmWHM"),
                      ("Science Tubes by Ryan Donaldson [CC-BY] via Poly Pizza", "https://poly.pizza/m/6TUXVb_x88c"),
                      ("Vial by Zsky [CC-BY] via Poly Pizza", "https://poly.pizza/m/k30J7p2H1i"),
                      ("Potion Green by CreativeTechLab [CC-BY] via Poly Pizza", "https://poly.pizza/m/Rf3yt7NqwC"),
                      ("Jar Shelf by Don Carson [CC-BY] via Poly Pizza", "https://poly.pizza/m/1-U0qgqSDp_"),
                      ("wizard table by mario tofani [CC-BY] via Poly Pizza", "https://poly.pizza/m/fpd7imG8Vxa"),
                      ("Magic Potions by MiniPoly [CC-BY] via Poly Pizza", "https://poly.pizza/m/hTi0qwDwEF")],
            "cc0": "- Potion Bottles and Cauldron by Quaternius (poly.pizza/m/WJxYta4Z96, poly.pizza/m/7qbuf1TS8C, poly.pizza/m/QaWJOPa6Gt)\n"
                   "- Jars by Kay Lousberg (poly.pizza/m/ubNPKDn2yH), Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- Food Kit, Furniture Kit, Space Kit, Pirate Kit, Holiday Kit, Platformer Kit by Kenney (www.kenney.nl)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "ntm": {"out": os.path.join(ROOT, "games", "Neon Trio Match", "models"), "var": "NTM_KIT", "bundles": NTM_BUNDLES, "cc_by": [],
            "cc0": "- Food Kit, Survival Kit, Furniture Kit, Toy Car Kit, Mini Arcade, Space Kit, Holiday Kit, Platformer Kit by Kenney (www.kenney.nl)\n"
                   "- Ultimate Animated Animals and Ultimate Spaceships by Quaternius (quaternius.com), animals posed and made static by scripts/ntm_animals_blender.py\n"
                   "- Board Game Bits and Block Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "n2k": {"out": os.path.join(ROOT, "games", "Neon 2048", "models"), "var": "N2K_KIT", "bundles": N2K_BUNDLES, "cc_by": [],
            "cc0": "- Block Bits and Prototype Bits by Kay Lousberg (www.kaylousberg.com)\n"
                   "- Mini Arcade and Toy Car Kit by Kenney (www.kenney.nl)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nhex": {"out": os.path.join(ROOT, "games", "Neon Hex Block Fit", "models"), "var": "NHEX_KIT", "bundles": NHEX_BUNDLES, "cc_by": [],
             "cc0": "- Hexagon Kit, Platformer Kit, Space Kit by Kenney (www.kenney.nl)\n"
                    "- LowPoly Crystals Pack by iPoly3D (ipoly3d.com, opengameart.org/content/lowpoly-crystals-pack)\n"
                    "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nbub": {"out": os.path.join(ROOT, "games", "Neon Bubble Pop", "models"), "var": "NBUB_KIT", "bundles": NBUB_BUNDLES, "cc_by": [],
             "cc0": "- Pirate Kit, Tower Defense Kit, Platformer Kit, Space Kit, City Kit Commercial, City Kit Suburban, Car Kit by Kenney (www.kenney.nl)\n"
                    "- LowPoly Crystals Pack by iPoly3D (ipoly3d.com, opengameart.org/content/lowpoly-crystals-pack)\n"
                    "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "npen": {"out": os.path.join(ROOT, "games", "Neon Penalty", "models"), "var": "NPEN_KIT", "bundles": NPEN_BUNDLES, "cc_version": "3.0",
             "cc_by": [("Football stadium by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/6TZCkGh76m5"),
                       ("Soccer goal by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/7t4hmicGHV4"),
                       ("Soccer ball by Poly by Google [CC-BY] via Poly Pizza", "https://poly.pizza/m/fnDmeCySRhV")],
             "images": {**{n: built(n) for n in ("players", "fan", "goal", "pitch", "stadium", "ball")}, **{"clips-" + p: npen_clips(p) for p in NPEN_CLIPS}},
             "cc0": "- Players, heads and animations: Adventurers by Kay Lousberg (www.kaylousberg.com)\n"
                    "- Pitch and bleachers: Soccer Field by tiko479 (opengameart.org/content/soccer-field)\n"
                    "- Platformer Kit, City Kit Commercial, City Kit Suburban by Kenney (www.kenney.nl)\n"
                    "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nhd": {"out": os.path.join(ROOT, "games", "Neon Hover Drift", "models", "kit"), "var": "NHD_KIT", "bundles": NHD_BUNDLES, "cc_by": CC_BY,
            "cc0": "- City Kit Commercial, City Kit Roads, City Kit Suburban, Car Kit, Platformer Kit, Space Kit by Kenney (www.kenney.nl)\n"
                   "- Sci-Fi Essentials Kit and Ultimate Spaceships by Quaternius (quaternius.com)\n"},
    "nbf": {"out": os.path.join(ROOT, "games", "Neon Block Fit", "models"), "var": "NBF_KIT", "bundles": NBF_BUNDLES, "cc_by": [],
            "cc0": "- Brick Kit, Furniture Kit, Platformer Kit by Kenney (www.kenney.nl)\n"
                   "- LowPoly Crystals Pack by iPoly3D (ipoly3d.com, opengameart.org/content/lowpoly-crystals-pack)\n"
                   "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nfc": {"out": os.path.join(ROOT, "games", "Neon FreeCell", "models"), "var": "NFC_KIT", "bundles": NFC_BUNDLES, "max_tex": 1024,
            "cc_by": [('"Parrot" by Poly by Google (Poly Pizza)', "https://poly.pizza/m/dfNjMLtO0pd"),
                      ('"Parrot" by Poly by Google (Poly Pizza)', "https://poly.pizza/m/35EeLqGHH1y"),
                      ('"Macaw" by Poly by Google (Poly Pizza)', "https://poly.pizza/m/frVFwZAW6z3"),
                      ('"Parrot" by jeremy (Poly Pizza)', "https://poly.pizza/m/3zS1cxISN0E")], "cc_version": "3.0",
            "images": {"cards.png": nsol_cards},
            "cc0": "- Pirate Kit by Kenney (www.kenney.nl)\n"
                   "- cards.png: Playing Cards Pack by Kenney (www.kenney.nl), arranged into one texture\n"
                   "- deck/*.jpg: wood_floor_deck texture by Poly Haven (polyhaven.com, CC0), 1k version\n"
                   "- skies/*.hdr: qwantani_sunrise, qwantani_mid_morning, kloofendal_48d_partly_cloudy, kloofendal_overcast, qwantani_sunset and\n"
                   "  qwantani_moonrise pure-sky HDRIs by Poly Haven (polyhaven.com, CC0), 1k versions\n"},
    "nah": {"out": os.path.join(ROOT, "games", "Neon Air Hockey", "models"), "var": "NAH_KIT", "bundles": NAH_BUNDLES, "max_tex": 1024, "recompress": True,
            "cc_by": [('"Air Hockey Arcade .glb (v0.9) FREE Low Poly" by LordSamueliSolo / Lady Lion Studios (Sketchfab): the Arena table',
                       "https://sketchfab.com/3d-models/air-hockey-arcade-glb-v09-free-low-poly-1034b318b6724a34b92bdb88acf41cb7"),
                      ('"Air Hockey" by DIWAD (Sketchfab): the Neon Night table', "https://sketchfab.com/3d-models/air-hockey-d5d89d567fc540349671cc2a82ef4921"),
                      ('"Air Hockey Table" by Cosimo (Sketchfab): the Pro Glow table', "https://sketchfab.com/3d-models/air-hockey-table-307d78ccabd5498bbf19a15ca08ac479"),
                      ('"Air Hockey Items" by drlecter (Sketchfab): the mallets and the puck', "https://sketchfab.com/3d-models/air-hockey-items-eea0faf40cf04be6b41f42fbe6448a9f"),
                      ('"Chopper\'s Night - Cyberpunk Nightclub" by LeandroRiquelme (Sketchfab): the hall, made lighter',
                       "https://sketchfab.com/3d-models/choppers-night-cyberpunk-nightclub-c9f96afb6e53454f8296d2126a22793d"),
                      ('"Claw Machine" by Victoria Reinhold (Sketchfab)', "https://sketchfab.com/3d-models/claw-machine-1bb221027d914639907eb6ea7f1551af"),
                      ('"Rusty Japanese Arcade" by Toni Garcia Vilche (Sketchfab)', "https://sketchfab.com/3d-models/rusty-japanese-arcade-2938ae13a77c46e8afabb41eba18e699")],
            "cc_version": "4.0",
            "cc0": "- (none: every model here is CC BY, listed below; fitted by scripts/nah_models_blender.py)\n"},
    "nbw": {"out": os.path.join(ROOT, "games", "Neon Bowling", "models"), "var": "NBW_KIT", "bundles": NBW_BUNDLES, "max_tex": 1024,
            "cc_by": [('"Bowling Pin" by Piterus13 (Sketchfab), made lighter and resized by scripts/nbw_models_blender.py',
                       "https://sketchfab.com/3d-models/bowling-pin-cfbd4e4318914726a43db552ae1258f2"),
                      ('"Bowling Ball" by MSerdar Tekin (Sketchfab), resized and recoloured by scripts/nbw_models_blender.py',
                       "https://sketchfab.com/3d-models/bowling-ball-fc8f1162901a4e38b506fe1ab229f296"),
                      ('"Bowling Club" by tiunov.se (Sketchfab): the hall, fitted to the lane and made lighter by scripts/nbw_club_blender.py',
                       "https://sketchfab.com/3d-models/bowling-club-0b8fae45fcda4fe78f93bb2a899401a6")],
            "cc_version": "4.0",
            "cc0": "- hall/neon_photostudio_1k.hdr: Neon Photostudio HDRI by Poly Haven (polyhaven.com, CC0), 1k version\n"},
    "nsp": {"out": os.path.join(ROOT, "games", "Neon Spider Solitaire", "models"), "var": "NSP_KIT", "bundles": NSP_BUNDLES, "max_tex": 1024,
            "cc_by": [('"Low Poly Spider" by cptx032 (OpenGameArt)', "https://opengameart.org/content/low-poly-spider")], "cc_version": "3.0",
            "images": {"cards.png": nsol_cards},
            "cc0": "- Dungeon Pack by Kay Lousberg (www.kaylousberg.com)\n"
                   "- Round Wooden Table 01 by Poly Haven (polyhaven.com)\n"
                   "- cards.png: Playing Cards Pack by Kenney (www.kenney.nl), arranged into one texture\n"
                   "- rooms/*.hdr: reading_room, ballroom, fireplace and wooden_lounge HDRIs by Poly Haven (polyhaven.com, CC0), 1k versions\n"},
    "nsol": {"out": os.path.join(ROOT, "games", "Neon Solitaire", "models"), "var": "NSOL_KIT", "bundles": NSOL_BUNDLES, "cc_by": [],
             "images": {"cards.png": nsol_cards},
             "cc0": "- Furniture Kit, Platformer Kit, City Kit Commercial, City Kit Suburban, Car Kit by Kenney (www.kenney.nl)\n"
                    "- cards.png: Playing Cards Pack by Kenney (www.kenney.nl), arranged into one texture\n"
                    "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
    "nludo": {"out": os.path.join(ROOT, "games", "Neon Ludo", "models"), "var": "NLUDO_KIT", "bundles": NLUDO_BUNDLES, "cc_by": [],
              "images": {"badges.webp": nludo_badges},
              "cc0": "- ludo_board: Ludo model from opengameart.org/content/ludo-0\n"
                     "- Pawns, dice, tokens, dominoes and character portraits: Board Game Bits by Kay Lousberg (www.kaylousberg.com)\n"
                     "- Furniture Kit, Platformer Kit, City Kit Commercial, City Kit Suburban, Car Kit, Space Kit by Kenney (www.kenney.nl)\n"
                     "- room.hdr: Metro Noord HDRI by Poly Haven (polyhaven.com, CC0), resized by scripts/shrink_hdr.py\n"},
}


def load(path):
    base = os.path.dirname(path)
    if path.lower().endswith(".glb"):
        d = open(path, "rb").read()
        jl = struct.unpack("<I", d[12:16])[0]
        g = json.loads(d[20:20 + jl])
        off = 20 + jl
        bins = [d[off + 8: off + 8 + struct.unpack("<I", d[off:off + 4])[0]]] if off < len(d) else []
    else:
        g = json.load(open(path, encoding="utf-8"))
        bins = []
        for b in g.get("buffers", []):
            u = b["uri"]
            bins.append(base64.b64decode(u.split(",", 1)[1]) if u.startswith("data:") else open(os.path.join(base, u.replace("%20", " ")), "rb").read())
    return g, bins, base


# ---------- realistic cars: flatten the node tree into a body plus four spinning wheels ----------

def mat_mul(a, b):
    return [sum(a[r + 4 * k] * b[k + 4 * c] for k in range(4)) for c in range(4) for r in range(4)]


def node_matrix(n):
    if "matrix" in n:
        return list(n["matrix"])
    tx, ty, tz = n.get("translation", (0, 0, 0))
    x, y, z, w = n.get("rotation", (0, 0, 0, 1))
    sx, sy, sz = n.get("scale", (1, 1, 1))
    r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
         2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
         2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]
    return [r[0] * sx, r[1] * sx, r[2] * sx, 0, r[3] * sy, r[4] * sy, r[5] * sy, 0, r[6] * sz, r[7] * sz, r[8] * sz, 0, tx, ty, tz, 1]


def read_accessor(g, bins, i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    fmt, size = {5126: ("f", 4), 5125: ("I", 4), 5123: ("H", 2), 5121: ("B", 1)}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    stride = v.get("byteStride") or size * n
    data = bins[v["buffer"]]
    start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return [struct.unpack_from("<" + fmt * n, data, start + j * stride) for j in range(a["count"])]


def channel(im, k):
    return im.getchannel(k) if im.mode in ("RGB", "RGBA") else im.convert("LA").getchannel(min(k, 1) if k == 3 else 0)


def convert_material(m, pil, new_images):
    """A specular/glossiness material (old Sketchfab exports) as a metal/roughness one, with its maps re-baked.
    pil(i) gives texture i as a PIL image; new_images collects (PIL image, prefer_jpeg) and returns the new texture index."""
    sg = m.get("extensions", {}).get("KHR_materials_pbrSpecularGlossiness")
    if not sg:
        return m
    out = {"name": m.get("name", "")}
    for k in ("alphaMode", "alphaCutoff", "doubleSided", "emissiveFactor"):
        if k in m:
            out[k] = m[k]
    df = sg.get("diffuseFactor", [1, 1, 1, 1])
    sf = sg.get("specularFactor", [1, 1, 1])
    gf = sg.get("glossinessFactor", 1)
    pbr = {"baseColorFactor": list(df)}
    sgt = pil(sg["specularGlossinessTexture"]["index"]).convert("RGBA") if "specularGlossinessTexture" in sg else None
    ao = pil(m["occlusionTexture"]["index"]).convert("L") if "occlusionTexture" in m else None
    if sgt is not None:
        spec = sgt.convert("RGB")
        if sum(sf) / 3 < 0.999:
            spec = spec.point(lambda v, f=sum(sf) / 3: round(v * f))
        lum = spec.convert("L")
        metal = lum.point(lambda v: max(0, min(255, round((v - 10) * 255 / 245))))
        rough = sgt.getchannel("A").point(lambda v: 255 - round(v * gf))
    else:
        s = sum(sf) / 3
        pbr["metallicFactor"] = max(0, min(1, (s - 0.04) / 0.96))
        pbr["roughnessFactor"] = 1 - gf
        metal = rough = spec = None
    if "diffuseTexture" in sg:
        d = pil(sg["diffuseTexture"]["index"]).convert("RGBA")
        lo, hi = zip(*d.getextrema())
        if lo == hi:  # a flat texture: fold it into the factor
            pbr["baseColorFactor"] = [df[k] * lo[k] / 255 for k in range(4)]
        else:
            if metal is not None:  # metals keep their colour in the specular map
                rgb = Image.composite(spec.resize(d.size), d.convert("RGB"), metal.resize(d.size))
                d = Image.merge("RGBA", (*rgb.split(), d.getchannel("A")))
            opaque = d.getchannel("A").getextrema()[0] == 255
            pbr["baseColorTexture"] = {"index": new_images(d.convert("RGB") if opaque else d, opaque)}
    if metal is not None:
        size = metal.size
        orm = Image.merge("RGB", (ao.resize(size) if ao else Image.new("L", size, 255), rough, metal))
        pbr["metallicRoughnessTexture"] = {"index": new_images(orm, True)}
        if ao:
            out["occlusionTexture"] = {"index": pbr["metallicRoughnessTexture"]["index"]}
    elif ao:
        out["occlusionTexture"] = {"index": new_images(ao.convert("RGB"), True)}
    if "normalTexture" in m:
        out["normalTexture"] = {"index": new_images(pil(m["normalTexture"]["index"]).convert("RGB"), True)}
    out["pbrMetallicRoughness"] = pbr
    return out


WHEEL_NAMES = {"FL": "wheel-front-left", "FR": "wheel-front-right", "BL": "wheel-back-left", "BR": "wheel-back-right"}


def clean_car(src):
    """Rebuild a downloaded car as: body mesh + wheel-front-left/... nodes (centred on their axles, axle along X),
    front towards +Z, wheels on y = 0, scaled to src.length. Returns (gltf, bins, base) like load()."""
    import math
    import re
    g, bins, base = load(os.path.join(SRC, src.path))
    nodes = g["nodes"]

    def pil(tex_index):
        im = g["images"][g["textures"][tex_index]["source"]]
        return Image.open(io.BytesIO(image_bytes(g, bins, base, im)))

    # world matrices, and which wheel (if any) each node belongs to
    world, wheel_of = {}, {}

    def walk(i, parent, wheel):
        n = nodes[i]
        world[i] = mat_mul(parent, node_matrix(n))
        mt = re.search(r"wheel[_-]?([FB][LR])\b", n.get("name", ""), re.I) or re.search(r"wheel[_-]?([FB][LR])_", n.get("name", ""), re.I)
        if mt and wheel is None:
            wheel = mt.group(1).upper()
            wheel_of.setdefault(wheel, i)
        n["_wheel"] = wheel
        for c in n.get("children", []):
            walk(c, world[i], wheel)

    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], None)
    assert set(wheel_of) == set(WHEEL_NAMES), f"wheels found: {sorted(wheel_of)}"

    def apply(m, p, w=1):
        return [m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * w for r in range(3)]

    # geometry per group ('body' or a wheel) and material, in world space
    groups = {}
    for i, n in enumerate(nodes):
        if "mesh" not in n or any(s in n.get("name", "").lower() for s in src.skip):
            continue
        m = world[i]
        det = (m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]))
        for p in g["meshes"][n["mesh"]]["primitives"]:
            pos = [apply(m, v) for v in read_accessor(g, bins, p["attributes"]["POSITION"])]
            nor = [apply(m, v, 0) for v in read_accessor(g, bins, p["attributes"]["NORMAL"])]
            uv = read_accessor(g, bins, p["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in p["attributes"] else [(0, 0)] * len(pos)
            idx = [t[0] for t in read_accessor(g, bins, p["indices"])] if "indices" in p else list(range(len(pos)))
            if det < 0:
                for t in range(0, len(idx), 3):
                    idx[t + 1], idx[t + 2] = idx[t + 2], idx[t + 1]
            grp = groups.setdefault(n["_wheel"] or "body", {}).setdefault(p.get("material", -1), [[], [], [], []])
            o = len(grp[0])
            grp[0].extend(pos), grp[1].extend(nor), grp[2].extend(uv), grp[3].extend(o + t for t in idx)

    # turn the front to +Z, scale to the wanted length, wheels on the ground, centred
    centre = {k: apply(world[i], (0, 0, 0)) for k, i in wheel_of.items()}
    fx = (centre["FL"][0] + centre["FR"][0] - centre["BL"][0] - centre["BR"][0]) / 2
    fz = (centre["FL"][2] + centre["FR"][2] - centre["BL"][2] - centre["BR"][2]) / 2
    a = -math.atan2(fx, fz)
    ca, sa = math.cos(a), math.sin(a)

    def rot(p):
        return [p[0] * ca + p[2] * sa, p[1], -p[0] * sa + p[2] * ca]

    for gm in groups.values():
        for prim in gm.values():
            prim[0] = [rot(p) for p in prim[0]]
            prim[1] = [rot(p) for p in prim[1]]
    centre = {k: rot(c) for k, c in centre.items()}
    allp = [p for gm in groups.values() for prim in gm.values() for p in prim[0]]
    lo = [min(p[k] for p in allp) for k in range(3)]
    hi = [max(p[k] for p in allp) for k in range(3)]
    k = src.length / (hi[2] - lo[2])
    floor = min(p[1] for key in WHEEL_NAMES for prim in groups[key].values() for p in prim[0])
    shift = [-(lo[0] + hi[0]) / 2, -floor, -(lo[2] + hi[2]) / 2]

    def place(p):
        return [(p[j] + shift[j]) * k for j in range(3)]

    centre = {key: place(c) for key, c in centre.items()}
    for key, gm in groups.items():
        c = centre.get(key, (0, 0, 0))
        for prim in gm.values():
            prim[0] = [[q[j] - c[j] for j in range(3)] for q in map(place, prim[0])]
            prim[1] = [[v / (math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) or 1) for v in n] for n in prim[1]]
    radius = max(max(abs(p[1]) for prim in groups["FL"].values() for p in prim[0]), 0.01)

    # materials and their re-baked textures
    out_images, out_textures = [], []

    def new_image(im, prefer_jpeg):
        buf = io.BytesIO()
        if prefer_jpeg and im.mode == "RGB":
            im.save(buf, "JPEG", quality=88)
            mime = "image/jpeg"
        else:
            im.save(buf, "PNG", optimize=True)
            mime = "image/png"
        out_images.append({"uri": f"data:{mime};base64," + base64.b64encode(buf.getvalue()).decode("ascii")})
        out_textures.append({"source": len(out_images) - 1, "sampler": 0})
        return len(out_textures) - 1

    used_mats = sorted({mi for gm in groups.values() for mi in gm if mi >= 0})
    mat_index = {}
    materials = []
    for mi in used_mats:
        materials.append(convert_material(g["materials"][mi], pil, new_image))
        mat_index[mi] = len(materials) - 1
    # car paint: a clear coat on the body material (stands in for the dropped clearcoat shell)
    for m in materials:
        if "body" in m["name"].lower() or "paint" in m["name"].lower():
            m.setdefault("extensions", {})["KHR_materials_clearcoat"] = {"clearcoatFactor": 0.8, "clearcoatRoughnessFactor": 0.08}

    # write it all as one buffer
    blob = bytearray()
    out = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [],
           "bufferViews": [], "buffers": [], "materials": materials, "textures": out_textures, "images": out_images,
           "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
           "extensionsUsed": ["KHR_materials_clearcoat"]}

    def acc(values, fmt, comp, typ, target, minmax=False):
        while len(blob) % 4:
            blob.append(0)
        off = len(blob)
        for v in values:
            blob.extend(struct.pack("<" + fmt, *v) if isinstance(v, (list, tuple)) else struct.pack("<" + fmt, v))
        out["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(blob) - off, "target": target})
        a = {"bufferView": len(out["bufferViews"]) - 1, "componentType": comp, "count": len(values), "type": typ}
        if minmax:
            a["min"] = [min(v[j] for v in values) for j in range(3)]
            a["max"] = [max(v[j] for v in values) for j in range(3)]
        out["accessors"].append(a)
        return len(out["accessors"]) - 1

    tris = 0
    for key in ["body"] + list(WHEEL_NAMES):
        prims = []
        for mi, (pos, nor, uv, idx) in groups[key].items():
            big = len(pos) > 65535
            prims.append({"attributes": {"POSITION": acc(pos, "3f", 5126, "VEC3", 34962, True),
                                         "NORMAL": acc(nor, "3f", 5126, "VEC3", 34962),
                                         "TEXCOORD_0": acc(uv, "2f", 5126, "VEC2", 34962)},
                          "indices": acc(idx, "I" if big else "H", 5125 if big else 5123, "SCALAR", 34963),
                          "material": mat_index[mi]})
            tris += len(idx) // 3
        out["meshes"].append({"name": key, "primitives": prims})
        node = {"name": WHEEL_NAMES.get(key, "body"), "mesh": len(out["meshes"]) - 1}
        if key in centre:
            node["translation"] = centre[key]
        out["nodes"].append(node)
        out["scenes"][0]["nodes"].append(len(out["nodes"]) - 1)
    out["buffers"].append({"byteLength": len(blob)})
    print(f"  {src.name}: {tris} triangles, wheel radius {radius:.3f}, size {[round((h - l) * k, 2) for l, h in zip(lo, hi)]}")
    return out, [bytes(blob)], base


def image_bytes(g, bins, base, im):
    if "uri" in im:
        u = im["uri"]
        if u.startswith("data:"):
            return base64.b64decode(u.split(",", 1)[1])
        return open(os.path.join(base, u.replace("%20", " ")), "rb").read()
    v = g["bufferViews"][im["bufferView"]]
    o = v.get("byteOffset", 0)
    return bins[v["buffer"]][o:o + v["byteLength"]]


def shrink(data):
    """Return (bytes, mime). Small images are kept as they are; big ones are resized (and JPEG'd if opaque)."""
    im = Image.open(io.BytesIO(data))
    if max(im.size) <= MAX_TEX:
        if not RECOMPRESS or data[:4] != b"\x89PNG" or len(data) < 60000:
            return data, "image/png" if data[:4] == b"\x89PNG" else "image/jpeg"
    else:
        k = MAX_TEX / max(im.size)
        im = im.resize((max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k))), Image.LANCZOS)
    out = io.BytesIO()
    if im.mode in ("RGBA", "LA", "P") and im.convert("RGBA").getextrema()[3][0] < 255:
        im.convert("RGBA").save(out, "PNG", optimize=True)
        return out.getvalue(), "image/png"
    im.convert("RGB").save(out, "JPEG", quality=88)
    return out.getvalue(), "image/jpeg"


def remap_textures(obj, tex_map):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.endswith("Texture") and isinstance(v, dict) and "index" in v:
                v["index"] = tex_map[v["index"]]
            remap_textures(v, tex_map)
    elif isinstance(obj, list):
        for v in obj:
            remap_textures(v, tex_map)


def bundle(name, sources, out_dir):
    out = {"asset": {"version": "2.0", "generator": "MiniGameHub pack_models.py"}, "scene": 0, "scenes": [{"nodes": []}],
           "nodes": [], "meshes": [], "materials": [], "accessors": [], "bufferViews": [], "textures": [], "images": [],
           "samplers": [], "skins": [], "animations": []}
    blob = bytearray()
    used_ext, req_ext = set(), set()
    seen_images = {}

    def add_view(data, extra=None):
        while len(blob) % 4:
            blob.append(0)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if extra:
            v.update(extra)
        blob.extend(data)
        out["bufferViews"].append(v)
        return len(out["bufferViews"]) - 1

    for src in sources:
        if isinstance(src, Car):
            (g, bins, base), swap, model = clean_car(src), None, src.name
        else:
            path, swap = (src if isinstance(src, tuple) else (src, None))
            g, bins, base = load(os.path.join(SRC, path))
            model = os.path.splitext(os.path.basename(path))[0]
        used_ext.update(g.get("extensionsUsed", []))
        req_ext.update(g.get("extensionsRequired", []))

        bv_map = {}
        image_views = {im["bufferView"] for im in g.get("images", []) if "bufferView" in im}
        for i, v in enumerate(g.get("bufferViews", [])):
            if i in image_views:
                continue
            o = v.get("byteOffset", 0)
            extra = {k: v[k] for k in ("byteStride", "target") if k in v}
            bv_map[i] = add_view(bins[v["buffer"]][o:o + v["byteLength"]], extra)
        acc_map = {}
        for i, a in enumerate(g.get("accessors", [])):
            a = copy.deepcopy(a)
            if "bufferView" in a:
                a["bufferView"] = bv_map[a["bufferView"]]
            out["accessors"].append(a)
            acc_map[i] = len(out["accessors"]) - 1
        img_map = {}
        for i, im in enumerate(g.get("images", [])):
            data = open(os.path.join(SRC, swap), "rb").read() if swap and i == 0 else image_bytes(g, bins, base, im)
            data, mime = shrink(data)
            h = hashlib.sha1(data).hexdigest()
            if h not in seen_images:
                out["images"].append({"bufferView": add_view(data), "mimeType": mime})
                seen_images[h] = len(out["images"]) - 1
            img_map[i] = seen_images[h]
        smp_map = {}
        for i, s in enumerate(g.get("samplers", [])):
            out["samplers"].append(copy.deepcopy(s))
            smp_map[i] = len(out["samplers"]) - 1
        tex_map = {}
        for i, t in enumerate(g.get("textures", [])):
            t = copy.deepcopy(t)
            if "source" in t:
                t["source"] = img_map[t["source"]]
            if "sampler" in t:
                t["sampler"] = smp_map[t["sampler"]]
            out["textures"].append(t)
            tex_map[i] = len(out["textures"]) - 1
        mat_map = {}
        for i, m in enumerate(g.get("materials", [])):
            m = copy.deepcopy(m)
            remap_textures(m, tex_map)
            out["materials"].append(m)
            mat_map[i] = len(out["materials"]) - 1
        mesh_map = {}
        for i, me in enumerate(g.get("meshes", [])):
            me = copy.deepcopy(me)
            for p in me["primitives"]:
                p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
                if "indices" in p:
                    p["indices"] = acc_map[p["indices"]]
                if "material" in p:
                    p["material"] = mat_map[p["material"]]
                draco = p.get("extensions", {}).get("KHR_draco_mesh_compression")
                if draco:  # Draco-compressed mesh: its data sits in one buffer view
                    draco["bufferView"] = bv_map[draco["bufferView"]]
                if "targets" in p:
                    p["targets"] = [{k: acc_map[v] for k, v in t.items()} for t in p["targets"]]
            out["meshes"].append(me)
            mesh_map[i] = len(out["meshes"]) - 1
        node_base = len(out["nodes"])
        skin_base = len(out["skins"])
        for n in g.get("nodes", []):
            n = copy.deepcopy(n)
            if "mesh" in n:
                n["mesh"] = mesh_map[n["mesh"]]
            if "children" in n:
                n["children"] = [c + node_base for c in n["children"]]
            if "skin" in n:
                n["skin"] = n["skin"] + skin_base
            out["nodes"].append(n)
        for s in g.get("skins", []):
            s = copy.deepcopy(s)
            s["joints"] = [j + node_base for j in s["joints"]]
            if "skeleton" in s:
                s["skeleton"] += node_base
            if "inverseBindMatrices" in s:
                s["inverseBindMatrices"] = acc_map[s["inverseBindMatrices"]]
            out["skins"].append(s)
        for an in g.get("animations", []):
            an = copy.deepcopy(an)
            for sm in an["samplers"]:
                sm["input"] = acc_map[sm["input"]]
                sm["output"] = acc_map[sm["output"]]
            for ch in an["channels"]:
                ch["target"]["node"] += node_base
            out["animations"].append(an)
        roots = [r + node_base for r in g["scenes"][g.get("scene", 0)]["nodes"]]
        out["nodes"].append({"name": model, "children": roots})
        out["scenes"][0]["nodes"].append(len(out["nodes"]) - 1)

    for k in ("skins", "animations", "samplers", "textures", "images"):
        if not out[k]:
            del out[k]
    if used_ext:
        out["extensionsUsed"] = sorted(used_ext)
    if req_ext:
        out["extensionsRequired"] = sorted(req_ext)
    out["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(out, separators=(",", ":")).encode("utf-8")
    js += b" " * (-len(js) % 4)
    blob.extend(b"\0" * (-len(blob) % 4))
    glb = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
    glb += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob)
    with open(os.path.join(out_dir, name + ".glb"), "wb") as f:
        f.write(glb)
    return glb


def pack(game):
    global MAX_TEX, RECOMPRESS
    cfg = GAMES[game]
    MAX_TEX = cfg.get("max_tex", 1024)
    RECOMPRESS = cfg.get("recompress", False)  # also turn small opaque PNGs into JPEGs
    out_dir = cfg["out"]
    os.makedirs(out_dir, exist_ok=True)
    embedded = {}
    for name, sources in cfg["bundles"].items():
        if callable(sources):
            sources = sources()
        data = bundle(name, sources, out_dir)
        b64 = base64.b64encode(data).decode("ascii")
        print(f"{game}/{name}.glb  {len(sources)} models  {len(data) / 1024:.0f} KB")
        if cfg.get("split") and name.startswith(cfg["split"]):
            # its own file:// copy, loaded only when needed
            with open(os.path.join(out_dir, "kit-" + name + ".js"), "w", encoding="utf-8", newline="\n") as f:
                f.write("// Generated by scripts/pack_models.py: " + name + ".glb as base64, for pages opened from disk.\n")
                f.write(f"(window.{cfg['var']}_X = window.{cfg['var']}_X || {{}})[" + json.dumps(name) + "] = " + json.dumps(b64) + ";\n")
            continue
        embedded[name] = b64
    for name, build in cfg.get("images", {}).items():
        embedded[name] = base64.b64encode(build(out_dir)).decode("ascii")
    with open(os.path.join(out_dir, "kit-data.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by scripts/pack_models.py: the kit .glb files as base64, for pages opened from disk.\n")
        f.write(f"window.{cfg['var']} = " + json.dumps(embedded) + ";\n")
    if cfg.get("post"):
        cfg["post"](out_dir)
    text = CREDIT_HEAD + cfg["cc0"] + "Bundled and resized by scripts/pack_models.py.\n"
    if cfg["cc_by"]:
        v = cfg.get("cc_version", "4.0")
        text += (f"\nThese models are CC BY {v} (https://creativecommons.org/licenses/by/{v}/), changed for the game "
                 "(rebuilt, resized, materials converted, textures compressed):\n"
                 + "".join(f"- {t}\n  {u}\n" for t, u in cfg["cc_by"]))
    text += cfg.get("extra_credits", "")
    with open(os.path.join(out_dir, "CREDITS.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def main():
    import sys
    for game in (sys.argv[1:] or list(GAMES)):
        pack(game)


if __name__ == "__main__":
    main()
