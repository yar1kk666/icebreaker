// Page translation. Runs before the page scripts: picks a language (?lang=, saved choice, browser),
// loads lang/<code>.js and swaps every text on the page whose English original is in that dictionary.
// Anything missing stays in English, so a partial dictionary never breaks the page.
(() => {
  const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it', 'nl', 'pl', 'tr', 'ru', 'uk', 'id', 'vi', 'ja', 'ko', 'zh'];
  const NAMES = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français', de: 'Deutsch', it: 'Italiano', nl: 'Nederlands', pl: 'Polski', tr: 'Türkçe', ru: 'Русский', uk: 'Українська', id: 'Indonesia', vi: 'Tiếng Việt', ja: '日本語', ko: '한국어', zh: '简体中文' };
  const norm = (l) => {
    if (!l) return null;
    const b = String(l).toLowerCase().split(/[-_]/)[0];
    return LANGS.includes(b) ? b : null;
  };
  let saved = null;
  try { saved = localStorage.getItem('ib.site.lang'); } catch (e) { /* ignore */ }
  const lang = norm(new URLSearchParams(location.search).get('lang')) || norm(saved)
    || (navigator.languages || [navigator.language]).map(norm).find(Boolean) || 'en';

  const INLINE = new Set(['B', 'I', 'EM', 'STRONG', 'A', 'BR', 'SPAN', 'CODE', 'KBD', 'SMALL', 'SUP', 'SUB', 'U', 'MARK', 'ABBR', 'TIME', 'WBR']);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CANVAS', 'TEXTAREA', 'svg']);
  const ATTRS = ['aria-label', 'title', 'alt', 'placeholder'];
  const WORD = /\p{L}{2}/u;
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const inlineDeep = (e) => INLINE.has(e.tagName) && [...e.children].every(inlineDeep);

  // Every translatable piece of the page, in document order: [kind, node, key].
  function units(root) {
    const out = [];
    const walk = (e) => {
      if (SKIP.has(e.tagName) || e.namespaceURI === 'http://www.w3.org/2000/svg') return;
      if (e.getAttribute && e.getAttribute('translate') === 'no') return;
      for (const a of ATTRS) { const v = e.getAttribute(a); if (v && WORD.test(v)) out.push(['attr:' + a, e, clean(v)]); }
      const texts = [...e.childNodes].filter((n) => n.nodeType === 3 && WORD.test(n.nodeValue));
      if (!e.children.length) { if (texts.length) out.push(['text', e, clean(e.textContent)]); return; }
      if (texts.length && [...e.children].every(inlineDeep)) { out.push(['html', e, clean(e.innerHTML)]); return; }
      texts.forEach((n) => out.push(['node', n, clean(n.nodeValue)]));
      [...e.children].forEach(walk);
    };
    walk(root);
    return out;
  }

  const S = {
    lang, LANGS, NAMES, dict: {},
    t: (k) => (lang !== 'en' && S.dict[k]) || k,
    units,
    // For tooling: every English key on this page.
    extract: () => {
      const keys = units(document.body).map((u) => u[2]);
      const meta = document.querySelector('meta[name="description"]');
      return [...new Set([document.title, meta && meta.content, ...keys].filter(Boolean))];
    },
    apply() {
      document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
      if (lang !== 'en') {
        const d = S.dict;
        if (d[document.title]) document.title = d[document.title];
        const meta = document.querySelector('meta[name="description"]');
        if (meta && d[meta.content]) meta.content = d[meta.content];
        for (const [kind, node, key] of units(document.body)) {
          const tr = d[key];
          if (!tr) continue;
          if (kind === 'html') node.innerHTML = tr;
          else if (kind === 'text') node.textContent = tr;
          else if (kind === 'node') { const v = node.nodeValue; node.nodeValue = (/^\s/.test(v) ? ' ' : '') + tr + (/\s$/.test(v) ? ' ' : ''); }
          else node.setAttribute(kind.slice(5), tr);
        }
      }
      S.picker();
    },
    // Language menu in the top bar, next to the sound button.
    picker() {
      const host = document.querySelector('.topbar-in');
      if (!host || document.getElementById('lang-pick')) return;
      const sel = document.createElement('select');
      sel.id = 'lang-pick';
      sel.className = 'lang-pick';
      sel.setAttribute('aria-label', S.t('Language'));
      sel.innerHTML = LANGS.map((l) => `<option value="${l}"${l === lang ? ' selected' : ''}>${NAMES[l]}</option>`).join('');
      sel.addEventListener('change', () => {
        try { localStorage.setItem('ib.site.lang', sel.value); } catch (e) { /* ignore */ }
        const u = new URL(location.href);
        u.searchParams.set('lang', sel.value);
        location.href = u.toString();
      });
      const sound = host.querySelector('.sound-btn');
      host.insertBefore(sel, sound || null);
    },
  };
  window.SiteI18n = S;
  if (lang !== 'en') document.write(`<script src="lang/${lang}.js?v=1"><\/script>`);
  document.write('<script>SiteI18n.apply()<\/script>');
})();
