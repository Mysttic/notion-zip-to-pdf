import path from 'node:path';
import { unzipSync } from 'fflate';
import { MAX_UNZIPPED_BYTES, MAX_ZIP_ENTRIES, UserError } from './limits';

/** ZIP contents kept in memory: normalized posix path to bytes. */
export type Entries = Map<string, Uint8Array>;

// Only pages and images matter for the PDF. Attachments, CSV dumps of databases
// and videos are skipped so they do not eat memory.
const KEEP = /\.(html?|png|jpe?g|gif|webp|svg|avif|bmp|ico|zip)$/i;

// Notion splits big exports into "Export-...-Part-N.zip" files inside the outer ZIP.
const MAX_NESTING = 2;

interface Budget {
  bytes: number;
  files: number;
}

/**
 * Some tools store UTF-8 names without setting the UTF-8 flag, and the name
 * then gets decoded as latin1. Undo that when the bytes are valid UTF-8.
 */
function fixEncoding(name: string): string {
  let hasHighByte = false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    if (code > 0xff) return name;
    if (code >= 0x80) hasHighByte = true;
  }
  if (!hasHighByte) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  const replacementChar = String.fromCharCode(0xfffd);
  return decoded.includes(replacementChar) ? name : decoded;
}

function normalizeName(raw: string): string | null {
  const name = path.posix.normalize(fixEncoding(raw).replace(/\\/g, '/')).replace(/^(\.\/|\/)+/, '');
  if (!name || name === '.' || name.endsWith('/')) return null;
  if (name === '..' || name.startsWith('../')) return null;
  return name.normalize('NFC');
}

function extract(data: Uint8Array, out: Entries, budget: Budget, depth: number): void {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter(file) {
        if (file.name.endsWith('/') || file.name.includes('__MACOSX/') || !KEEP.test(file.name)) return false;
        budget.files += 1;
        budget.bytes += file.originalSize;
        if (budget.files > MAX_ZIP_ENTRIES || budget.bytes > MAX_UNZIPPED_BYTES) {
          throw new UserError('Archiwum po rozpakowaniu jest zbyt duże.', 413);
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError('To nie jest poprawny plik ZIP.');
  }

  for (const [rawName, bytes] of Object.entries(files)) {
    if (/\.zip$/i.test(rawName)) {
      if (depth < MAX_NESTING) extract(bytes, out, budget, depth + 1);
      continue;
    }
    const name = normalizeName(rawName);
    if (name) out.set(name, bytes);
  }
}

export function readZip(data: Uint8Array): Entries {
  const out: Entries = new Map();
  extract(data, out, { bytes: 0, files: 0 }, 0);
  return out;
}
