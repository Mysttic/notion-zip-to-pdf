const MB = 1024 * 1024;

function envMb(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value * MB : fallback * MB;
}

export const MAX_ZIP_BYTES = envMb('MAX_ZIP_MB', 100);
export const MAX_UNZIPPED_BYTES = envMb('MAX_UNZIPPED_MB', 400);
export const MAX_ZIP_ENTRIES = 20_000;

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
