#!/usr/bin/env node
// Indice dei documenti del Centro Supporto Aura: nessuna dipendenza, solo Node.js (>= 18).
//
//   node build-docs.mjs      legge docs/<Titolo>/<nome-docs>.md e scrive docs/index.json
//
// Il sito è statico (GitHub Pages): il browser non può elencare le cartelle,
// quindi la ricerca usa questo indice. Rigeneralo ogni volta che aggiungi,
// rinomini o modifichi un documento (lo fa anche la GitHub Action in .github/workflows).

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DOCS = join(ROOT, 'docs');

// "recupero-password" -> "Recupero password"
const prettify = (name) => {
  const s = name.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

// Toglie la sintassi markdown, per la ricerca e gli estratti.
function plain(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^>\s*\[!\w+\]\s*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_~`|]/g, '')
    .replace(/^\s*-{3,}\s*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function main() {
  const dirs = (await readdir(DOCS, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_'))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, 'it'));

  const docs = [];
  for (const category of dirs) {
    const files = (await readdir(join(DOCS, category)))
      .filter((f) => f.toLowerCase().endsWith('.md') && !f.startsWith('_'))
      .sort((a, b) => a.localeCompare(b, 'it'));
    for (const file of files) {
      const raw = (await readFile(join(DOCS, category, file), 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      // Un eventuale front matter YAML viene ignorato.
      const md = raw.replace(/^---\n[\s\S]*?\n---\n/, '');
      const h1 = md.match(/^#\s+(.+?)\s*#*\s*$/m);
      const headings = [...md.matchAll(/^#{2,3}\s+(.+?)\s*#*\s*$/gm)].map((m) => plain(m[1]));
      // Descrizione: il primo paragrafo di testo dopo il titolo.
      const firstPara = md
        .split(/\n\s*\n/)
        .map((b) => b.trim())
        .find((b) => b && !/^(#|>|```|[-*+]\s|\d+[.)]\s|!\[|\|)/.test(b));
      // Il testo per la ricerca e gli estratti non ripete il titolo.
      const text = plain(h1 ? md.replace(h1[0], '') : md);
      docs.push({
        category,
        title: h1 ? plain(h1[1]) : prettify(file),
        file,
        path: `${category}/${file}`,
        description: firstPara ? plain(firstPara).slice(0, 220) : text.slice(0, 220),
        headings,
        text,
      });
    }
  }

  const index = { categories: dirs.filter((c) => docs.some((d) => d.category === c)), docs };
  await writeFile(join(DOCS, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  console.log(`  ✓ docs/index.json (${docs.length} documenti in ${index.categories.length} categorie)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
