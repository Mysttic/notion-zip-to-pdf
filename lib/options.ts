export type PageBreakMode = 'chapter' | 'all' | 'none';
export type PaperFormat = 'A4' | 'Letter';

export interface ConvertOptions {
  /** Document title. Empty means: take it from the export. */
  title: string;
  format: PaperFormat;
  cover: boolean;
  toc: boolean;
  /** How many levels of subpages the table of contents lists (1 to 6). */
  tocDepth: number;
  tocTitle: string;
  numbering: boolean;
  pageBreaks: PageBreakMode;
  /** Remove "link to subpage" blocks, since the subpage follows as a section anyway. */
  dropChildLinks: boolean;
}

export const DEFAULT_OPTIONS: ConvertOptions = {
  title: '',
  format: 'A4',
  cover: true,
  toc: true,
  tocDepth: 3,
  tocTitle: 'Spis treści',
  numbering: true,
  pageBreaks: 'chapter',
  dropChildLinks: true,
};

function text(value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Turns untrusted input into a complete, valid options object. */
export function parseOptions(input: unknown): ConvertOptions {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const depth = Number(raw.tocDepth);
  return {
    title: text(raw.title, DEFAULT_OPTIONS.title, 200),
    format: raw.format === 'Letter' ? 'Letter' : 'A4',
    cover: bool(raw.cover, DEFAULT_OPTIONS.cover),
    toc: bool(raw.toc, DEFAULT_OPTIONS.toc),
    tocDepth: Number.isInteger(depth) && depth >= 1 && depth <= 6 ? depth : DEFAULT_OPTIONS.tocDepth,
    tocTitle: text(raw.tocTitle, DEFAULT_OPTIONS.tocTitle, 80) || DEFAULT_OPTIONS.tocTitle,
    numbering: bool(raw.numbering, DEFAULT_OPTIONS.numbering),
    pageBreaks:
      raw.pageBreaks === 'all' || raw.pageBreaks === 'none' ? raw.pageBreaks : DEFAULT_OPTIONS.pageBreaks,
    dropChildLinks: bool(raw.dropChildLinks, DEFAULT_OPTIONS.dropChildLinks),
  };
}
