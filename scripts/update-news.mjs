// Builds news/news.json from public RSS/Atom feeds.
// Run by .github/workflows/news.yml every 6 hours; can also be run by hand: node scripts/update-news.mjs
// Only headline, short summary, source, date and link are kept (no article text, no images).
import { writeFile, mkdir, readFile } from "node:fs/promises";

const FEEDS = [
  { source: "The Verge", topic: "tech", url: "https://www.theverge.com/rss/index.xml" },
  { source: "Ars Technica", topic: "tech", url: "https://feeds.arstechnica.com/arstechnica/index" },
  { source: "TechCrunch", topic: "tech", url: "https://techcrunch.com/feed/" },
  { source: "Wired", topic: "tech", url: "https://www.wired.com/feed/rss" },
  { source: "Engadget", topic: "tech", url: "https://www.engadget.com/rss.xml" },
  { source: "MIT Technology Review", topic: "ai", url: "https://www.technologyreview.com/topic/artificial-intelligence/feed" },
  { source: "PC Gamer", topic: "gaming", url: "https://www.pcgamer.com/rss/" },
  { source: "Rock Paper Shotgun", topic: "gaming", url: "https://www.rockpapershotgun.com/feed" },
  { source: "Eurogamer", topic: "gaming", url: "https://www.eurogamer.net/feed" },
  { source: "ScienceDaily", topic: "science", url: "https://www.sciencedaily.com/rss/top/science.xml" },
  { source: "BleepingComputer", topic: "security", url: "https://www.bleepingcomputer.com/feed/" },
  { source: "Hacker News", topic: "dev", url: "https://hnrss.org/frontpage" },
];

const OUT = "news/news.json";
const PER_SOURCE = 2;      // keeps one site from filling the list
const MAX_ITEMS = 24;      // the page shows the newest few; the rest are spare
const MAX_AGE_DAYS = 7;

// Shopping/affiliate posts and game walkthroughs are not news.
// links to code, videos or PDFs are not news articles (Hacker News often points to these)
const NOT_NEWS = /^https:\/\/(?:www\.)?(?:github\.com|gitlab\.com|codeberg\.org|sr\.ht|git\.|news\.ycombinator\.com|(?:www\.)?youtube\.com|youtu\.be|arxiv\.org)|\.pdf(?:$|[?#])/i;
const SKIP = /promo code|coupon|discount code|\bdeals\b|\bdeal of\b|% off|black friday|cyber monday|prime day|how to get|\bcodes\b|walkthrough|\bis hiring\b|\(YC [SWF]\d\d\)|wordle|connections hint|best .* (?:to buy|right now)/i;

// The same story from two sites: compare the meaningful words of the titles.
const STOP = new Set("the a an and or of to in on for with is are was its it at by from as this that after over into new how why what".split(" "));
const words = t => new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(w => w.length > 2 && !STOP.has(w)));
function sameStory(a, b) {
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common >= 3 && common / Math.min(a.size, b.size) >= 0.6;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
function clean(s) {
  // decode twice: many feeds put escaped HTML inside the description
  return decode(decode(s || "").replace(/<[^>]*>/g, " ")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}
function shorten(s, n) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), n - 20)).replace(/[\s,.;:–—-]+$/, "") + "…";
}

function parse(xml, feed) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    const title = clean(tag(b, "title"));
    let url = clean(tag(b, "link"));
    if (!/^https?:\/\//.test(url)) {
      const alt = b.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) || b.match(/<link[^>]*href=["']([^"']+)["']/i);
      url = alt ? decode(alt[1]) : "";
    }
    const dateRaw = clean(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    const date = new Date(dateRaw);
    let summary = clean(tag(b, "description") || tag(b, "summary") || tag(b, "content"));
    if (/^(Article URL|Comments URL)/i.test(summary)) summary = ""; // Hacker News has no real summary
    if (!title || !/^https:\/\//.test(url) || isNaN(date) || SKIP.test(title) || NOT_NEWS.test(url) || /^(Show|Ask|Tell|Launch) HN\b/i.test(title)) continue;
    items.push({
      title: shorten(title, 140),
      summary: shorten(summary, 180),
      url,
      source: feed.source,
      topic: feed.topic,
      date: date.toISOString(),
    });
  }
  return items;
}

async function load(feed) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(feed.url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; NewsFeedReader/1.0)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const items = parse(await res.text(), feed);
    console.log(`${feed.source.padEnd(22)} ${items.length} items`);
    return items;
  } catch (e) {
    console.warn(`${feed.source.padEnd(22)} FAILED (${e.message})`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const now = Date.now();
const all = (await Promise.all(FEEDS.map(load))).flat()
  .filter(i => now - Date.parse(i.date) < MAX_AGE_DAYS * 864e5 && Date.parse(i.date) <= now + 36e5)
  .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

const urls = new Set(), kept = [], perSource = {}, items = [];
for (const i of all) {
  const w = words(i.title);
  if (urls.has(i.url) || kept.some(k => sameStory(k, w))) continue;
  if ((perSource[i.source] = (perSource[i.source] || 0) + 1) > PER_SOURCE) continue;
  urls.add(i.url); kept.push(w);
  items.push(i);
  if (items.length >= MAX_ITEMS) break;
}

// If every feed failed, keep the previous file instead of publishing an empty list.
if (items.length < 3) {
  console.error(`Only ${items.length} items collected; keeping the existing ${OUT}.`);
  process.exit(0);
}

// Skip the write (and so the commit) when the headlines did not change.
let previous = null;
try { previous = JSON.parse(await readFile(OUT, "utf8")); } catch { /* first run */ }
if (previous && JSON.stringify(previous.items) === JSON.stringify(items)) {
  console.log("No new headlines.");
  process.exit(0);
}

await mkdir("news", { recursive: true });
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), items }, null, 2) + "\n");
console.log(`Wrote ${items.length} items to ${OUT}`);
