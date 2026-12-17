// Nyra nel Centro Supporto: chat in un pannello laterale che risponde
// usando i documenti di docs/ come contesto. Le risposte arrivano in streaming (SSE).
(function () {
  'use strict';

  var API = 'https://api-nyra-temp-cloudflare.aurastudio-italia.workers.dev/nyra';
  var MAX_HISTORY = 12;          // messaggi precedenti inviati a Nyra
  var CONTEXT_CHARS = 14000;     // testo massimo dei documenti nel contesto
  var STORAGE_KEY = 'aura-support-nyra';

  var Aura = window.Aura;
  var md = window.AuraMarkdown;
  var esc = md.escape;

  var gate;
  var sheet, log, form, input, sendBtn, emptyState, statusEl;
  var history = [];
  var busy = false;
  var controller = null;
  var pageDoc = null; // documento aperto (pagina doc.html)

  function systemPrompt(contextDocs) {
    var parts = [
      'Sei Nyra, l\'assistente virtuale del Centro Supporto di Aura Studio Italia (support.aurastudioitalia.it).',
      'Aura Studio Italia è un collettivo di giovani sviluppatori italiani che crea app gratuite e open source (Launchboard, Nyra, Docs, Tasks, Calendar, AuraVerse e altre).',
      '',
      'COME RISPONDI',
      '- Sempre in italiano, con tono cordiale, chiaro e professionale. Dai del tu.',
      '- Vai dritto al punto: di solito bastano 2-6 frasi o un breve elenco numerato di passaggi. Usa markdown semplice (grassetto, elenchi); niente titoli grandi.',
      '- Basati sui DOCUMENTI DEL SUPPORTO qui sotto. Quando una risposta viene da un documento, aggiungi alla fine il link nel formato [Titolo del documento](doc.html?p=PERCORSO) usando il percorso indicato.',
      '- Se i documenti non contengono la risposta, dillo con onestà, dai al massimo un consiglio generale prudente e indirizza al team: email support@aurastudioitalia.it oppure Discord https://discord.gg/JQJyEuufU9.',
      '- Non inventare procedure, menu, link, prezzi, tempi o funzionalità di Aura.',
      '- Non chiedere mai password, codici di verifica o dati sensibili; ricorda che lo staff non li chiede mai.',
      '- Non puoi sbloccare account, reimpostare password o rimuovere ban: per questo serve il team.',
      '- Rispondi solo a domande che riguardano Aura e il supporto; per richieste estranee spiega gentilmente che qui puoi aiutare solo con Aura. Non generare file.',
    ];
    if (pageDoc) parts.push('', 'L\'utente sta leggendo il documento "' + pageDoc.title + '" (categoria "' + pageDoc.category + '").');
    parts.push('', 'DOCUMENTI DEL SUPPORTO');
    if (!contextDocs.length) parts.push('(nessun documento pertinente trovato)');
    contextDocs.forEach(function (d) {
      parts.push('', '---', 'Categoria: ' + d.category, 'Titolo: ' + d.title, 'Percorso: ' + encodeURIComponent(d.path), 'Contenuto: ' + d.text);
    });
    return parts.join('\n');
  }

  // Sceglie i documenti da passare a Nyra: tutti se sono pochi, altrimenti i più pertinenti.
  function pickContext(index, question) {
    var total = index.docs.reduce(function (n, d) { return n + d.text.length; }, 0);
    var chosen = [];
    if (total <= CONTEXT_CHARS) chosen = index.docs.slice();
    else {
      var recent = history.filter(function (m) { return m.role === 'user'; }).slice(-2).map(function (m) { return m.content; }).join(' ');
      var hits = Aura.search(index, question, 5);
      if (hits.length < 3 && recent) hits = hits.concat(Aura.search(index, recent + ' ' + question, 5));
      if (pageDoc) chosen.push(pageDoc);
      hits.forEach(function (h) { if (chosen.indexOf(h.doc) === -1) chosen.push(h.doc); });
      var used = 0;
      chosen = chosen.filter(function (d) { used += d.text.length; return used <= CONTEXT_CHARS || d === chosen[0]; });
    }
    var sources = Aura.search(index, question, 3).map(function (r) { return r.doc; });
    if (pageDoc && sources.indexOf(pageDoc) === -1 && !sources.length) sources.push(pageDoc);
    return { docs: chosen, sources: sources };
  }

  // ------------------------------ UI ------------------------------
  function build() {
    sheet = document.createElement('dialog');
    sheet.className = 'nyra-sheet';
    sheet.id = 'nyra';
    sheet.setAttribute('aria-labelledby', 'nyra-title');
    sheet.innerHTML =
      '<div class="nyra-head">' +
        '<span class="nyra-avatar" aria-hidden="true"><span class="nyra-avatar-shape shape-cookie9"></span><span class="icon icon-filled">auto_awesome</span></span>' +
        '<div class="nyra-head-text"><h2 class="title-m" id="nyra-title">Nyra</h2><p>Assistente del supporto · AI</p></div>' +
        '<button class="icon-btn" type="button" id="nyra-reset" aria-label="Nuova conversazione" title="Nuova conversazione"><span class="icon" aria-hidden="true">edit_square</span></button>' +
        '<button class="icon-btn" type="button" data-close-dialog aria-label="Chiudi Nyra"><span class="icon" aria-hidden="true">close</span></button>' +
      '</div>' +
      '<div class="nyra-log" id="nyra-log" role="log" aria-live="polite" aria-relevant="additions">' +
        '<div class="nyra-empty" id="nyra-empty">' +
          '<span class="nyra-hero-shape" aria-hidden="true"><span class="shape-sunny"></span><span class="icon icon-filled">auto_awesome</span></span>' +
          '<p class="title-l">Ciao, sono Nyra</p>' +
          '<p class="nyra-empty-text">Descrivimi il problema: cerco la risposta nella documentazione di Aura e ti guido passo passo.</p>' +
          '<ul class="nyra-suggestions" role="list">' +
            suggestion('Ho dimenticato la password, come la recupero?') +
            suggestion('Perché il mio account è stato disabilitato?') +
            suggestion('Sono stato rimosso dalla community: cosa posso fare?') +
            suggestion('Come contatto il team di Aura?') +
          '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="nyra-empty" id="nyra-gate" hidden>' +
        '<span class="nyra-hero-shape" aria-hidden="true"><span class="shape-sunny"></span><span class="icon icon-filled">person</span></span>' +
        '<p class="title-l">Accedi per usare Nyra</p>' +
        '<p class="nyra-empty-text">Per motivi di sicurezza, devi accedere prima di usare Nyra. Ma non preoccuparti! Le documentazioni restano comunque disponibili anche senza account.</p>' +
        '<div class="nyra-actions"><button class="btn btn-filled btn-m" type="button" data-login=""><span class="icon" aria-hidden="true">person</span>Login</button></div>' +
      '</div>' +
      '<form class="nyra-composer" id="nyra-form">' +
        '<label class="visually-hidden" for="nyra-input">Scrivi la tua domanda per Nyra</label>' +
        '<textarea id="nyra-input" rows="1" maxlength="2000" placeholder="Scrivi la tua domanda…" autocomplete="off" enterkeyhint="send"></textarea>' +
        '<button class="nyra-send" type="submit" id="nyra-send" aria-label="Invia"><span class="icon icon-filled" aria-hidden="true">arrow_upward</span></button>' +
      '</form>' +
      '<p class="nyra-disclaimer">Nyra è un\'AI e può sbagliare. Non condividere mai la password. Per problemi con l\'account <a href="mailto:support@aurastudioitalia.it">scrivi al team</a>.</p>' +
      '<p class="visually-hidden" role="status" id="nyra-status"></p>';
    document.body.appendChild(sheet);

    log = sheet.querySelector('#nyra-log');
    form = sheet.querySelector('#nyra-form');
    input = sheet.querySelector('#nyra-input');
    sendBtn = sheet.querySelector('#nyra-send');
    emptyState = sheet.querySelector('#nyra-empty');
    statusEl = sheet.querySelector('#nyra-status');
    gate = sheet.querySelector('#nyra-gate');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) { stop(); return; }
      ask(input.value);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) ask(input.value); }
    });
    input.addEventListener('input', autosize);
    sheet.addEventListener('click', function (e) {
      var s = e.target.closest('[data-suggest]');
      if (s) { ask(s.getAttribute('data-suggest')); return; }
      var login = e.target.closest('[data-login]');
      if (login) { Aura.auth.login(login.getAttribute('data-login')); return; }
      var retry = e.target.closest('[data-retry]');
      if (retry) { retry.closest('.nyra-msg').remove(); ask(retry.getAttribute('data-retry'), true); }
    });
    sheet.querySelector('#nyra-reset').addEventListener('click', reset);
    sheet.addEventListener('close', function () {
      document.body.classList.remove('has-dialog');
      if (location.hash === '#nyra') history_replace();
    });
    sheet.addEventListener('click', function (e) {
      if (e.target !== sheet) return;
      var r = sheet.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) sheet.close();
    });
    sheet.addEventListener('click', function (e) {
      var a = e.target.closest('.nyra-bubble a, .nyra-sources a');
      if (a && a.getAttribute('href') && a.getAttribute('href').indexOf('doc.html') === 0) sheet.close();
    });

    restore();
    updateGate();
    document.addEventListener('aura:auth', updateGate);
  }

  // Senza accesso Nyra mostra solo l'invito al login, al posto della chat.
  function updateGate() {
    if (!sheet) return;
    var locked = !(Aura.auth && Aura.auth.user());
    gate.hidden = !locked;
    log.hidden = locked;
    form.hidden = locked;
    sheet.querySelector('#nyra-reset').hidden = locked;
    sheet.classList.toggle('is-locked', locked);
  }

  function history_replace() {
    try { window.history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignora */ }
  }

  function suggestion(text) {
    return '<li><button class="chip chip-assist chip-link" type="button" data-suggest="' + esc(text) + '"><span class="icon" aria-hidden="true">chat_bubble</span>' + esc(text) + '</button></li>';
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  }

  function setBusy(v) {
    busy = v;
    sheet.classList.toggle('is-busy', v);
    sendBtn.setAttribute('aria-label', v ? 'Interrompi la risposta' : 'Invia');
    sendBtn.querySelector('.icon').textContent = v ? 'stop' : 'arrow_upward';
  }

  function scrollDown(force) {
    var near = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
    if (force || near) log.scrollTop = log.scrollHeight;
  }

  function addMessage(role, html) {
    if (emptyState) emptyState.hidden = true;
    var el = document.createElement('div');
    el.className = 'nyra-msg nyra-msg-' + role;
    el.innerHTML = role === 'bot'
      ? '<span class="nyra-msg-avatar shape-cookie9" aria-hidden="true"><span class="icon icon-filled">auto_awesome</span></span><div class="nyra-bubble md-body">' + html + '</div>'
      : '<div class="nyra-bubble">' + html + '</div>';
    log.appendChild(el);
    scrollDown(true);
    return el;
  }

  function typing() {
    return addMessage('bot', '<span class="nyra-typing" aria-label="Nyra sta scrivendo"><span></span><span></span><span></span></span>');
  }

  function sourcesHtml(sources) {
    if (!sources.length) return '';
    return '<div class="nyra-sources"><p>Documenti correlati</p><ul role="list">' + sources.map(function (d) {
      return '<li><a class="chip chip-assist chip-link" href="' + esc(Aura.docUrl(d)) + '"><span class="icon" aria-hidden="true">description</span>' + esc(d.title) + '</a></li>';
    }).join('') + '</ul></div>';
  }

  // ---------------------------- Logica ----------------------------
  function ask(text, isRetry) {
    var question = String(text || '').trim();
    if (!question || busy) return;
    input.value = '';
    autosize();
    if (!isRetry) addMessage('user', esc(question).replace(/\n/g, '<br>'));
    var bot = typing();
    var bubble = bot.querySelector('.nyra-bubble');
    setBusy(true);
    statusEl.textContent = 'Nyra sta scrivendo…';

    var authed = Aura.auth ? Aura.auth.token() : Promise.resolve(null);
    authed.then(function (token) {
      if (!token) { loginRequired(bot, bubble, question); return null; }
      return Aura.loadIndex().catch(function () { return { categories: [], docs: [] }; }).then(function (index) {
        return [index, token];
      });
    }).then(function (args) {
      if (!args) return;
      var index = args[0];
      var ctx = pickContext(index, question);
      controller = new AbortController();
      return fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + args[1] },
        body: JSON.stringify({
          message: question,
          history: history.slice(-MAX_HISTORY),
          systemPrompt: systemPrompt(ctx.docs),
          temperature: 0.3,
          stream: true,
        }),
        signal: controller.signal,
      }).then(function (res) {
        if (!res.ok) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            throw new Error(data && data.error ? String(data.error.message || data.error) : 'Errore del server (' + res.status + ')');
          });
        }
        var text = '';
        var frame = 0;
        function paint() {
          frame = 0;
          bubble.innerHTML = md.render(text).html + '<span class="nyra-caret" aria-hidden="true"></span>';
          bot.classList.add('is-streaming');
          scrollDown(false);
        }
        return readResponse(res, function (delta) {
          text += delta;
          if (!frame) frame = window.requestAnimationFrame(paint);
        }).then(function (final) {
          if (frame) window.cancelAnimationFrame(frame);
          var reply = (final && typeof final.reply === 'string' && final.reply) || text;
          if (!reply.trim()) throw new Error('Nyra non ha restituito una risposta.');
          finish(bot, bubble, reply, ctx.sources);
          if (final && Array.isArray(final.updatedHistory)) history = final.updatedHistory.slice(-MAX_HISTORY * 2);
          else history.push({ role: 'user', content: question }, { role: 'assistant', content: reply });
          save();
        });
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') {
        var partial = bubble.textContent.trim();
        bot.classList.remove('is-streaming');
        if (partial) {
          var caret = bubble.querySelector('.nyra-caret');
          if (caret) caret.remove();
          bubble.insertAdjacentHTML('beforeend', '<p class="nyra-note">Risposta interrotta.</p>');
        } else bot.remove();
        statusEl.textContent = 'Risposta interrotta.';
        return;
      }
      bot.classList.remove('is-streaming');
      bot.classList.add('is-error');
      bubble.innerHTML = '<p><strong>Non sono riuscita a rispondere.</strong> ' + esc(err && err.message ? err.message : 'Controlla la connessione e riprova.') + '</p>' +
        '<div class="nyra-actions"><button class="btn btn-tonal btn-s" type="button" data-retry="' + esc(question) + '"><span class="icon" aria-hidden="true">refresh</span>Riprova</button>' +
        '<a class="btn btn-text btn-s" href="mailto:support@aurastudioitalia.it"><span class="icon" aria-hidden="true">mail</span>Scrivi al team</a></div>';
      statusEl.textContent = 'Errore: Nyra non ha risposto.';
    }).then(function () {
      controller = null;
      setBusy(false);
      if (sheet.open) input.focus();
    });
  }

  // Nyra richiede l'accesso: mostro il pulsante per il login centrale.
  function loginRequired(bot, bubble, question) {
    bot.classList.remove('is-streaming');
    var canLogin = Aura.auth && Aura.auth.available;
    bubble.innerHTML = '<p>Per motivi di sicurezza, devi accedere prima di usare Nyra. Ma non preoccuparti! Le documentazioni restano comunque disponibili anche senza account.</p>' +
      '<div class="nyra-actions">' +
        (canLogin ? '<button class="btn btn-filled btn-s" type="button" data-login="' + esc(question) + '"><span class="icon" aria-hidden="true">person</span>Login</button>' : '') +
        '<a class="btn btn-text btn-s" href="mailto:support@aurastudioitalia.it"><span class="icon" aria-hidden="true">mail</span>Scrivi al team</a>' +
      '</div>';
    statusEl.textContent = 'Accesso richiesto per usare Nyra.';
    scrollDown(true);
  }

  function finish(bot, bubble, reply, sources) {
    bot.classList.remove('is-streaming');
    bubble.innerHTML = md.render(reply).html;
    bot.insertAdjacentHTML('beforeend', sourcesHtml(sources));
    bot.dataset.sources = sources.map(function (d) { return d.path; }).join('\n');
    statusEl.textContent = 'Nyra ha risposto.';
    scrollDown(false);
  }

  function stop() { if (controller) controller.abort(); }

  // Legge la risposta: SSE con {"delta"} e un evento finale {"done", "reply", "updatedHistory"}, oppure JSON.
  function readResponse(res, onDelta) {
    var type = res.headers.get('content-type') || '';
    if (type.indexOf('application/json') !== -1) {
      return res.json().then(function (data) { if (data.reply) onDelta(data.reply); return data; });
    }
    if (!res.body || !res.body.getReader) {
      return res.text().then(function (t) { onDelta(t); return { reply: t }; });
    }
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buffer = '';
    var final = null;
    function handle(line) {
      if (!line || line.charAt(0) === ':' || /^(event|id|retry):/.test(line)) return;
      var data = line.indexOf('data:') === 0 ? line.slice(5).trim() : line.trim();
      if (!data || data === '[DONE]') return;
      var ev;
      try { ev = JSON.parse(data); } catch (e) { onDelta(data); return; }
      if (ev.error) throw new Error(ev.error.message || ev.error);
      if (typeof ev.delta === 'string') onDelta(ev.delta);
      else if (ev.choices && ev.choices[0] && ev.choices[0].delta && typeof ev.choices[0].delta.content === 'string') onDelta(ev.choices[0].delta.content);
      if (ev.done || ev.reply != null || ev.updatedHistory) final = Object.assign(final || {}, ev);
    }
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          buffer += decoder.decode();
          buffer.split('\n').forEach(handle);
          return final;
        }
        buffer += decoder.decode(r.value, { stream: true });
        var lines = buffer.split('\n');
        buffer = lines.pop();
        lines.forEach(handle);
        return pump();
      });
    }
    return pump();
  }

  // La conversazione resta finché la scheda è aperta (anche cambiando pagina).
  function save() {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ history: history })); } catch (e) { /* storage non disponibile */ }
  }

  function restore() {
    var data;
    try { data = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { data = null; }
    if (!data || !Array.isArray(data.history) || !data.history.length) return;
    history = data.history;
    history.forEach(function (m) {
      if (m.role === 'user') addMessage('user', esc(m.content).replace(/\n/g, '<br>'));
      else if (m.role === 'assistant') addMessage('bot', md.render(m.content).html);
    });
  }

  function reset() {
    stop();
    history = [];
    try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignora */ }
    Array.prototype.forEach.call(log.querySelectorAll('.nyra-msg'), function (m) { m.remove(); });
    emptyState.hidden = false;
    emptyState.classList.remove('is-entering');
    void emptyState.offsetWidth;
    emptyState.classList.add('is-entering');
    input.focus();
  }

  function open(question) {
    if (!sheet) build();
    if (!sheet.open) {
      sheet.showModal();
      document.body.classList.add('has-dialog');
    }
    var ready = Aura.auth ? Aura.auth.ready : Promise.resolve();
    ready.then(function () {
      updateGate();
      if (!gate.hidden) { // non collegato: resta l'invito al login
        gate.querySelector('[data-login]').setAttribute('data-login', question ? String(question) : '');
        return;
      }
      scrollDown(true);
      if (question && String(question).trim()) ask(question);
      else window.setTimeout(function () { input.focus(); }, 50);
    });
  }

  Aura.nyra = {
    open: open,
    setDocument: function (doc) { pageDoc = doc; },
  };

  // Pulsanti e moduli che aprono Nyra: [data-nyra] e <form data-nyra-form>.
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-nyra]');
    if (!t) return;
    e.preventDefault();
    open(t.getAttribute('data-nyra'));
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-nyra-form]');
    if (!f) return;
    e.preventDefault();
    var field = f.querySelector('input, textarea');
    var q = field ? field.value : '';
    if (field) field.value = '';
    open(q);
  });

  // Apertura diretta con #nyra o ?nyra=domanda nell'indirizzo.
  document.addEventListener('aura:ready', function () {
    // Ritorno dal login: riapro Nyra con la domanda lasciata in sospeso
    var pending = Aura.auth ? Aura.auth.takePending() : null;
    if (pending) {
      Aura.auth.ready.then(function () { open(pending === '#open' ? '' : pending); });
      return;
    }
    var params = new URLSearchParams(location.search);
    if (params.has('nyra')) open(params.get('nyra'));
    else if (location.hash === '#nyra') open();
  });
}());
