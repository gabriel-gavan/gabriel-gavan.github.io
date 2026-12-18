"""Neon Voxel Paint: bake the 80 puzzle models (and the room's voxel decor) from MagicaVoxel / Build .vox files.

Sources (downloaded to games/Assets for Games/extracted/, not committed):
  mmmm-src/vox/              Mini Mike's Metro Minis by Mike Judge (CC BY 4.0), github.com/mikelovesrobots/mmmm
  oga-55_voxel_creatures/    55 Voxel Creatures (CC0), opengameart.org/content/55-voxel-creatures
  oga-voxel_creature_pack1/  Voxel Creature Pack 1 (CC0), opengameart.org/content/voxel-creature-pack1
  oga-voxel_buildings/       Voxel Buildings (CC0), opengameart.org/content/voxel-buildings

Each model is merged (scene graph), cleaned (Build-format files carry their palette as loose chips: only the big parts stay),
resampled to its size, reduced to its number of colours (k-means in Lab), and hollowed (only voxels with an open face stay).
Writes games/Neon Voxel Paint/models.js: window.NVP_MODELS = { puzzles: [...], decor: {...} }.
  puzzle: { id, w, h, d, pal: ['#rrggbb', ...] (number 1 first: the most voxels), v: base64 of x,y,z,c bytes (y up), n: voxels }
Run: python scripts/voxel_bake.py [--sheet out.png]
"""
import os, sys, struct, base64, math, json, random
from collections import Counter, deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'games', 'Assets for Games', 'extracted')
OUT = os.path.join(ROOT, 'games', 'Neon Voxel Paint', 'models.js')
M = 'mmmm-src/vox/'
C = 'oga-55_voxel_creatures/vox_files/'
B = 'oga-voxel_buildings/dist/vox/'
P = 'oga-voxel_creature_pack1/qubicle_magicavoxel/'

