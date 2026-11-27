import { UnauthorizedException } from '@nestjs/common';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { ConfigService } from '@nestjs/config';
import type { UsersService } from '../../users/users.service.js';
import { JwtStrategy } from './jwt.strategy.js';

describe('JwtStrategy.validate', () => {
  const findById = vi.fn();
  const strategy = new JwtStrategy(
    { get: () => 'x'.repeat(32) } as unknown as ConfigService<
      EnvironmentVariables,
      true
    >,
    { findById } as unknown as UsersService,
  );

  it("restituisce l'utente ricaricato dal DB", async () => {
    findById.mockResolvedValue({ id: 'u1' });
    await expect(strategy.validate({ sub: 'u1' })).resolves.toEqual({
      id: 'u1',
    });
  });

  it("401 se l'utente non esiste più", async () => {
    findById.mockResolvedValue(null);
    await expect(strategy.validate({ sub: 'u1' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('401 se il payload non contiene sub', async () => {
    await expect(strategy.validate({} as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
