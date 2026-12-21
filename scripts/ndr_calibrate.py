# Neon Darts: finds each dartboard's bull, double ring and rotation in the face renders from ndr_models_blender.py (face mode).
# python scripts/ndr_calibrate.py <folder with <id>.png and <id>.json> <out calib.json>
# Red and green pixels are the double and treble rings and the bull: their middle is the centre, the far edge of the
# double ring is the 99th percentile of their distance, and the red/green changes around the double ring are the
# segment edges (9 degrees either side of the 20 on a regulation board). The target board (oga) has its ring radii measured.
import json, math, os, sys
from PIL import Image

folder, out = sys.argv[1], sys.argv[2]
LOOSE = {'ph'}
MANUAL = {'ph': {'r': 0.170}}  # Poly Haven's board is a real-size scan: its double ring is the regulation 170 mm
CROP = {'ch': (0.32, 0.38, 0.68, 0.745)}  # the cabinet: only look at the board inside it
res = {}
for key in ['ph', 'gb', 'ch', 'inc', 'jp', 'oga']:
    info = json.load(open(os.path.join(folder, key + '.json')))
    im = Image.open(os.path.join(folder, key + '.png')).convert('RGBA')
    W, H = im.size
    px = im.load()
    x0, y0, x1, y1 = [int(v * W) for v in CROP.get(key, (0, 0, 1, 1))]

    def kind(c):
        r, g, b, a = [v / 255 for v in c]
        if a < 0.5: return 0
        if key in LOOSE:  # faded rings (Poly Haven's worn board)
            if r > 0.35 and r > 1.7 * g and r > 1.7 * b: return 1
            if g > 0.25 and g > 1.35 * r and g > 1.2 * b: return 2
            return 0
        if r > 0.3 and g < 0.5 * r and b < 0.5 * r: return 1  # red
        if g > 0.25 and r < 0.75 * g and b < 0.8 * g: return 2  # green
        return 0
    pts = [(x, y) for y in range(y0, y1, 2) for x in range(x0, x1, 2) if kind(px[x, y])]
    cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
    # the double ring's outer edge: the last radius where most of the circle is red or green
    def cover(r):
        n = 360
        return sum(1 for i in range(n) if kind(px[min(W - 1, max(0, int(cx + r * math.sin(i * math.pi / 180)))), min(H - 1, max(0, int(cy - r * math.cos(i * math.pi / 180))))])) / n
    ds = sorted(math.hypot(p[0] - cx, p[1] - cy) for p in pts)
    R = ds[int(len(ds) * 0.99)]
    if key != 'oga':
        r = R * 1.1
        while r > R * 0.7 and cover(r) < (0.3 if key in LOOSE else 0.55): r -= 0.5
        R = r + 0.5
    scale = info['span'] / W
    entry = {'cx': info['cx'] + (cx / W - 0.5) * info['span'], 'cz': info['cz'] - (cy / H - 0.5) * info['span'], 'r': R * scale}
    if key == 'oga':
        # walk out from the centre and note where red and white change (fractions of the outer radius)
        marks, last = [], None
        for i in range(0, int(R * 1.02)):
            k = kind(px[int(cx + i * 0.7071), int(cy - i * 0.7071)])
            if last is not None and k != last: marks.append(round(i / R, 4))
            last = k
        entry['rings'] = marks
        # the score bands (100, 75, 50, 25) end where each red band ends on the inside; the outer edge is 20 cm
        outer = marks[-1]
        edges = [m for m in marks if m > 0.1]  # skip the small dot in the middle
        entry['bands_m'] = [round(e / outer * 0.2, 4) for e in (edges[1], edges[3], edges[5], edges[-1])]
        entry['r'] = R * scale * outer * 0.170 / 0.200
    else:
        # angles (clockwise from the top) where the double ring changes between red and green
        rr = R * 0.976
        seq = []
        for i in range(1440):
            t = math.radians(i / 4)
            k = kind(px[int(cx + rr * math.sin(t)), int(cy - rr * math.cos(t))])
            if k: seq.append((i / 4, k))
        edges = [(a + b) / 2 for (a, ka), (b, kb) in zip(seq, seq[1:]) if ka != kb and b - a < 4]
        # each edge should be at 9 + 18k degrees: the mean leftover is how far the board is turned
        sx = sum(math.sin(math.radians((e - 9) * 20)) for e in edges); cxs = sum(math.cos(math.radians((e - 9) * 20)) for e in edges)
        off = math.degrees(math.atan2(sx, cxs)) / 20
        entry['rot'] = -off if len(edges) >= 10 else 0.0  # too few edges seen: the board is already upright
        entry['edges'] = len(edges)
    entry.update(MANUAL.get(key, {}))
    res[key] = entry
    print(key, {k: (round(v, 4) if isinstance(v, float) else v) for k, v in entry.items()})
json.dump(res, open(out, 'w'), indent=1)
