/* =========================================================
   Sky Vision Immigration — Latest News rules
   Shared by the website (js/news.js) and the automatic updater
   (scripts/update-news.mjs). Edit the lists below to change what
   counts as "important".
   ========================================================= */
(function (root) {
  const WINDOW_DAYS = 90;          // show news from the last 3 months
  const MIN_SCORE = 40;            // hide items below this score (ceremonies, passports, tax news, etc.)
  const TOP_COUNT = 3;             // how many "most important" stories to feature

  const IRCC = 'https://www.canada.ca/en/immigration-refugees-citizenship';
  const SOURCES = {
    // Government of Canada news API (IRCC). Works from browsers too.
    gcNews: type => 'https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentofcitizenshipandimmigration'
                    + '&sort=publishedDate&orderBy=desc&pick=100&format=json&type=' + type,
    gcTypes: { newsreleases: 'News release', backgrounders: 'Backgrounder', statements: 'Statement' },
    notices: IRCC + '/news/notices.html',                                        // server only
    eeRounds: 'https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json', // works from browsers
    eeRoundsPage: IRCC + '/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds.html',
    manitobaApi: 'https://immigratemanitoba.com/wp-json/wp/v2/posts?per_page=40&_fields=date_gmt,link,title,content,excerpt', // server only
    manitobaDraws: 'https://immigratemanitoba.com/draws/'
  };

  // Base importance by kind of announcement
  const TYPE_WEIGHT = { 'News release': 60, 'Notice': 52, 'Backgrounder': 25, 'Statement': 15, 'Manitoba': 35 };

  // Words that make an item more (or less) important. Matched in the title and summary.
  const BOOSTS = [
    [/levels plan/i, 45], [/express entry|\bcrs\b/i, 20], [/permanent resid/i, 18], [/study permit|international student|\bpal\b|attestation/i, 20],
    [/\bcap\b|allocation/i, 10], [/work permit|\blmia\b|labour market impact|post-graduation|\bpgwp\b|temporary foreign worker/i, 18],
    [/sponsor|spous|parents and grandparents|super visa/i, 16], [/provincial nominee|\bpnp\b/i, 15], [/manitoba|mpnp/i, 15],
    [/citizenship/i, 10], [/refugee|asylum|humanitarian|protection/i, 10], [/visitor|\betas?\b|travel document/i, 8],
    [/\bnew\b|change|updat|pause|resum|end(s|ing)?\b|clos(e|es|ing)|launch|introduc|extend/i, 10],
    [/fee|penalt|fraud/i, 8], [/processing|backlog/i, 6], [/draw/i, 5], [/points|ranking system|high-wage|job offer/i, 10]
  ];
  const PENALTIES = [
    [/passport/i, -60], [/productivity|tax |deduction|budget investment/i, -45],
    [/\b(day|month|week)\b|anniversar|commemorat|celebrat|heritage|holiday|ramadan|diwali|christmas|new year/i, -45],
    [/speaking notes|to make an announcement|to highlight|media advisory|will make an announcement/i, -70],
    [/survey|technical issue|maintenance|outage|webinar|tirage/i, -55]
  ];

  // Topic labels used for the filter buttons (first match wins)
  const TOPICS = [
    ['Fraud protection', /fraud|unauthori[sz]ed|scam|ghost consultant/i],
    ['Express Entry', /express entry|\bcrs\b|invitations? to apply/i],
    ['Study permits', /study permit|international student|\bpal\b|attestation|\bdli\b/i],
    ['Manitoba & PNP', /manitoba|mpnp|provincial nominee|\bpnp\b/i],
    ['Family', /sponsor|spous|famil|parents|grandparents|super visa/i],
    ['Work', /work permit|\blmia\b|labour market|worker|employer|post-graduation|\bpgwp\b/i],
    ['Refugees & humanitarian', /refugee|asylum|humanitarian|protection|removal|crisis|crises/i],
    ['Citizenship', /citizenship/i],
    ['Visitors', /visitor|\betas?\b|travel|border/i],
    ['PR & levels', /levels plan|permanent resid|admission|immigration system/i]
  ];

  /* ---------- helpers ---------- */
  const decode = s => String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
    .replace(/&#8217;|&rsquo;/g, '’').replace(/&#8216;|&lsquo;/g, '‘').replace(/&#8211;|&ndash;/g, '–').replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8220;|&ldquo;/g, '“').replace(/&#8221;|&rdquo;/g, '”').replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
  const clip = (s, n) => { s = decode(s); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; };
  const toISO = d => { const x = new Date(d); return isNaN(x) ? null : x.toISOString(); };
  const abs = (href, base) => { try { return new URL(href, base).href.split('?')[0]; } catch { return href; } };

  /* ---------- parsers (one per source) ---------- */
  function parseGcNews(json, type) {
    const label = SOURCES.gcTypes[type] || 'News release';
    return ((json && json.feed && json.feed.entry) || []).map(e => ({
      title: decode(e.title), link: abs(e.link), date: toISO(e.publishedDate), kind: label,
      source: 'IRCC', summary: clip(e.teaser, 260)
    })).filter(i => i.title && i.date);
  }

  // IRCC notices page: <li><a href="…">Notice – Title</a>&nbsp;<span class="label …">December 1, 2026</span></li>
  function parseNotices(html) {
    const out = [];
    const re = /<li>\s*<a[^>]*href="([^"]*\/immigration-refugees-citizenship\/[^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*?)<\/a>(?:\s|&nbsp;|&#160;)*<span[^>]*class="[^"]*label[^"]*"[^>]*>([^<]+)<\/span>/g;
    let m;
    while ((m = re.exec(html))) {
      const date = toISO(decode(m[3]) + ' 12:00 UTC');
      if (!date) continue;
      out.push({ title: decode(m[2]).replace(/^Notice\s*[–-]\s*/i, ''), link: abs(m[1], 'https://www.canada.ca'), date, kind: 'Notice', source: 'IRCC', summary: '' });
    }
    return out;
  }

  // Summary for a notice: the first informative paragraph of the notice page
  function noticeSummary(html) {
    html = String(html);
    const a = html.indexOf('<main'), b = html.indexOf('</main>');
    const main = a > -1 ? html.slice(a, b > a ? b : undefined) : html;
    const paras = [...main.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map(m => decode(m[1]).replace(/^[A-Z][\w .'-]{2,40},\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\s*[—–-]+\s*/, ''))   // drop "Ottawa, December 1, 2026—"
      .filter(t => t.length > 60 && !/^An immigration system that is well[- ]managed/i.test(t) && !/^(Date modified|Report a problem)/i.test(t))
      .slice(0, 4);
    const best = paras.find(t => /\d{1,3}(,|\s|&nbsp;)\d{3}|\d+(\.\d+)?\s?%|\$\s?\d/.test(t)) || paras[0] || '';   // prefer a paragraph with real figures
    return clip(best, 260);
  }

  function parseEERounds(json) {
    return ((json && json.rounds) || []).map(r => ({
      number: +r.drawNumber, date: toISO((r.drawDate || '') + 'T12:00:00Z'), name: decode(r.drawName).replace(/,\s*\d{4}-Version\s*\d+/i, ''),
      invitations: +String(r.drawSize || '').replace(/[^\d]/g, ''), crs: +String(r.drawCRS || '').replace(/[^\d]/g, '')
    })).filter(r => r.date && r.number).sort((a, b) => b.number - a.number);
  }

  // Immigrate Manitoba (WordPress API): draws become a table; other posts become news items
  function parseManitobaPosts(posts) {
    const items = [], draws = [];
    for (const p of Array.isArray(posts) ? posts : []) {
      const link = String(p.link || ''), title = decode(p.title && p.title.rendered), date = toISO((p.date_gmt || '') + 'Z');
      if (!title || !date || /\/fr\//.test(link)) continue;                                  // skip French versions
      const body = decode(p.content && p.content.rendered);
      const m = title.match(/Expression of Interest Draw #\s*(\d+)/i);
      if (m) {
        const counts = [...body.matchAll(/Letters of Advice to Apply issued:\s*([\d,]+)/gi)].map(x => +x[1].replace(/,/g, ''));
        draws.push({ number: +m[1], date, link, invitations: counts.length ? counts.reduce((a, b) => a + b, 0) : null });
      } else {
        items.push({ title, link, date, kind: 'Manitoba', source: 'Immigrate Manitoba', summary: clip((p.excerpt && p.excerpt.rendered) || body, 220) });
      }
    }
    return { items, draws: draws.sort((a, b) => b.number - a.number) };
  }

  /* ---------- importance ---------- */
  function score(item, now) {
    const text = item.title + ' ' + (item.summary || '');
    let s = TYPE_WEIGHT[item.kind] ?? 20;
    for (const [re, pts] of BOOSTS) if (re.test(text)) s += pts;
    for (const [re, pts] of PENALTIES) if (re.test(item.title)) s += pts;
    if (topicOf(item) === 'Other') s -= 15;                                         // not clearly about immigration programs
    const ageDays = (now - new Date(item.date)) / 864e5;
    s += Math.max(0, 30 - ageDays / 3);                                            // newer = a little more important
    return Math.round(s);
  }
  const topicOf = item => (TOPICS.find(([, re]) => re.test(item.title + ' ' + (item.summary || ''))) || ['Other'])[0];

  // Merge everything into the final feed the page shows
  function buildFeed({ items = [], eeDraws = [], mbDraws = [], now = Date.now(), generatedAt, sourcesOk = {} }) {
    const since = now - WINDOW_DAYS * 864e5;
    const seen = new Set(), releaseDays = new Set();
    items.filter(i => i.kind === 'News release').forEach(i => releaseDays.add(i.date.slice(0, 10)));
    const kept = items
      .filter(i => { const t = new Date(i.date).getTime(); return t >= since && t <= now + 864e5; })
      .filter(i => !(i.kind === 'Backgrounder' && releaseDays.has(i.date.slice(0, 10))))   // avoid duplicates of a same-day release
      .filter(i => { const k = i.link || i.title; if (seen.has(k)) return false; seen.add(k); return true; })
      .map(i => ({ ...i, topic: topicOf(i), score: score(i, now) }))
      .filter(i => i.score >= MIN_SCORE)
      .filter((i, _, all) => {                                                      // same day + same topic = same story: keep the stronger one
        const twin = all.find(o => o !== i && o.topic === i.topic && o.date.slice(0, 10) === i.date.slice(0, 10));
        if (!twin) return true;
        if (twin.score > i.score || (twin.score === i.score && all.indexOf(twin) < all.indexOf(i))) { if (!twin.summary && i.summary) twin.summary = i.summary; return false; }
        return true;
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    const top = [...kept].sort((a, b) => b.score - a.score).slice(0, TOP_COUNT).map(i => i.link || i.title);
    const inWindow = d => new Date(d.date).getTime() >= since;
    return {
      generatedAt: generatedAt || new Date(now).toISOString(), windowDays: WINDOW_DAYS, sourcesOk,
      top, items: kept, eeDraws: eeDraws.filter(inWindow).slice(0, 12), mbDraws: mbDraws.filter(inWindow).slice(0, 8)
    };
  }

  const api = { WINDOW_DAYS, SOURCES, parseGcNews, parseNotices, noticeSummary, parseEERounds, parseManitobaPosts, buildFeed, score, topicOf, decode };
  root.SVNews = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
