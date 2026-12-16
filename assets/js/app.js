// Centro Supporto Aura: comportamenti comuni a tutte le pagine
// (barra superiore, menu, ripple, comparse), indice dei documenti e ricerca.
(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  root.classList.add('js');

  function safe(fn) {
    try { fn(); } catch (e) { console.error(e); }
  }

  var Aura = window.Aura = window.Aura || {};
  Aura.reduceMotion = reduceMotion;

  // ---------------------------------------------------------------
  // Indice dei documenti (docs/index.json, generato da build-docs.mjs)
  // ---------------------------------------------------------------
  var indexPromise = null;
  Aura.loadIndex = function () {
    if (!indexPromise) {
      indexPromise = fetch('docs/index.json', { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('Indice non disponibile (' + r.status + ')'); return r.json(); })
        .then(function (data) {
          var docs = (data.docs || []).map(function (d) {
            d.n = {
              title: norm(d.title),
              category: norm(d.category),
              headings: norm((d.headings || []).join(' · ')),
              description: norm(d.description || ''),
              text: norm(d.text || ''),
            };
            return d;
          });
          return { categories: data.categories || [], docs: docs };
        })
        .catch(function (err) { indexPromise = null; throw err; });
    }
    return indexPromise;
  };

  // URL di un documento: ogni parte del percorso è codificata a parte.
  Aura.docUrl = function (doc) { return 'doc.html?p=' + encodeURIComponent(doc.path); };
  Aura.docFileUrl = function (doc) {
    return 'docs/' + doc.path.split('/').map(encodeURIComponent).join('/');
  };

  // Icona per categoria, in base al nome della cartella.
  var CATEGORY_ICONS = [
    [/account|accesso|login|password|profil/, 'person'],
    [/communit|discord|whatsapp|telegram|gruppi|ban/, 'groups'],
    [/privacy|dati|sicurezz|gdpr/, 'shield_person'],
    [/contatt|support|assistenz/, 'support_agent'],
    [/nyra|\bai\b|intelligenz/, 'auto_awesome'],
    [/pagament|abbonament|donazion|ordin|acquist|fattur/, 'payments'],
    [/app|servizi|launchboard|docs|tasks|calendar/, 'apps'],
    [/sito|siti|web/, 'language'],
    [/problem|errori|bug|tecnic/, 'build'],
    [/regol|termini|legal/, 'gavel'],
  ];
  Aura.categoryIcon = function (category) {
    var n = norm(category);
    for (var i = 0; i < CATEGORY_ICONS.length; i++) if (CATEGORY_ICONS[i][0].test(n)) return CATEGORY_ICONS[i][1];
    return 'folder_open';
  };
  // Colore a rotazione per le categorie (contenitori M3).
  Aura.categoryTone = function (category, list) {
    var tones = ['primary', 'tertiary', 'secondary'];
    var i = Math.max(0, (list || []).indexOf(category));
    return tones[i % tones.length];
  };

  // ---------------------------------------------------------------
  // Ricerca: senza accenti, per parole, con priorità titolo > sezioni > testo
  // ---------------------------------------------------------------
  // Normalizza un carattere alla volta, così le posizioni restano allineate al testo originale.
  function normChar(c) {
    var n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return n.length === 1 ? n : c.toLowerCase().length === 1 ? c.toLowerCase() : ' ';
  }
  function norm(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) out += normChar(s[i]);
    return out;
  }
  Aura.norm = norm;

  var STOP = ' il lo la i gli le un uno una di a da in con su per tra fra e ed o od come cosa che chi non mi ti si ci vi ho ha hai del dello della dei degli delle al allo alla ai agli alle dal dalla nel nella sul sulla mio mia tuo tua posso devo voglio fare faccio sono e è the of to how ';
  function tokens(q) {
    var all = norm(q).split(/[^a-z0-9]+/).filter(Boolean);
    var useful = all.filter(function (t) { return t.length > 1 && STOP.indexOf(' ' + t + ' ') === -1; });
    return useful.length ? useful : all.filter(function (t) { return t.length > 1; });
  }

  // Distanza di modifica limitata (per tollerare un errore di battitura).
  function nearWord(token, field) {
    if (token.length < 5) return false;
    var words = field.split(/[^a-z0-9]+/);
    for (var w = 0; w < words.length; w++) {
      var word = words[w];
      if (word.length < 4) continue;
      // Parola intera oppure il suo inizio (chi sta ancora scrivendo).
      if (lev1(token, word) || (word.length > token.length && lev1(token, word.slice(0, token.length)))) return true;
    }
    return false;
  }
  function lev1(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; }
      else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  function wordStart(field, t) {
    var i = field.indexOf(t);
    while (i !== -1) {
      if (i === 0 || /[^a-z0-9]/.test(field[i - 1])) return true;
      i = field.indexOf(t, i + 1);
    }
    return false;
  }

  Aura.search = function (index, query, limit) {
    var ts = tokens(query);
    if (!ts.length) return [];
    var phrase = norm(query).trim();
    var results = [];
    index.docs.forEach(function (doc) {
      var n = doc.n;
      var score = 0;
      var matched = 0;
      ts.forEach(function (t) {
        var s = 0;
        if (n.title.indexOf(t) !== -1) s += wordStart(n.title, t) ? 14 : 8;
        if (n.category.indexOf(t) !== -1) s += wordStart(n.category, t) ? 7 : 4;
        if (n.headings.indexOf(t) !== -1) s += wordStart(n.headings, t) ? 6 : 3;
        if (n.description.indexOf(t) !== -1) s += 3;
        if (n.text.indexOf(t) !== -1) {
          var count = n.text.split(t).length - 1;
          s += 1 + Math.min(count, 5) * 0.6;
        }
        if (!s && (nearWord(t, n.title) || nearWord(t, n.headings))) s += 4;
        else if (!s && nearWord(t, n.text)) s += 1;
        if (s) matched++;
        score += s;
      });
      if (!matched) return;
      // Serve almeno metà delle parole; chi le trova tutte sale in classifica.
      if (matched < Math.ceil(ts.length / 2)) return;
      score *= matched === ts.length ? 1.3 : matched / ts.length;
      if (phrase.length > 3 && n.title.indexOf(phrase) !== -1) score += 20;
      else if (phrase.length > 3 && n.text.indexOf(phrase) !== -1) score += 8;
      results.push({ doc: doc, score: score, tokens: ts });
    });
    results.sort(function (a, b) { return b.score - a.score || a.doc.title.localeCompare(b.doc.title, 'it'); });
    return results.slice(0, limit || 8);
  };

  // Evidenzia le parole cercate (restituisce HTML sicuro).
  Aura.highlight = function (text, ts) {
    var esc = window.AuraMarkdown.escape;
    if (!ts || !ts.length) return esc(text);
    var n = norm(text);
    var marks = [];
    ts.forEach(function (t) {
      var i = n.indexOf(t);
      while (i !== -1) { marks.push([i, i + t.length]); i = n.indexOf(t, i + t.length); }
    });
    if (!marks.length) return esc(text);
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [];
    marks.forEach(function (m) {
      var last = merged[merged.length - 1];
      if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]); else merged.push(m.slice());
    });
    var out = '', pos = 0;
    merged.forEach(function (m) {
      out += esc(text.slice(pos, m[0])) + '<mark>' + esc(text.slice(m[0], m[1])) + '</mark>';
      pos = m[1];
    });
    return out + esc(text.slice(pos));
  };

  // Estratto del testo intorno alla prima parola trovata.
  Aura.snippet = function (doc, ts, size) {
    size = size || 150;
    var text = doc.text;
    var n = doc.n.text;
    var at = -1;
    (ts || []).forEach(function (t) {
      var i = n.indexOf(t);
      if (i !== -1 && (at === -1 || i < at)) at = i;
    });
    if (at === -1) return doc.description || text.slice(0, size);
    var start = Math.max(0, at - 50);
    if (start > 0) { var sp = text.indexOf(' ', start); if (sp !== -1 && sp < at) start = sp + 1; }
    var end = Math.min(text.length, start + size);
    var sp2 = text.lastIndexOf(' ', end);
    if (end < text.length && sp2 > at) end = sp2;
    return (start > 0 ? '… ' : '') + text.slice(start, end) + (end < text.length ? ' …' : '');
  };

  // ---------------------------------------------------------------
  // Barra di ricerca con suggerimenti (pattern ARIA combobox)
  // <form data-search> con <input role="combobox"> e <div role="listbox">
  // ---------------------------------------------------------------
  function initSearch(form) {
    var input = form.querySelector('input[type="search"]');
    var list = form.querySelector('[role="listbox"]');
    var clearBtn = form.querySelector('[data-search-clear]');
    if (!input || !list) return;
    var esc = window.AuraMarkdown.escape;
    var options = [];
    var active = -1;
    var timer = 0;
    var lastQuery = null;

    function setOpen(open) {
      form.classList.toggle('is-open', open);
      input.setAttribute('aria-expanded', open ? 'true' : 'false');
      list.hidden = !open;
      if (!open) { setActive(-1); }
    }

    function setActive(i) {
      options.forEach(function (o, k) { o.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      active = i;
      if (i >= 0 && options[i]) {
        input.setAttribute('aria-activedescendant', options[i].id);
        options[i].scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    }

    function nyraOption(q) {
      return '<a class="search-option search-option-nyra" role="option" id="' + form.id + '-nyra" href="#nyra" data-ask="' + esc(q) + '">' +
        '<span class="search-option-icon nyra-mini shape-cookie9" aria-hidden="true"><span class="icon icon-filled">auto_awesome</span></span>' +
        '<span class="search-option-body"><span class="search-option-title">Chiedi a Nyra: <q>' + esc(q) + '</q></span>' +
        '<span class="search-option-text">L\'assistente AI cerca la risposta per te nella documentazione</span></span>' +
        '<span class="icon search-option-go" aria-hidden="true">arrow_forward</span></a>';
    }

    function render(q) {
      if (q === lastQuery) return;
      lastQuery = q;
      if (!q.trim()) { list.innerHTML = ''; options = []; setOpen(false); announce(''); return; }
      Aura.loadIndex().then(function (index) {
        if (q !== lastQuery) return;
        var results = Aura.search(index, q, 6);
        var html = '';
        if (results.length) {
          html += '<p class="search-group-label" aria-hidden="true">Documenti</p>';
          results.forEach(function (r, i) {
            var d = r.doc;
            html += '<a class="search-option" role="option" id="' + form.id + '-opt-' + i + '" href="' + esc(Aura.docUrl(d)) + '">' +
              '<span class="search-option-icon tone-' + Aura.categoryTone(d.category, index.categories) + '" aria-hidden="true"><span class="icon">' + Aura.categoryIcon(d.category) + '</span></span>' +
              '<span class="search-option-body">' +
              '<span class="search-option-category">' + Aura.highlight(d.category, r.tokens) + '</span>' +
              '<span class="search-option-title">' + Aura.highlight(d.title, r.tokens) + '</span>' +
              '<span class="search-option-text">' + Aura.highlight(Aura.snippet(d, r.tokens), r.tokens) + '</span>' +
              '</span><span class="icon search-option-go" aria-hidden="true">arrow_forward</span></a>';
          });
        } else {
          html += '<div class="search-empty" aria-hidden="true"><span class="icon">search_off</span><span>Nessun documento trovato per <q>' + esc(q.trim()) + '</q></span></div>';
        }
        html += '<p class="search-group-label" aria-hidden="true">Assistente</p>' + nyraOption(q.trim());
        list.innerHTML = html;
        // L'attributo style è vietato dalla CSP: l'indice per la cascata si imposta da JS.
        options = Array.prototype.slice.call(list.querySelectorAll('[role="option"]'));
        options.forEach(function (o, k) { o.style.setProperty('--i', String(k)); });
        setOpen(true);
        setActive(-1);
        announce(results.length ? results.length + (results.length === 1 ? ' documento trovato' : ' documenti trovati') : 'Nessun documento trovato. Puoi chiedere a Nyra.');
      }).catch(function () {
        list.innerHTML = '<div class="search-empty"><span class="icon">cloud_off</span><span>Non è stato possibile caricare i documenti. Riprova tra poco.</span></div>' + nyraOption(q.trim());
        options = Array.prototype.slice.call(list.querySelectorAll('[role="option"]'));
        setOpen(true);
      });
    }

    var live = form.querySelector('[data-search-status]');
    function announce(msg) { if (live) live.textContent = msg; }

    input.addEventListener('input', function () {
      form.classList.toggle('has-value', !!input.value);
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { render(input.value); }, 90);
    });
    input.addEventListener('focus', function () {
      form.classList.add('is-focused');
      if (input.value.trim() && options.length) setOpen(true);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (list.hidden) { if (input.value.trim()) { lastQuery = null; render(input.value); } return; }
        e.preventDefault();
        var n = options.length;
        if (!n) return;
        setActive(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n - 1 : active - 1));
      } else if (e.key === 'Escape') {
        if (!list.hidden) { e.preventDefault(); setOpen(false); }
        else if (input.value) { e.preventDefault(); input.value = ''; form.classList.remove('has-value'); render(''); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var target = options[active >= 0 ? active : 0];
        if (!input.value.trim()) return;
        if (target) activate(target);
      }
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    function activate(opt) {
      if (opt.hasAttribute('data-ask')) {
        setOpen(false);
        if (Aura.nyra) Aura.nyra.open(opt.getAttribute('data-ask'));
      } else {
        window.location.href = opt.getAttribute('href');
      }
    }
    list.addEventListener('click', function (e) {
      var opt = e.target.closest('[role="option"]');
      if (!opt) return;
      if (opt.hasAttribute('data-ask')) { e.preventDefault(); activate(opt); }
    });
    list.addEventListener('mousemove', function (e) {
      var opt = e.target.closest('[role="option"]');
      var i = options.indexOf(opt);
      if (i !== -1 && i !== active) setActive(i);
    });

    if (clearBtn) clearBtn.addEventListener('click', function () {
      input.value = '';
      form.classList.remove('has-value');
      render('');
      input.focus();
    });

    document.addEventListener('pointerdown', function (e) {
      if (!form.contains(e.target)) { setOpen(false); form.classList.remove('is-focused'); }
    });
    form.addEventListener('focusout', function (e) {
      if (!form.contains(e.relatedTarget)) { form.classList.remove('is-focused'); window.setTimeout(function () { if (!form.contains(document.activeElement)) setOpen(false); }, 0); }
    });

    // Riempie la barra da fuori (chip "ricerche frequenti", ?q= nell'indirizzo).
    form.setQuery = function (q, focus) {
      input.value = q;
      form.classList.toggle('has-value', !!q);
      lastQuery = null;
      render(q);
      if (focus) input.focus();
    };
    Aura.loadIndex().catch(function () { /* riprova alla prima ricerca */ });
  }

  // "/" o Ctrl+K portano alla ricerca.
  function initSearchShortcut() {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        var input = document.querySelector('[data-search] input[type="search"]');
        if (!input || document.querySelector('dialog[open]')) return;
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  // ---------------------------------------------------------------
  // Comportamenti comuni (dallo script del sito Aura)
  // ---------------------------------------------------------------
  function initDialogs() {
    // <button data-open-dialog="id"> apre un <dialog>; [data-close-dialog] lo chiude.
    document.addEventListener('click', function (e) {
      var opener = e.target.closest('[data-open-dialog]');
      if (opener) {
        var d = document.getElementById(opener.getAttribute('data-open-dialog'));
        if (d && typeof d.showModal === 'function') { e.preventDefault(); d.showModal(); document.body.classList.add('has-dialog'); }
        return;
      }
      var closer = e.target.closest('[data-close-dialog]');
      if (closer) { var dlg = closer.closest('dialog'); if (dlg) dlg.close(); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (d) {
      d.addEventListener('click', function (e) {
        if (e.target !== d) return;
        var r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      });
      d.addEventListener('close', function () {
        if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-dialog', 'has-drawer');
      });
    });
  }

  function initDrawer() {
    var drawer = document.getElementById('drawer');
    var openBtn = document.getElementById('menu-open');
    if (!drawer || !openBtn || typeof drawer.showModal !== 'function') return;
    openBtn.addEventListener('click', function () {
      drawer.showModal();
      document.body.classList.add('has-drawer');
      openBtn.setAttribute('aria-expanded', 'true');
    });
    drawer.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) drawer.close(); });
    drawer.addEventListener('close', function () { openBtn.setAttribute('aria-expanded', 'false'); });
    window.matchMedia('(min-width: 1101px)').addEventListener('change', function (e) { if (e.matches && drawer.open) drawer.close(); });
  }

  function initTopBar() {
    var bar = document.getElementById('top-bar');
    if (!bar) return;
    var pending = false;
    function update() { pending = false; bar.classList.toggle('is-scrolled', window.scrollY > 8); }
    window.addEventListener('scroll', function () {
      if (pending) return;
      pending = true;
      window.requestAnimationFrame(update);
    }, { passive: true });
    update();
  }

  Aura.reveal = function (scope) {
    var items = Array.prototype.slice.call((scope || document).querySelectorAll('.reveal:not(.is-visible)'));
    if (!items.length) return;
    if (reduceMotion.matches || typeof window.IntersectionObserver !== 'function') {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); io.unobserve(entry.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });
    items.forEach(function (el) {
      var siblings = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.classList.contains('reveal'); });
      var index = siblings.indexOf(el);
      if (index > 0) el.style.setProperty('--stagger', String(Math.min(index, 6)));
      io.observe(el);
    });
  };

  function initCopy() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-copy]');
      if (!btn) return;
      var label = btn.querySelector('.btn-label');
      var ic = btn.querySelector('.icon');
      var original = label ? label.textContent : '';
      function feedback(ok) {
        if (label) label.textContent = ok ? 'Copiato' : 'Copia non riuscita';
        if (ic) ic.textContent = ok ? 'check' : 'error';
        window.clearTimeout(btn._t);
        btn._t = window.setTimeout(function () { if (label) label.textContent = original; if (ic) ic.textContent = 'content_copy'; }, 2200);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(btn.getAttribute('data-copy')).then(function () { feedback(true); }, function () { feedback(false); });
      } else feedback(false);
    });
  }

  function initRipple() {
    var targets = '.btn, .icon-btn, .card-link, .nav-bar-link, .drawer-link, .chip-link, .search-option, .topic-link';
    document.addEventListener('pointerdown', function (e) {
      if (reduceMotion.matches || e.button > 0) return;
      var el = e.target.closest && e.target.closest(targets);
      if (!el) return;
      var r = el.getBoundingClientRect();
      var size = Math.max(r.width, r.height) * 2.2;
      var wave = document.createElement('span');
      wave.className = 'ripple';
      wave.setAttribute('aria-hidden', 'true');
      wave.style.width = wave.style.height = size + 'px';
      wave.style.left = (e.clientX - r.left - size / 2) + 'px';
      wave.style.top = (e.clientY - r.top - size / 2) + 'px';
      el.appendChild(wave);
      function done() { wave.classList.add('is-leaving'); window.setTimeout(function () { wave.remove(); }, 400); }
      el.addEventListener('pointerup', done, { once: true });
      el.addEventListener('pointerleave', done, { once: true });
      window.setTimeout(done, 1200);
    });
  }

  function initSpotlight() {
    if (reduceMotion.matches || !window.matchMedia('(hover: hover)').matches) return;
    document.addEventListener('pointermove', function (e) {
      var card = e.target.closest && e.target.closest('.card');
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  // Le forme decorative dell'intestazione seguono leggermente il puntatore.
  function initParallax() {
    var scene = document.querySelector('[data-parallax]');
    if (!scene || reduceMotion.matches || !window.matchMedia('(hover: hover)').matches) return;
    var raf = 0, tx = 0, ty = 0;
    window.addEventListener('pointermove', function (e) {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
      if (raf) return;
      raf = window.requestAnimationFrame(function () {
        raf = 0;
        scene.style.setProperty('--px', tx.toFixed(3));
        scene.style.setProperty('--py', ty.toFixed(3));
      });
    }, { passive: true });
  }

  function boot() {
    safe(initDrawer);
    safe(initDialogs);
    safe(initTopBar);
    safe(function () { Aura.reveal(); });
    safe(initCopy);
    safe(initRipple);
    safe(initSpotlight);
    safe(initParallax);
    safe(initSearchShortcut);
    Array.prototype.forEach.call(document.querySelectorAll('[data-search]'), function (f) { safe(function () { initSearch(f); }); });
    document.dispatchEvent(new CustomEvent('aura:ready'));
  }

  // DOMContentLoaded arriva dopo tutti gli script "defer": così anche nyra.js è pronto.
  if (document.readyState === 'complete') boot();
  else document.addEventListener('DOMContentLoaded', boot);
}());
