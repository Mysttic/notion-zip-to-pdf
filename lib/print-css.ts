import { EMOJI_FAMILY } from './fonts';
import type { ConvertOptions } from './options';

/**
 * Styles layered on top of Notion's own export stylesheet: page geometry,
 * bundled fonts, section titles, table of contents and print fixes.
 */
export function printCss(options: ConvertOptions): string {
  const size = options.format === 'Letter' ? 'letter' : 'A4';
  return `
@page {
  size: ${size};
  margin: 20mm 17mm 21mm;
  @bottom-center {
    content: counter(page);
    font-family: 'Inter', sans-serif;
    font-size: 8.5pt;
    color: #8f8e8a;
  }
}
@page nx-cover {
  @bottom-center { content: none; }
}

:root {
  --nx-sans: 'Inter', '${EMOJI_FAMILY}', ui-sans-serif, system-ui, 'Segoe UI', Helvetica, Arial, sans-serif;
  --nx-mono: 'JetBrains Mono', '${EMOJI_FAMILY}', ui-monospace, Consolas, 'Courier New', monospace;
  --nx-muted: #8f8e8a;
}
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0 !important;
  padding: 0 !important;
  max-width: none !important;
  white-space: normal;
  color: rgb(55, 53, 47);
  font-size: 16px;
  line-height: 1.5;
}
body, .sans, .serif { font-family: var(--nx-sans) !important; }
code, pre, kbd, samp, .code, .mono { font-family: var(--nx-mono) !important; }

/* Cover */
.nx-cover { page: nx-cover; break-after: page; padding-top: 60mm; white-space: normal; }
.nx-cover-icon { font-size: 46pt; line-height: 1; margin-bottom: 9mm; }
.nx-cover-icon .icon { margin: 0; max-width: none; max-height: none; }
.nx-cover-icon img { width: 52pt; height: 52pt; }
.nx-cover-title { font-size: 30pt; font-weight: 700; line-height: 1.15; letter-spacing: -0.02em; }
.nx-cover-meta { margin-top: 8mm; font-size: 10.5pt; color: var(--nx-muted); }

/* Table of contents */
.nx-toc { break-after: page; white-space: normal; }
.nx-toc-title { margin: 0 0 1.1em; font-size: 1.7rem; font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; }
.nx-toc ol { margin: 0; padding: 0; list-style: none; }
.nx-toc li { margin: 0; padding: 0; break-inside: avoid; }
.nx-toc a {
  display: flex;
  align-items: baseline;
  gap: 0.5em;
  padding: 0.2em 0;
  color: inherit;
  text-decoration: none;
}
.nx-toc-num { flex: none; color: var(--nx-muted); font-variant-numeric: tabular-nums; }
.nx-toc-text { flex: 0 1 auto; min-width: 0; overflow-wrap: break-word; }
.nx-toc-dots { flex: 1 1 1.5em; min-width: 1.5em; border-bottom: 1px dotted #c9c8c4; transform: translateY(-0.3em); }
.nx-toc-page { flex: none; width: 2.6em; text-align: right; color: #6f6e69; font-variant-numeric: tabular-nums; }
.nx-toc-nopages .nx-toc-page, .nx-toc-nopages .nx-toc-dots { display: none; }
.nx-toc-l1 { margin-top: 0.4em; font-weight: 600; }
.nx-toc-l2 { padding-left: 1.4em; }
.nx-toc-l3 { padding-left: 2.8em; font-size: 0.95em; }
.nx-toc-l4 { padding-left: 4.2em; font-size: 0.92em; }
.nx-toc-l5 { padding-left: 5.6em; font-size: 0.9em; }
.nx-toc-l6 { padding-left: 7em; font-size: 0.9em; }

/* Sections: one per Notion page */
.nx-page { display: block; margin: 0; padding: 0; white-space: normal; }
.nx-page > .page-body { white-space: pre-wrap; }
.nx-page > .page-body > :first-child { margin-top: 0; }
.nx-page[data-break] { break-before: page; }
.nx-page:not([data-break]) > .nx-title { margin-top: 1.8em; }
.nx-title {
  margin: 0 0 0.65em;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.015em;
  white-space: normal;
  break-after: avoid;
}
.nx-d1 { font-size: 2rem; }
.nx-d2 { font-size: 1.7rem; }
.nx-d3 { font-size: 1.5rem; }
.nx-d4 { font-size: 1.4rem; }
.nx-num { margin-right: 0.5em; color: var(--nx-muted); font-weight: 600; }
.nx-page > table.properties { margin: 0 0 1.2em; }
.nx-page > .page-description { margin: 0 0 1em; color: var(--nx-muted); }

/* Headings written inside a page always rank below the title of that page */
.nx-h { margin: 1.5em 0 0.35em; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; break-after: avoid; }
.nx-h1 { font-size: 1.3rem; }
.nx-h2 { font-size: 1.15rem; }
.nx-h3 { font-size: 1.02rem; }
.collection-title { display: block; margin: 1.2em 0 0.4em; font-size: 1.1rem; font-weight: 600; }

/* Print fixes for Notion blocks */
img { max-width: 100%; height: auto; }
figure, .callout, blockquote, .bookmark { break-inside: avoid; }
pre, pre.code { white-space: pre-wrap !important; overflow-wrap: anywhere; overflow: visible !important; }
table { max-width: 100%; border-collapse: collapse; }
table.collection-content, table.simple-table { width: 100%; table-layout: auto; }
th, td { overflow-wrap: break-word; word-break: normal; }
tr { break-inside: avoid; }
.checkbox { width: 16px; height: 16px; }
`;
}
