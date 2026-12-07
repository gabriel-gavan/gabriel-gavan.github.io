"""SEO helper: sitemap.xml, robots.txt and link-preview tags.

Run from the repo root after adding or renaming a game:
    python scripts/seo_meta.py

What it does
  1. images/og/<id>.jpg  1200x630 preview picture per game (from images/<id>_800.webp),
     images/og/hub.jpg     preview picture for the hub and the other site pages.
  2. Adds Open Graph / Twitter tags between <!-- seo:start --> and <!-- seo:end --> before </head>
     on every game page in games/games.json and on the site pages in SITE_PAGES.
     Re-running replaces that block; tags a page already has elsewhere are not duplicated.
  3. Writes sitemap.xml (hub, games, site pages) and robots.txt.
"""
import html, json, os, re, subprocess, sys
from datetime import date
from urllib.parse import quote
from PIL import Image, ImageFilter, ImageEnhance

SITE = "https://neonminigamehub.com"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OG_W, OG_H = 1200, 630
SITE_PAGES = ["articles.html"] + [f"article{i}.html" for i in range(1, 11)] + [
    "about.html", "contact.html", "submit.html", "privacy.html", "terms.html", "CoursesProgramming/academy.html"]


def p(*a):
    return os.path.join(ROOT, *a)


def url_for(rel):
    return SITE + "/" + quote(rel.replace("\\", "/"))


