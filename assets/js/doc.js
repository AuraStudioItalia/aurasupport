// Pagina di un documento: doc.html?p=<Titolo>/<nome-docs>.md
(function () {
  'use strict';
  var Aura = window.Aura;
  var md = window.AuraMarkdown;
  var esc = md.escape;

  document.addEventListener('aura:ready', function () {
    var path = new URLSearchParams(location.search).get('p') || '';
    var view = document.getElementById('doc-view');
    var missing = document.getElementById('doc-missing');

    function notFound() {
      view.hidden = true;
      missing.hidden = false;
      document.title = 'Documento non trovato · Supporto Aura';
      var meta = document.querySelector('meta[name="robots"]');
      if (meta) meta.setAttribute('content', 'noindex');
    }

    Aura.loadIndex().then(function (index) {
      // Solo i documenti elencati nell'indice possono essere aperti.
      var doc = index.docs.filter(function (d) { return d.path === path; })[0];
      if (!doc) { notFound(); return; }
      Aura.nyra && Aura.nyra.setDocument(doc);

      return fetch(Aura.docFileUrl(doc), { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('Documento non disponibile');
        return r.text();
      }).then(function (text) {
        // Il titolo è già nell'intestazione: il primo "# " del file non si ripete.
        var body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^\s*#\s+.+\n/, '');
        var out = md.render(body);
        var tone = Aura.categoryTone(doc.category, index.categories);

        document.title = doc.title + ' · Supporto Aura';
        var desc = document.querySelector('meta[name="description"]');
        if (desc) desc.setAttribute('content', doc.description);

        document.getElementById('crumb-category').textContent = doc.category;
        document.getElementById('crumb-category').href = 'index.html?q=' + encodeURIComponent(doc.category);
        document.getElementById('crumb-title').textContent = doc.title;
        var chip = document.getElementById('doc-category');
        chip.className = 'chip doc-chip tone-' + tone;
        chip.innerHTML = '<span class="icon icon-filled" aria-hidden="true">' + Aura.categoryIcon(doc.category) + '</span>' + esc(doc.category);
        document.getElementById('doc-title').textContent = doc.title;
        document.getElementById('doc-lead').textContent = doc.description;
        var words = doc.text.split(/\s+/).length;
        document.getElementById('doc-time').textContent = Math.max(1, Math.round(words / 200)) + ' min di lettura';
        document.getElementById('doc-shape-icon').textContent = Aura.categoryIcon(doc.category);
        document.querySelector('.doc-hero').classList.add('tone-' + tone);

        var article = document.getElementById('doc-body');
        article.innerHTML = out.html;
        // Il primo paragrafo è già mostrato come sottotitolo: non ripeterlo.
        var first = article.firstElementChild;
        if (first && first.tagName === 'P' && doc.description && Aura.norm(first.textContent.trim()).indexOf(Aura.norm(doc.description.slice(0, 60))) === 0) first.remove();
        // I link ad altri documenti con percorso relativo ("../Altro/file.md" o "Altro/file.md").
        Array.prototype.forEach.call(article.querySelectorAll('a[href$=".md"]'), function (a) {
          var href = decodeURIComponent(a.getAttribute('href')).replace(/^\.\//, '').replace(/^docs\//, '');
          var target = href.indexOf('../') === 0 ? href.slice(3) : href.indexOf('/') === -1 ? doc.category + '/' + href : href;
          if (index.docs.some(function (d) { return d.path === target; })) a.setAttribute('href', 'doc.html?p=' + encodeURIComponent(target));
        });
        // Immagini relative: rispetto alla cartella del documento.
        Array.prototype.forEach.call(article.querySelectorAll('img'), function (img) {
          var src = img.getAttribute('src');
          if (src && !/^(https?:|data:|\/)/i.test(src)) img.setAttribute('src', 'docs/' + encodeURIComponent(doc.category) + '/' + src.split('/').map(encodeURIComponent).join('/'));
        });
        Array.prototype.forEach.call(article.children, function (el) { el.classList.add('reveal'); });

        buildToc(out.headings);
        buildRelated(index, doc);
        Aura.reveal(view);
        view.setAttribute('aria-busy', 'false');

        // Salta alla sezione indicata nell'indirizzo, se presente.
        if (location.hash.length > 1 && location.hash !== '#nyra') {
          var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
          if (target) target.scrollIntoView();
        }
      });
    }).catch(function (err) {
      console.error(err);
      notFound();
    });
  });

  function buildToc(headings) {
    var toc = document.getElementById('doc-toc');
    var list = headings.filter(function (h) { return h.level === 2; });
    if (list.length < 2) { toc.hidden = true; return; }
    toc.querySelector('ul').innerHTML = list.map(function (h) {
      return '<li><a href="#' + esc(h.id) + '" data-toc="' + esc(h.id) + '">' + esc(h.text) + '</a></li>';
    }).join('');
    toc.hidden = false;

    // Evidenzia la sezione che stai leggendo.
    if (typeof IntersectionObserver !== 'function') return;
    var links = Array.prototype.slice.call(toc.querySelectorAll('[data-toc]'));
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { visible[e.target.id] = e.isIntersecting; });
      var current = null;
      for (var i = 0; i < list.length; i++) if (visible[list[i].id]) { current = list[i].id; break; }
      if (!current) return;
      links.forEach(function (a) { a.classList.toggle('is-active', a.getAttribute('data-toc') === current); });
    }, { rootMargin: '-80px 0px -55% 0px' });
    list.forEach(function (h) { var el = document.getElementById(h.id); if (el) io.observe(el); });
  }

  function buildRelated(index, doc) {
    var box = document.getElementById('doc-related');
    var same = index.docs.filter(function (d) { return d.category === doc.category && d !== doc; });
    var others = same.length < 3 ? Aura.search(index, doc.title + ' ' + (doc.headings || []).join(' '), 6)
      .map(function (r) { return r.doc; })
      .filter(function (d) { return d !== doc && same.indexOf(d) === -1; }) : [];
    var list = same.concat(others).slice(0, 4);
    if (!list.length) { box.hidden = true; return; }
    box.querySelector('ul').innerHTML = list.map(function (d) {
      var tone = Aura.categoryTone(d.category, index.categories);
      return '<li class="reveal"><a class="card card-link related-card" href="' + esc(Aura.docUrl(d)) + '">' +
        '<span class="search-option-icon tone-' + tone + '" aria-hidden="true"><span class="icon">' + Aura.categoryIcon(d.category) + '</span></span>' +
        '<span><span class="search-option-category">' + esc(d.category) + '</span><span class="title-m">' + esc(d.title) + '</span></span>' +
        '<span class="icon related-go" aria-hidden="true">arrow_forward</span></a></li>';
    }).join('');
    box.hidden = false;
  }
}());
