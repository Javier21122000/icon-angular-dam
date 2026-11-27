import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { MediaUrlService } from './media-url.service.js';

const ID = '3f1c2a5e-8d7b-4c1a-9e2f-123456789abc';
const env: Record<string, unknown> = {
  MEDIA_URL_SECRET: 's'.repeat(40),
  MEDIA_URL_TTL_SECONDS: 900,
  PUBLIC_API_URL: 'https://api.example.com/',
};

function make(nowMs: number) {
  const svc = new MediaUrlService({
    get: (k: string) => env[k],
  } as unknown as ConfigService<EnvironmentVariables, true>);
  svc.now = () => nowMs;
  return svc;
}

const parse = (url: string) => {
  const u = new URL(url);
  return {
    path: u.pathname,
    exp: u.searchParams.get('exp'),
    sig: u.searchParams.get('sig'),
  };
};

describe('MediaUrlService', () => {
  const t0 = 1_800_000_000_000;

  it('firma un URL assoluto e lo verifica', () => {
    const svc = make(t0);
    const url = svc.sign(ID, 'thumbnail');
    const { path, exp, sig } = parse(url);
    expect(url.startsWith('https://api.example.com/api/assets/')).toBe(true);
    expect(path).toBe(`/api/assets/${ID}/thumbnail`);
    const remaining = svc.verify(ID, 'thumbnail', exp, sig);
    expect(remaining).toBeGreaterThanOrEqual(900);
    expect(remaining).toBeLessThanOrEqual(1800);
  });

  it("URL stabile all'interno della stessa finestra (cache del browser)", () => {
    expect(make(t0).sign(ID, 'preview')).toBe(
      make(t0 + 1000).sign(ID, 'preview'),
    );
  });

  it('rifiuta firma alterata, variante o asset diversi, scadenza superata', () => {
    const { exp, sig } = parse(make(t0).sign(ID, 'thumbnail'));
    const svc = make(t0);
    expect(svc.verify(ID, 'thumbnail', exp, `${sig}x`)).toBeNull();
    expect(svc.verify(ID, 'preview', exp, sig)).toBeNull();
    expect(svc.verify(ID.replace('a', 'b'), 'thumbnail', exp, sig)).toBeNull();
    expect(
      svc.verify(ID, 'thumbnail', String(Number(exp) + 900), sig),
    ).toBeNull();
    expect(svc.verify(ID, 'thumbnail', undefined, sig)).toBeNull();
    expect(svc.verify(ID, 'thumbnail', ['1', '2'], sig)).toBeNull();
    expect(
      make(Number(exp) * 1000 + 1).verify(ID, 'thumbnail', exp, sig),
    ).toBeNull();
  });
});
