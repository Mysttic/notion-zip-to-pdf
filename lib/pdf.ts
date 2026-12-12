import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef } from 'pdf-lib';
import puppeteer, {
  ConnectionClosedError,
  ProtocolError,
  TimeoutError,
  type Browser,
  type HTTPRequest,
  type PDFOptions,
} from 'puppeteer-core';
import { FONT_ROUTE, readFont } from './fonts';
import { UserError } from './limits';
import { ZIP_ROUTE, type BuiltDocument, type OutlineEntry } from './notion';
import type { Entries } from './unzip';

/**
 * The document is loaded from this made-up origin. Nothing is ever resolved:
 * every request is intercepted and answered from memory.
 */
export const RENDER_ORIGIN = 'https://notion-export.invalid';

const LOAD_TIMEOUT_MS = 90_000;

/** Below this many milliseconds left, a print is not even started. */
const MIN_PRINT_MS = 5_000;

/**
 * Whether the second print, the one with page numbers in the table of contents,
 * fits in the time left. It takes about as long as the first one; the margin
 * covers adding bookmarks and sending the PDF.
 */
export function secondPassFits(firstPassMs: number, remainingMs: number): boolean {
  return remainingMs > firstPassMs * 1.25 + MIN_PRINT_MS;
}

function tooSlow(): UserError {
  return new UserError(
    'The export took too long to print. Export a smaller part of the workspace, for example one subpage at a time.',
    504,
  );
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
};

export interface RenderResult {
  pdf: Uint8Array;
  /** Number of pages in the PDF. */
  pages: number;
}

async function launchBrowser(protocolTimeout: number): Promise<Browser> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const { default: chromium } = await import('@sparticuz/chromium');
    chromium.setGraphicsMode = false;
    return puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' }),
      executablePath: await chromium.executablePath(),
      headless: 'shell',
      protocolTimeout,
    });
  }
  // Local development uses the installed browser.
  const executablePath = process.env.CHROME_PATH;
  return puppeteer.launch(
    executablePath
      ? { executablePath, headless: true, protocolTimeout }
      : { channel: 'chrome', headless: true, protocolTimeout },
  );
}

/** Remote requests are limited to public hosts, so the renderer cannot be pointed at internal addresses. */
function isPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host.includes('.') || host.includes(':') || /^[\d.]+$/.test(host)) return false;
  return !/(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/.test(host);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function route(request: HTTPRequest, doc: BuiltDocument, entries: Entries): Promise<void> {
  let url: URL;
  try {
    url = new URL(request.url());
  } catch {
    return request.abort('blockedbyclient');
  }

  if (url.origin === RENDER_ORIGIN) {
    const { pathname } = url;
    if (pathname === '/index.html') {
      return request.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: doc.html });
    }
    if (pathname.startsWith(ZIP_ROUTE)) {
      const key = safeDecode(pathname.slice(ZIP_ROUTE.length)).normalize('NFC');
      const bytes = entries.get(key);
      const contentType = MIME[key.split('.').pop()?.toLowerCase() ?? ''];
      if (bytes && contentType) return request.respond({ status: 200, contentType, body: bytes });
    }
    if (pathname.startsWith(FONT_ROUTE)) {
      const font = await readFont(pathname);
      if (font) return request.respond({ status: 200, contentType: 'font/woff2', body: font });
    }
    return request.respond({ status: 404, contentType: 'text/plain', body: '' });
  }

  if (url.protocol === 'https:' && isPublicHost(url.hostname)) {
    // Externally hosted images, and the KaTeX assets used by equation blocks.
    if (request.resourceType() === 'image') return request.continue();
    if (doc.katexBase && url.href.startsWith(doc.katexBase)) return request.continue();
  }
  return request.abort('blockedbyclient');
}

/**
 * Chromium writes a named destination for every target of an internal link.
 * The table of contents links to each section, so the first rendering tells
 * which page each section starts on.
 */
async function readSectionPages(pdf: Uint8Array, ids: string[]): Promise<Record<string, number> | null> {
  const document = await PDFDocument.load(pdf, { updateMetadata: false });
  const pageByObject = new Map<number, number>();
  document.getPages().forEach((page, index) => pageByObject.set(page.ref.objectNumber, index + 1));

  const destinations = document.catalog.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (!destinations) return null;

  const numbers: Record<string, number> = {};
  for (const id of ids) {
    const target = destinations.lookupMaybe(PDFName.of(id), PDFArray)?.get(0);
    const pageNumber = target instanceof PDFRef ? pageByObject.get(target.objectNumber) : undefined;
    // Without a complete set the table of contents is printed without page numbers.
    if (!pageNumber) return null;
    numbers[id] = pageNumber;
  }
  return numbers;
}

interface OutlineNode {
  entry: OutlineEntry;
  ref: PDFRef;
  children: OutlineNode[];
}

/**
 * Adds bookmarks built from the section tree. Chromium can generate an outline
 * on its own, but it repeats the text of headings that start a page.
 */
