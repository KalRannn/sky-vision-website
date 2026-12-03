/* =========================================================
   Sky Vision Immigration — Latest News page
   1. Loads data/news.json (refreshed every 6 hours by GitHub Actions)
   2. If that file is missing or more than 30 hours old, it also reads
      IRCC's news feed and Express Entry draws directly, so the page
      stays current anywhere the site is hosted.
   ========================================================= */
(() => {
  const N = window.SVNews;
  const $ = (s, el = document) => el.querySelector(s);
  const root = $('#news-app');
  if (!root || !N) return;

  const STALE_HOURS = 30, PAGE = 12;   // the updater saves at least once a day
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '#';
  const fmt = (d, opts = { year: 'numeric', month: 'short', day: 'numeric' }) => new Date(d).toLocaleDateString('en-CA', opts);
  const fmtTime = d => new Date(d).toLocaleString('en-CA', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };
  const els = { status: $('#news-updated'), top: $('#news-top'), ee: $('#ee-draws'), mb: $('#mb-draws'), chips: $('#news-chips'),
                list: $('#news-list'), more: $('#news-more'), empty: $('#news-empty') };

  async function getJSON(url, opts) { const r = await fetch(url, opts); if (!r.ok) throw new Error(r.status); return r.json(); }

  async function load() {
    let feed = null;
    try { feed = await getJSON('data/news.json?t=' + Date.now(), { cache: 'no-store' }); } catch { /* not generated yet */ }
    const stale = !feed || (Date.now() - new Date(feed.generatedAt)) > STALE_HOURS * 36e5;
    let live = false;
    if (stale) {
      const types = Object.keys(N.SOURCES.gcTypes);
      const res = await Promise.allSettled([...types.map(t => getJSON(N.SOURCES.gcNews(t)).then(j => N.parseGcNews(j, t))),
                                            getJSON(N.SOURCES.eeRounds).then(N.parseEERounds)]);
      const ok = res.filter(r => r.status === 'fulfilled');
      if (ok.length) {
        live = true;
        const items = [...(feed ? feed.items : []), ...res.slice(0, types.length).flatMap(r => r.status === 'fulfilled' ? r.value : [])];
        const ee = res[types.length];
        feed = N.buildFeed({ items, eeDraws: ee.status === 'fulfilled' ? ee.value : (feed ? feed.eeDraws : []), mbDraws: feed ? feed.mbDraws : [],
                             sourcesOk: feed ? feed.sourcesOk : {} });
      }
    }
    if (!feed) throw new Error('No news sources could be reached');
    render(feed, live);
  }

  /* ---------- rendering ---------- */
  const badge = i => `<span class="badge${i.kind === 'News release' ? ' gold' : ''}">${esc(i.kind)}</span>`;
  const readLink = i => `<a class="text-link" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener">Read on ${esc(host(i.link))} ↗</a>`;

  function render(feed, live) {
    // when it was last checked
    const missing = Object.entries(feed.sourcesOk || {}).filter(([, v]) => !v).map(([k]) => k);
    els.status.innerHTML = `<span class="live-dot" aria-hidden="true"></span> Updates automatically from official sources · last checked ${esc(fmtTime(live ? Date.now() : feed.generatedAt))}`
      + (missing.length ? ` <span class="muted">(some sources were unavailable at the last check)</span>` : '');

    // most important
    const byKey = new Map(feed.items.map(i => [i.link || i.title, i]));
    const top = (feed.top || []).map(k => byKey.get(k)).filter(Boolean);
    els.top.innerHTML = top.length ? top.map(i => `
      <article class="news-card">
        <div class="news-card-top">${badge(i)}<span class="topic">${esc(i.topic)}</span></div>
        <h3><a href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener">${esc(i.title)}</a></h3>
        <div class="news-date">📅 ${esc(fmt(i.date, { year: 'numeric', month: 'long', day: 'numeric' }))}</div>
        <p>${esc(i.summary || 'Read the full announcement for details on who it affects and what to do next.')}</p>
        ${readLink(i)}
      </article>`).join('') : '<p class="muted">No major announcements in the last 3 months.</p>';

    // Express Entry draws
    els.ee.innerHTML = feed.eeDraws.length ? `<div class="table-wrap"><table class="draws"><thead><tr><th>Date</th><th>Draw</th><th class="num"><span class="l">Invitations</span><span class="s">Invites</span></th><th class="num"><span class="l">Lowest CRS</span><span class="s">CRS</span></th></tr></thead><tbody>
      ${feed.eeDraws.slice(0, 8).map(d => `<tr><td class="nowrap">${esc(fmt(d.date, { month: 'short', day: 'numeric' }))}</td><td>${esc(d.name)}</td><td class="num">${esc((d.invitations || 0).toLocaleString('en-CA'))}</td><td class="num"><b>${esc(d.crs || '—')}</b></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">No Express Entry draws in the last 3 months.</p>';

    // Manitoba draws
    els.mb.innerHTML = feed.mbDraws.length ? `<div class="table-wrap"><table class="draws"><thead><tr><th>Date</th><th>Draw</th><th class="num"><span class="l">Invitations</span><span class="s">Invites</span></th></tr></thead><tbody>
      ${feed.mbDraws.slice(0, 6).map(d => `<tr><td class="nowrap">${esc(fmt(d.date, { month: 'short', day: 'numeric' }))}</td><td><a href="${esc(safeUrl(d.link))}" target="_blank" rel="noopener">EOI draw #${esc(d.number)}</a></td><td class="num">${d.invitations ? esc(d.invitations.toLocaleString('en-CA')) : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Manitoba draws appear here after the automatic update runs on GitHub.</p>';

    // all updates + topic filter
    const topics = [...new Set(feed.items.map(i => i.topic))];
    let topic = '', shown = PAGE;
    els.chips.innerHTML = topics.length > 1 ? topics.map(t => `<button class="tab" type="button" data-topic="${esc(t)}">${esc(t)}</button>`).join('') : '';
    els.chips.onclick = e => {
      const b = e.target.closest('.tab'); if (!b) return;
      const on = !b.classList.contains('active');
      els.chips.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      b.classList.toggle('active', on); topic = on ? b.dataset.topic : ''; shown = PAGE; drawList();
    };
    els.more.onclick = () => { shown += PAGE; drawList(); };
    function drawList() {
      const list = feed.items.filter(i => !topic || i.topic === topic);
      els.list.innerHTML = list.slice(0, shown).map(i => `
        <li class="tl-item">
          <time datetime="${esc(i.date)}">${esc(fmt(i.date, { month: 'short', day: 'numeric' }))}<small>${esc(fmt(i.date, { year: 'numeric' }))}</small></time>
          <div>
            <div class="news-card-top">${badge(i)}<span class="topic">${esc(i.topic)}</span></div>
            <a class="tl-title" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener">${esc(i.title)}</a>
            ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
          </div>
        </li>`).join('');
      els.more.hidden = list.length <= shown;
      els.empty.hidden = list.length > 0;
    }
    drawList();
  }

  load().catch(err => {
    console.error('Latest News could not load:', err);
    els.status.innerHTML = 'The latest news couldn’t load right now. Please refresh in a moment, or visit <a class="text-link" href="https://www.canada.ca/en/immigration-refugees-citizenship/news.html" target="_blank" rel="noopener">IRCC’s newsroom</a>.';
    [els.top, els.ee, els.mb, els.list].forEach(e => { e.innerHTML = ''; });
  });
})();
