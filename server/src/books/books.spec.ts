import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { appConfig } from '../config.js';
import { BooksModule } from './books.module.js';
import { toBook } from './books.service.js';

describe('toBook', () => {
  it('derives a readable title and format from the filename', () => {
    expect(toBook('clean_code-2nd.pdf')).toEqual({
      file: 'clean_code-2nd.pdf',
      title: 'Clean Code 2nd',
      format: 'PDF',
    });
  });
});

describe('books API', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const parent = mkdtempSync(join(tmpdir(), 'books-'));
    process.env.BOOKS_DIR = join(parent, 'books');
    process.env.AWS_ACCESS_KEY_ID = process.env.AWS_SECRET_ACCESS_KEY = 'test';
    writeFileSync(join(parent, 'secret.txt'), 'secret');

    const module = await Test.createTestingModule({
      imports: [appConfig({ ignoreEnvFile: true }), BooksModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();

    writeFileSync(join(process.env.BOOKS_DIR, 'dune.epub'), 'dune');
    writeFileSync(join(process.env.BOOKS_DIR, 'half.pdf.tmp'), 'partial');
    writeFileSync(join(process.env.BOOKS_DIR, 'notes.txt'), 'notes');
    writeFileSync(
      join(process.env.BOOKS_DIR, 'evil.html'),
      '<script>alert(1)</script>',
    );
  });

  afterAll(() => app.close());

  it('lists books, hiding in-progress downloads', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/books')
      .expect(200);
    expect(res.body).toEqual([
      { file: 'dune.epub', title: 'Dune', format: 'EPUB' },
      { file: 'evil.html', title: 'Evil', format: 'HTML' },
      { file: 'notes.txt', title: 'Notes', format: 'TXT' },
    ]);
  });

  it('opens a book', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/books/dune.epub')
      .expect(200);
    expect(res.headers['content-type']).toBe('application/epub+zip');
    expect(res.headers['content-length']).toBe('4');
    expect(res.headers['cache-control']).toContain('max-age=3600');
  });

  it('shows text in the browser but sends other types as a download', async () => {
    const text = await request(app.getHttpServer()).get('/api/books/notes.txt');
    expect(text.headers['content-disposition']).toBeUndefined();
    expect(text.headers['x-content-type-options']).toBe('nosniff');

    const html = await request(app.getHttpServer()).get('/api/books/evil.html');
    expect(html.headers['content-disposition']).toContain('attachment');
  });

  it.each(['missing.pdf', '..%2Fsecret.txt', 'half.pdf.tmp'])(
    'returns 404 for %s',
    async (file) => {
      await request(app.getHttpServer()).get(`/api/books/${file}`).expect(404);
    },
  );
});
