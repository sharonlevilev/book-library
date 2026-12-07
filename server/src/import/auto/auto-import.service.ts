import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import type { Env } from '../../config.js';
import { ImportService } from '../importer/import.service.js';

const TIMER = 'auto-import';

@Injectable()
export class AutoImportService implements OnModuleInit, OnModuleDestroy {
  // Set while the automatic import is on; aborting it cuts a run in flight.
  private stopper?: AbortController;

  constructor(
    private readonly importer: ImportService,
    private readonly config: ConfigService<Env, true>,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  get enabled() {
    return this.stopper !== undefined;
  }

  onModuleInit() {
    this.start();
  }

  start() {
    if (this.stopper) return;
    const { signal } = (this.stopper = new AbortController());
    const seconds = this.config.get('POLL_SECONDS', { infer: true });
    const tick = () =>
      void this.importer.importNewBooks(signal).catch(() => {});
    tick();
    this.scheduler.addInterval(TIMER, setInterval(tick, seconds * 1000));
  }

  stop() {
    if (!this.stopper) return;
    this.scheduler.deleteInterval(TIMER);
    this.stopper.abort();
    this.stopper = undefined;
  }

  onModuleDestroy() {
    this.stop();
  }
}
