import { del, get } from '@vercel/blob';
import { MAX_ZIP_BYTES, UserError, checkDocumentSize } from '@/lib/limits';
import { buildDocument } from '@/lib/notion';
import { parseOptions } from '@/lib/options';
import { RENDER_ORIGIN, renderPdf } from '@/lib/pdf';
import { readZip } from '@/lib/unzip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Time kept back from maxDuration for reading the upload, cleanup and sending the PDF. */
const RESPONSE_MARGIN_MS = 15_000;

/** Pathnames issued by the upload route: uploads/<uuid>.zip */
const BLOB_PATH = /^uploads\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.zip$/;

interface Input {
  zip: Uint8Array;
  name: string;
  options: unknown;
}

function tooLarge(): UserError {
  return new UserError(`The ZIP file is over the ${Math.round(MAX_ZIP_BYTES / 1024 / 1024)} MB limit.`, 413);
}

async function readFromBlob(pathname: string, body: Record<string, unknown>): Promise<Input> {
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200) throw new UserError('The uploaded file was not found.', 404);
  if (result.blob.size > MAX_ZIP_BYTES) throw tooLarge();
  return {
    zip: new Uint8Array(await new Response(result.stream).arrayBuffer()),
    name: typeof body.name === 'string' ? body.name : '',
    options: body.options,
  };
}

async function readFromForm(request: Request): Promise<Input> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new UserError('Invalid request.');
  }
  const file = form.get('file');
  if (!(file instanceof File)) throw new UserError('No ZIP file in the request.');
  if (file.size > MAX_ZIP_BYTES) throw tooLarge();
  let options: unknown = {};
  try {
    options = JSON.parse(String(form.get('options') ?? '{}'));
  } catch {
    // Fall back to defaults.
  }
  return { zip: new Uint8Array(await file.arrayBuffer()), name: file.name, options };
}

function fileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${cleaned || 'document'}.pdf`;
}

export async function POST(request: Request): Promise<Response> {
  const deadline = Date.now() + maxDuration * 1000 - RESPONSE_MARGIN_MS;
  let blobPath: string | null = null;
  try {
    let input: Input;
    if ((request.headers.get('content-type') ?? '').includes('application/json')) {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      const pathname = body && typeof body.pathname === 'string' ? body.pathname : '';
      if (!body || !BLOB_PATH.test(pathname)) throw new UserError('Invalid request.');
      blobPath = pathname;
      input = await readFromBlob(pathname, body);
    } else {
      input = await readFromForm(request);
    }

    const options = parseOptions(input.options);
    const entries = readZip(input.zip);
    const fallbackTitle = input.name.replace(/\.zip$/i, '').trim();
    const document = await buildDocument(entries, options, fallbackTitle, RENDER_ORIGIN);
    checkDocumentSize(document.pageCount, Buffer.byteLength(document.html));
    const { pdf, pages } = await renderPdf(document, entries, deadline);

    const name = fileName(document.title);
    // Sent as a stream, without Content-Length.
    return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>]).stream(), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'no-store',
        'X-File-Name': encodeURIComponent(name),
        'X-Notion-Pages': String(document.pageCount),
        'X-Pdf-Pages': String(pages),
      },
    });
  } catch (error) {
    if (error instanceof UserError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('Conversion failed', error);
    return Response.json({ error: 'The conversion failed.' }, { status: 500 });
  } finally {
    // The uploaded archive is only needed for the duration of this request.
    if (blobPath) await del(blobPath).catch(() => undefined);
  }
}
