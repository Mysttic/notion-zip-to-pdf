const MB = 1024 * 1024;

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const MAX_ZIP_BYTES = envNumber('MAX_ZIP_MB', 100) * MB;
export const MAX_UNZIPPED_BYTES = envNumber('MAX_UNZIPPED_MB', 400) * MB;
export const MAX_ZIP_ENTRIES = 20_000;

/**
 * Rendering time and memory grow with the amount of text, not with the size of
 * the ZIP: a 2 MB archive of 3000 text pages runs Chromium out of time. These
 * limits reject such exports before Chromium starts.
 */
export const MAX_PAGES = Math.floor(envNumber('MAX_PAGES', 500));
export const MAX_HTML_BYTES = envNumber('MAX_HTML_MB', 30) * MB;

/**
 * Vercel Functions reject request bodies above 4.5 MB, so bigger files have to
 * go through Vercel Blob. Outside Vercel a direct upload has no such limit.
 */
export const DIRECT_UPLOAD_BYTES = process.env.VERCEL ? 4 * MB : MAX_ZIP_BYTES;

/** Client uploads are signed with the store's read-write token. */
export function blobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/** An error whose message is safe and meant to be shown to the user. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'UserError';
  }
}

/** Rejects a merged document that is too big to print within the time and memory available. */
export function checkDocumentSize(pageCount: number, htmlBytes: number): void {
  if (pageCount > MAX_PAGES) {
    throw new UserError(
      `The export has ${pageCount} pages, over the limit of ${MAX_PAGES}. ` +
        'Export a smaller part of the workspace, for example one subpage at a time.',
      413,
    );
  }
  if (htmlBytes > MAX_HTML_BYTES) {
    throw new UserError(
      `The export has too much text to print at once (over ${Math.round(MAX_HTML_BYTES / MB)} MB of HTML). ` +
        'Export a smaller part of the workspace, for example one subpage at a time.',
      413,
    );
  }
}
