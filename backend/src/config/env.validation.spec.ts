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

  it('AI disattivata per default; con openrouter servono chiave e modello', () => {
    const env = validateEnv(base);
    expect(env.AI_PROVIDER).toBe('disabled');
    expect(env.AI_DATA_COLLECTION).toBe('deny');
    expect(env.AI_RESPONSE_FORMAT).toBe('json_schema');
    expect(env.AI_REQUIRE_ZDR).toBe(true);
    expect(env.AI_MAX_OUTPUT_TOKENS).toBe(2048);
    expect(env.AI_DISABLE_REASONING).toBe(true);
    expect(() => validateEnv({ ...base, AI_PROVIDER: 'openrouter' })).toThrow(
      /AI_API_KEY, AI_MODEL obbligatorie con il provider AI openrouter/,
    );
    expect(
      validateEnv({
        ...base,
        AI_PROVIDER: 'openrouter',
        AI_API_KEY: 'k',
        AI_MODEL: 'm',
      }).AI_PROVIDER,
    ).toBe('openrouter');
    expect(
      validateEnv({ ...base, AI_REQUIRE_ZDR: 'false' }).AI_REQUIRE_ZDR,
    ).toBe(false);
    expect(
      validateEnv({ ...base, AI_RESPONSE_FORMAT: 'json_object' })
        .AI_RESPONSE_FORMAT,
    ).toBe('json_object');
    expect(() => validateEnv({ ...base, AI_RESPONSE_FORMAT: 'text' })).toThrow(
      /AI_RESPONSE_FORMAT/,
    );
  });

  it('STORAGE_PROVIDER=supabase richiede URL, chiave e bucket', () => {
    expect(() =>
      validateEnv({ ...base, STORAGE_PROVIDER: 'supabase' }),
    ).toThrow(/SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STORAGE_BUCKET/);
    const env = validateEnv({
      ...base,
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_URL: 'https://abc.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
      STORAGE_BUCKET: 'icon-assets',
    });
    expect(env.STORAGE_PROVIDER).toBe('supabase');
    expect(() =>
      validateEnv({
        ...base,
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_URL: 'https://a.co',
        SUPABASE_SERVICE_ROLE_KEY: 'k',
        STORAGE_BUCKET: 'Bucket Maiuscolo',
      }),
    ).toThrow(/STORAGE_BUCKET/);
  });

  it('in produzione impone storage persistente, TLS verso il DB remoto e https', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db.example.com:5432/icon',
    };
    let message = '';
    try {
      validateEnv(prod);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/STORAGE_PROVIDER deve essere supabase/);
    expect(message).toMatch(/DATABASE_SSL deve essere true/);
    expect(message).toMatch(/PUBLIC_API_URL deve usare https/);
    expect(message).toMatch(/FRONTEND_ORIGIN/);

    expect(
      validateEnv({
        ...prod,
        DATABASE_SSL: 'true',
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_URL: 'https://abc.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'k',
        STORAGE_BUCKET: 'icon-assets',
        PUBLIC_API_URL: 'https://icon-api.onrender.com',
        FRONTEND_ORIGIN: 'https://icon.onrender.com',
      }).NODE_ENV,
    ).toBe('production');
  });

  it('multi-provider: credenziali richieste per primario e fallback', () => {
    expect(() => validateEnv({ ...base, AI_PROVIDER: 'groq' })).toThrow(
      /GROQ_API_KEY, GROQ_MODEL obbligatorie con il provider AI groq/,
    );
    const groq = {
      ...base,
      AI_PROVIDER: 'groq',
      GROQ_API_KEY: 'k',
      GROQ_MODEL: 'qwen/qwen3.8-27b',
    };
    expect(validateEnv(groq).GROQ_RESPONSE_FORMAT).toBe('json_schema');
    expect(() =>
      validateEnv({ ...groq, AI_FALLBACK_PROVIDERS: 'openrouter' }),
    ).toThrow(/AI_API_KEY/);
    expect(
      validateEnv({
        ...groq,
        AI_FALLBACK_PROVIDERS: ' openrouter ',
        AI_API_KEY: 'k',
        AI_MODEL: 'm',
      }).AI_FALLBACK_PROVIDERS,
    ).toBe(' openrouter ');
    expect(() =>
      validateEnv({ ...groq, AI_FALLBACK_PROVIDERS: 'cloudflare' }),
    ).toThrow(/AI_FALLBACK_PROVIDERS/);
    expect(() => validateEnv({ ...base, AI_PROVIDER: 'cloudflare' })).toThrow(
      /AI_PROVIDER/,
    );
  });
});
