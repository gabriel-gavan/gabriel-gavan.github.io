"""Adds an "About this game" section to game pages, from texts in lang/en.json.

Run from the repo root:  python scripts/game_about.py
Re-running replaces what it added before (between <!-- about:start --> and <!-- about:end -->).

For each game id in games/games.json that has an "about_<key>_intro" text in lang/en.json:
  * the section gets the game title (t_game_* key) and the texts about_<key>_intro / _how / _controls / _tips
    (the last three are optional), each with data-i18n so the page's translation script swaps the language;
  * it replaces the page's old description block (<div class="pc-only">), or goes at the end of <main>,
    or just before the page's closing scripts;
  * games listed in BELOW are full-screen pages that don't scroll: the text sits just below the screen.
Pages with neither js/translation.js nor js/game-i18n.js get /js/game-i18n.js so the text is translated.
Every game page also gets /css/game-about.css, which shows older description blocks on phones too.
<key> is the game id in lower case with other characters turned into "_".
"""
import html, json, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BELOW = {"neonnebulastrike", "neon-obby-legend", "neon-castle-falls", "NeonRunnerVelocity", "bangbang",
         "NeonRacingCarGame", "NeonVelocityCyberRacers", "cybershard-neon-protocol", "HexGL", "nodulus",
         "neonminecraft", "restaurant", "neondash", "tetris", "pacman", "snake-classic", "bounce", "defender", "puzzle",
         "fusion-drop", "flipper-nova", "neon-putt", "neon-heist", "beltopolis", "sketch-rush", "neon-trivia-blitz-3000", "game_hero_background",
         "neon-hover-drift", "neon-block-fit", "neon-solitaire", "neon-ludo", "neon-penalty", "neon-bubble-pop", "neon-hex-block-fit", "neon-2048", "neon-merge-drop", "neon-downtown", "neon-trio-match", "neon-mahjong", "neon-color-sort", "neon-bolts-nuts", "neon-car-escape", "neon-nonogram", "neon-jigsaw", "neon-voxel-paint", "nebular-hyper-lane", "neon-chess", "neon-darts", "neon-spider-solitaire", "neon-freecell", "prism-guard", "neon-bowling", "neon-air-hockey"}
SECTION_RE = re.compile(r"(?:\r?\n)?[ \t]*<!-- about:start -->.*?<!-- about:end -->", re.S)
CSS_RE = re.compile(r"(?:\r?\n)?[ \t]*<!-- about-css -->[^\n]*?<!-- /about-css -->", re.S)


def key_of(gid):
    return re.sub(r"[^a-z0-9]+", "_", gid.lower()).strip("_")


def div_block(s, start):
    """end index of the <div> element that opens at start"""
    depth, i = 0, start
    for m in re.finditer(r"<div\b|</div\s*>", s[start:], re.I):
        depth += 1 if m.group(0).lower().startswith("<div") else -1
        if depth == 0:
            return start + m.end()
    raise ValueError("unclosed div")


def build(g, en, page, nl):
    k = key_of(g["id"])
    e = lambda t: html.escape(t, quote=False)
    tag = "h2" if re.search(r"<h1\b", page, re.I) else "h1"
    title_key = g["title"] if g["title"] in en else None
    title = en.get(g["title"], g["title"])
    cls = "game-about game-about--below" if g["id"] in BELOW else "game-about"
    out = ["<!-- about:start -->", f'<section class="{cls}">',
           f'  <{tag}' + (f' data-i18n="{title_key}"' if title_key else "") + f">{e(title)}</{tag}>",
           f'  <p data-i18n="about_{k}_intro">{e(en["about_" + k + "_intro"])}</p>']
    for part, head in (("how", "about_h_how"), ("controls", "about_h_controls"), ("tips", "about_h_tips")):
        tk = f"about_{k}_{part}"
        if tk in en:
            out.append(f'  <h3 data-i18n="{head}">{e(en[head])}</h3>')
            out.append(f'  <p data-i18n="{tk}">{e(en[tk])}</p>')
    out.append("</section>")
    if "translation.js" not in page and "game-i18n.js" not in page:
        out.append('<script src="/js/game-i18n.js"></script>')
    out.append("<!-- about:end -->")
    return nl.join(out)


def main():
    en = json.load(open(os.path.join(ROOT, "lang", "en.json"), encoding="utf-8"))
    cat = json.load(open(os.path.join(ROOT, "games", "games.json"), encoding="utf-8"))
    games, seen = [], set()
    for v in cat.values():
        for g in v if isinstance(v, list) else []:
            if isinstance(g, dict) and g.get("id") not in seen and not g.get("url", "").startswith("http"):
                seen.add(g["id"])
                games.append(g)
    done = css_only = 0
    for g in games:
        path = os.path.join(ROOT, g["url"].split("?")[0])
        with open(path, encoding="utf-8", newline="") as f:
            orig = f.read()
        nl = "\r\n" if orig.count("\r\n") * 2 > orig.count("\n") else "\n"
        s = orig
        old = re.search(r"<!-- about:start -->.*?<!-- about:end -->", s, re.S)
        # the stylesheet link stays where it is on a re-run, so other scripts' blocks around it don't churn
        # a new link goes above seo_meta.py's block, which that script always puts last in <head>
        m = None if CSS_RE.search(s) else (re.search(r"<!-- seo:start -->", s) or re.search(r"</head>", s, re.I))
        if m:
            s = s[:m.start()] + '<!-- about-css --><link rel="stylesheet" href="/css/game-about.css"><!-- /about-css -->' + nl + s[m.start():]
            old = re.search(r"<!-- about:start -->.*?<!-- about:end -->", s, re.S)
        if "about_" + key_of(g["id"]) + "_intro" in en:
            sec = build(g, en, SECTION_RE.sub("", s), nl)
            pc = re.search(r'<div\b[^>]*class="pc-only"', s)
            if old:                      # re-run: same place as before
                s = s[:old.start()] + sec + s[old.end():]
            elif pc:
                end = div_block(s, pc.start())
                # some old blocks were never closed before </main>: keep </main> and what follows it
                mm = s.find("</main>", pc.start(), end)
                if mm >= 0:
                    end = mm
                s = s[:pc.start()] + sec + nl + s[end:]
            elif "</main>" in s:
                i = s.rindex("</main>")
                s = s[:i] + sec + nl + s[i:]
            else:
                m = re.search(r'<script src="/js/neon-progress\.js', s) or re.search(r"</body>", s, re.I)
                s = s[:m.start()] + sec + nl + s[m.start():]
            done += 1
        else:
            s = SECTION_RE.sub("", s)
            css_only += 1
        if s != orig:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(s)
    print(f"about text on {done} pages; style only on {css_only}")


if __name__ == "__main__":
    main()
