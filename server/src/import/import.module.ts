import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BooksModule } from '../books/books.module.js';
import { AutoImportService } from './auto/auto-import.service.js';
import { ImportController } from './import.controller.js';
import { ImportService } from './importer/import.service.js';
import { S3Service } from './s3/s3.service.js';

@Module({
  imports: [ScheduleModule.forRoot(), BooksModule],
  controllers: [ImportController],
  providers: [S3Service, ImportService, AutoImportService],
})
export class ImportModule {}
