import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/icon_dam_db' };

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
});
