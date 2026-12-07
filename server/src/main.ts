import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module.js';
import type { Env } from './config.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
const config = app.get<ConfigService<Env, true>>(ConfigService);

// Serve the built frontend when it exists, so one process runs the whole app.
const webDir = resolve(config.get('WEB_DIR', { infer: true }));
if (existsSync(webDir)) app.useStaticAssets(webDir);

await app.listen(
  config.get('PORT', { infer: true }),
  config.get('HOST', { infer: true }),
);
