// Renderer markdown piccolo e sicuro, usato per i documenti e per le risposte di Nyra.
// Tutto il testo viene prima "escapato": l'HTML scritto nel markdown non viene mai eseguito.
// Supporta: titoli, paragrafi, elenchi (anche annidati), citazioni e callout ([!NOTE], [!TIP],
// [!WARNING], [!IMPORTANT], [!CAUTION]), blocchi di codice, tabelle, linee, immagini e link.
(function (global) {
  'use strict';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Solo link sicuri: http(s), mailto, tel, ancore e percorsi relativi.
  function safeUrl(url) {
    var u = String(url).trim();
    if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(u)) return u;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) return u; // relativo senza schema
    return '#';
  }

  function slugify(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sezione';
  }

  // Inline: si lavora su testo già escapato.
  function inline(src, opts) {
    var codes = [];
    var s = esc(src).replace(/`([^`]+)`/g, function (_, c) {
      codes.push('<code>' + c + '</code>');
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    // Immagini e link
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, alt, url) {
      return '<img src="' + safeUrl(url.replace(/&amp;/g, '&')).replace(/"/g, '&quot;') + '" alt="' + alt + '" loading="lazy">';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, text, url) {
      var href = safeUrl(url.replace(/&amp;/g, '&'));
      var external = /^https?:/i.test(href) && !(opts && opts.sameOrigin && href.indexOf(location.origin) === 0);
      return '<a href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + text + '</a>';
    });
    // Link nudi
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, function (_, pre, url) {
      return pre + '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
    });
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
      .replace(/ {2,}\n|\\\n/g, '<br>');
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return codes[+i]; });
  }

  var CALLOUTS = {
    NOTE: { icon: 'info', label: 'Nota' },
    TIP: { icon: 'lightbulb', label: 'Suggerimento' },
    IMPORTANT: { icon: 'priority_high', label: 'Importante' },
    WARNING: { icon: 'warning', label: 'Attenzione' },
    CAUTION: { icon: 'error', label: 'Cautela' },
  };

  function render(md, opts) {
    opts = opts || {};
    var lines = String(md || '').replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
    var out = [];
    var headings = [];
    var usedIds = {};
    var i = 0;

    function isBlockStart(l) {
      return /^\s{0,3}(#{1,6}\s|>|```|~~~|[-*+]\s|\d+[.)]\s|(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(l) || /^\s*\|.*\|\s*$/.test(l);
    }

    function list(start) {
      // Raccoglie un elenco (con sotto-elenchi indentati) a partire dalla riga start.
      var m = lines[start].match(/^(\s*)([-*+]|\d+[.)])\s+/);
      var baseIndent = m[1].length;
      var ordered = /\d/.test(m[2]);
      var startNum = ordered ? parseInt(m[2], 10) : 1;
      var items = [];
      var j = start;
      while (j < lines.length) {
        var l = lines[j];
        var mm = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (mm && mm[1].length === baseIndent && /\d/.test(mm[2]) === ordered) {
          items.push({ text: [mm[3]], sub: [] });
          j++;
        } else if (mm && mm[1].length > baseIndent && items.length) {
          items[items.length - 1].sub.push(l);
          j++;
        } else if (l.trim() && /^\s+/.test(l) && items.length && !isBlockStart(l.trim())) {
          var cur = items[items.length - 1];
          (cur.sub.length ? cur.sub : cur.text).push(l.trim());
          j++;
        } else if (!l.trim() && j + 1 < lines.length && /^(\s*)([-*+]|\d+[.)])\s+/.test(lines[j + 1]) &&
          lines[j + 1].match(/^(\s*)/)[1].length >= baseIndent) {
          j++; // riga vuota dentro un elenco
        } else break;
      }
      var tag = ordered ? 'ol' : 'ul';
      var html = '<' + tag + (ordered && startNum !== 1 ? ' start="' + startNum + '"' : '') + '>';
      items.forEach(function (it, k) {
        var task = it.text[0].match(/^\[([ xX])\]\s+(.*)$/);
        var body = task
          ? '<span class="md-task' + (task[1] !== ' ' ? ' is-done' : '') + '" aria-hidden="true"></span>' + inline([task[2]].concat(it.text.slice(1)).join('\n'), opts)
          : inline(it.text.join('\n'), opts);
        html += '<li' + (ordered ? ' data-n="' + (startNum + k) + '"' : '') + '>' + body + (it.sub.length ? render(dedent(it.sub), opts).html : '') + '</li>';
      });
      return { html: html + '</' + tag + '>', next: j };
    }

    function dedent(arr) {
      var min = Infinity;
      arr.forEach(function (l) { if (l.trim()) min = Math.min(min, l.match(/^\s*/)[0].length); });
      return arr.map(function (l) { return l.slice(min === Infinity ? 0 : min); }).join('\n');
    }

    function cells(row) {
      return row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
    }

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      // Blocco di codice
      var fence = line.match(/^\s{0,3}(```|~~~)\s*([\w+-]*)/);
      if (fence) {
        var code = [];
        i++;
        while (i < lines.length && lines[i].trim().indexOf(fence[1]) !== 0) { code.push(lines[i]); i++; }
        i++;
        out.push('<pre class="md-code"' + (fence[2] ? ' data-lang="' + esc(fence[2]) + '"' : '') + '><code>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }

      // Titolo
      var h = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (h) {
        var level = Math.min(6, h[1].length + (opts.shiftHeadings || 0));
        var text = h[2];
        var id = slugify(text);
        if (usedIds[id]) id += '-' + (++usedIds[id]); else usedIds[id] = 1;
        if (h[1].length >= 2 && h[1].length <= 3) headings.push({ level: h[1].length, text: text.replace(/[*_`~]/g, ''), id: id });
        out.push('<h' + level + ' id="' + id + '">' + inline(text, opts) + '</h' + level + '>');
        i++;
        continue;
      }

      // Linea orizzontale
      if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue; }

      // Citazione o callout
      if (/^\s{0,3}>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s{0,3}>/.test(lines[i])) { quote.push(lines[i].replace(/^\s{0,3}>\s?/, '')); i++; }
        var kind = quote[0] && quote[0].match(/^\[!(\w+)\]\s*$/);
        var c = kind && CALLOUTS[kind[1].toUpperCase()];
        if (c) {
          out.push('<aside class="md-callout md-callout-' + kind[1].toLowerCase() + '"><span class="icon icon-filled" aria-hidden="true">' + c.icon +
            '</span><div><p class="md-callout-title">' + c.label + '</p>' + render(quote.slice(1).join('\n'), opts).html + '</div></aside>');
        } else {
          out.push('<blockquote>' + render(quote.join('\n'), opts).html + '</blockquote>');
        }
        continue;
      }

      // Tabella
      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        var head = cells(line);
        var aligns = cells(lines[i + 1]).map(function (a) { return /^:-+:$/.test(a) ? 'center' : /-:$/.test(a) ? 'right' : ''; });
        i += 2;
        var rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
        var al = function (k) { return aligns[k] ? ' class="ta-' + aligns[k] + '"' : ''; };
        out.push('<div class="md-table"><table><thead><tr>' + head.map(function (x, k) { return '<th' + al(k) + '>' + inline(x, opts) + '</th>'; }).join('') +
          '</tr></thead><tbody>' + rows.map(function (r) {
            return '<tr>' + head.map(function (_, k) { return '<td' + al(k) + '>' + inline(r[k] || '', opts) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>');
        continue;
      }

      // Elenco
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        var l = list(i);
        out.push(l.html);
        i = l.next;
        continue;
      }

      // Paragrafo
      var para = [];
      while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) { para.push(lines[i].replace(/^\s+/, '')); i++; }
      out.push('<p>' + inline(para.join('\n'), opts) + '</p>');
    }

    return { html: out.join('\n'), headings: headings };
  }

  global.AuraMarkdown = { render: render, inline: inline, escape: esc, slugify: slugify };
}(window));
