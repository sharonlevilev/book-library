import { Injectable, Logger } from '@nestjs/common';
import { createWriteStream } from 'node:fs';
import { readdir, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { BooksService, isBookFile } from '../../books/books.service.js';
import { S3Service } from '../s3/s3.service.js';

export interface ImportResult {
  imported: number;
  failed: number;
}

export interface LastImport extends ImportResult {
  at: string;
  error?: string;
}

const CONCURRENCY = 5;

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);
  private running?: Promise<ImportResult>;
  private signal?: AbortSignal;
  private lastImport?: LastImport;

  constructor(
    private readonly s3: S3Service,
    private readonly books: BooksService,
  ) {}

  get isRunning() {
    return this.running !== undefined;
  }

  get last() {
    return this.lastImport;
  }

  /**
   * Copies books that are in S3 but not on disk. Concurrent callers share one run.
   * The automatic import passes a signal, and Stop aborts that run at once.
   */
  importNewBooks(signal?: AbortSignal): Promise<ImportResult> {
    // A manual fetch never shares an automatic run, because Stop may cut that
    // run short, and nobody shares a run that was already stopped. The caller
    // waits for that run to end and then gets a full run of its own.
    if (this.running && this.signal && (!signal || this.signal.aborted)) {
      const retry = () => this.importNewBooks(signal);
      return this.running.then(retry, retry);
    }
    if (!this.running) this.signal = signal;
    return (this.running ??= this.runAndRecord());
  }

  private async runAndRecord(): Promise<ImportResult> {
    try {
      const result = await this.importPages();
      this.logger.log(`Imported ${result.imported}, failed ${result.failed}`);
      this.record(result);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`Import failed: ${error}`);
      this.record({ imported: 0, failed: 0 }, error);
      throw err;
    } finally {
      this.running = undefined;
    }
  }

  private record(result: ImportResult, error?: string) {
    this.lastImport = { at: new Date().toISOString(), ...result, error };
  }

  /**
   * Walks the bucket one listing page at a time and downloads each page's
   * missing books before asking for the next, so memory does not grow with the bucket.
   */
  private async importPages(): Promise<ImportResult> {
    // Files already on disk, plus the ones this run has already queued.
    const known = new Set(await readdir(this.books.dir));
    const total: ImportResult = { imported: 0, failed: 0 };

    for await (const keys of this.s3.listPages()) {
      const page = await this.downloadAll(this.findMissing(keys, known));
      total.imported += page.imported;
      total.failed += page.failed;
      if (this.signal?.aborted) break;
    }
    return total;
  }

  /** The books of one page that are not known yet, as local filename -> S3 key. */
  private findMissing(keys: string[], known: Set<string>): Map<string, string> {
    // shortcut: S3 folders are flattened to the filename, so two keys with the
    // same filename keep only the first; store the full key if that ever happens.
    const missing = new Map<string, string>();
    for (const key of keys) {
      const file = basename(key);
      if (key.endsWith('/') || !isBookFile(file) || known.has(file)) continue;
      known.add(file);
      missing.set(file, key);
    }
    return missing;
  }

  /** Downloads a few books at a time. One failed book does not stop the rest. */
  private async downloadAll(
    missing: Map<string, string>,
  ): Promise<ImportResult> {
    const queue = [...missing];
    const result: ImportResult = { imported: 0, failed: 0 };

    const worker = async () => {
      while (!this.signal?.aborted) {
        const next = queue.shift();
        if (!next) break;
        const [file, key] = next;
        try {
          await this.downloadOne(file, key);
          result.imported++;
        } catch (err) {
          if (this.signal?.aborted) break; // cut by Stop, not a failure
          // A failed book stays missing, so the next import retries it.
          result.failed++;
          this.logger.warn(`Failed to import "${key}": ${String(err)}`);
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return result;
  }

  /** Downloads to .tmp and renames, so the library never shows a partial book. */
  private async downloadOne(file: string, key: string) {
    const path = join(this.books.dir, file);
    const tmp = `${path}.tmp`;
    try {
      const { signal } = this;
      const body = await this.s3.download(key, signal);
      await pipeline(body, createWriteStream(tmp), { signal });
      await rename(tmp, path);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
  }
}
