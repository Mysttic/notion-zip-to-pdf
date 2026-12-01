import path from 'node:path';
import * as cheerio from 'cheerio';
import type { Cheerio, CheerioAPI } from 'cheerio';
import type { Element } from 'domhandler';
import { fontCss } from './fonts';
import { UserError } from './limits';
import type { ConvertOptions } from './options';
import { printCss } from './print-css';
import type { Entries } from './unzip';

const posix = path.posix;

/** Route under the render origin that serves files straight from the ZIP. */
export const ZIP_ROUTE = '/__zip/';

/** Notion's equation blocks pull their stylesheet from this CDN path. */
const KATEX_CSS = /https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/KaTeX\/[\d.]+\/katex\.min\.css/i;

const REMOVED_ELEMENTS =
  'script, style, link, meta, base, iframe, frame, frameset, object, embed, applet, form, input, button, ' +
  'textarea, select, noscript, template, audio, video, source, track';
const REMOVED_ATTRIBUTES = new Set(['srcset', 'srcdoc', 'loading', 'integrity', 'crossorigin', 'ping', 'formaction']);
const URL_ATTRIBUTES = ['href', 'src', 'xlink:href', 'poster', 'data', 'action', 'background'];
const BLOCKED_SCHEME = /^(javascript|vbscript|file|data|blob|filesystem|chrome|about):/i;

interface PageNode {
  /** Path of the HTML file inside the ZIP. */
  path: string;
  dir: string;
  $: CheerioAPI;
  title: string;
  /** Other pages linked from this one, in document order. */
  links: string[];
  /** Subset of `links` coming from subpage blocks and database tables. */
  structuralLinks: string[];
  parent: PageNode | null;
  children: PageNode[];
  id: string;
  number: string;
  depth: number;
  empty: boolean;
}

/** One PDF bookmark: a section title or a heading inside a page. */
export interface OutlineEntry {
  /** Id of the element in the merged document. */
  id: string;
  title: string;
  /** Nesting level, 1 being the top. */
  level: number;
}

export interface BuiltDocument {
  html: string;
  title: string;
  /** Section ids that need a page number in the table of contents. */
  tocSectionIds: string[];
  /** Bookmarks in document order. */
  outline: OutlineEntry[];
  /** URL prefix of KaTeX assets the renderer may fetch, when equations are present. */
  katexBase: string | null;
  pageCount: number;
}

interface RenderContext {
  entries: Entries;
  pages: Map<string, PageNode>;
  options: ConvertOptions;
  katexCss: string | null;
  outline: OutlineEntry[];
  usedIds: Set<string>;
}

/** Ids that can be looked up as PDF destination names without any escaping. */
const SIMPLE_ID = /^[A-Za-z0-9_-]+$/;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Notion appends the 32 character page id to file and folder names. */
function stripId(name: string): string {
  return name.replace(/\s+[0-9a-f]{32}$/i, '');
}

function encodePath(value: string): string {
  return value.split('/').map(encodeURIComponent).join('/');
}

/** Resolves a relative href against the directory of the page that contains it. */
function resolveLocal(fromDir: string, href: string): string | null {
  const value = href.trim();
  if (!value || value.startsWith('#') || value.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  let raw = value.split('#')[0].split('?')[0];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Keep the undecoded form when the escapes are malformed.
  }
  const base = fromDir === '.' ? '' : fromDir;
  const joined = posix.normalize(posix.join(base, raw.replace(/\\/g, '/')));
  if (!joined || joined === '.' || joined === '..' || joined.startsWith('../') || joined.startsWith('/')) return null;
  return joined.normalize('NFC');
}

function parsePages(entries: Entries): Map<string, PageNode> {
  const decoder = new TextDecoder('utf-8');
  const pages = new Map<string, PageNode>();

  for (const [name, bytes] of entries) {
    if (!/\.html?$/i.test(name)) continue;
    const $ = cheerio.load(decoder.decode(bytes));
    const fileTitle = stripId(posix.basename(name).replace(/\.html?$/i, ''));
    const title =
      $('article header .page-title').first().text() || $('head title').first().text() || fileTitle || 'Untitled';
    pages.set(name, {
      path: name,
      dir: posix.dirname(name),
      $,
      title: title.replace(/\s+/g, ' ').trim(),
      links: [],
      structuralLinks: [],
      parent: null,
      children: [],
      id: '',
      number: '',
      depth: 1,
      empty: false,
    });
  }

  // Every Notion page is wrapped in <article>. Any other HTML file in the
  // archive (an index of the export, for example) is not part of the content.
  const hasArticles = [...pages.values()].some((page) => page.$('article').length > 0);
  if (hasArticles) {
    for (const [name, page] of pages) {
      if (page.$('article').length === 0) pages.delete(name);
    }
  }
  return pages;
}

