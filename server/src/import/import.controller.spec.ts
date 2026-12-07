import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import { appConfig } from '../config.js';
import { ImportModule } from './import.module.js';
import { S3Service } from './s3/s3.service.js';

describe('import API', () => {
  let app: INestApplication;
  const s3 = {
    listPages: vi.fn(async function* () {
      yield ['dune.epub'];
    }),
    download: vi.fn(async () => Readable.from(['dune'])),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.BOOKS_DIR = mkdtempSync(join(tmpdir(), 'import-api-'));
    process.env.POLL_SECONDS = '0.05';
    process.env.AWS_ACCESS_KEY_ID = process.env.AWS_SECRET_ACCESS_KEY = 'test';
    const module = await Test.createTestingModule({
      imports: [appConfig({ ignoreEnvFile: true }), ImportModule],
    })
      .overrideProvider(S3Service)
      .useValue(s3)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it('imports automatically until stopped; fetch still works and does not restart it', async () => {
    await sleep(200);
    expect(s3.listPages.mock.calls.length).toBeGreaterThan(1);
    expect((await http().get('/api/import/status')).body).toMatchObject({
      autoEnabled: true,
      last: { failed: 0 },
    });

    const stopped = await http().post('/api/import/auto/stop').expect(200);
    expect(stopped.body.autoEnabled).toBe(false);
    await sleep(100); // let an in-flight run settle
    const callsAfterStop = s3.listPages.mock.calls.length;

    const fetched = await http().post('/api/import').expect(202);
    expect(fetched.body).toMatchObject({ autoEnabled: false, running: true });
    await sleep(200);
    // Exactly one more run: the manual fetch. The timer stayed off.
    expect(s3.listPages).toHaveBeenCalledTimes(callsAfterStop + 1);
    expect((await http().get('/api/books')).body).toHaveLength(1);
  });

  it('reports an S3 failure in the status instead of crashing', async () => {
    s3.listPages.mockImplementationOnce(() => {
      throw new Error('Access Denied');
    });
    await http().post('/api/import').expect(202);
    await sleep(50);
    expect((await http().get('/api/import/status')).body).toMatchObject({
      running: false,
      last: { error: 'Access Denied' },
    });
  });

  it('starts the automatic import again only when asked', async () => {
    expect((await http().get('/api/import/status')).body.autoEnabled).toBe(
      false,
    );
    const calls = s3.listPages.mock.calls.length;

    const started = await http().post('/api/import/auto/start').expect(200);
    expect(started.body.autoEnabled).toBe(true);
    await sleep(200);
    expect(s3.listPages.mock.calls.length).toBeGreaterThan(calls + 1);
  });
});
