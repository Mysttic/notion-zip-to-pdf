// Builds large synthetic Notion exports and, with --url, sends them to a running
// app and reports how long each conversion took. Meant to be run by hand, not
// in CI: a big export takes minutes and gigabytes of memory.
//
//   npm run stress -- --pages 800
//   npm run stress -- --pages 30 --images 3 --image-kb 900
//   npm run stress -- --pages 200,500,800 --url http://localhost:3000
//
// Options:
//   --pages N[,N...]   pages per export (default 100); a list builds one export each
//   --paragraphs N     paragraphs of text on each page (default 12)
//   --images N         images on each page (default 0)
//   --image-kb N       size of each image in KB, incompressible noise (default 200)
//   --url URL          base URL of the app; each export is POSTed to URL/api/convert
//   --toc false        convert without the table of contents (single print)
//
// Archives over 4 MB go through Vercel Blob on Vercel, so --url sends them only
// to a local app (`npm run dev`), which accepts a direct upload up to MAX_ZIP_MB.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { zipSync } from 'fflate';

const { values } = parseArgs({
  options: {
    pages: { type: 'string', default: '100' },
    paragraphs: { type: 'string', default: '12' },
    images: { type: 'string', default: '0' },
    'image-kb': { type: 'string', default: '200' },
    url: { type: 'string' },
    toc: { type: 'string', default: 'true' },
  },
});

const toNumber = (name, value) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    console.error(`--${name} needs a whole number, got "${value}"`);
    process.exit(2);
  }
  return number;
};
const pageCounts = values.pages.split(',').map((value) => toNumber('pages', value.trim()));
const paragraphCount = toNumber('paragraphs', values.paragraphs);
const imageCount = toNumber('images', values.images);
const imageBytes = toNumber('image-kb', values['image-kb']) * 1024;

const id = (seed) => createHash('md5').update(seed).digest('hex');
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const SENTENCES = [
  'The service accepts requests over HTTPS and answers with JSON.',
  'Every change goes through review before it reaches the main branch.',
  'Configuration comes from environment variables, with safe defaults for local work.',
  'Logs are kept for thirty days and then removed automatically.',
  'A failed job is retried three times, with a longer pause after each attempt.',
];
const paragraph = (i) => `<p id="${id(`p${i}`)}">${SENTENCES.slice(i % 3).join(' ')}</p>`;

/**
 * A "PNG" made of random bytes behind a valid signature: Chromium shows a broken
 * image, but the archive and the memory it takes are as big as real photos.
 */
const noiseImage = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(imageBytes)]);

/**
 * One root page; every other page is its child or grandchild, ten children to
 * a parent, so the export has the folder layout of a real Notion export.
 */
function buildExport(pageCount) {
  const files = {};
  const pages = [];
  for (let i = 0; i < pageCount; i += 1) {
    const title = i === 0 ? 'Stress test' : `Page ${i}`;
    const parent = i === 0 ? null : pages[Math.floor((i - 1) / 10)];
    const name = `${title} ${id(title)}`;
    const dir = parent ? path.posix.join(parent.dir, parent.name) : '';
    pages.push({ title, name, dir, path: path.posix.join(dir, `${name}.html`), children: [] });
    if (parent) parent.children.push(pages[i]);
  }
  for (const page of pages) {
    let body = '';
    for (let p = 0; p < paragraphCount; p += 1) body += paragraph(p);
    for (let m = 0; m < imageCount; m += 1) {
      const target = path.posix.join(page.dir, page.name, `image-${m}.png`);
      files[target] = noiseImage();
      body += `<figure class="image"><img src="${enc(path.posix.relative(page.dir || '.', target))}"/></figure>`;
    }
    for (const child of page.children) {
      body += `<figure class="link-to-page"><a href="${enc(path.posix.relative(page.dir || '.', child.path))}">${child.title}</a></figure>`;
    }
    files[page.path] = Buffer.from(
      '<html><head><meta charset="utf-8"/>' +
        `<title>${page.title}</title></head><body><article class="page sans"><header>` +
        `<h1 class="page-title">${page.title}</h1></header><div class="page-body">${body}</div></article></body></html>`,
    );
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, new Uint8Array(data)])));
}

async function convert(zip, fileName) {
  const form = new FormData();
  form.append('file', new Blob([zip], { type: 'application/zip' }), fileName);
  form.append('options', JSON.stringify({ toc: values.toc !== 'false' }));
  const started = Date.now();
  const response = await fetch(new URL('/api/convert', values.url), { method: 'POST', body: form });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    return `HTTP ${response.status} after ${seconds} s: ${data?.error ?? response.statusText}`;
  }
  const pdf = await response.arrayBuffer();
  const pdfPages = response.headers.get('X-Pdf-Pages');
  return `OK in ${seconds} s, ${pdfPages} PDF pages, ${(pdf.byteLength / 1024 / 1024).toFixed(1)} MB`;
}

mkdirSync('fixtures', { recursive: true });
for (const pageCount of pageCounts) {
  const zip = buildExport(pageCount);
  const fileName = `stress-${pageCount}p-${imageCount}i.zip`;
  const output = path.join('fixtures', fileName);
  writeFileSync(output, zip);
  const mb = (zip.byteLength / 1024 / 1024).toFixed(1);
  if (!values.url) {
    console.log(`${output}: ${pageCount} pages, ${mb} MB`);
    continue;
  }
  console.log(`${output}: ${pageCount} pages, ${mb} MB -> ${await convert(zip, fileName)}`);
}