function collectLinks(pages: Map<string, PageNode>): void {
  for (const page of pages.values()) {
    const { $ } = page;
    $('a[href]').each((_, el) => {
      const target = resolveLocal(page.dir, $(el).attr('href') ?? '');
      if (!target || target === page.path || !pages.has(target)) return;
      if (!page.links.includes(target)) page.links.push(target);
      const structural = $(el).closest('figure.link-to-page, .collection-content').length > 0;
      if (structural && !page.structuralLinks.includes(target)) page.structuralLinks.push(target);
    });
  }
}

/**
 * Notion stores the subpages of "X/Page abc.html" in the folder "X/Page abc/".
 * The parent of a page is therefore the nearest ancestor folder that has a
 * sibling HTML file of the same name.
 */
function assignParentsByFolder(pages: Map<string, PageNode>): void {
  const looseKey = (p: string) => posix.join(posix.dirname(p), stripId(posix.basename(p))).toLowerCase();
  // Fallback for exports where the folder and the file differ only by the id suffix.
  const loose = new Map<string, PageNode | null>();
  for (const page of pages.values()) {
    const key = looseKey(page.path.replace(/\.html?$/i, ''));
    loose.set(key, loose.has(key) ? null : page);
  }

  for (const page of pages.values()) {
    let dir = page.dir;
    while (dir && dir !== '.') {
      const owner = pages.get(`${dir}.html`) ?? pages.get(`${dir}.htm`) ?? loose.get(looseKey(dir)) ?? null;
      if (owner && owner !== page) {
        page.parent = owner;
        break;
      }
      dir = posix.dirname(dir);
    }
  }
}

/**
 * Exports made without "Create folders for subpages" put every file in one
 * folder, so the hierarchy has to be read from subpage links instead.
 */
function assignParentsByLinks(pages: Map<string, PageNode>): void {
  const all = [...pages.values()].sort((a, b) => collator.compare(a.path, b.path));
  const linked = new Set(all.flatMap((page) => page.structuralLinks));
  const starts = all.filter((page) => !linked.has(page.path));
  const queue = starts.length > 0 ? starts : all.slice(0, 1);
  const visited = new Set(queue);

  while (queue.length > 0) {
    const page = queue.shift()!;
    for (const targetPath of page.structuralLinks) {
      const target = pages.get(targetPath);
      if (!target || visited.has(target)) continue;
      target.parent = page;
      visited.add(target);
      queue.push(target);
    }
  }
}

/** Builds the page tree and returns its roots. */
function buildTree(pages: Map<string, PageNode>): PageNode[] {
  assignParentsByFolder(pages);
  const all = [...pages.values()];
  if (all.length > 1 && all.every((page) => page.parent === null)) assignParentsByLinks(pages);

  for (const page of all) page.parent?.children.push(page);

  // Subpages follow the order in which their parent links to them. Pages that
  // are never linked go last, sorted by title.
  for (const page of all) {
    const rank = (child: PageNode) => {
      const index = page.links.indexOf(child.path);
      return index === -1 ? Number.MAX_SAFE_INTEGER : index;
    };
    page.children.sort((a, b) => rank(a) - rank(b) || collator.compare(a.title, b.title));
  }

  return all.filter((page) => page.parent === null).sort((a, b) => collator.compare(a.path, b.path));
}

