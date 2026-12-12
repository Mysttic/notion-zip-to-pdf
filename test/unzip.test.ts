import { zipSync, type Zippable } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserError } from '@/lib/limits';
import { readZip } from '@/lib/unzip';

const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const zip = (files: Zippable): Uint8Array => zipSync(files, { level: 0 });

/** Limits are read once, when lib/limits.ts loads, so a test with other limits needs fresh modules. */
async function freshUnzip(env: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const [unzip, limits] = await Promise.all([import('@/lib/unzip'), import('@/lib/limits')]);
  return { readZip: unzip.readZip, UserError: limits.UserError };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('readZip', () => {
  it('keeps pages and images and skips everything else', () => {
    const entries = readZip(
      zip({
        'Page abc.html': text('<html></html>'),
        'Page abc/image.png': new Uint8Array([1, 2, 3]),
        'Page abc/Table.csv': text('a,b'),
        'Page abc/movie.mp4': new Uint8Array(10),
        '__MACOSX/Page abc.html': text('junk'),
      }),
    );
    expect([...entries.keys()].sort()).toEqual(['Page abc.html', 'Page abc/image.png']);
    expect(entries.get('Page abc/image.png')).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('opens the Export-...-Part-N.zip parts Notion nests in big exports', () => {
    const part1 = zip({ 'Root 1.html': text('<html>1</html>') });
    const part2 = zip({ 'Root 1/Child 2.html': text('<html>2</html>') });
    const entries = readZip(zip({ 'Export-x-Part-1.zip': part1, 'Export-x-Part-2.zip': part2 }));
    expect([...entries.keys()].sort()).toEqual(['Root 1.html', 'Root 1/Child 2.html']);
  });

  it('stops opening nested archives after two levels', () => {
    const level3 = zip({ 'deep.html': text('x') });
    const level2 = zip({ 'mid.html': text('x'), 'inner.zip': level3 });
    const level1 = zip({ 'outer.zip': level2 });
    const entries = readZip(zip({ 'top.zip': level1 }));
    expect([...entries.keys()]).toEqual(['mid.html']);
  });

  it('drops paths that leave the archive and strips leading slashes', () => {
    const entries = readZip(
      zip({
        '../evil.html': text('x'),
        'a/../../evil2.html': text('x'),
        '/abs.html': text('x'),
        './dot/page.html': text('x'),
      }),
    );
    expect([...entries.keys()].sort()).toEqual(['abs.html', 'dot/page.html']);
  });

  it('normalizes backslashes and Unicode to NFC', () => {
    const decomposed = 'Zażółć'.normalize('NFD');
    const entries = readZip(zip({ [`folder\\${decomposed}.html`]: text('x') }));
    expect([...entries.keys()]).toEqual([`folder/${'Zażółć'.normalize('NFC')}.html`]);
  });

  it('rejects data that is not a ZIP', () => {
    expect(() => readZip(text('not a zip at all'))).toThrowError(new UserError('This is not a valid ZIP file.'));
  });

  it('rejects an archive with too many kept files', async () => {
    const { readZip: read, UserError: Err } = await freshUnzip({});
    const files: Zippable = {};
    for (let i = 0; i <= 20_000; i += 1) files[`p${i}.html`] = new Uint8Array(0);
    const run = () => read(zip(files));
    expect(run).toThrow(Err);
    expect(run).toThrow('too large once unpacked');
  });

  it('does not count skipped files against the file limit', () => {
    const files: Zippable = { 'page.html': text('x') };
    for (let i = 0; i <= 20_000; i += 1) files[`f${i}.csv`] = new Uint8Array(0);
    expect(readZip(zip(files)).size).toBe(1);
  });

  it('rejects an archive over MAX_UNZIPPED_MB once unpacked, with status 413', async () => {
    const { readZip: read, UserError: Err } = await freshUnzip({ MAX_UNZIPPED_MB: '1' });
    const archive = zipSync({ 'big.png': new Uint8Array(1024 * 1024 + 1) }, { level: 6 });
    let thrown: unknown;
    try {
      read(archive);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Err);
    expect((thrown as UserError).status).toBe(413);
  });

  it('counts nested parts against the same unpacked budget', async () => {
    const { readZip: read, UserError: Err } = await freshUnzip({ MAX_UNZIPPED_MB: '1' });
    const half = new Uint8Array(600 * 1024);
    const archive = zip({
      'Export-Part-1.zip': zip({ 'a.png': half }),
      'Export-Part-2.zip': zip({ 'b.png': half }),
    });
    expect(() => read(archive)).toThrow(Err);
  });
});
