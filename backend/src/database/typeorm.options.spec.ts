import { buildSsl, buildTypeOrmOptions } from './typeorm.options.js';

describe('buildSsl', () => {
  it('disattiva TLS di default', () => {
    expect(buildSsl({ ssl: false })).toBe(false);
  });

  it('con TLS verifica sempre il certificato', () => {
    expect(buildSsl({ ssl: true })).toEqual({ rejectUnauthorized: true });
  });

  it('usa la CA fornita ripristinando le newline', () => {
    expect(buildSsl({ ssl: true, sslCa: 'A\\nB' })).toEqual({
      rejectUnauthorized: true,
      ca: 'A\nB',
    });
  });

  it('ignora una CA vuota', () => {
    expect(buildSsl({ ssl: true, sslCa: '  ' })).toEqual({
      rejectUnauthorized: true,
    });
  });
});

describe('buildTypeOrmOptions', () => {
  it('non abilita mai synchronize né migrationsRun', () => {
    const o = buildTypeOrmOptions({ url: 'postgresql://u:p@h/db', ssl: false });
    expect(o.synchronize).toBe(false);
    expect(o.migrationsRun).toBe(false);
  });
});