function isSafeUrl(name: string, value: string, tagName: string): boolean {
  // Whitespace and control characters are ignored by browsers when parsing a scheme.
  const compact = [...value].filter((ch) => ch.charCodeAt(0) > 32).join('');
  if (name === 'src' && tagName === 'img' && /^data:image\//i.test(compact)) return true;
  return !BLOCKED_SCHEME.test(compact);
}

/**
 * Strips everything active or irrelevant for print and rewrites links and
 * image sources so they work inside the merged document.
 */
function transformPage(node: PageNode, scope: Cheerio<Element>, ctx: RenderContext): void {
  const { $ } = node;

  scope.find('style, link[href]').each((_, el) => {
    const source = el.tagName === 'link' ? ($(el).attr('href') ?? '') : ($(el).html() ?? '');
    const match = KATEX_CSS.exec(source);
    if (match) ctx.katexCss = match[0];
  });
  scope.find(REMOVED_ELEMENTS).remove();

  if (ctx.options.dropChildLinks) {
    scope.find('figure.link-to-page').each((_, el) => {
      const href = $(el).find('a[href]').first().attr('href') ?? '';
      const target = ctx.pages.get(resolveLocal(node.dir, href) ?? '');
      if (target && target.parent === node) $(el).remove();
    });
  }

  scope.find('*').each((_, el) => {
    for (const name of Object.keys(el.attribs)) {
      const lower = name.toLowerCase();
      if (lower.startsWith('on') || REMOVED_ATTRIBUTES.has(lower)) {
        delete el.attribs[name];
      } else if (URL_ATTRIBUTES.includes(lower) && !isSafeUrl(lower, el.attribs[name], el.tagName)) {
        delete el.attribs[name];
      }
    }
  });

  scope.find('img').each((_, el) => {
    const src = $(el).attr('src') ?? '';
    const local = resolveLocal(node.dir, src);
    if (local && ctx.entries.has(local)) {
      $(el).attr('src', ZIP_ROUTE + encodePath(local));
    } else if (!/^https:\/\//i.test(src.trim()) && !/^data:image\//i.test(src.trim())) {
      $(el).remove();
    }
  });

  scope.find('a[href]').each((_, el) => {
    const href = ($(el).attr('href') ?? '').trim();
    if (href.startsWith('#') || /^(https?:|mailto:|tel:)/i.test(href)) return;
    const target = ctx.pages.get(resolveLocal(node.dir, href) ?? '');
    if (target?.id) {
      $(el).attr('href', `#${target.id}`);
      return;
    }
    // A link to a file from the archive (usually the full size image) is dead in a PDF.
    $(el).replaceWith($(el).contents());
  });

  scope.find('details').attr('open', '');
  scope.find('.collection-title').each((_, el) => {
    el.tagName = 'div';
  });
}

/**
 * Headings written inside a page move below the level of the page's own title
 * and get a bookmark each.
 */
function shiftHeadings(node: PageNode, body: Cheerio<Element>, ctx: RenderContext): void {
  body.find('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const heading = node.$(el);
    const level = Number(el.tagName.slice(1));
    el.tagName = `h${Math.min(6, node.depth + level)}`;
    heading.addClass(`nx-h nx-h${Math.min(level, 3)}`);

    // Bookmarks need an id that is unique across all merged pages.
    let id = heading.attr('id') ?? '';
    if (!SIMPLE_ID.test(id) || ctx.usedIds.has(id)) {
      id = `nx-h-${ctx.usedIds.size + 1}`;
      heading.attr('id', id);
    }
    ctx.usedIds.add(id);
    const title = heading.text().replace(/\s+/g, ' ').trim();
    if (title) ctx.outline.push({ id, title, level: node.depth + level });
  });
}

interface PageParts {
  icon: string;
  extras: string;
  body: string;
}

function extractParts(node: PageNode, ctx: RenderContext): PageParts {
  const { $ } = node;
  const article = $('article').first();
  const scope = article.length > 0 ? article : $('body').first();
  transformPage(node, scope, ctx);

  const header = scope.children('header').first();
  const icon = header.find('.page-header-icon .icon').first();
  const properties = header.find('table.properties').first();
  const description = header.find('.page-description').first();
  const extras =
    (properties.length > 0 ? $.html(properties) : '') +
    (description.text().trim() ? `<p class="page-description">${description.html() ?? ''}</p>` : '');
  const iconHtml = icon.length > 0 ? $.html(icon) : '';

  let body = scope.find('div.page-body').first();
  if (body.length === 0) {
    header.remove();
    body = scope;
  }
  shiftHeadings(node, body, ctx);
  node.empty = body.text().trim() === '' && body.find('img, table, hr, svg').length === 0;

  return { icon: iconHtml, extras, body: body.html() ?? '' };
}

function sectionHtml(node: PageNode, parts: PageParts, options: ConvertOptions, pageBreak: boolean): string {
  const tag = `h${Math.min(6, node.depth)}`;
  const number = options.numbering && node.number ? `<span class="nx-num">${node.number}</span>` : '';
  return (
    `<article class="page sans nx-page" id="${node.id}" data-depth="${node.depth}"${pageBreak ? ' data-break' : ''}>` +
    `<${tag} class="nx-title nx-d${Math.min(node.depth, 4)}">${number}${parts.icon}${esc(node.title)}</${tag}>` +
    parts.extras +
    `<div class="page-body">${parts.body}</div>` +
    '</article>'
  );
}

