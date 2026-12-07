import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { extname } from 'node:path';
import { BookFilePipe } from './book-file.pipe.js';
import { BooksService } from './books.service.js';

// Only these are shown by the browser. Anything else (an .html or .svg that
// reached the bucket) is sent as a download, so it cannot run script on our origin.
const INLINE = new Set(['.txt', '.pdf']);

@Controller('api/books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  @Get()
  list() {
    return this.books.list();
  }

  @Get(':file')
  async open(@Param('file', BookFilePipe) file: string, @Res() res: Response) {
    // sendFile sets the content type and handles range requests.
    // An imported book never changes, so the browser may cache it.
    const path = await this.books.pathOf(file);
    res.set('X-Content-Type-Options', 'nosniff');
    if (!INLINE.has(extname(file).toLowerCase())) res.attachment(file);
    res.sendFile(path, { maxAge: '1h' });
  }
}
