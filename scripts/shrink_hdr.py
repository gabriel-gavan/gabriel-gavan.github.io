"""Halve a Radiance .hdr (RGBE) image until it is at most MAX_W pixels wide, with a 2x2 box filter.

Usage: python scripts/shrink_hdr.py <in.hdr> <out.hdr> [max_width]
Pure Python (no numpy): reads run-length encoded or flat scanlines, writes flat RGBE scanlines.
Used for the room lighting of Neon Block Fit (a Poly Haven HDRI, CC0); the games only need it for reflections.
"""
import math
import sys


def read_hdr(path):
    data = open(path, "rb").read()
    pos = 0
    while True:  # header lines up to an empty line
        end = data.index(b"\n", pos)
        line = data[pos:end]
        pos = end + 1
        if not line.strip():
            break
    end = data.index(b"\n", pos)
    parts = data[pos:end].split()
    pos = end + 1
    h, w = int(parts[1]), int(parts[3])
    flip = parts[0] == b"+Y"
    rows = []
    for _ in range(h):
        if w >= 8 and data[pos] == 2 and data[pos + 1] == 2 and (data[pos + 2] << 8 | data[pos + 3]) == w:
            pos += 4
            chans = []
            for _c in range(4):
                ch = bytearray()
                while len(ch) < w:
                    n = data[pos]
                    pos += 1
                    if n > 128:
                        ch.extend(bytes([data[pos]]) * (n - 128))
                        pos += 1
                    else:
                        ch.extend(data[pos:pos + n])
                        pos += n
                chans.append(ch)
            r, g, b, e = chans
        else:
            flat = data[pos:pos + 4 * w]
            pos += 4 * w
            r, g, b, e = flat[0::4], flat[1::4], flat[2::4], flat[3::4]
        row = []
        for i in range(w):
            if e[i] == 0:
                row.append((0.0, 0.0, 0.0))
            else:
                f = math.ldexp(1.0, e[i] - 136)
                row.append((r[i] * f, g[i] * f, b[i] * f))
        rows.append(row)
    if flip:
        rows.reverse()
    return w, h, rows


def half(w, h, rows):
    out = []
    for y in range(0, h - 1, 2):
        a, b = rows[y], rows[y + 1]
        out.append([tuple((a[x][c] + a[x + 1][c] + b[x][c] + b[x + 1][c]) * 0.25 for c in range(3)) for x in range(0, w - 1, 2)])
    return w // 2, h // 2, out


def write_hdr(path, w, h, rows):
    out = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + f"-Y {h} +X {w}\n".encode())
    for row in rows:
        for r, g, b in row:
            v = max(r, g, b)
            if v < 1e-32:
                out.extend(b"\0\0\0\0")
            else:
                m, e = math.frexp(v)
                k = m * 256.0 / v
                out.extend(bytes((int(r * k), int(g * k), int(b * k), e + 128)))
    open(path, "wb").write(out)


def main():
    src, dst = sys.argv[1], sys.argv[2]
    max_w = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
    w, h, rows = read_hdr(src)
    while w > max_w:
        w, h, rows = half(w, h, rows)
    write_hdr(dst, w, h, rows)
    print(f"{dst}: {w}x{h}")


if __name__ == "__main__":
    main()
