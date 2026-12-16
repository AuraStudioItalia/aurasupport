# Centro Supporto Aura

Il centro assistenza di Aura Studio Italia (https://support.aurastudioitalia.it), con design Material 3 Expressive coerente con il sito di Aura.

- **Ricerca** nei documenti di `docs/`: tollera accenti ed errori di battitura, con `/` o `Ctrl+K` si arriva alla barra.
- **Nyra**: l'assistente AI risponde usando i documenti del supporto come contesto e indica i documenti correlati.
- **Contatti** diretti con il team (email e Discord).

## Aggiungere un documento

I documenti sono file Markdown organizzati così:

```
docs/<Titolo della categoria>/<nome-docs>.md
```

Il nome della cartella diventa la categoria mostrata nella ricerca; il primo `# Titolo` del file è il titolo del documento (altrimenti si usa il nome del file). Il primo paragrafo diventa il sottotitolo.

Dopo aver aggiunto, rinominato o modificato un documento bisogna rigenerare l'indice della ricerca:

```
node build-docs.mjs
```

Se modifichi i file direttamente su GitHub non serve: la GitHub Action in `.github/workflows/docs-index.yml` rigenera `docs/index.json` a ogni push su `docs/`.

Nel Markdown puoi usare titoli, elenchi, tabelle, link, immagini (anche relative alla cartella del documento) e riquadri:

```
> [!TIP]
> Un suggerimento.
```

Tipi disponibili: `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`.

## Struttura

```
index.html            home: ricerca, argomenti, Nyra, accesso rapido, contatti
doc.html              lettore dei documenti (doc.html?p=<Categoria>/<file>.md)
docs/                 documenti + index.json (generato)
assets/css/aura-base.css  token e componenti M3 copiati dal sito Aura (_src/styles 01-04, 06)
assets/css/support.css    stili del centro supporto
assets/js/            app.js (ricerca e comportamenti comuni), nyra.js, markdown.js, home.js, doc.js
pages/                vecchi indirizzi, ora reindirizzano ai documenti
```

Per provarlo in locale: `python3 -m http.server 8080` e apri http://localhost:8080.
