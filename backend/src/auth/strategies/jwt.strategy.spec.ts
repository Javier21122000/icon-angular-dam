import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { UsersService } from '../../users/users.service.js';
import { type AuthenticatedRequest, JwtStrategy } from './jwt.strategy.js';

describe('JwtStrategy.validate', () => {
  const findById = vi.fn();
  const strategy = new JwtStrategy(
    {
      get: (key: string) => (key === 'NODE_ENV' ? 'test' : 'x'.repeat(32)),
    } as unknown as ConfigService<EnvironmentVariables, true>,
    { findById } as unknown as UsersService,
  );
  const request = (
    method: string,
    headers: Record<string, string> = {},
  ): AuthenticatedRequest =>
    ({ method, headers }) as unknown as AuthenticatedRequest;
  const payload = { sub: 'u1', csrf: 'csrf-della-sessione', exp: 2000000000 };

  beforeEach(() => findById.mockReset());

  it("restituisce l'utente ricaricato dal DB e registra la sessione", async () => {
    findById.mockResolvedValue({ id: 'u1' });
    const req = request('GET', { cookie: 'icon_session=jwt' });
    await expect(strategy.validate(req, payload)).resolves.toEqual({
      id: 'u1',
    });
    expect(req.authSession).toEqual({
      source: 'cookie',
      csrf: 'csrf-della-sessione',
      exp: 2000000000,
    });
  });

  it('con il cookie, POST/PATCH/DELETE richiedono X-CSRF-Token uguale al claim', async () => {
    findById.mockResolvedValue({ id: 'u1' });
    for (const method of ['POST', 'PATCH', 'DELETE']) {
      for (const headers of <Record<string, string>[]>[
        {},
        { 'x-csrf-token': 'altro-valore-della-sessione' },
      ]) {
        await expect(
          strategy.validate(request(method, headers), payload),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      await expect(
        strategy.validate(
          request(method, { 'x-csrf-token': payload.csrf }),
          payload,
        ),
      ).resolves.toEqual({ id: 'u1' });
    }
    expect(
      await strategy
        .validate(request('POST', { 'x-csrf-token': 'x' }), { sub: 'u1' })
        .catch((e: unknown) => e),
    ).toBeInstanceOf(ForbiddenException);
  });

  it('con Authorization: Bearer il controllo CSRF non si applica', async () => {
    findById.mockResolvedValue({ id: 'u1' });
    const req = request('POST', { authorization: 'Bearer jwt' });
    await expect(strategy.validate(req, { sub: 'u1' })).resolves.toEqual({
      id: 'u1',
    });
    expect(req.authSession?.source).toBe('bearer');
  });

  it("401 se l'utente non esiste più", async () => {
    findById.mockResolvedValue(null);
    await expect(
      strategy.validate(request('GET'), payload),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 se il payload non contiene sub', async () => {
    await expect(
      strategy.validate(request('GET'), {} as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