def og_image_game(gid):
    src, out = p("images", f"{gid}_800.webp"), p("images", "og", f"{gid}.jpg")
    if not os.path.exists(src):
        return None
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        im = Image.open(src).convert("RGB")
        # blurred, darkened copy fills the 1200x630 frame; the whole picture sits on top of it
        bg = im.resize((OG_W, OG_H)).filter(ImageFilter.GaussianBlur(28))
        bg = ImageEnhance.Brightness(bg).enhance(0.45)
        s = min(OG_W / im.width, OG_H / im.height)
        fg = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        bg.paste(fg, ((OG_W - fg.width) // 2, (OG_H - fg.height) // 2))
        bg.save(out, "JPEG", quality=82, optimize=True, progressive=True)
    return f"images/og/{gid}.jpg"


def og_image_hub():
    out = p("images", "og", "hub.jpg")
    if not os.path.exists(out):
        bg = Image.open(p("headers", "header-bg.webp")).convert("RGB")
        s = max(OG_W / bg.width, OG_H / bg.height)
        bg = bg.resize((round(bg.width * s), round(bg.height * s)), Image.LANCZOS)
        l, t = (bg.width - OG_W) // 2, (bg.height - OG_H) // 2
        bg = ImageEnhance.Brightness(bg.crop((l, t, l + OG_W, t + OG_H))).enhance(0.6)
        logo = Image.open(p("logo.png")).convert("RGBA")
        logo.thumbnail((470, 470), Image.LANCZOS)
        bg.paste(logo, ((OG_W - logo.width) // 2, (OG_H - logo.height) // 2), logo)
        bg.save(out, "JPEG", quality=85, optimize=True, progressive=True)
    return "images/og/hub.jpg"


BLOCK_RE = re.compile(r"(?:\r?\n)?[ \t]*<!-- seo:start -->.*?<!-- seo:end -->", re.S)


def has(doc, attr, name):
    return re.search(r'<(?:meta|link)\b[^>]*\b%s\s*=\s*["\']%s["\']' % (attr, re.escape(name)), doc, re.I) is not None


def inject(rel, title, desc, image, kind="website"):
    path = p(rel)
    with open(path, encoding="utf-8", newline="") as f:
        doc = f.read()
    base = BLOCK_RE.sub("", doc)
    if not re.search(r"</head>", base, re.I):
        print("  ! no </head>, skipped:", rel)
        return False
    e = lambda s: html.escape(s, quote=True)
    url = SITE + "/" if rel == "index.html" else url_for(rel)
    tags = []
    want = [
        ("name", "description", f'<meta name="description" content="{e(desc)}">'),
        ("rel", "canonical", f'<link rel="canonical" href="{e(url)}">'),
        ("property", "og:type", f'<meta property="og:type" content="{kind}">'),
        ("property", "og:site_name", '<meta property="og:site_name" content="Neon Mini Game Hub">'),
        ("property", "og:title", f'<meta property="og:title" content="{e(title)}">'),
        ("property", "og:description", f'<meta property="og:description" content="{e(desc)}">'),
        ("property", "og:url", f'<meta property="og:url" content="{e(url)}">'),
        ("property", "og:image", f'<meta property="og:image" content="{SITE}/{image}">'),
        ("property", "og:image:width", f'<meta property="og:image:width" content="{OG_W}">'),
        ("property", "og:image:height", f'<meta property="og:image:height" content="{OG_H}">'),
        ("name", "twitter:card", '<meta name="twitter:card" content="summary_large_image">'),
        ("name", "twitter:title", f'<meta name="twitter:title" content="{e(title)}">'),
        ("name", "twitter:description", f'<meta name="twitter:description" content="{e(desc)}">'),
        ("name", "twitter:image", f'<meta name="twitter:image" content="{SITE}/{image}">'),
    ]
    for attr, name, tag in want:
        if not has(base, attr, name):
            tags.append(tag)
    nl = "\r\n" if base.count("\r\n") * 2 > base.count("\n") else "\n"   # match the file's line endings
    block = "<!-- seo:start -->" + nl + nl.join(tags) + nl + "<!-- seo:end -->" + nl
    m = re.search(r"</head>", base, re.I)
    new = base[:m.start()] + block + base[m.start():]
    if new != doc:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(new)
    return True


def page_title(rel):
    with open(p(rel), encoding="utf-8", errors="replace") as f:
        m = re.search(r"<title[^>]*>(.*?)</title>", f.read(), re.S | re.I)
    return html.unescape(re.sub(r"\s+", " ", m.group(1)).strip()) if m else "Neon Mini Game Hub"


def page_desc(rel):
    with open(p(rel), encoding="utf-8", errors="replace") as f:
        m = re.search(r'<meta\s+name=["\']description["\']\s+content=["\']([^"\']*)', f.read(), re.I)
    return html.unescape(m.group(1)) if m else "Free neon-style HTML5 games you can play instantly in your browser."


def lastmod(rel):
    try:
        dirty = subprocess.run(["git", "status", "--porcelain", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        if not dirty:
            d = subprocess.run(["git", "log", "-1", "--format=%cs", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
            if d:
                return d
    except OSError:
        pass
    return date.today().isoformat()


def main():
    os.makedirs(p("images", "og"), exist_ok=True)
    en = json.load(open(p("lang", "en.json"), encoding="utf-8"))
    cat = json.load(open(p("games", "games.json"), encoding="utf-8"))
    games, seen = [], set()
    for v in cat.values():
        for g in v if isinstance(v, list) else []:
            if isinstance(g, dict) and g.get("id") not in seen and not g.get("url", "").startswith("http"):
                seen.add(g["id"])
                games.append(g)

    hub_img = og_image_hub()
    inject("index.html", "Neon Mini Game Hub – Free Neon Arcade Games, No Download",
           page_desc("index.html"), hub_img)
    urls = [("index.html", "daily", "1.0")]
    for g in games:
        rel = g["url"].split("?")[0]
        if not os.path.exists(p(rel)):
            print("  ! missing page:", rel)
            continue
        name = en.get(g["title"], g["title"])
        img = og_image_game(g["id"]) or hub_img
        if inject(rel, f"{name} – Play Free Online | Neon Mini Game Hub", g.get("desc") or page_desc(rel), img, "website"):
            # a page whose canonical points to another site is a copy: keep it out of the sitemap
            if not re.search(r'rel=["\']canonical["\'][^>]*href=["\']https?://(?!(?:www\.)?neonminigamehub\.com)',
                             open(p(rel), encoding="utf-8", errors="replace").read(), re.I):
                urls.append((rel, "weekly", "0.8"))
    for rel in SITE_PAGES:
        if os.path.exists(p(rel)) and inject(rel, page_title(rel), page_desc(rel), hub_img,
                                              "article" if rel.startswith("article") and rel != "articles.html" else "website"):
            urls.append((rel, "monthly", "0.5"))

    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for rel, freq, prio in urls:
        loc = SITE + "/" if rel == "index.html" else url_for(rel)
        out.append(f"  <url><loc>{html.escape(loc)}</loc><lastmod>{lastmod(rel)}</lastmod>"
                   f"<changefreq>{freq}</changefreq><priority>{prio}</priority></url>")
    out.append("</urlset>\n")
    open(p("sitemap.xml"), "w", encoding="utf-8", newline="\n").write("\n".join(out))
    open(p("robots.txt"), "w", encoding="utf-8", newline="\n").write(
        "User-agent: *\nAllow: /\nDisallow: /workers/\nDisallow: /scripts/\n\nSitemap: " + SITE + "/sitemap.xml\n")
    print(f"sitemap.xml: {len(urls)} pages; previews: {len(os.listdir(p('images', 'og')))} images")


if __name__ == "__main__":
    sys.exit(main())
