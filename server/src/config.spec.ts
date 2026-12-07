import { validateEnv } from './config.js';

const keys = { AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'secret' };

describe('validateEnv', () => {
  it('fills the defaults and reads numbers', () => {
    expect(validateEnv({ ...keys, POLL_SECONDS: '5' })).toMatchObject({
      POLL_SECONDS: 5,
      PORT: 3000,
      HOST: '127.0.0.1',
      BOOKS_DIR: 'books',
    });
  });

  it('refuses to start without credentials or with a bad interval', () => {
    expect(() => validateEnv({})).toThrow('AWS_ACCESS_KEY_ID is required');
    for (const bad of ['0', '-5', 'soon']) {
      expect(() => validateEnv({ ...keys, POLL_SECONDS: bad })).toThrow(
        'POLL_SECONDS must be a positive number',
      );
    }
  });
});
