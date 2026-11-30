import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { blobEnabled, DIRECT_UPLOAD_BYTES, MAX_ZIP_BYTES } from '@/lib/limits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BLOB_PATH = /^uploads\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.zip$/;

/** Tells the browser how to send the file: directly, or through Vercel Blob. */
export function GET(): Response {
  return Response.json(
    { blob: blobEnabled(), directLimit: DIRECT_UPLOAD_BYTES, maxZip: MAX_ZIP_BYTES },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * Issues a short-lived client token so the browser can put a large archive
 * straight into the private Blob store, past the request size limit of functions.
 */
export async function POST(request: Request): Promise<Response> {
  if (!blobEnabled()) {
    return Response.json({ error: 'Vercel Blob nie jest skonfigurowany.' }, { status: 501 });
  }
  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!BLOB_PATH.test(pathname)) throw new Error('Nieprawidłowa ścieżka pliku.');
        return {
          allowedContentTypes: ['application/zip'],
          maximumSizeInBytes: MAX_ZIP_BYTES,
          validUntil: Date.now() + 15 * 60 * 1000,
          addRandomSuffix: false,
          // The convert route deletes the archive right away. The one day TTL
          // covers uploads that were never converted.
          ttlDays: 1,
        };
      },
    });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
