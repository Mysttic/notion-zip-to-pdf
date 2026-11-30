import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Fonts are bundled so the PDF looks the same everywhere. A Vercel Function has
 * no system fonts besides Open Sans: no monospace face and no emoji, which
 * Notion uses for page icons.
 *
 * The emoji font is Twemoji in COLR format. Chromium turns COLR glyphs into
 * vector shapes in the PDF. Fonts that store emoji as OT-SVG (the Fontsource
 * build of Noto Color Emoji, for one) render as blanks in Chromium.
 */
interface FontPackage {
  pkg: string;
  /** Folder with the woff2 files, relative to the package root. */
  filesDir: string;
  /** Fontsource stylesheets to reuse, with their unicode-range subsets. */
  css: string[];
}

const FONT_PACKAGES: Record<string, FontPackage> = {
  inter: {
    pkg: '@fontsource/inter',
    filesDir: 'files',
    css: ['400.css', '500.css', '600.css', '700.css', '400-italic.css', '600-italic.css'],
  },
  mono: { pkg: '@fontsource/jetbrains-mono', filesDir: 'files', css: ['400.css', '700.css'] },
  emoji: { pkg: 'twemoji-colr-font', filesDir: '', css: [] },
};

export const FONT_ROUTE = '/__fonts/';
export const EMOJI_FAMILY = 'Twemoji';

// The bundler cannot follow these runtime paths, so tracing is switched off at
// each read and the needed files are listed in next.config.ts instead.
function packageDir(pkg: string): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), 'node_modules', ...pkg.split('/'));
}

let cssCache: Promise<string> | null = null;

async function buildFontCss(origin: string): Promise<string> {
  const parts: string[] = [];
  for (const [slug, { pkg, css }] of Object.entries(FONT_PACKAGES)) {
    for (const file of css) {
      const source = await readFile(path.join(/*turbopackIgnore: true*/ packageDir(pkg), file), 'utf8');
      parts.push(
        source
          // Keep the woff2 source only and point it at the in-memory route.
          .replace(
            /src:\s*url\(\.\/files\/([\w.-]+\.woff2)\)\s*format\('woff2'\)[^;]*;/g,
            `src: url(${origin}${FONT_ROUTE}${slug}/$1) format('woff2');`,
          )
          // Printing must wait for the real font instead of swapping it in later.
          .replace(/font-display:\s*swap/g, 'font-display: block'),
      );
    }
  }
  parts.push(
    `@font-face { font-family: '${EMOJI_FAMILY}'; font-display: block; ` +
      `src: url(${origin}${FONT_ROUTE}emoji/twemoji.woff2) format('woff2'); }`,
  );
  return parts.join('\n');
}

/** @font-face rules for all bundled fonts, with URLs under `origin`. */
export function fontCss(origin: string): Promise<string> {
  cssCache ??= buildFontCss(origin);
  return cssCache;
}

/** Resolves a `/__fonts/<slug>/<file>` request path to the font bytes. */
export async function readFont(requestPath: string): Promise<Buffer | null> {
  const match = /^\/__fonts\/([a-z]+)\/([\w-]+(?:\.[\w-]+)*\.woff2)$/.exec(requestPath);
  const entry = match && FONT_PACKAGES[match[1]];
  if (!match || !entry) return null;
  try {
    return await readFile(path.join(/*turbopackIgnore: true*/ packageDir(entry.pkg), entry.filesDir, match[2]));
  } catch {
    return null;
  }
}
