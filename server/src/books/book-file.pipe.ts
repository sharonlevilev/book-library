import { Injectable, NotFoundException, PipeTransform } from '@nestjs/common';
import { basename } from 'node:path';
import { isBookFile } from './books.service.js';

@Injectable()
export class BookFilePipe implements PipeTransform<string, string> {
  transform(file: string) {
    if (file !== basename(file) || !isBookFile(file)) {
      throw new NotFoundException();
    }
    return file;
  }
}
