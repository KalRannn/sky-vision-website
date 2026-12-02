/* =========================================================
   Sky Vision Immigration — shared scripts for every page
   ========================================================= */
(() => {
  document.documentElement.classList.remove('no-js');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  /* ---------- Logo fallback (shows text logo if images/logo.png is missing) ---------- */
  $$('img[data-logo]').forEach(img => {
    const fail = () => { img.style.display = 'none'; if (img.nextElementSibling) img.nextElementSibling.style.display = 'flex'; };
    if (img.complete && img.naturalWidth === 0) fail();
    img.addEventListener('error', fail);
  });

  /* ---------- Mobile nav ---------- */
  const nav = $('#mainNav');
  if (nav) {
    const toggle = open => { nav.classList.toggle('open', open); document.body.style.overflow = open ? 'hidden' : ''; };
    $('#burger')?.addEventListener('click', () => toggle(true));
    $('#closeNav')?.addEventListener('click', () => toggle(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });
    $$('.dd-toggle').forEach(btn => btn.addEventListener('click', () => {
      const dd = btn.closest('.dd');
      const open = dd.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
      btn.textContent = open ? '−' : '+';
    }));
  }

  /* ---------- Generic carousel ---------- */
  // root: element with [data-carousel]; slides: elements; options for autoplay interval
  function carousel(root, slides, { interval = 7000, onChange } = {}) {
    const dotsEl = $('[data-dots]', root);
    const prev = $('[data-prev]', root);
    const next = $('[data-next]', root);
    const pauseBtn = $('[data-pause]', root);
    const nameEl = $('[data-label]', root);
    let i = 0, timer = null, paused = reduceMotion;
    const dots = slides.map((_, n) => {
      const d = document.createElement('button');
      d.className = 'dot';
      d.type = 'button';
      d.setAttribute('aria-label', `Go to slide ${n + 1}`);
      d.addEventListener('click', () => { go(n); restart(); });
      dotsEl?.appendChild(d);
      return d;
    });
    function go(n) {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle('active', k === i));
      dots.forEach((d, k) => { d.classList.toggle('active', k === i); d.setAttribute('aria-current', k === i); });
      if (nameEl) nameEl.textContent = slides[i].dataset.name || '';
      onChange?.(i);
    }
    function restart() { clearInterval(timer); if (!paused) timer = setInterval(() => go(i + 1), interval); }
    function setPaused(p) { paused = p; if (pauseBtn) pauseBtn.textContent = paused ? 'Play' : 'Pause'; restart(); }
    prev?.addEventListener('click', () => { go(i - 1); restart(); });
    next?.addEventListener('click', () => { go(i + 1); restart(); });
    pauseBtn?.addEventListener('click', () => setPaused(!paused));
    // swipe
    let x0 = null;
    root.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 45) { go(i + (dx < 0 ? 1 : -1)); restart(); }
      x0 = null;
    });
    setPaused(paused);
    go(0);
    return { go: n => { go(n); restart(); }, pause: () => setPaused(true) };
  }

  // Home hero
  const hero = $('[data-carousel="hero"]');
  if (hero) carousel(hero, $$('.hero-slide', hero), { interval: 6500 });

  // Service sliders (home overview + services page)
  $$('[data-carousel="services"]').forEach(root => {
    const slides = $$('.svc-slide', root);
    const tabs = $$('.tab', root);
    const c = carousel(root, slides, {
      interval: Number(root.dataset.interval) || 7000,
      onChange: i => {
        tabs.forEach((t, k) => { t.classList.toggle('active', k === i); t.setAttribute('aria-selected', k === i); });
        // keep the active tab visible when the tab row scrolls sideways (phones)
        const t = tabs[i], row = t && t.parentElement;
        if (row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: t.offsetLeft - row.offsetLeft - 18, behavior: 'smooth' });
      }
    });
    tabs.forEach((t, k) => t.addEventListener('click', () => c.go(k)));
    // services.html#study etc. opens that service and pauses so it can be read
    const openFromHash = () => {
      const k = slides.findIndex(s => s.id === location.hash.slice(1));
      if (k > -1) { c.go(k); c.pause(); root.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
    if (root.dataset.hash !== undefined) { openFromHash(); window.addEventListener('hashchange', openFromHash); }
  });

  /* ---------- News category filter ---------- */
  const filter = $('[data-filter]');
  if (filter) {
    const chips = $$('.tab', filter);
    const posts = $$('article[data-cat]');
    chips.forEach(chip => chip.addEventListener('click', () => {
      const on = !chip.classList.contains('active');
      chips.forEach(c => c.classList.remove('active'));
      chip.classList.toggle('active', on);
      posts.forEach(p => p.classList.toggle('hidden', on && p.dataset.cat !== chip.dataset.cat));
    }));
  }

  /* ---------- Consultation request summary ---------- */
  const form = $('form.request');
  if (form) {
    const out = $('.summary', form);
    const pre = $('pre', out);
    form.addEventListener('submit', e => {
      e.preventDefault();
      let ok = true;
      $$('[required]', form).forEach(f => {
        const bad = !f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value));
        f.closest('.field').classList.toggle('err', bad);
        if (bad) ok = false;
      });
      if (!ok) { $('.field.err input', form)?.focus(); return; }
      const v = name => form.elements[name].value.trim() || '—';
      const text =
`Consultation request — SKY VISION IMMIGRATION

Name: ${v('name')}
Phone / WhatsApp: ${v('phone')}
Email: ${v('email')}
Service: ${v('service')}
Preferred date: ${v('date')}

About my goal:
${v('goal')}`;
      pre.textContent = text;
      const mail = $('[data-mail]', out);
      mail.href = `mailto:${mail.dataset.mail}?subject=${encodeURIComponent('Consultation request — ' + v('name'))}&body=${encodeURIComponent(text)}`;
      out.classList.add('show');
      out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('[data-copy]', form)?.addEventListener('click', async e => {
      try { await navigator.clipboard.writeText(pre.textContent); e.target.textContent = 'Copied ✓'; }
      catch { e.target.textContent = 'Select the text above to copy'; }
      setTimeout(() => { e.target.textContent = 'Copy summary'; }, 2500);
    });
  }

  /* ---------- Reveal on scroll ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { threshold: .1 });
    $$('.reveal').forEach(el => io.observe(el));
  } else {
    $$('.reveal').forEach(el => el.classList.add('in'));
  }

  $$('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });
})();