# (file, size: the longest side in voxels or None to keep, colours: at most this many numbers, yaw: quarter turns so the front faces the camera)
CHAPTERS = [
    # 1 Pet Corner
    [(M + 'mob_penguin', None, 5, 0), (M + 'mob_cat4', None, 4, 1), (M + 'mob_dog1', None, 4, 1), (M + 'mob_cat1', None, 4, 1), (M + 'mob_cat3', None, 4, 1),
     (M + 'mob_dog2', None, 4, 1), (M + 'mob_bear', None, 4, 1), (C + 'rooster', 18, 6, 1), (C + 'beagle', 20, 6, 1), (P + 'bear', 22, 6, 1)],
    # 2 Street Corner
    [(M + 'obj_hydrant', None, 3, 0), (M + 'obj_trlight1', None, 4, 0), (M + 'obj_trashcan3', None, 5, 0), (M + 'obj_newsbox2', None, 6, 0), (M + 'obj_sign8', None, 5, 0),
     (M + 'obj_newsbox4', None, 6, 0), (M + 'obj_cart2b', None, 6, 1), (M + 'obj_planter3b', None, 6, 0), (M + 'obj_bench2', None, 6, 0), (M + 'obj_fountain', None, 5, 0)],
    # 3 Townsfolk
    [(M + 'chr_robot', None, 4, 0), (M + 'chr_chef', None, 5, 0), (M + 'chr_cop1', None, 6, 0), (M + 'chr_nurse', None, 6, 0), (M + 'chr_mailman', None, 6, 0),
     (M + 'chr_scientist', None, 6, 0), (M + 'chr_paramedic1', None, 7, 0), (M + 'chr_super3', None, 7, 0), (M + 'chr_raver1', None, 8, 0), (M + 'chr_hunter1', None, 8, 0)],
    # 4 On the Road
    [(M + 'veh_mini1', 18, 6, 1), (M + 'veh_car1', 20, 6, 1), (M + 'veh_cab1', 20, 6, 1), (M + 'veh_police1', 21, 6, 1), (M + 'veh_suv1', 22, 6, 1),
     (M + 'veh_truck1', 22, 6, 1), (M + 'veh_lunch1', 22, 7, 1), (M + 'veh_ambulance', 24, 7, 1), (M + 'veh_fire', 28, 8, 1), (M + 'veh_bus', 30, 8, 1)],
    # 5 Park and Play
    [(M + 'obj_campfire', None, 5, 0), (M + 'obj_pumpkin', None, 3, 0), (M + 'obj_tree4', None, 3, 0), (M + 'obj_dogstand', None, 7, 0), (M + 'obj_arcade2', None, 7, 0),
     (M + 'obj_planter2', None, 4, 0), (M + 'obj_trellis', None, 4, 0), (M + 'obj_christmas1', 24, 5, 0), (B + '12', None, 6, 0), (B + '13', None, 6, 0)],
    # 6 Alien Visit
    [(M + 'alien_bot1', None, 4, 0), (M + 'alien_eye1a', None, 5, 0), (M + 'alien_engi1a', None, 5, 0), (M + 'alien_bot2', None, 4, 0), (M + 'alien_engi2a', None, 7, 0),
     (M + 'alien_engi1c', None, 6, 0), (M + 'alien_bot3', None, 4, 0), (M + 'alien_engi3', None, 6, 0), (M + 'alien_egg2', None, 4, 0), (M + 'alien_saucer1a', 20, 4, 0)],
    # 7 Wild Animals
    [(C + 'footed_piranha', 18, 6, 1), (C + 'cobra', 24, 6, 1), (C + 'yellow-billed_shrike', 24, 7, 1), (C + 'beisa_oryx', 24, 6, 1), (C + 'auroch', 26, 6, 1),
     (C + 'gorilla', 24, 6, 1), (C + 'green_raptor', 28, 7, 1), (C + 'ribbedhead_dinosaur', 28, 7, 1), (C + 'pentasaurus_child', 28, 7, 1), (C + 'bronto', 30, 6, 1)],
    # 8 Fantasy Friends
    [(C + 'vampire_duck', 22, 7, 1), (C + 'dangerous_banana', 24, 7, 1), (C + 'rabbic_cleric', 26, 8, 0), (C + 'black_cat_magician', 26, 8, 0), (C + 'cat_monk', 28, 8, 0),
     (C + 'goat_shaman', 28, 8, 0), (C + 'nuces_the_healer', 28, 9, 0), (C + 'dragon_hero', 30, 9, 1), (C + 'rabbic_elite', 30, 9, 0), (C + 'green_dragon', 32, 10, 1)],
]
# room decor around the turntable, per chapter (kept as they are, a few colours)
DECOR = {
    'tree1': (M + 'obj_tree1', None, 8), 'tree2': (M + 'obj_tree2', None, 8), 'tree3': (M + 'obj_tree3', None, 8), 'bench': (M + 'obj_bench2', None, 8),
    'stlight': (M + 'obj_stlight2', None, 8), 'planter': (M + 'obj_planter2', None, 8), 'trash': (M + 'obj_trashcan2', None, 8), 'cone': (M + 'obj_cone1', None, 8),
    'hydrant': (M + 'obj_hydrant', None, 8), 'busstop': (M + 'obj_busstop', None, 8), 'mailbox2': (M + 'obj_mailbox2', None, 8), 'newsbox2': (M + 'obj_newsbox2', None, 8),
    'car2': (M + 'veh_car2', None, 12), 'cab': (M + 'veh_cab1', None, 12), 'suv2': (M + 'veh_suv2', None, 12), 'arcade2': (M + 'obj_arcade3', None, 8),
    'playgrnd1': (M + 'obj_playgrnd1', None, 8), 'playgrnd2': (M + 'obj_playgrnd2', None, 8), 'fountain': (M + 'obj_fountain', None, 8), 'table3': (M + 'obj_table3', None, 8),
    'egg1': (M + 'alien_egg1', None, 8), 'egg3': (M + 'alien_egg3', None, 8), 'lift': (M + 'alien_lift', None, 8), 'eye1b': (M + 'alien_eye1b', None, 8),
    'bld3': (B + '3', 24, 8), 'bld5': (B + '5', 24, 8), 'bld1': (B + '1', 24, 8),
    'cat': (M + 'mob_cat3', None, 6), 'dog': (M + 'mob_dog2', None, 6), 'penguin': (M + 'mob_penguin', None, 6), 'chr1': (M + 'chr_lady1', None, 8),
    'chr2': (M + 'chr_suit1', None, 8), 'chr3': (M + 'chr_worker1', None, 8), 'chr4': (M + 'chr_sports1', None, 8), 'piano': (M + 'piano', 18, 6),
    'grass': (M + 'env_grass1b', None, 3), 'crete': (M + 'env_crete1a', None, 3), 'campfire': (M + 'obj_campfire', None, 8), 'pumpkin': (M + 'obj_pumpkin', None, 6), 'tree4': (M + 'obj_tree4', None, 6),
}


