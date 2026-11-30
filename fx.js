// Feel: game sounds, Full Steam, toasts and combos, top bar, title letters, ice bursts, counters.
(() => {
  const tr = (k, ...a) => (window.SiteI18n ? SiteI18n.t(k) : k).replace(/\{(\d)\}/g, (m, i) => a[i]);
  // Hovered things glide back to rest with a soft spring instead of snapping.
  const settle = (el, ms = 620) => {
    const from = el.style.transform;
    el.style.transform = '';
    if (!from || !el.animate) return;
    el._settle?.cancel();
    el._settle = el.animate([{ transform: from }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.3,1.35,.5,1)' });
  };
  const unsettle = (el) => { if (el._settle) { el._settle.cancel(); el._settle = null; } };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const fine = matchMedia('(pointer: fine)').matches;

  // ---------- Sound: the game's own .wav files ----------
  const SFX = ['ice_break_0', 'ice_break_1', 'ice_break_2', 'ice_big_0', 'ice_big_1', 'ice_hit_0', 'ice_hit_1', 'click', 'tick', 'buy',
    'coin_0', 'land_0', 'jingle_zone', 'jingle_combo', 'pluck_0', 'pluck_1'];
  let ctx = null, on = false;
  const buffers = {};
  function loadAll() {
    SFX.forEach((n) => {
      if (buffers[n]) return;
      buffers[n] = 'loading';
      fetch(`sfx/${n}.wav`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[n] = buf; }).catch(() => { delete buffers[n]; });
    });
  }
  function play(name, vol = 0.7, rate = 1) {
    if (!on || !ctx) return;
    const buf = buffers[name];
    if (!buf || buf === 'loading') return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = vol;
    src.connect(g).connect(ctx.destination); src.start();
  }
  const pick = (arr) => arr[Math.random() * arr.length | 0];
  const soundBtns = [...document.querySelectorAll('[data-sound]')];
  function setSound(v) {
    on = v;
    if (on) {
      try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); loadAll(); } catch (e) { on = false; }
    }
    soundBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.label').textContent = on ? tr('Sound on') : tr('Sound');
    });
    try { localStorage.setItem('ib-sound', on ? '1' : '0'); } catch (e) { /* storage blocked */ }
  }
  soundBtns.forEach((b) => b.addEventListener('click', () => { setSound(!on); if (on) setTimeout(() => play('coin_0', 0.6), 250); }));
  let wanted = false;
  try { wanted = localStorage.getItem('ib-sound') === '1'; } catch (e) { /* ignore */ }
  if (wanted) window.addEventListener('pointerdown', () => { if (!on) setSound(true); }, { once: true });

  // ---------- Toasts over the sea ----------
  const toast = $('toast');
  let toastTimer = 0;
  function say(text, small) {
    if (!toast) return;
    toast.innerHTML = (small ? `<small>${small}</small>` : '') + text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1600);
  }

  // ---------- Demo events: break sounds, combos, rescues, new seas ----------
  const ZONES = ['Quiet Bay', 'Ice Fields', 'Pack Ice', 'Polar Night', 'Ice Giants', 'North Pole'].map((n) => tr(n));
  let combo = 0, comboTimer = 0, firstZone = true;
  window.addEventListener('ib-break', (e) => {
    const { kind, total } = e.detail;
    if (kind >= 2) play(pick(['ice_big_0', 'ice_big_1']), 0.75, 0.95 + Math.random() * 0.1);
    else play(pick(['ice_break_0', 'ice_break_1', 'ice_break_2']), 0.6, 0.9 + Math.random() * 0.2);
    combo++;
    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => { combo = 0; }, 1300);
    if (combo === 3 || combo === 5 || combo === 8 || combo === 12) { say(tr('Combo ×{0}', combo), tr('Ice streak')); play('jingle_combo', 0.55); }
    else if ([10, 25, 50, 100, 200].includes(total)) { say(tr('{0} floes', total), tr('Milestone')); play('coin_0', 0.7); }
  });
  window.addEventListener('ib-rescue', (e) => {
    play(pick(['pluck_0', 'pluck_1']), 0.7);
    setTimeout(() => play('land_0', 0.5), 120);
    if (e.detail.full) say(tr('Deck is full'), tr('Six penguins aboard'));
    else if (e.detail.total === 1) say(tr('Penguin aboard!'), tr('Rescue'));
  });
  window.addEventListener('ib-zone', (e) => {
    if (firstZone) { firstZone = false; return; }
    const z = e.detail.zone;
    say(ZONES[z], tr('Sea {0} of 6', z + 1));
    play('jingle_zone', 0.6);
  });

  // ---------- Full Steam (hold) ----------
  const steam = $('steam');
  if (steam) {
    const set = (v) => window.icebreakerDemo && window.icebreakerDemo.setSteam(v);
    steam.addEventListener('pointerdown', (e) => { steam.setPointerCapture(e.pointerId); set(true); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => steam.addEventListener(t, () => set(false)));
    steam.addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } });
    steam.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') set(false); });
    window.addEventListener('ib-steam', (e) => {
      steam.classList.toggle('on', e.detail.on);
      steam.setAttribute('aria-pressed', String(e.detail.on));
      if (e.detail.on) play('tick', 0.6, 0.8);
    });
  }
  $('hud-zone')?.addEventListener('click', () => $('voyage').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }));

  // ---------- Ice burst from any button, magnetic hover ----------
  function burst(x, y, n = 9, spread = 70) {
    if (reduce) return;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('span');
      el.className = 'burst';
      el.style.left = x + 'px'; el.style.top = y + 'px';
      document.body.appendChild(el);
      const a = Math.random() * Math.PI * 2, d = spread * (0.4 + Math.random() * 0.6);
      el.animate([
        { transform: 'translate(-50%,-50%) rotate(0) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 30}px)) rotate(${(Math.random() - 0.5) * 540}deg) scale(0.3)`, opacity: 0 },
      ], { duration: 600 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => el.remove();
    }
  }
  const CLICKY = '.btn, .round, .topic, .stop, .sound-btn, .chip.link, .to-top, .car-ctrl button, .stamp, .toplinks a, .brand';
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest(CLICKY);
    if (!t || t.disabled) return;
    burst(e.clientX, e.clientY, t.classList.contains('btn-primary') ? 12 : 7);
    if (t.matches('.round[data-d="1"]')) play('buy', 0.6);
    else if (t.matches('.round[data-d="-1"]')) play('tick', 0.6);
    else if (t.matches('.stamp')) play('land_0', 0.6);
    else if (!t.matches('[data-sound]')) play('click', 0.5);
  });
  if (fine && !reduce) {
    document.querySelectorAll('.btn').forEach((b) => {
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        unsettle(b);
        b.style.transform = `translate(${dx * 0.18}px, ${dy * 0.3}px)`;
      });
      b.addEventListener('pointerleave', () => settle(b));
    });
  }

  // ---------- Title letters crack when tapped ----------
  document.querySelectorAll('.hero h1 .ch').forEach((ch, i) => {
    ch.addEventListener('click', (e) => {
      ch.classList.remove('hit'); void ch.offsetWidth; ch.classList.add('hit');
      play(pick(['ice_hit_0', 'ice_hit_1']), 0.7, 0.85 + i * 0.04);
      burst(e.clientX, e.clientY, 8, 55);
    });
  });

  // ---------- Top bar: show after the hero, scroll spy, reading boat ----------
  const bar = $('topbar');
  const hero = document.querySelector('.hero');
  if (bar && hero) {
    new IntersectionObserver(([e]) => bar.classList.toggle('show', !e.isIntersecting), { rootMargin: '-80px 0px 0px 0px' }).observe(hero);
    const links = [...bar.querySelectorAll('[data-spy]')];
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((l) => l.classList.toggle('on', l.dataset.spy === en.target.id));
        const on = links.find((l) => l.dataset.spy === en.target.id);
        // Scroll only the link strip sideways. scrollIntoView would also scroll the page,
        // which on phones cancels a smooth "back to the top" halfway.
        const strip = on?.parentElement;
        if (on && strip && strip.scrollWidth > strip.clientWidth) {
          const l = on.offsetLeft - strip.offsetLeft, r = l + on.offsetWidth;
          if (l < strip.scrollLeft) strip.scrollLeft = l - 8;
          else if (r > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = r - strip.clientWidth + 8;
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((l) => { const s = $(l.dataset.spy); if (s) spy.observe(s); });
    const fill = $('voyage-fill'), boat = $('mini-boat');
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
      // The bar ends exactly under the boat's middle; the boat stays inside the bar at both ends.
      const at = `calc(${p * 100}% + ${(0.5 - p) * 26}px)`;
      fill.style.width = at;
      boat.style.left = at;
    };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    onScroll();
  }
  // Back to the top with our own animation: the browser's smooth scroll can get cut short on phones.
  $('to-top')?.addEventListener('click', () => {
    if (reduce) { scrollTo(0, 0); return; }
    const from = scrollY, dur = Math.min(1400, 500 + from * 0.08), t0 = performance.now();
    let stop = false;
    const cancel = () => { stop = true; };
    addEventListener('wheel', cancel, { once: true, passive: true });
    addEventListener('touchstart', cancel, { once: true, passive: true });
    const step = (now) => {
      if (stop) return;
      const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      scrollTo(0, from * (1 - e));
      if (k < 1) requestAnimationFrame(step);
      else { removeEventListener('wheel', cancel); removeEventListener('touchstart', cancel); }
    };
    requestAnimationFrame(step);
  });

  // ---------- Numbers: count up once, tilt on hover ----------
  const fmt = (n) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');
  const stats = [...document.querySelectorAll('.stat b[data-count]')];
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        const el = en.target, to = +el.dataset.count;
        if (!to) return;
        const t0 = performance.now();
        const tick = (now) => {
          const k = Math.min(1, (now - t0) / 1100);
          el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    stats.forEach((s) => io.observe(s));
  }
  if (fine && !reduce) {
    document.querySelectorAll('.stat, .stamp, .feature').forEach((c) => {
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        unsettle(c);
        c.style.transform = `perspective(700px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateY(-3px)`;
      });
      c.addEventListener('pointerleave', () => settle(c));
    });
  }
  document.querySelector('.stamp')?.addEventListener('click', (e) => {
    const s = e.currentTarget;
    s.classList.remove('pressed'); void s.offsetWidth; s.classList.add('pressed');
  });

  // ---------- Blocks below the fold rise in as they arrive ----------
  // Only blocks that start below the screen are hidden in advance, so nothing that is already
  // visible ever jumps; the reveal fades and rises together, staggered within one batch.
  if (!reduce && 'IntersectionObserver' in window && Element.prototype.animate) {
    const els = [...document.querySelectorAll('.sec-head, .stat, .route-wrap, .dock, .upg, .track, .feature, .mail, .faq details, .composer, .stamp, .policy')];
    const below = els.filter((el) => el.getBoundingClientRect().top > innerHeight);
    below.forEach((el) => el.classList.add('pre-reveal'));
    const io2 = new IntersectionObserver((entries) => {
      let k = 0;
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io2.unobserve(en.target);
        const el = en.target;
        el.classList.remove('pre-reveal');
        el.animate([{ opacity: 0, translate: '0 26px' }, { opacity: 1, translate: '0 0' }],
          { duration: 700, delay: Math.min(k++, 6) * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
    }, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
    below.forEach((el) => io2.observe(el));
  }

  // ---------- FAQ: answers slide open and closed instead of jumping ----------
  document.querySelectorAll('.faq details').forEach((d) => {
    const sum = d.querySelector('summary'), body = d.querySelector('p');
    let anim = null;
    sum.addEventListener('click', (e) => {
      if (reduce) return;
      e.preventDefault();
      const start = d.offsetHeight;
      if (anim) anim.cancel();
      const opening = !d.open || d.classList.contains('closing');
      d.classList.remove('closing');
      d.open = true;
      const full = d.offsetHeight, closed = sum.offsetHeight + (d.offsetHeight - d.clientHeight);
      const end = opening ? full : closed;
      d.classList.add('anim');
      if (!opening) d.classList.add('closing');
      anim = d.animate({ height: [start + 'px', end + 'px'] }, { duration: opening ? 460 : 340, easing: 'cubic-bezier(.22,1,.36,1)' });
      if (body) body.animate(opening
        ? { opacity: [0, 1], transform: ['translateY(-8px)', 'translateY(0)'] }
        : { opacity: [1, 0], transform: ['translateY(0)', 'translateY(-6px)'] },
        { duration: opening ? 420 : 240, easing: 'ease-out', fill: 'forwards' });
      anim.onfinish = () => {
        if (!opening) d.open = false;
        d.classList.remove('anim', 'closing');
        if (body) body.getAnimations().forEach((a) => a.cancel());
        anim = null;
      };
    });
  });

  // ---------- Custom cursor: a toy bead with a glow and a trail of snowflakes ----------
  if (fine) {
    const dot = document.createElement('div'), glow = document.createElement('div');
    dot.className = 'cur-dot'; glow.className = 'cur-glow';
    document.body.append(glow, dot);
    const root = document.documentElement;
    root.classList.add('has-cursor');
    const FLAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 3 3-3M9 20l3-3 3 3"/></svg>';
    let x = -100, y = -100, gx = -100, gy = -100, raf = 0, travel = 0, lx = 0, ly = 0, flakes = 0;
    const HOVER = 'a, button, summary, [role="radio"], [role="button"], label, .card, input[type="range"]';
    function flake(px, py, burst) {
      if (reduce || flakes > 18) return;
      flakes++;
      const f = document.createElement('div');
      f.className = 'cur-flake';
      f.innerHTML = FLAKE;
      // Born at the cursor and invisible: some browsers paint one frame before the animation
      // starts, and the flake must not flash in the top-left corner.
      f.style.transform = `translate3d(${px}px, ${py}px, 0) scale(0.2)`;
      f.style.opacity = '0';
      document.body.append(f);
      const a = burst ? Math.random() * Math.PI * 2 : 0;
      const dx = burst ? Math.cos(a) * (26 + Math.random() * 20) : (Math.random() - 0.5) * 24;
      const dy = burst ? Math.sin(a) * (26 + Math.random() * 20) : 22 + Math.random() * 20;
      const s = 0.55 + Math.random() * 0.6, r = (Math.random() - 0.5) * 240;
      f.animate([
        { transform: `translate3d(${px}px, ${py}px, 0) scale(${s * 0.3}) rotate(0deg)`, opacity: 1 },
        { transform: `translate3d(${px + dx * 0.4}px, ${py + dy * 0.3}px, 0) scale(${s}) rotate(${r * 0.4}deg)`, opacity: 1, offset: 0.25 },
        { transform: `translate3d(${px + dx}px, ${py + dy}px, 0) scale(${s * 0.8}) rotate(${r}deg)`, opacity: 0 },
      ], { duration: burst ? 650 : 900 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'backwards' }).onfinish = () => { f.remove(); flakes--; };
    }
    function tick() {
      gx += (x - gx) * (reduce ? 1 : 0.16); gy += (y - gy) * (reduce ? 1 : 0.16);
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      glow.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
      raf = (Math.abs(x - gx) + Math.abs(y - gy) > 0.3) ? requestAnimationFrame(tick) : 0;
    }
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      x = e.clientX; y = e.clientY;
      travel += Math.hypot(x - lx, y - ly); lx = x; ly = y;
      if (travel > 70) { travel = 0; flake(x, y, false); }
      root.classList.add('cursor-on');
      const t = e.target.closest ? e.target : null;
      root.classList.toggle('cursor-hover', !!(t && t.closest(HOVER)));
      root.classList.toggle('cursor-sea', !!(t && t.tagName === 'CANVAS'));
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      root.classList.add('cursor-down');
      for (let i = 0; i < 5; i++) flake(e.clientX, e.clientY, true);
    });
    window.addEventListener('pointerup', () => root.classList.remove('cursor-down'));
    document.addEventListener('mouseleave', () => root.classList.remove('cursor-on'));
    document.addEventListener('mouseenter', () => root.classList.add('cursor-on'));
  }
})();
