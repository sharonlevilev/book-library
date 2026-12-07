import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { ImportService } from './import.service.js';

function setup(...pages: string[][]) {
  const dir = mkdtempSync(join(tmpdir(), 'import-'));
  const listed: string[][] = [];
  const s3 = {
    listPages: vi.fn(async function* () {
      for (const page of pages) {
        listed.push(page);
        yield page;
      }
    }),
    download: vi.fn(async (key: string) => {
      if (key.includes('broken')) throw new Error('S3 down');
      return Readable.from([`content of ${key}`]);
    }),
  };
  const service = new ImportService(s3 as any, { dir } as any);
  return { dir, s3, service, listed };
}

describe('ImportService', () => {
  it('downloads only books that are not on disk yet', async () => {
    const { dir, s3, service } = setup(['a/dune.epub', 'b/c/emma.pdf', 'b/']);
    writeFileSync(join(dir, 'dune.epub'), 'already here');

    expect(await service.importNewBooks()).toEqual({ imported: 1, failed: 0 });
    expect(s3.download).toHaveBeenCalledTimes(1);
    expect(s3.download.mock.calls[0][0]).toBe('b/c/emma.pdf');
    expect(readdirSync(dir).sort()).toEqual(['dune.epub', 'emma.pdf']);
  });

  it('keeps going when one book fails and leaves no partial file', async () => {
    const { dir, service } = setup(['broken.pdf', 'emma.pdf']);

    expect(await service.importNewBooks()).toEqual({ imported: 1, failed: 1 });
    expect(readdirSync(dir)).toEqual(['emma.pdf']);
  });

  it('shares one run between concurrent callers', async () => {
    const { s3, service } = setup(['emma.pdf']);

    await Promise.all([service.importNewBooks(), service.importNewBooks()]);
    expect(s3.listPages).toHaveBeenCalledTimes(1);
  });
});

describe('ImportService stop signal', () => {
  it('downloads nothing once the automatic import was stopped', async () => {
    const { s3, service } = setup(['emma.pdf']);
    expect(await service.importNewBooks(AbortSignal.abort())).toEqual({
      imported: 0,
      failed: 0,
    });
    expect(s3.download).not.toHaveBeenCalled();
  });
});

describe('ImportService manual fetch during an automatic run', () => {
  it('still imports everything when Stop cuts the automatic run', async () => {
    const keys = [
      'a.pdf',
      'b.pdf',
      'c.pdf',
      'd.pdf',
      'e.pdf',
      'f.pdf',
      'g.pdf',
    ];
    const { dir, service } = setup(keys);
    const stop = new AbortController();

    const auto = service.importNewBooks(stop.signal);
    const manual = service.importNewBooks();
    stop.abort();

    expect((await auto).imported).toBeLessThan(keys.length);
    await manual;
    expect(readdirSync(dir).sort()).toEqual(keys);
  });
});

describe('ImportService start right after stop', () => {
  it('gives the new automatic run a full import of its own', async () => {
    const keys = [
      'a.pdf',
      'b.pdf',
      'c.pdf',
      'd.pdf',
      'e.pdf',
      'f.pdf',
      'g.pdf',
    ];
    const { dir, service } = setup(keys);
    const stop = new AbortController();

    const stopped = service.importNewBooks(stop.signal);
    stop.abort();
    const restarted = service.importNewBooks(new AbortController().signal);

    await stopped;
    await restarted;
    expect(readdirSync(dir).sort()).toEqual(keys);
  });
});

describe('ImportService pages', () => {
  it('imports every page and skips a filename seen on an earlier page', async () => {
    const { dir, s3, service } = setup(
      ['x/dune.epub', 'emma.pdf'],
      ['y/dune.epub', 'ulysses.txt'],
    );

    expect(await service.importNewBooks()).toEqual({ imported: 3, failed: 0 });
    expect(s3.download).toHaveBeenCalledTimes(3);
    expect(readdirSync(dir).sort()).toEqual([
      'dune.epub',
      'emma.pdf',
      'ulysses.txt',
    ]);
  });

  it('does not list the next page once Stop was pressed', async () => {
    const { s3, service, listed } = setup(['a.pdf'], ['b.pdf']);
    const stop = new AbortController();
    s3.download.mockImplementationOnce(async () => {
      stop.abort();
      throw new Error('aborted');
    });

    expect(await service.importNewBooks(stop.signal)).toEqual({
      imported: 0,
      failed: 0,
    });
    expect(listed).toEqual([['a.pdf']]);
  });
});
