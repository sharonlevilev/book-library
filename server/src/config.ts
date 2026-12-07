import { ConfigModule } from '@nestjs/config';
import { z } from 'zod';

const positive = z.coerce
  .number('must be a positive number')
  .positive('must be a positive number');

const schema = z.object({
  AWS_ACCESS_KEY_ID: z.string('is required'),
  AWS_SECRET_ACCESS_KEY: z.string('is required'),
  AWS_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('cyera-octo-dev-assignments'),
  BOOKS_DIR: z.string().default('books'),
  POLL_SECONDS: positive.default(60),
  PORT: positive.default(3000),
  // Loopback only by default: the API has no authentication.
  HOST: z.string().default('127.0.0.1'),
  WEB_DIR: z.string().default('../web/dist'),
});

export type Env = z.infer<typeof schema>;

export function validateEnv(raw: Record<string, string | undefined>): Env {
  // An empty value (`PORT=`) counts as not set.
  const set = Object.entries(raw).filter(([, value]) => value?.trim());
  const result = schema.safeParse(Object.fromEntries(set));
  if (result.success) return result.data;
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join('.')} ${issue.message}`,
  );
  throw new Error(problems.join('; '));
}

/**
 * Reads .env (local runs) and the process environment (Docker).
 * A function, so tests can set their variables before the environment is read.
 */
export const appConfig = (options: { ignoreEnvFile?: boolean } = {}) =>
  ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, ...options });
