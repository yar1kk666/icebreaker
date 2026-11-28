// Page interactions: route ↔ demo, harbor upgrades, gallery, report composer.
(() => {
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
  const fmt = (n) => n.toLocaleString('en-US').replace(/,/g, ' ');
  const toTop = () => $('top').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });

  // ---------- Route: live progress from the demo, click a sea to sail there ----------
  const ZM = [0, 300, 900, 1800, 2800, 4000];
  const NAMES = ['Quiet Bay', 'Ice Fields', 'Pack Ice', 'Polar Night', 'Ice Giants', 'North Pole'];
  const stops = [...document.querySelectorAll('.stop')];
  const wrap = document.querySelector('.route-wrap'), fill = $('route-fill');
  let dist = 0;
  function drawRoute() {
    if (!wrap) return;
    const vertical = matchMedia('(max-width: 860px)').matches;
    const wr = wrap.getBoundingClientRect();
    const P = stops.map((s) => {
      const d = s.querySelector('.dot').getBoundingClientRect();
      return [d.left + d.width / 2 - wr.left, d.top + d.height / 2 - wr.top];
    });
    let zi = 0; ZM.forEach((m, i) => { if (dist >= m) zi = i; });
    const frac = zi < 5 ? (dist - ZM[zi]) / (ZM[zi + 1] - ZM[zi]) : 0;
    const ax = vertical ? 1 : 0, a = P[zi], b = P[Math.min(5, zi + 1)];
    const len = Math.max(0, a[ax] + (b[ax] - a[ax]) * frac - P[0][ax]);
    fill.style.width = vertical ? '' : len + 'px';
    fill.style.height = vertical ? len + 'px' : '';
    stops.forEach((s, i) => {
      s.classList.toggle('passed', i <= zi);
      s.classList.toggle('here', i === zi);
      s.querySelector('.go').textContent = i === zi ? 'The demo is here' : 'Sail here';
    });
    $('route-zone').textContent = NAMES[zi];
  }
  window.addEventListener('ib-progress', (e) => { dist = e.detail.dist; drawRoute(); });
  window.addEventListener('resize', drawRoute);
  stops.forEach((s) => s.addEventListener('click', () => {
    const m = +s.dataset.m;
    if (window.icebreakerDemo) window.icebreakerDemo.sailTo(m + 1);
    dist = m + 1; drawRoute(); toTop();
  }));
  drawRoute();

  // ---------- Harbor upgrades (Balance.Upgrades) ----------
  // Icons like the blue tiles in the game's upgrade list.
  const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    engine: I('<circle cx="12" cy="13" r="8"/><path d="M12 13l4-4M7 13h1M16 13h1M12 8v1"/>'),
    ram: I('<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M12 3v18"/>'),
    bunker: I('<path d="M5 20V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15M4 20h12M8 7h4M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/>'),
    hull: I('<path d="M12 3v11M12 4l6 9h-6M3 16h18l-2 4H5z"/>'),
    nets: I('<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>'),
  };
  const UPG = [
    { id: 'engine', name: 'Engine', base: 40, stat: (l) => `Top speed ${(7 + 0.7 * l).toFixed(1)} m/s` },
    { id: 'ram', name: 'Ram', base: 50, stat: (l) => `Damage ${100 + 25 * l}%${l >= 10 ? ' · saws' : l >= 8 ? ' · drill' : l >= 4 ? ' · ice blades' : ''}` },
    { id: 'bunker', name: 'Fuel Tank', base: 35, stat: (l) => `Holds ${34 + 8 * l} fuel` },
    { id: 'hull', name: 'Sturdy Hull', base: 45, stat: (l) => `Loses ${Math.round((1 - Math.pow(0.92, l)) * 100)}% less speed${l >= 10 ? ' · bridge' : l >= 7 ? ' · steel rails' : l >= 3 ? ' · armor' : ''}` },
    { id: 'nets', name: 'Nets', base: 60, stat: (l) => `Pickup radius ${(2 + 0.45 * l).toFixed(1)} m, coins +${10 * l}%` },
  ];
  const cost = (base, l) => { const raw = base * Math.pow(1.9, l); const step = raw < 100 ? 5 : raw < 1000 ? 10 : 50; return Math.round(raw / step) * step; };
  const levels = Object.fromEntries(UPG.map((u) => [u.id, 0]));
  const list = $('upg-list');
  if (list) {
    list.innerHTML = UPG.map((u) => `
      <div class="upg" id="upg-${u.id}">
        <span class="upg-ico" aria-hidden="true">${ICONS[u.id] || ''}</span>
        <span class="upg-name">${u.name}</span>
        <div class="upg-ctrl">
          <button type="button" class="round" data-d="-1" aria-label="Lower ${u.name}">&minus;</button>
          <span class="price"><i class="coin" aria-hidden="true"></i><b></b></span>
          <button type="button" class="round" data-d="1" aria-label="Upgrade ${u.name}">+</button>
        </div>
        <span class="upg-stat" aria-live="polite"></span>
        <span class="pips" aria-hidden="true">${'<i></i>'.repeat(10)}</span>
      </div>`).join('');
    UPG.forEach((u) => {
      $('upg-' + u.id).querySelectorAll('.round').forEach((b) => b.addEventListener('click', () => {
        levels[u.id] = Math.max(0, Math.min(10, levels[u.id] + +b.dataset.d));
        drawUpg();
      }));
    });
    function drawUpg() {
      let spent = 0;
      UPG.forEach((u) => {
        const l = levels[u.id], row = $('upg-' + u.id);
        for (let i = 0; i < l; i++) spent += cost(u.base, i);
        row.querySelector('.upg-stat').textContent = `Level ${l} · ${u.stat(l)}`;
        row.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < l));
        row.querySelector('.price b').textContent = l >= 10 ? 'Max' : fmt(cost(u.base, l));
        const [minus, plus] = row.querySelectorAll('.round');
        minus.disabled = l <= 0; plus.disabled = l >= 10;
      });
      $('spent').textContent = fmt(spent);
      if (window.icebreakerHarbor) window.icebreakerHarbor.setLevels(levels);
    }
    $('upg-max').addEventListener('click', () => { UPG.forEach((u) => { levels[u.id] = 10; }); drawUpg(); });
    $('upg-reset').addEventListener('click', () => { UPG.forEach((u) => { levels[u.id] = 0; }); drawUpg(); });
    $('to-sea').addEventListener('click', () => { if (window.icebreakerDemo) window.icebreakerDemo.setLevels(levels); toTop(); });
    drawUpg();
    window.addEventListener('ib-ready', drawUpg);
  }

  // ---------- Gallery: drag to scroll, arrows, tilt ----------
  function dragScroll(el) {
    if (!el) return;
    let down = false, sx = 0, sl = 0, moved = false;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; down = true; moved = false; sx = e.clientX; sl = el.scrollLeft; el.style.scrollSnapType = 'none'; });
    window.addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - sx; if (Math.abs(dx) > 4) moved = true; el.scrollLeft = sl - dx; });
    window.addEventListener('pointerup', () => { if (!down) return; down = false; el.style.scrollSnapType = ''; });
    el.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
  const track = $('track');
  dragScroll(track);
  dragScroll(document.querySelector('.pano'));
  const step = () => (track.querySelector('.card')?.getBoundingClientRect().width || 260) + 20;
  $('car-prev')?.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: reduce ? 'auto' : 'smooth' }));
  $('car-next')?.addEventListener('click', () => track.scrollBy({ left: step(), behavior: reduce ? 'auto' : 'smooth' }));
  if (!reduce) {
    track?.querySelectorAll('.card').forEach((c) => {
      c.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        const r = c.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        unsettle(c);
        c.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 10}deg) translateY(-6px)`;
      });
      c.addEventListener('pointerleave', () => settle(c));
    });
  }

  // ---------- Report composer ----------
  const EMAIL = 'nikitabaksheevus@gmail.com';
  const topics = [...document.querySelectorAll('.topic')];
  let topic = 'Bug report';
  const ua = navigator.userAgent.match(/(?:iPhone|CPU) OS (\d+)_(\d+)/);
  if (ua && /iPhone/.test(navigator.userAgent) && $('c-ios')) $('c-ios').value = `iOS ${ua[1]}.${ua[2]}`;
  function compose() {
    const model = $('c-model').value.trim() || '(your iPhone model)';
    const ios = $('c-ios').value.trim() || '(iOS version)';
    const text = $('c-text').value.trim() || '(describe what happened)';
    const subject = `Icebreaker: ${topic}`;
    const body = `Hi!\n\nTopic: ${topic}\niPhone: ${model}\niOS: ${ios}\nWhere: ${$('c-sea').value}\n\n${topic === 'Idea for the game' ? 'My idea' : 'What happened'}:\n${text}\n\nSent from the Icebreaker support page`;
    $('c-subject').textContent = 'Subject: ' + subject;
    $('c-preview').textContent = body;
    $('c-mail').href = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return body;
  }
  if ($('composer')) {
    topics.forEach((t) => t.addEventListener('click', () => {
      topics.forEach((o) => o.setAttribute('aria-checked', String(o === t)));
      topic = t.dataset.t; compose();
    }));
    ['c-model', 'c-ios', 'c-sea', 'c-text'].forEach((id) => $(id).addEventListener('input', compose));
    $('c-copy').addEventListener('click', async (e) => {
      const btn = e.currentTarget, body = compose();
      try { await navigator.clipboard.writeText(body); btn.textContent = 'Copied. Paste it into an email'; }
      catch (err) {
        const r = document.createRange(); r.selectNodeContents($('c-preview'));
        const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        btn.textContent = 'Selected, press Copy';
      }
      setTimeout(() => { btn.textContent = 'Copy message'; }, 2600);
    });
    compose();
  }
})();
