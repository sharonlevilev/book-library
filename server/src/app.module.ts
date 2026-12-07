import { Module } from '@nestjs/common';
import { appConfig } from './config.js';
import { BooksModule } from './books/books.module.js';
import { ImportModule } from './import/import.module.js';

@Module({ imports: [appConfig(), BooksModule, ImportModule] })
export class AppModule {}