async function addOutline(pdf: Uint8Array, entries: OutlineEntry[]): Promise<{ pdf: Uint8Array; pages: number }> {
  const document = await PDFDocument.load(pdf, { updateMetadata: false });
  const pages = document.getPageCount();
  const destinations = document.catalog.lookupMaybe(PDFName.of('Dests'), PDFDict);
  if (!destinations) return { pdf, pages };

  const { context } = document;
  const top: OutlineNode[] = [];
  const stack: { level: number; children: OutlineNode[] }[] = [{ level: 0, children: top }];
  for (const entry of entries) {
    if (!destinations.lookupMaybe(PDFName.of(entry.id), PDFArray)) continue;
    while (stack[stack.length - 1].level >= entry.level) stack.pop();
    const node: OutlineNode = { entry, ref: context.nextRef(), children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push({ level: entry.level, children: node.children });
  }
  if (top.length === 0) return { pdf, pages };

  const write = (nodes: OutlineNode[], parent: PDFRef): void => {
    nodes.forEach((node, index) => {
      const item = context.obj({
        Title: PDFHexString.fromText(node.entry.title),
        Parent: parent,
        Dest: destinations.lookup(PDFName.of(node.entry.id), PDFArray),
      });
      if (index > 0) item.set(PDFName.of('Prev'), nodes[index - 1].ref);
      if (index < nodes.length - 1) item.set(PDFName.of('Next'), nodes[index + 1].ref);
      if (node.children.length > 0) {
        item.set(PDFName.of('First'), node.children[0].ref);
        item.set(PDFName.of('Last'), node.children[node.children.length - 1].ref);
        // A negative count marks the item as collapsed.
        item.set(PDFName.of('Count'), PDFNumber.of(-node.children.length));
        write(node.children, node.ref);
      }
      context.assign(node.ref, item);
    });
  };

  const root = context.nextRef();
  write(top, root);
  context.assign(
    root,
    context.obj({ Type: 'Outlines', First: top[0].ref, Last: top[top.length - 1].ref, Count: top.length }),
  );
  document.catalog.set(PDFName.of('Outlines'), root);
  document.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return { pdf: await document.save(), pages };
}

/** Runs inside the page: writes page numbers into the table of contents. */
function fillToc(numbers: Record<string, number> | null): void {
  if (!numbers) {
    document.querySelector('.nx-toc')?.classList.add('nx-toc-nopages');
    return;
  }
  document.querySelectorAll<HTMLElement>('.nx-toc-page').forEach((cell) => {
    const pageNumber = numbers[cell.dataset.sec ?? ''];
    cell.textContent = pageNumber ? String(pageNumber) : '';
  });
}

/**
 * Prints the document. `deadline` (a Date.now() value) is when the response
 * must be on its way; every step is sized to finish before it.
 */
export async function renderPdf(doc: BuiltDocument, entries: Entries, deadline: number): Promise<RenderResult> {
  const remaining = (): number => deadline - Date.now();
  if (remaining() < MIN_PRINT_MS) throw tooSlow();
  // One protocol call (a print) may use all the time left, but not more.
  const browser = await launchBrowser(remaining());
  try {
    const page = await browser.newPage();
    // The archive is untrusted input: no scripts, and no network beyond the rules in route().
    await page.setJavaScriptEnabled(false);
    // Files from the archive must not land in the browser's disk cache.
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      route(request, doc, entries).catch(() => request.abort().catch(() => undefined));
    });

    try {
      await page.goto(`${RENDER_ORIGIN}/index.html`, {
        waitUntil: 'load',
        // Leave at least half of the time left for printing.
        timeout: Math.max(1_000, Math.min(LOAD_TIMEOUT_MS, remaining() / 2)),
      });
    } catch (error) {
      // A remote image that never answers must not sink the whole conversion.
      if (!(error instanceof TimeoutError)) throw error;
    }

    const options: PDFOptions = {
      preferCSSPageSize: true,
      printBackground: true,
      scale: 0.9,
      tagged: true,
      outline: false,
      timeout: 0,
    };
    if (remaining() < MIN_PRINT_MS) throw tooSlow();
    if (doc.tocSectionIds.length > 0) {
      // Two passes: the first one finds out where sections land, the second
      // one prints the same layout with page numbers filled in.
      const started = Date.now();
      const draft = await page.pdf({ ...options, tagged: false });
      if (!secondPassFits(Date.now() - started, remaining())) {
        // No time for a second print: return the first one, whose table of
        // contents has links but no page numbers, rather than fail.
        return await addOutline(draft, doc.outline);
      }
      await page.evaluate(fillToc, await readSectionPages(draft, doc.tocSectionIds));
    }
    return await addOutline(await page.pdf(options), doc.outline);
  } catch (error) {
    // A print that runs out of time surfaces as a protocol timeout.
    if (error instanceof TimeoutError || (error instanceof ProtocolError && /timed out/i.test(error.message))) {
      throw tooSlow();
    }
    // Chromium closing mid-print almost always means it ran out of memory.
    if (error instanceof ConnectionClosedError) {
      throw new UserError(
        'The export is too large to print. Export a smaller part of the workspace, for example one subpage at a time.',
        413,
      );
    }
    throw error;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
