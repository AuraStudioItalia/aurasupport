// Home del Centro Supporto: argomenti generati da docs/index.json e ricerche frequenti.
(function () {
  'use strict';
  var Aura = window.Aura;
  var esc = window.AuraMarkdown.escape;

  document.addEventListener('aura:ready', function () {
    var grid = document.getElementById('topics');
    var popular = document.getElementById('popular');
    var count = document.getElementById('docs-count');
    var search = document.getElementById('hero-search');

    // ?q=... nell'indirizzo riempie subito la ricerca.
    var q = new URLSearchParams(location.search).get('q');
    if (q && search && search.setQuery) search.setQuery(q, true);

    Aura.loadIndex().then(function (index) {
      if (count) count.textContent = String(index.docs.length);

      if (popular) {
        popular.innerHTML = index.docs.slice(0, 5).map(function (d) {
          return '<li><a class="chip chip-assist chip-link" href="' + esc(Aura.docUrl(d)) + '"><span class="icon" aria-hidden="true">' + Aura.categoryIcon(d.category) + '</span>' + esc(d.title) + '</a></li>';
        }).join('');
        popular.closest('.hero-popular').hidden = !index.docs.length;
      }

      if (grid) {
        var shapes = ['shape-cookie9', 'shape-clover4', 'shape-sunny', 'shape-cookie6', 'shape-clover8', 'shape-cookie12'];
        grid.innerHTML = index.categories.map(function (cat, i) {
          var docs = index.docs.filter(function (d) { return d.category === cat; });
          var tone = Aura.categoryTone(cat, index.categories);
          return '<article class="card topic reveal tone-' + tone + '">' +
            '<div class="topic-head">' +
              '<span class="topic-icon" aria-hidden="true"><span class="topic-shape ' + shapes[i % shapes.length] + '"></span><span class="icon icon-filled">' + Aura.categoryIcon(cat) + '</span></span>' +
              '<div><h3 class="title-l">' + esc(cat) + '</h3><p class="topic-count">' + docs.length + (docs.length === 1 ? ' articolo' : ' articoli') + '</p></div>' +
            '</div>' +
            '<ul class="topic-list" role="list">' + docs.map(function (d) {
              return '<li><a class="topic-link" href="' + esc(Aura.docUrl(d)) + '"><span class="icon" aria-hidden="true">article</span><span>' + esc(d.title) + '</span><span class="icon topic-go" aria-hidden="true">chevron_right</span></a></li>';
            }).join('') + '</ul>' +
          '</article>';
        }).join('');
        if (!index.categories.length) grid.innerHTML = '<p class="lead">Non ci sono ancora documenti. Chiedi a Nyra o contatta il team.</p>';
        grid.setAttribute('aria-busy', 'false');
        Aura.reveal(grid);
      }
    }).catch(function () {
      if (grid) {
        grid.setAttribute('aria-busy', 'false');
        grid.innerHTML = '<div class="status status-error" role="alert"><span class="icon" aria-hidden="true">cloud_off</span><span>Non è stato possibile caricare gli argomenti. Ricarica la pagina o chiedi direttamente a Nyra.</span></div>';
      }
    });
  });
}());
