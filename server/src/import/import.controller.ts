import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { AutoImportService } from './auto/auto-import.service.js';
import { ImportService } from './importer/import.service.js';

@Controller('api/import')
export class ImportController {
  constructor(
    private readonly importer: ImportService,
    private readonly auto: AutoImportService,
  ) {}

  @Get('status')
  status() {
    return {
      autoEnabled: this.auto.enabled,
      running: this.importer.isRunning,
      last: this.importer.last ?? null,
    };
  }

  /** Fetch: starts a manual import in the background. Never touches the timer. */
  @Post()
  @HttpCode(202)
  fetch() {
    // The outcome is reported through the status endpoint.
    void this.importer.importNewBooks().catch(() => {});
    return this.status();
  }

  /** Start: turns automatic imports back on. Only this does; a fetch never will. */
  @Post('auto/start')
  @HttpCode(200)
  start() {
    this.auto.start();
    return this.status();
  }

  /** Stop: ends automatic imports. Browsing and manual fetch keep working. */
  @Post('auto/stop')
  @HttpCode(200)
  stop() {
    this.auto.stop();
    return this.status();
  }
}