# ---------------- .vox reading ----------------
def _str(d, q):
    n = struct.unpack_from('<i', d, q)[0]; q += 4
    return d[q:q + n].decode('latin1'), q + n

def _dict(d, q):
    n = struct.unpack_from('<i', d, q)[0]; q += 4
    out = {}
    for _ in range(n):
        k, q = _str(d, q); v, q = _str(d, q); out[k] = v
    return out, q

def read_magica(data):
    pos = 8
    sizes, models, pal, nodes = [], [], None, {}
    cid = data[pos:pos + 4]; n, m = struct.unpack_from('<ii', data, pos + 4)
    pos += 12 + n
    end = pos + m
    while pos < end:
        cid = data[pos:pos + 4].decode('latin1'); n, m = struct.unpack_from('<ii', data, pos + 4); p = pos + 12
        if cid == 'SIZE': sizes.append(struct.unpack_from('<iii', data, p))
        elif cid == 'XYZI':
            cnt = struct.unpack_from('<i', data, p)[0]
            models.append([tuple(data[p + 4 + i * 4: p + 8 + i * 4]) for i in range(cnt)])
        elif cid == 'RGBA': pal = [tuple(data[p + i * 4: p + i * 4 + 3]) for i in range(255)]
        elif cid == 'nTRN':
            q = p; nid = struct.unpack_from('<i', data, q)[0]; q += 4
            q = _dict(data, q)[1]
            child, _r, _l, nf = struct.unpack_from('<iiii', data, q); q += 16
            t = (0, 0, 0)
            for _ in range(nf):
                dd, q = _dict(data, q)
                if '_t' in dd: t = tuple(int(v) for v in dd['_t'].split())
            nodes[nid] = ('T', child, t)
        elif cid == 'nGRP':
            q = p; nid = struct.unpack_from('<i', data, q)[0]; q += 4
            q = _dict(data, q)[1]
            nc = struct.unpack_from('<i', data, q)[0]; q += 4
            nodes[nid] = ('G', list(struct.unpack_from('<%di' % nc, data, q)))
        elif cid == 'nSHP':
            q = p; nid = struct.unpack_from('<i', data, q)[0]; q += 4
            q = _dict(data, q)[1]; q += 4
            nodes[nid] = ('S', struct.unpack_from('<i', data, q)[0])
        pos = p + n + m
    if pal is None: pal = [(200, 200, 200)] * 255
    out = {}
    def place(mid, off):
        sx, sy, sz = sizes[mid]
        for x, y, z, c in models[mid]:
            out[(x - sx // 2 + off[0], y - sy // 2 + off[1], z - sz // 2 + off[2])] = pal[c - 1]
    if 0 in nodes:
        def walk(nid, off):
            nd = nodes[nid]
            if nd[0] == 'T': walk(nd[1], tuple(a + b for a, b in zip(off, nd[2])))
            elif nd[0] == 'G':
                for k in nd[1]: walk(k, off)
            else: place(nd[1], off)
        walk(0, (0, 0, 0))
    else:
        for i in range(len(models)): place(i, (0, 0, 0))
    return out

def read_build(data):
    xs, ys, zs = struct.unpack_from('<iii', data, 0)
    n = xs * ys * zs
    body, palb = data[12:12 + n], data[12 + n:12 + n + 768]
    pal = [tuple(min(255, palb[i * 3 + j] * 255 // 63) for j in range(3)) for i in range(256)]
    out, i = {}, 0
    for x in range(xs):
        for y in range(ys):
            for z in range(zs):
                c = body[i + z]
                if c != 255: out[(x, y, zs - 1 - z)] = pal[c]
            i += zs
    return keep_big(out)

def keep_big(v):
    """Only the parts with at least a fifth of the largest part's voxels (drops loose palette chips)."""
    seen, parts = set(), []
    for k in v:
        if k in seen: continue
        q, comp = deque([k]), []
        seen.add(k)
        while q:
            p = q.popleft(); comp.append(p)
            for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
                n = (p[0] + d[0], p[1] + d[1], p[2] + d[2])
                if n in v and n not in seen: seen.add(n); q.append(n)
        parts.append(comp)
    big = max(len(c) for c in parts)
    return {p: v[p] for c in parts if len(c) >= big * 0.35 for p in c}

def load(rel):
    data = open(os.path.join(SRC, rel + '.vox'), 'rb').read()
    v = read_magica(data) if data[:4] == b'VOX ' else read_build(data)
    return norm(v)

def norm(v):
    mx = [min(k[i] for k in v) for i in range(3)]
    return {(k[0] - mx[0], k[1] - mx[1], k[2] - mx[2]): c for k, c in v.items()}

def dims(v): return [max(k[i] for k in v) + 1 for i in range(3)]


# ---------------- resampling, colours, hollowing ----------------
def resample(v, size):
    D = dims(v)
    s = size / max(D)
    if s >= 0.999: return v
    cells = {}
    for (x, y, z), c in v.items():
        k = (int(x * s), int(y * s), int(z * s))
        cells.setdefault(k, []).append(c)
    per = (1 / s) ** 3
    out = {}
    for k, cs in cells.items():
        if len(cs) >= per * 0.15:
            out[k] = Counter(cs).most_common(1)[0][0]
    # surface colours matter most: recolour each cell from its outermost source voxels
    return norm(out)

def to_lab(c):
    def f(u):
        u /= 255
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    r, g, b = (f(x) for x in c)
    X = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
    Y = r * 0.2126 + g * 0.7152 + b * 0.0722
    Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
    t = lambda u: u ** (1 / 3) if u > 0.008856 else 7.787 * u + 16 / 116
    return (116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z)))

def dist(a, b): return math.sqrt(sum((p - q) ** 2 for p, q in zip(a, b)))

def quantize(v, K, min_gap=8):
    """At most K colours (weighted k-means in Lab, farthest-point start); colours closer than min_gap merge; tiny groups join their nearest."""
    cnt = Counter(v.values())
    cols = list(cnt)
    labs = {c: to_lab(c) for c in cols}
    # start: the most common colour, then the farthest (weighted) each time
    cent = [max(cols, key=lambda c: cnt[c])]
    while len(cent) < min(K, len(cols)):
        cent.append(max(cols, key=lambda c: min(dist(labs[c], labs[x]) for x in cent) * math.sqrt(cnt[c])))
    cl = [labs[c] for c in cent]
    for _ in range(20):
        groups = [[] for _ in cl]
        for c in cols:
            i = min(range(len(cl)), key=lambda j: dist(labs[c], cl[j]))
            groups[i].append(c)
        new = []
        for i, g in enumerate(groups):
            if not g: new.append(cl[i]); continue
            w = sum(cnt[c] for c in g)
            new.append(tuple(sum(labs[c][k] * cnt[c] for c in g) / w for k in range(3)))
        cl = new
    # each group's colour: its most common member (a real colour of the model)
    groups = [[] for _ in cl]
    for c in cols:
        groups[min(range(len(cl)), key=lambda j: dist(labs[c], cl[j]))].append(c)
    rep = [max(g, key=lambda c: cnt[c]) if g else None for g in groups]
    mapping = {}
    for i, g in enumerate(groups):
        for c in g: mapping[c] = rep[i]
    out = {k: mapping[c] for k, c in v.items()}
    # merge colours too close to tell apart, and groups of fewer than 3 voxels (when the model is big enough)
    while True:
        cnt2 = Counter(out.values()); pal = list(cnt2)
        if len(pal) <= 1: break
        best = None
        for i in range(len(pal)):
            for j in range(i + 1, len(pal)):
                d = dist(to_lab(pal[i]), to_lab(pal[j]))
                if d < min_gap and (best is None or d < best[0]): best = (d, pal[i], pal[j])
        small = [c for c in pal if cnt2[c] < 3 and len(out) > 60]
        if best:
            keep, drop = (best[1], best[2]) if cnt2[best[1]] >= cnt2[best[2]] else (best[2], best[1])
        elif small:
            drop = small[0]
            keep = min((c for c in pal if c != drop), key=lambda c: dist(to_lab(c), to_lab(drop)))
        else: break
        out = {k: (keep if c == drop else c) for k, c in out.items()}
    return out

def hollow(v, floor=True):
    """Only voxels with an open face; the ground under the model (z < 0) counts as closed, so a face that only looks down needs no paint."""
    out = {}
    for (x, y, z), c in v.items():
        for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
            if (x + d[0], y + d[1], z + d[2]) not in v and not (floor and z + d[2] < 0):
                out[(x, y, z)] = c; break
    return out

def turn(v, q):
    for _ in range(q % 4):
        X = max(k[0] for k in v)
        v = {(k[1], X - k[0], k[2]): c for k, c in v.items()}
    return norm(v)

def bake(spec, kind='p'):
    rel, size, K = spec[0], spec[1], spec[2]
    yaw = spec[3] if len(spec) > 3 else 0
    v = load(rel)
    if size: v = resample(v, size)
    v = hollow(v)  # only what can be seen counts for the colours
    v = quantize(v, K)
    v = turn(v, yaw)
    cnt = Counter(v.values())
    pal = [c for c, _ in cnt.most_common()]
    idx = {c: i for i, c in enumerate(pal)}
    W, Dp, H = dims(v)  # vox x, y (depth), z (up)
    buf = bytearray()
    # three.js: x = vox x, y = vox z (up), z = vox y flipped so the vox front (-y) faces +z
    for (x, y, z), c in sorted(v.items(), key=lambda kv: (kv[0][2], kv[0][1], kv[0][0])):
        buf += bytes((x, z, Dp - 1 - y, idx[c]))
    return {'w': W, 'h': H, 'd': Dp, 'pal': ['#%02x%02x%02x' % c for c in pal], 'v': base64.b64encode(bytes(buf)).decode(), 'n': len(v),
            'src': rel.split('/')[-1]}, v

def main():
    puzzles, sheet = [], []
    for ci, ch in enumerate(CHAPTERS):
        # easiest first inside a chapter: fewer voxels and colours
        baked = sorted((bake(spec) for spec in ch), key=lambda pv: pv[0]['n'] * (1 + 0.15 * len(pv[0]['pal'])))
        for li, (p, v) in enumerate(baked):
            p['id'] = f'{ci + 1}-{li + 1}'
            puzzles.append(p)
            sheet.append((p['id'] + ' ' + p['src'] + f" n{p['n']} c{len(p['pal'])} {p['w']}x{p['h']}x{p['d']}", v))
            print('%-5s %-22s %4dx%-3dx%-3d voxels %5d colours %2d' % (p['id'], p['src'], p['w'], p['h'], p['d'], p['n'], len(p['pal'])))
    decor = {}
    for name, spec in DECOR.items():
        p, v = bake(spec)
        del p['src']
        decor[name] = p
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Baked by scripts/voxel_bake.py from Mini Mike\'s Metro Minis by Mike Judge (CC BY 4.0), 55 Voxel Creatures and Voxel Buildings (CC0, OpenGameArt).\n')
        f.write('window.NVP_MODELS = ' + json.dumps({'puzzles': puzzles, 'decor': decor}, separators=(',', ':')) + ';\n')
    print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
    if '--sheet' in sys.argv:
        out = sys.argv[sys.argv.index('--sheet') + 1]
        sys.path.insert(0, os.path.dirname(out))
        from PIL import Image, ImageDraw
        sys.path.insert(0, os.path.dirname(os.path.abspath(out)))
        import prev
        size, cols = 170, 10
        img = Image.new('RGB', (cols * size, math.ceil(len(sheet) / cols) * (size + 14)), (20, 20, 30))
        dr = ImageDraw.Draw(img)
        for i, (label, v) in enumerate(sheet):
            x, y = (i % cols) * size, (i // cols) * (size + 14)
            img.paste(prev.render(v, size), (x, y))
            dr.text((x + 2, y + size), label[:34], fill=(230, 230, 230))
        img.save(out)

if __name__ == '__main__':
    main()
