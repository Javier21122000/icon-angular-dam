import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/icon_dam_db',
    JWT_SECRET: 'x'.repeat(32),
    MEDIA_URL_SECRET: 'm'.repeat(32),
  };

  it('applica i default e converte i tipi', () => {
    const env = validateEnv({ ...base, PORT: '4000', DATABASE_SSL: 'true' });
    expect(env.PORT).toBe(4000);
    expect(env.DATABASE_SSL).toBe(true);
    expect(env.NODE_ENV).toBe('development');
    expect(env.FRONTEND_ORIGIN).toBe('http://localhost:4200');
  });

  it('interpreta DATABASE_SSL=false come false', () => {
    expect(validateEnv({ ...base, DATABASE_SSL: 'false' }).DATABASE_SSL).toBe(
      false,
    );
  });

  it('rifiuta DATABASE_URL mancante', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rifiuta una porta non valida', () => {
    expect(() => validateEnv({ ...base, PORT: '99999' })).toThrow(/PORT/);
  });

  it('applica i default di JWT e bcrypt', () => {
    const env = validateEnv(base);
    expect(env.JWT_EXPIRES_IN).toBe(3600);
    expect(env.BCRYPT_ROUNDS).toBe(12);
    expect(env.LOGIN_RATE_LIMIT).toBe(5);
    expect(env.LOGIN_RATE_WINDOW_SECONDS).toBe(60);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.UPLOAD_RATE_LIMIT).toBe(120);
    expect(env.UPLOAD_RATE_WINDOW_SECONDS).toBe(60);
  });

  it('rifiuta un rate limit non valido', () => {
    expect(() => validateEnv({ ...base, LOGIN_RATE_LIMIT: '0' })).toThrow(
      /LOGIN_RATE_LIMIT/,
    );
  });

  it('rifiuta JWT_SECRET corto o mancante', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'corto' })).toThrow(
      /JWT_SECRET/,
    );
    expect(() => validateEnv({ ...base, JWT_SECRET: undefined })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('applica i default di storage e limiti di upload', () => {
    const env = validateEnv(base);
    expect(env.STORAGE_PROVIDER).toBe('local');
    expect(env.STORAGE_LOCAL_DIR).toBe('storage');
    expect(env.MAX_UPLOAD_BYTES).toBe(26214400);
    expect(env.MAX_IMAGE_PIXELS).toBe(100000000);
    expect(env.MEDIA_URL_TTL_SECONDS).toBe(900);
    expect(env.PUBLIC_API_URL).toBe('http://localhost:3000');
  });

  it('rifiuta MEDIA_URL_SECRET corto, provider o URL non validi', () => {
    expect(() => validateEnv({ ...base, MEDIA_URL_SECRET: 'corto' })).toThrow(
      /MEDIA_URL_SECRET/,
    );
    expect(() => validateEnv({ ...base, STORAGE_PROVIDER: 's3' })).toThrow(
      /STORAGE_PROVIDER/,
    );
    expect(() =>
      validateEnv({ ...base, PUBLIC_API_URL: 'non-un-url' }),
    ).toThrow(/PUBLIC_API_URL/);
  });
});
