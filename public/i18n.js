// Tiny translation layer shared by the voter page and the TV page.
//
// Strings live in /locales/<lang>.json (UI text) and the feature + question wording comes from
// netlify/functions/lib/config.mjs (English) with translations under the keys
//   feature.<id>   question.<id>.prompt   question.<id>.hint   question.<id>.placeholder
// Anything missing in a language falls back to English, so a half-finished translation never shows a blank.
//
// Markup inside strings:  *word*  -> accent colour,   \n  -> line break.   {name}  -> filled in by the page.
(function () {
  const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const I18N = { lang: 'en', site: { defaultLang: 'en', languages: [] }, dict: {}, base: {}, dicts: {}, pinned: false };

  I18N.t = (key, vars) => {
    let s = I18N.dict[key] || I18N.base[key] || key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  };
  // Like t(), but returns safe HTML with the *accent* and line-break markup applied.
  I18N.html = (key, vars) => {
    let s = esc(I18N.dict[key] || I18N.base[key] || key);
    s = s.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? esc(vars[k]) : m));
    return s.replace(/\*([^*]+)\*/g, '<span class="accent">$1</span>').replace(/\n/g, '<br>');
  };
  // Translated wording for a feature or question, falling back to the English in config.mjs.
  I18N.feature = (f) => I18N.dict['feature.' + f.id] || f.name;
  I18N.question = (q, field) => I18N.dict[`question.${q.id}.${field}`] || q[field] || '';

  I18N.apply = (root = document) => {
    root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = I18N.t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = I18N.html(el.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = I18N.t(el.dataset.i18nPlaceholder); });
    document.documentElement.lang = I18N.lang;
    const short = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (short) short.content = I18N.t('app.shortName');
  };

  // Fetch a language's strings (cached). Used by the TV, which shows two languages in turn.
  I18N.load = async (code) => (I18N.dicts[code] ||= await get(`/locales/${code}.json`));
  // Switch the active language without reloading, then call I18N.apply() to redraw static text.
  I18N.use = async (code) => { await I18N.load(code); I18N.lang = code; I18N.dict = I18N.dicts[code]; };

  I18N.ready = (async () => {
    I18N.site = Object.assign(I18N.site, await get('/site.json'));
    const codes = [...I18N.site.languages.map((l) => l.code), 'en'];
    let want = new URLSearchParams(location.search).get('lang');
    try { if (want) localStorage.setItem('lang', want); else want = localStorage.getItem('lang'); } catch { /* private mode */ }
    I18N.lang = codes.includes(want) ? want : I18N.site.defaultLang;
    I18N.pinned = !!new URLSearchParams(location.search).get('lang');   // an explicit ?lang= in the address
    I18N.base = I18N.dicts.en = await get('/locales/en.json');
    await I18N.load(I18N.lang);
    I18N.dict = I18N.dicts[I18N.lang];
    I18N.apply();
  })();

  // Switching language just reloads with ?lang=xx so every screen redraws from scratch.
  I18N.setLang = (code) => { const u = new URL(location.href); u.searchParams.set('lang', code); location.href = u; };
  window.I18N = I18N;
})();
