import { Injectable, NotFoundException, PipeTransform } from '@nestjs/common';
import { basename } from 'node:path';
import { isBookFile } from './books.service.js';

/** Lets through a plain book filename only. Paths, hidden files and *.tmp are a 404. */
@Injectable()
export class BookFilePipe implements PipeTransform<string, string> {
  transform(file: string) {
    if (file !== basename(file) || !isBookFile(file)) {
      throw new NotFoundException();
    }
    return file;
  }
}
