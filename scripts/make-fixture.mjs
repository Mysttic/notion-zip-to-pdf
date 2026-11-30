// Builds fixtures/notion-export.zip: a synthetic archive that mimics the layout
// and markup of a Notion "HTML, include subpages" export. Used for local testing.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { zipSync } from 'fflate';

const posix = path.posix;
const id = (seed) => createHash('md5').update(seed).digest('hex');
const uuid = (seed) => id(seed).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([head, body, crc]);
}

/** Minimal RGB PNG encoder, enough for placeholder images. */
function png(width, height, color) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = color(x / width, y / height);
      raw.set([r, g, b], row + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Approximation of the stylesheet Notion embeds in every exported page.
const NOTION_CSS = `
/* cspell:disable-file */
/* webkit printing magic: print all background colors */
html { -webkit-print-color-adjust: exact; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; }
html, body { margin: 0; padding: 0; }
@media only screen { body { margin: 2em auto; max-width: 900px; color: rgb(55, 53, 47); } }
body { line-height: 1.5; white-space: pre-wrap; }
a, a.visited { color: inherit; text-decoration: underline; }
.pdf-relative-link-path { font-size: 80%; color: #444; }
h1, h2, h3 { letter-spacing: -0.01em; line-height: 1.2; font-weight: 600; margin-bottom: 0; }
.page-title { font-size: 2.5rem; font-weight: 700; margin-top: 0; margin-bottom: 0.75em; }
h1 { font-size: 1.875rem; margin-top: 1.875rem; }
h2 { font-size: 1.5rem; margin-top: 1.5rem; }
h3 { font-size: 1.25rem; margin-top: 1.25rem; }
.source { border: 1px solid #ddd; border-radius: 3px; padding: 1.5em; word-break: break-all; }
.callout { border-radius: 3px; padding: 1rem; }
figure { margin: 1.25em 0; page-break-inside: avoid; }
figcaption { opacity: 0.5; font-size: 85%; margin-top: 0.5em; }
mark { background-color: transparent; }
.indented { padding-left: 1.5em; }
hr { background: transparent; display: block; width: 100%; height: 1px; visibility: visible; border: none; border-bottom: 1px solid rgba(55, 53, 47, 0.09); }
img { max-width: 100%; }
@media only print { img { max-height: 100vh; object-fit: contain; } }
@page { margin: 1in; }
.collection-content { font-size: 0.875rem; }
.column-list { display: flex; justify-content: space-between; }
.column { padding: 0 1em; }
.column:first-child { padding-left: 0; }
.column:last-child { padding-right: 0; }
.table_of_contents-item { display: block; font-size: 0.875rem; line-height: 1.3; padding: 0.125rem; }
.table_of_contents-indent-1 { margin-left: 1.5rem; }
.table_of_contents-link { text-decoration: none; opacity: 0.7; border-bottom: 1px solid rgba(55, 53, 47, 0.18); }
table, th, td { border: 1px solid rgba(55, 53, 47, 0.09); border-collapse: collapse; }
table { border-left: none; border-right: none; }
th, td { font-weight: normal; padding: 0.25em 0.5em; line-height: 1.5; min-height: 1.5em; text-align: left; }
th { color: rgba(55, 53, 47, 0.6); }
ol, ul { margin: 0; margin-block-start: 0.6em; margin-block-end: 0.6em; }
li > ol:first-child, li > ul:first-child { margin-block-start: 0.6em; }
ul > li { list-style: disc; }
ul.to-do-list { padding-inline-start: 0; }
ul.to-do-list > li { list-style: none; }
.to-do-children-checked { text-decoration: line-through; opacity: 0.375; }
ul.toggle > li { list-style: none; }
ul { padding-inline-start: 1.7em; }
ol { padding-inline-start: 1.6em; }
p { margin-top: 0.5em; margin-bottom: 0.5em; }
.simple-table { margin-top: 1em; font-size: 0.875rem; empty-cells: show; }
.simple-table td { height: 29px; min-width: 120px; }
.simple-table th { height: 29px; min-width: 120px; }
.simple-table-header-color { background: rgb(247, 246, 243); color: black; }
.simple-table-header { font-weight: 500; }
time { opacity: 0.5; }
.icon { display: inline-block; max-width: 1.2em; max-height: 1.2em; text-decoration: none; vertical-align: text-bottom; margin-right: 0.5em; }
img.icon { border-radius: 3px; }
.user-icon { width: 1.5em; height: 1.5em; border-radius: 100%; margin-right: 0.5rem; }
.text-icon { border: 1px solid #000; text-align: center; }
.page-cover-image { display: block; object-fit: cover; width: 100%; max-height: 30vh; }
.page-header-icon { font-size: 3rem; margin-bottom: 1rem; }
.page-header-icon-with-cover { margin-top: -0.72em; margin-left: 0.07em; }
.page-header-icon img { border-radius: 3px; }
.link-to-page { margin: 1em 0; padding: 0; border: none; font-weight: 500; }
p > .user { opacity: 0.5; }
td > .user, td > time { white-space: nowrap; }
input[type="checkbox"] { transform: scale(1.5); margin-right: 0.6em; vertical-align: middle; }
p { margin-top: 0.5em; margin-bottom: 0.5em; }
.image { border: none; margin: 1.5em 0; padding: 0; border-radius: 0; text-align: center; }
.code, code { background: rgba(135, 131, 120, 0.15); border-radius: 3px; padding: 0.2em 0.4em; font-size: 85%; tab-size: 2; }
code { color: #eb5757; }
.code { padding: 1.5em 1em; }
.code-wrap { white-space: pre-wrap; word-break: break-all; }
.code > code { background: none; padding: 0; font-size: 100%; color: inherit; }
blockquote { font-size: 1.25em; margin: 1em 0; padding-left: 1em; border-left: 3px solid rgb(55, 53, 47); }
.bookmark { text-decoration: none; max-height: 8em; padding: 0; display: flex; width: 100%; align-items: stretch; }
.sans { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI", Helvetica, "Apple Color Emoji", Arial, sans-serif, "Segoe UI Emoji", "Segoe UI Symbol"; }
.code { font-family: "SFMono-Regular", Menlo, Consolas, "PT Mono", "Liberation Mono", Courier, monospace; }
.serif { font-family: Lyon-Text, Georgia, ui-serif, serif; }
.mono { font-family: iawriter-mono, Nitti, Menlo, Courier, monospace; }
.highlight-default { color: rgba(55, 53, 47, 1); }
.highlight-blue { color: rgba(11, 110, 153, 1); }
.highlight-yellow_background { background: rgba(251, 243, 219, 1); }
.block-color-gray_background { background: rgba(241, 241, 239, 1); }
.block-color-blue_background { background: rgba(231, 243, 248, 1); }
.select-value-color-green { background-color: rgba(219, 237, 219, 1); }
.select-value-color-yellow { background-color: rgba(253, 236, 200, 1); }
.select-value-color-gray { background-color: rgba(227, 226, 224, 1); }
.checkbox { display: inline-flex; vertical-align: text-bottom; width: 16; height: 16; background-size: 16px; margin-left: 2px; margin-right: 5px; }
.checkbox-on { background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg%20width%3D%2216%22%20height%3D%2216%22%20viewBox%3D%220%200%2016%2016%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%0A%3Crect%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22%2358A9D7%22%2F%3E%0A%3Cpath%20d%3D%22M6.71429%2012.2852L14%204.9995L12.7143%203.71436L6.71429%209.71378L3.28571%206.2831L2%207.57092L6.71429%2012.2852Z%22%20fill%3D%22white%22%2F%3E%0A%3C%2Fsvg%3E"); }
.checkbox-off { background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg%20width%3D%2216%22%20height%3D%2216%22%20viewBox%3D%220%200%2016%2016%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%0A%3Crect%20x%3D%220.75%22%20y%3D%220.75%22%20width%3D%2214.5%22%20height%3D%2214.5%22%20fill%3D%22white%22%20stroke%3D%22%2336352F%22%20stroke-width%3D%221.5%22%2F%3E%0A%3C%2Fsvg%3E"); }
`;

const LOREM = [
  'Zażółć gęślą jaźń. Ten akapit sprawdza polskie znaki diakrytyczne oraz zawijanie dłuższego tekstu w obrębie strony, tak aby układ wydruku dało się ocenić na pierwszy rzut oka.',
  'System składa się z kilku niezależnych usług, które komunikują się przez kolejkę zdarzeń. Każda usługa ma własną bazę danych i wystawia interfejs HTTP opisany w dalszej części dokumentacji.',
  'Konfiguracja odbywa się przez zmienne środowiskowe. Wartości domyślne są dobrane tak, żeby środowisko lokalne uruchamiało się bez dodatkowych kroków, a środowisko produkcyjne wymagało jawnego podania sekretów.',
  'Przed wdrożeniem należy uruchomić zestaw testów integracyjnych. Testy tworzą tymczasową bazę, ładują dane przykładowe i sprawdzają najważniejsze ścieżki od początku do końca.',
];
let blockCounter = 0;
const bid = () => uuid(`block-${(blockCounter += 1)}`);
const p = (html) => `<p id="${bid()}" class="">${html}</p>`;
const h = (level, text) => `<h${level} id="${bid()}" class="">${text}</h${level}>`;
const paragraphs = (count, offset = 0) =>
  Array.from({ length: count }, (_, i) => p(LOREM[(i + offset) % LOREM.length])).join('');

const pages = [];
const files = {};

function definePage(title, icon, parent) {
  const name = `${title} ${id(title)}`;
  const dir = parent ? posix.join(parent.dir, parent.name) : '';
  const page = { title, icon, name, dir, path: posix.join(dir, `${name}.html`), assets: posix.join(dir, name) };
  pages.push(page);
  return page;
}

const rel = (from, target) => enc(posix.relative(from.dir || '.', target));
const subpage = (from, to) =>
  `<figure id="${bid()}" class="link-to-page"><a href="${rel(from, to.path)}"><span class="icon">${to.icon}</span>${to.title}</a></figure>`;

function image(from, file, width, caption, color) {
  const target = posix.join(from.assets, file);
  files[target] = png(640, 300, color);
  const href = rel(from, target);
  return (
    `<figure id="${bid()}" class="image"><a href="${href}"><img style="width:${width}px" src="${href}"/></a>` +
    `<figcaption>${caption}</figcaption></figure>`
  );
}

function write(page, body, properties = '') {
  const iconHtml = page.icon ? `<div class="page-header-icon undefined"><span class="icon">${page.icon}</span></div>` : '';
  files[page.path] = Buffer.from(
    '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>' +
      `<title>${page.title}</title><style>${NOTION_CSS}</style></head><body>` +
      `<article id="${uuid(page.title)}" class="page sans"><header>${iconHtml}` +
      `<h1 class="page-title">${page.title}</h1><p class="page-description"></p>${properties}</header>` +
      `<div class="page-body">${body}</div></article>` +
      '<span class="sans" style="font-size:14px;padding-top:2em"></span></body></html>',
    'utf8',
  );
}

const root = definePage('Dokumentacja projektu', '📘', null);
const intro = definePage('Wprowadzenie', '👋', root);
const install = definePage('Instalacja', '⚙️', root);
const requirements = definePage('Wymagania', '📋', install);
const config = definePage('Konfiguracja', '🔧', install);
const envVars = definePage('Zmienne środowiskowe', '🔑', config);
const api = definePage('API', '🔌', root);
const auth = definePage('Uwierzytelnianie', '🔒', api);
const endpoints = definePage('Endpointy', '🧭', api);
const notes = definePage('Notatki', '', root);

// Inline database: rows live in a folder that has no HTML file of its own.
const dbName = `Zadania ${id('Zadania')}`;
const row = (title) => {
  const name = `${title} ${id(title)}`;
  const dir = posix.join(root.dir, root.name, dbName);
  const page = { title, icon: '', name, dir, path: posix.join(dir, `${name}.html`), assets: posix.join(dir, name) };
  pages.push(page);
  return page;
};
const task1 = row('Migracja bazy danych');
const task2 = row('Przegląd bezpieczeństwa');
files[posix.join(root.dir, root.name, `${dbName}.csv`)] = Buffer.from('Name,Status\nMigracja bazy danych,Gotowe\n', 'utf8');

const headingId = bid();
write(
  root,
  `<nav id="${bid()}" class="block-color-gray table_of_contents"><div class="table_of_contents-item table_of_contents-indent-0"><a class="table_of_contents-link" href="#${headingId}">Architektura</a></div></nav>` +
    p('Ten dokument opisuje <strong>architekturę</strong>, <em>instalację</em> i <code>API</code> projektu. Zobacz też ' +
      `<a href="${rel(root, endpoints.path)}">Endpointy</a> oraz <a href="https://example.com/">stronę projektu</a>.`) +
    `<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex" id="${bid()}"><div style="font-size:1.5em"><span class="icon">💡</span></div><div style="width:100%">${p('Wskazówka: sekcje poniżej odpowiadają podstronom w Notion.')}</div></figure>` +
    `<h1 id="${headingId}" class="">Architektura</h1>` +
    paragraphs(2) +
    image(root, 'architektura.png', 528, 'Schemat architektury', (x, y) => [40 + x * 120, 110 + y * 90, 200]) +
    h(2, 'Komponenty') +
    `<ul id="${bid()}" class="bulleted-list"><li style="list-style-type:disc">Brama API</li></ul>` +
    `<ul id="${bid()}" class="bulleted-list"><li style="list-style-type:disc">Kolejka zdarzeń</li></ul>` +
    h(3, 'Zależności') +
    `<ol type="1" id="${bid()}" class="numbered-list" start="1"><li>PostgreSQL</li></ol>` +
    `<ol type="1" id="${bid()}" class="numbered-list" start="2"><li>Redis</li></ol>` +
    `<div id="${bid()}" class="column-list"><div id="${bid()}" style="width:50%" class="column">${p('Lewa kolumna z opisem.')}</div><div id="${bid()}" style="width:50%" class="column">${p('Prawa kolumna z opisem.')}</div></div>` +
    subpage(root, intro) +
    subpage(root, install) +
    subpage(root, api) +
    `<div id="${bid()}" class="collection-content"><h4 class="collection-title">Zadania</h4><table class="collection-content"><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>` +
    `<tr id="${bid()}"><td class="cell-title"><a href="${rel(root, task1.path)}">${task1.title}</a></td><td class="cell-status"><span class="selected-value select-value-color-green">Gotowe</span></td></tr>` +
    `<tr id="${bid()}"><td class="cell-title"><a href="${rel(root, task2.path)}">${task2.title}</a></td><td class="cell-status"><span class="selected-value select-value-color-yellow">W toku</span></td></tr>` +
    '</tbody></table><br/><br/></div>',
);

write(intro, paragraphs(3) + `<blockquote id="${bid()}" class="">Dobra dokumentacja oszczędza czas wszystkim.</blockquote>` + `<hr id="${bid()}"/>` + paragraphs(2, 2));

write(
  install,
  p('Instalacja składa się z dwóch kroków opisanych w podrozdziałach.') +
    subpage(install, requirements) +
    subpage(install, config) +
    h(1, 'Szybki start') +
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js"></script><link href="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism.min.css" rel="stylesheet"/>' +
    `<pre id="${bid()}" class="code"><code class="language-Bash">git clone https://example.com/projekt.git\ncd projekt\nnpm install\nnpm run dev -- --port 3000 --very-long-flag=some-very-long-value-that-should-wrap-instead-of-overflowing-the-page-width</code></pre>` +
    image(install, 'zrzut.png', 400, 'Zrzut ekranu po uruchomieniu', (x, y) => [230, 180 - y * 60, 90 + x * 100]) +
    `<ul id="${bid()}" class="to-do-list"><li><div class="checkbox checkbox-on"></div> <span class="to-do-children-checked">Sklonuj repozytorium</span><div class="indented"></div></li></ul>` +
    `<ul id="${bid()}" class="to-do-list"><li><div class="checkbox checkbox-off"></div> <span class="to-do-children-unchecked">Uruchom testy</span><div class="indented"></div></li></ul>` +
    `<ul id="${bid()}" class="toggle"><li><details><summary>Rozwiązywanie problemów</summary>${p('Zawartość zwiniętego bloku musi być widoczna w PDF.')}</details></li></ul>`,
);

write(
  requirements,
  `<table id="${bid()}" class="simple-table"><thead class="simple-table-header"><tr id="${bid()}"><th class="simple-table-header-color simple-table-header">Składnik</th><th class="simple-table-header-color simple-table-header">Wersja</th></tr></thead><tbody><tr id="${bid()}"><td>Node.js</td><td>22 lub nowszy</td></tr><tr id="${bid()}"><td>PostgreSQL</td><td>16</td></tr></tbody></table>` +
    paragraphs(2, 1),
);

// A page with no content of its own, only a subpage.
write(config, subpage(config, envVars));
write(envVars, h(2, 'Lista zmiennych') + paragraphs(6) + p(`Powrót do <a href="${rel(envVars, root.path)}">strony głównej</a>.`));
write(api, p('Interfejs HTTP w stylu REST.') + subpage(api, endpoints) + subpage(api, auth) + paragraphs(8, 1));
write(auth, h(1, 'Tokeny') + paragraphs(5) + h(2, 'Odświeżanie') + paragraphs(4, 2));
write(endpoints, h(1, 'Użytkownicy') + paragraphs(7, 3) + h(1, 'Zamówienia') + paragraphs(7));
write(notes, p('Strona bez odnośnika na stronie głównej trafia na koniec dokumentu. 🚀'));

const props = (status, color) =>
  `<table class="properties"><tbody><tr class="property-row property-row-status"><th>Status</th><td><span class="selected-value select-value-color-${color}">${status}</span></td></tr></tbody></table>`;
write(task1, paragraphs(2), props('Gotowe', 'green'));
write(task2, paragraphs(1, 3), props('W toku', 'yellow'));

mkdirSync('fixtures', { recursive: true });
const output = path.join('fixtures', 'notion-export.zip');
writeFileSync(output, zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, new Uint8Array(data)]))));
console.log(`${output}: ${pages.length} pages, ${Object.keys(files).length} files`);
