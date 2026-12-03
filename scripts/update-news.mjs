// Fetches official immigration news and writes data/news.json for the Latest News page.
// Run by GitHub Actions every 6 hours (.github/workflows/update-news.yml).
// Run it yourself with:  node scripts/update-news.mjs      (needs Node 18 or newer)
import { createRequire } from 'node:module';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const N = require('../js/news-rules.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'news.json');
const HEADERS = { 'User-Agent': 'SkyVisionImmigration-NewsUpdater/1.0', 'Accept': '*/*' };

async function get(url, as = 'text') {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return as === 'json' ? res.json() : res.text();
}

const jobs = {
  ...Object.fromEntries(Object.keys(N.SOURCES.gcTypes).map(t => [t, () => get(N.SOURCES.gcNews(t), 'json').then(j => ({ items: N.parseGcNews(j, t) }))])),
  notices: () => get(N.SOURCES.notices).then(h => ({ items: N.parseNotices(h) })),
  eeRounds: () => get(N.SOURCES.eeRounds, 'json').then(j => ({ eeDraws: N.parseEERounds(j) })),
  manitoba: () => get(N.SOURCES.manitobaApi, 'json').then(j => { const r = N.parseManitobaPosts(j); return { items: r.items, mbDraws: r.draws }; })
};

const names = Object.keys(jobs);
const results = await Promise.allSettled(names.map(n => jobs[n]()));
const items = [], sourcesOk = {};
let eeDraws = [], mbDraws = [];
results.forEach((r, i) => {
  const name = names[i];
  if (r.status === 'fulfilled') {
    sourcesOk[name] = true;
    items.push(...(r.value.items || []));
    if (r.value.eeDraws) eeDraws = r.value.eeDraws;
    if (r.value.mbDraws) mbDraws = r.value.mbDraws;
    console.log(`✓ ${name}: ${(r.value.items || r.value.eeDraws || []).length} entries`);
  } else {
    sourcesOk[name] = false;
    console.warn(`✗ ${name}: ${r.reason && r.reason.message}`);
  }
});

if (!Object.values(sourcesOk).some(Boolean)) {
  console.error('Every source failed — keeping the previous data/news.json.');
  process.exit(1);
}

// If a source is temporarily down, keep what it gave us last time
let prev = null;
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* first run */ }
if (prev) {
  const kindOf = { newsreleases: 'News release', backgrounders: 'Backgrounder', statements: 'Statement', notices: 'Notice', manitoba: 'Manitoba' };
  for (const [name, ok] of Object.entries(sourcesOk)) {
    if (ok) continue;
    if (kindOf[name]) items.push(...(prev.items || []).filter(i => i.kind === kindOf[name]));
    if (name === 'eeRounds') eeDraws = prev.eeDraws || [];
    if (name === 'manitoba') mbDraws = prev.mbDraws || [];
    console.log(`  ↺ reused previous ${name} data`);
  }
}

// Notices have no summary in the list, so read each recent notice's own description
const since = Date.now() - N.WINDOW_DAYS * 864e5;
const needSummary = items.filter(i => !i.summary && new Date(i.date) >= since && /^https:\/\/www\.canada\.ca\//.test(i.link)).slice(0, 20);
await Promise.allSettled(needSummary.map(async i => { i.summary = N.noticeSummary(await get(i.link)); }));
if (needSummary.length) console.log(`  + looked up ${needSummary.filter(i => i.summary).length}/${needSummary.length} notice summaries`);

const feed = N.buildFeed({ items, eeDraws, mbDraws, sourcesOk });
// Only save when the news changed, or once a day so the page can show it was checked
const strip = f => JSON.stringify({ ...f, generatedAt: null });
if (prev && strip(prev) === strip(feed) && Date.now() - new Date(prev.generatedAt) < 20 * 36e5) {
  console.log('No new announcements since the last check — nothing to save.');
  process.exit(0);
}
await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(feed, null, 1) + '\n');
console.log(`Wrote ${feed.items.length} news items, ${feed.eeDraws.length} Express Entry draws, ${feed.mbDraws.length} Manitoba draws.`);
