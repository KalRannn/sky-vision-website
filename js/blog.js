/* =========================================================
   SkyVision Immigration — blog powered by a Google Sheet
   Reads the sheet's "Publish to web" CSV link (see js/blog-config.js)
   List view:    blog.html
   Single post:  blog.html?post=the-post-slug
   ========================================================= */
(() => {
  const CFG = Object.assign({ sheetCsvUrl: '', postsPerPage: 9, author: 'SkyVision Immigration', authorPhoto: '', authorTitle: '' }, window.SKYVISION_BLOG || {});
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#blog-app');
  if (!app) return;

  /* ---------- helpers ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bold = s => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'post';
  const LEAF = '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#c49a3c" d="M32 4l4.5 10 6-4-1.5 12 9-5-2 8 8 1-6 7 3 3-12 2 1 8h-7l-1 12h-4l-1-12h-7l1-8-12-2 3-3-6-7 8-1-2-8 9 5-1.5-12 6 4z"/></svg>';

  // CSV parser that handles quotes, commas and line breaks inside cells
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ''));
  }

  // Accepts 2026-12-01, 12/1/2026 (US), 1/12/2026 when the day is > 12, or text dates
  function parseDate(v) {
    v = (v || '').trim(); if (!v) return null;
    let m;
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(+m[1], m[2] - 1, +m[3]);
    if ((m = v.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/))) {
      let a = +m[1], b = +m[2];
      return a > 12 ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b);
    }
    const d = new Date(v); return isNaN(d) ? null : d;
  }
  const fmtDate = d => d ? d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';

  // Photo column: a full image link, a Google Drive share link, or a file name in images/blog/
  function photoUrl(v) {
    v = (v || '').trim(); if (!v) return '';
    const m = v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/);
    if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1600`;
    if (/^https?:\/\//i.test(v)) return v;
    return 'images/blog/' + v.replace(/^\/+/, '');
  }

  // Text inside a post: **bold**, [link text](https://…) and plain https:// links
  function inline(s) {
    const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;
    let out = '', last = 0, m;
    while ((m = re.exec(s))) {
      out += bold(esc(s.slice(last, m.index)));
      const url = m[2] || m[3], label = m[1] || m[3];
      out += `<a href="${esc(url)}" target="_blank" rel="noopener">${bold(esc(label))}</a>`;
      last = re.lastIndex;
    }
    return out + bold(esc(s.slice(last)));
  }

  // Post body: every line is a paragraph · "## " = heading · "- " = bullet point
  function formatBody(text) {
    let html = '', list = null;
    const flush = () => { if (list) { html += '<ul>' + list.map(li => `<li>${inline(li)}</li>`).join('') + '</ul>'; list = null; } };
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      const line = raw.trim(); let m;
      if (!line) { flush(); continue; }
      if ((m = line.match(/^#{1,3}\s+(.*)/))) { flush(); html += `<h2>${inline(m[1])}</h2>`; continue; }
      if ((m = line.match(/^[-•*]\s+(.*)/))) { (list = list || []).push(m[1]); continue; }
      flush(); html += `<p>${inline(line)}</p>`;
    }
    flush(); return html;
  }
  const plain = t => String(t || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/^\s*(#{1,3}|[-•*])\s+/gm, '').replace(/\s+/g, ' ').trim();
  const readTime = t => Math.max(1, Math.round(plain(t).split(' ').length / 200));

  /* ---------- turn sheet rows into posts ---------- */
  function toPosts(rows, sample) {
    if (!rows.length) return [];
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i > -1) return i; } return -1; };
    const C = { pub: col('publish', 'published', 'show'), date: col('date'), title: col('title'), cat: col('category'),
                sum: col('summary', 'excerpt'), photo: col('photo', 'image', 'photo link'), body: col('post', 'body', 'text', 'content') };
    const get = (r, k) => (C[k] > -1 ? (r[C[k]] || '') : '').trim();
    const seen = {};
    return rows.slice(1).map((r, row) => {
      const title = get(r, 'title'); if (!title) return null;
      if (!sample && C.pub > -1 && !/^(yes|y|true|1|x|✓|✔)$/i.test(get(r, 'pub'))) return null;
      const date = parseDate(get(r, 'date'));
      let slug = slugify(title); seen[slug] = (seen[slug] || 0) + 1; if (seen[slug] > 1) slug += '-' + seen[slug];
      const body = get(r, 'body');
      const summary = get(r, 'sum') || (plain(body).slice(0, 170).replace(/\s+\S*$/, '') + (plain(body).length > 170 ? '…' : ''));
      return { title, slug, date, body, summary, cat: get(r, 'cat') || 'News', author: CFG.author, photo: photoUrl(get(r, 'photo')), row };
    }).filter(Boolean)
      // newest first; a post with no date yet (just published) goes on top, then sheet order (lower rows = newer)
      .sort((a, b) => (!a.date - !b.date) * -1 || (b.date || 0) - (a.date || 0) || b.row - a.row);
  }

  /* ---------- building blocks ---------- */
  const cover = (p, cls = '') => p.photo
    ? `<div class="cover ${cls}"><img src="${esc(p.photo)}" alt="" loading="lazy" onerror="this.remove()">${LEAF}</div>`
    : `<div class="cover cover-blank ${cls}">${LEAF}</div>`;
  const link = p => `blog.html?post=${encodeURIComponent(p.slug)}`;
  const meta = p => `<div class="meta">${p.date ? `<span>📅 ${fmtDate(p.date)}</span>` : ''}${CFG.authorPhoto ? `<span class="author-chip"><img src="${esc(CFG.authorPhoto)}" alt="" width="22" height="22">${esc(p.author)}</span>` : `<span>✍️ ${esc(p.author)}</span>`}<span>⏱ ${readTime(p.body)} min read</span></div>`;
  const card = (p, featured) => `
    <article class="post${featured ? ' featured' : ''}">
      <a href="${link(p)}" class="cover-link" tabindex="-1" aria-hidden="true">${cover(p)}</a>
      <div class="post-text">
        <div class="eyebrow">${esc(p.cat)}</div>
        <h3 class="post-title"><a href="${link(p)}">${esc(p.title)}</a></h3>
        ${meta(p)}
        <p>${esc(p.summary)}</p>
        <a class="text-link" href="${link(p)}">Read this post →</a>
      </div>
    </article>`;

  const els = { list: $('#blog-list'), article: $('#blog-article'), grid: $('#blog-grid'), featured: $('#blog-featured'), cats: $('#blog-cats'),
                search: $('#blog-search'), more: $('#blog-more'), empty: $('#blog-empty'), notice: $('#blog-notice'), status: $('#blog-status'),
                heroTitle: $('#hero-title'), heroSub: $('#hero-sub'), heroKicker: $('#hero-kicker'), crumb: $('#hero-crumb') };

  /* ---------- list view ---------- */
  function renderList(posts) {
    let cat = '', query = '', shown = CFG.postsPerPage;
    const cats = [...new Set(posts.map(p => p.cat))].sort();
    els.cats.innerHTML = cats.length > 1 ? cats.map(c => `<button class="tab" type="button" data-cat="${esc(c)}">${esc(c)}</button>`).join('') : '';
    els.cats.addEventListener('click', e => {
      const b = e.target.closest('.tab'); if (!b) return;
      const on = !b.classList.contains('active');
      els.cats.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      b.classList.toggle('active', on); cat = on ? b.dataset.cat : ''; shown = CFG.postsPerPage; draw();
    });
    els.search.addEventListener('input', () => { query = els.search.value.trim().toLowerCase(); shown = CFG.postsPerPage; draw(); });
    els.more.addEventListener('click', () => { shown += CFG.postsPerPage; draw(); });

    function draw() {
      const match = posts.filter(p => (!cat || p.cat === cat) &&
        (!query || (p.title + ' ' + p.cat + ' ' + p.summary + ' ' + plain(p.body)).toLowerCase().includes(query)));
      const filtering = cat || query;
      const [first, ...rest] = match;
      els.featured.innerHTML = !filtering && first ? card(first, true) : '';
      const gridPosts = filtering ? match : rest;
      els.grid.innerHTML = gridPosts.slice(0, shown).map(p => card(p)).join('');
      els.more.hidden = gridPosts.length <= shown;
      els.empty.hidden = match.length > 0;
      els.empty.innerHTML = posts.length ? 'No posts match your search. <button type="button" class="text-link" id="blog-clear">Show all posts</button>'
                                         : 'No posts have been published yet — check back soon.';
      $('#blog-clear')?.addEventListener('click', () => { els.search.value = ''; query = ''; cat = ''; els.cats.querySelectorAll('.tab').forEach(t => t.classList.remove('active')); draw(); });
    }
    draw();
  }

  /* ---------- single post view ---------- */
  function renderArticle(posts, slug) {
    const p = posts.find(x => x.slug === slug);
    els.list.hidden = true; els.article.hidden = false;
    if (!p) {
      els.article.innerHTML = `<div class="prose"><h2>We couldn’t find that post</h2><p>It may have been renamed or removed.</p><p><a class="text-link" href="blog.html">← Back to all posts</a></p></div>`;
      return;
    }
    document.title = `${p.title} — SkyVision Immigration`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', p.summary);
    els.heroKicker.textContent = p.cat;
    els.heroTitle.textContent = p.title;
    els.heroSub.innerHTML = [p.date && fmtDate(p.date), esc(p.author), `${readTime(p.body)} min read`].filter(Boolean).join(' · ');
    els.crumb.innerHTML = `<a href="blog.html">Blog</a><span>/</span>${esc(p.cat)}`;
    const more = posts.filter(x => x !== p).sort((a, b) => (b.cat === p.cat) - (a.cat === p.cat)).slice(0, 3);
    els.article.innerHTML = `
      <div class="article-layout">
        <div>
          ${p.photo ? cover(p, 'article-cover') : ''}
          <div class="prose">${formatBody(p.body)}</div>
          <div class="article-foot">
            <p class="disclaimer">General information only — not legal advice. Immigration rules change often; confirm current requirements on <a href="https://www.canada.ca/en/services/immigration-citizenship.html" target="_blank" rel="noopener">canada.ca</a> and book a consultation for advice on your situation.</p>
            <div class="article-actions">
              <a class="text-link" href="blog.html">← Back to all posts</a>
              <button class="btn btn-outline" type="button" id="share-post">Copy link to this post</button>
            </div>
          </div>
        </div>
        <aside class="article-side">
          <div class="white-card">
            ${CFG.authorPhoto ? `<div class="author-card"><img src="${esc(CFG.authorPhoto)}" alt="${esc(p.author)}" width="64" height="64"><div><small>Written by</small><b>${esc(p.author)}</b><small>${esc(CFG.authorTitle)}</small></div></div>` : ''}
            <h3>Questions about this?</h3>
            <p>Talk it through with us and leave with a clear plan for your situation.</p>
            <a href="consultation.html" class="btn btn-gold btn-block">Book a Consultation →</a>
          </div>
        </aside>
      </div>
      ${more.length ? `<div class="more-posts"><h3 class="serif">More from the blog</h3><div class="grid3 news-grid">${more.map(x => card(x)).join('')}</div></div>` : ''}`;
    $('#share-post').addEventListener('click', async e => {
      try {
        if (navigator.share) await navigator.share({ title: p.title, url: location.href });
        else { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Link copied ✓'; }
      } catch { /* share sheet closed */ }
    });
  }

  /* ---------- load ---------- */
  /* ---------- where to read the sheet ----------
     Best: the sheet's normal share link (…/spreadsheets/d/<id>/edit…) with
     "Anyone with the link can view". The blog then reads the live sheet,
     so new posts appear right away and every visitor sees the same version.
     Also works: the "Publish to web" CSV link (…/d/e/…/pub?output=csv), which
     Google refreshes every few minutes. */
  function sheetUrl() {
    const u = String(CFG.sheetCsvUrl || '').trim();
    const m = u.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);   // a normal link (not /d/e/…)
    const base = m ? `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(CFG.sheetTab || 'Posts')}` : u;
    return base + (base.includes('?') ? '&' : '?') + 't=' + Date.now();
  }

  // Only for a "Publish to web" link (Google can briefly serve an older copy of it):
  // if a visitor clicks a post from the list and that copy doesn't have it yet,
  // open it from what they just saw. The normal share link reads the live sheet,
  // so it never needs this, and unticking Publish takes effect on the next refresh.
  const liveSheet = () => /docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(String(CFG.sheetCsvUrl || ''));
  const CACHE_KEY = 'svblog:last', CACHE_MIN = 5;
  const readCache = () => { try { const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null'); return c && Date.now() - c.t < CACHE_MIN * 6e4 ? c.csv : null; } catch { return null; } };
  const writeCache = csv => { try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), csv })); } catch { /* private mode */ } };

  async function load() {
    const slug = new URLSearchParams(location.search).get('post');
    const sample = !CFG.sheetCsvUrl;
    try {
      let posts;
      if (sample) posts = toPosts(parseCSV(window.SKYVISION_SAMPLE_CSV || ''), true);
      else {
        const res = await fetch(sheetUrl(), { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const csv = await res.text();
        if (/^\s*</.test(csv)) throw new Error('The sheet link did not return the posts — check it is shared or published (see HOW-TO-POST-ON-THE-BLOG.txt)');
        posts = toPosts(parseCSV(csv), false);
        if (liveSheet()) { try { sessionStorage.removeItem(CACHE_KEY); } catch { /* private mode */ } }
        else {
          const cached = readCache(), cachedPosts = cached ? toPosts(parseCSV(cached), false) : [];
          const missingPost = slug && !posts.some(p => p.slug === slug) && cachedPosts.some(p => p.slug === slug);
          if (missingPost) posts = cachedPosts;   // that copy is older than the list the visitor just clicked from
          else writeCache(csv);
        }
      }
      els.status.hidden = true;
      if (sample) {
        els.notice.hidden = false;
        els.notice.innerHTML = '<b>Sample posts.</b> These show the design only. Connect your Google Sheet in <code>js/blog-config.js</code> to show real posts (see HOW-TO-POST-ON-THE-BLOG.txt).';
      }
      slug ? renderArticle(posts, slug) : renderList(posts);
    } catch (err) {
      console.error('Blog could not load posts:', err);
      els.status.hidden = false;
      els.status.innerHTML = 'Posts couldn’t load right now. Please refresh the page in a moment.';
      els.list.hidden = true;
    }
  }
  load();
})();