function notionCss(pages: Map<string, PageNode>): string {
  for (const page of pages.values()) {
    const css = page.$('head style').first().html();
    // Remote imports are dropped and the text cannot close the <style> element.
    if (css) return css.replace(/@import[^;]*;/gi, '').replace(/<\//g, '<\\/');
  }
  return '';
}

function tocHtml(nodes: PageNode[], options: ConvertOptions): string {
  const items = nodes
    .map((node) => {
      const number = options.numbering && node.number ? `<span class="nx-toc-num">${node.number}</span>` : '';
      return (
        `<li class="nx-toc-l${node.depth}"><a href="#${node.id}">${number}` +
        `<span class="nx-toc-text">${esc(node.title)}</span><span class="nx-toc-dots"></span>` +
        `<span class="nx-toc-page" data-sec="${node.id}"></span></a></li>`
      );
    })
    .join('');
  return `<nav class="nx-toc" id="nx-toc"><h1 class="nx-toc-title">${esc(options.tocTitle)}</h1><ol>${items}</ol></nav>`;
}

/**
 * Merges every page of a Notion HTML export into a single printable document.
 * Subpages become nested, numbered sections placed after their parent.
 */
export async function buildDocument(
  entries: Entries,
  options: ConvertOptions,
  fallbackTitle: string,
  origin: string,
): Promise<BuiltDocument> {
  const pages = parsePages(entries);
  if (pages.size === 0) {
    throw new UserError('The archive has no HTML pages. Export the page from Notion in the HTML format.');
  }
  collectLinks(pages);
  const roots = buildTree(pages);
  const baseCss = notionCss(pages);

  // A single exported page becomes the document itself and its subpages become
  // chapters. With several top level pages, each of them is a chapter.
  const single = roots.length === 1 ? roots[0] : null;
  const chapters = single ? single.children : roots;
  const title = options.title || single?.title || fallbackTitle || 'Document';

  const ordered: PageNode[] = [];
  const number = (nodes: PageNode[], prefix: string, depth: number) => {
    nodes.forEach((node, index) => {
      node.number = prefix ? `${prefix}.${index + 1}` : String(index + 1);
      node.depth = depth;
      node.id = `sec-${ordered.length + 1}`;
      ordered.push(node);
      number(node.children, node.number, depth + 1);
    });
  };
  number(chapters, '', 1);

  const ctx: RenderContext = { entries, pages, options, katexCss: null, outline: [], usedIds: new Set() };
  const showToc = options.toc && ordered.length > 0;
  const bookmark = (node: PageNode): OutlineEntry => ({
    id: node.id,
    title: options.numbering && node.number ? `${node.number} ${node.title}` : node.title,
    level: node.depth,
  });
  if (showToc) ctx.outline.push({ id: 'nx-toc', title: options.tocTitle, level: 1 });

  // The root page's own content goes first, as an unnumbered introduction.
  let intro = '';
  let coverIcon = '';
  if (single) {
    single.id = 'sec-0';
    ctx.outline.push(bookmark(single));
    const parts = extractParts(single, ctx);
    coverIcon = parts.icon;
    if (!single.empty) {
      intro = sectionHtml(single, parts, options, false);
    } else {
      // Nothing to show: links to the root page point at the start of the document.
      ctx.outline.pop();
      single.id = options.cover ? 'nx-cover' : showToc ? 'nx-toc' : (ordered[0]?.id ?? '');
    }
  }

  let hasContentBefore = options.cover || showToc || intro !== '';
  const sections: string[] = [];
  for (const node of ordered) {
    ctx.outline.push(bookmark(node));
    const parts = extractParts(node, ctx);
    let pageBreak = options.pageBreaks === 'all' || (options.pageBreaks === 'chapter' && node.depth === 1);
    // No break at the very start, and none between a title-only page and its first subpage.
    if (!hasContentBefore) pageBreak = false;
    if (node.depth > 1 && node.parent?.empty && node.parent.children[0] === node) pageBreak = false;
    sections.push(sectionHtml(node, parts, options, pageBreak));
    hasContentBefore = true;
  }

  const tocNodes = showToc
    ? [...(single && intro ? [single] : []), ...ordered.filter((node) => node.depth <= options.tocDepth)]
    : [];
  const date = new Date().toISOString().slice(0, 10);
  const cover = options.cover
    ? `<section class="nx-cover" id="nx-cover">${coverIcon ? `<div class="nx-cover-icon">${coverIcon}</div>` : ''}` +
      `<div class="nx-cover-title">${esc(title)}</div><div class="nx-cover-meta">${date}</div></section>`
    : '';

  const html =
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<title>${esc(title)}</title>` +
    `<style>${baseCss}</style>` +
    (ctx.katexCss ? `<link rel="stylesheet" href="${esc(ctx.katexCss)}">` : '') +
    `<style>${await fontCss(origin)}</style>` +
    `<style>${printCss(options)}</style>` +
    '</head><body>' +
    cover +
    (showToc ? tocHtml(tocNodes, options) : '') +
    intro +
    sections.join('') +
    // Chromium records a named destination in the PDF for every target of an
    // internal link. These invisible links make each bookmark target one.
    `<div hidden>${ctx.outline.map((entry) => `<a href="#${entry.id}"></a>`).join('')}</div>` +
    '</body></html>';

  return {
    html,
    title,
    tocSectionIds: tocNodes.map((node) => node.id),
    outline: ctx.outline,
    katexBase: ctx.katexCss ? ctx.katexCss.replace(/katex\.min\.css$/i, '') : null,
    pageCount: pages.size,
  };
}
