import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdirSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import type { Env } from '../config.js';

export interface Book {
  file: string;
  title: string;
  format: string;
}

// Hidden files and in-progress downloads (*.tmp) are not books.
export const isBookFile = (file: string) =>
  !file.startsWith('.') && !file.endsWith('.tmp');

export function toBook(file: string): Book {
  const ext = extname(file);
  const title = basename(file, ext)
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return { file, title, format: ext.slice(1).toUpperCase() };
}

@Injectable()
export class BooksService {
  readonly dir: string;

  constructor(config: ConfigService<Env, true>) {
    this.dir = resolve(config.get('BOOKS_DIR', { infer: true }));
    mkdirSync(this.dir, { recursive: true });
  }

  async list(): Promise<Book[]> {
    const entries = await readdir(this.dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && isBookFile(e.name))
      .map((e) => toBook(e.name))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  /** Absolute path of a book, or 404. The filename was already checked by BookFilePipe. */
  async pathOf(file: string): Promise<string> {
    const path = join(this.dir, file);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) throw new NotFoundException();
    return path;
  }
}
