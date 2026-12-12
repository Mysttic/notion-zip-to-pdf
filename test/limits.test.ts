import { afterEach, describe, expect, it, vi } from 'vitest';

async function freshLimits(env: Record<string, string> = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  return import('@/lib/limits');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('checkDocumentSize', () => {
  it('has defaults of 500 pages and 30 MB of HTML', async () => {
    const limits = await freshLimits();
    expect(limits.MAX_PAGES).toBe(500);
    expect(limits.MAX_HTML_BYTES).toBe(30 * 1024 * 1024);
  });

  it('accepts a document at the limits', async () => {
    const { checkDocumentSize, MAX_PAGES, MAX_HTML_BYTES } = await freshLimits();
    expect(() => checkDocumentSize(MAX_PAGES, MAX_HTML_BYTES)).not.toThrow();
  });

  it('rejects too many pages with 413 and says how many', async () => {
    const { checkDocumentSize, UserError } = await freshLimits({ MAX_PAGES: '10' });
    let thrown: unknown;
    try {
      checkDocumentSize(11, 100);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(UserError);
    expect((thrown as InstanceType<typeof UserError>).status).toBe(413);
    expect((thrown as Error).message).toContain('11 pages, over the limit of 10');
  });

  it('rejects too much HTML', async () => {
    const { checkDocumentSize } = await freshLimits({ MAX_HTML_MB: '1' });
    expect(() => checkDocumentSize(1, 1024 * 1024 + 1)).toThrow('over 1 MB of HTML');
  });

  it('ignores invalid values in the environment', async () => {
    const limits = await freshLimits({ MAX_PAGES: 'lots', MAX_HTML_MB: '-5', MAX_ZIP_MB: '0' });
    expect(limits.MAX_PAGES).toBe(500);
    expect(limits.MAX_HTML_BYTES).toBe(30 * 1024 * 1024);
    expect(limits.MAX_ZIP_BYTES).toBe(100 * 1024 * 1024);
  });
});
