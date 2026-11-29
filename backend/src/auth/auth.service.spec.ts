import { UnauthorizedException } from '@nestjs/common';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import type { User } from '../users/entities/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService.login', () => {
  const findByEmailWithPassword = vi.fn();
  const signAsync = vi.fn().mockResolvedValue('token');
  const config = {
    get: (key: string) => ({ JWT_EXPIRES_IN: 3600, BCRYPT_ROUNDS: 4 })[key],
  };
  let service: AuthService;
  let user: User;

  beforeAll(async () => {
    user = {
      id: 'u1',
      email: 'demo@example.com',
      displayName: 'Demo',
      passwordHash: await bcrypt.hash('giusta', 4),
    } as User;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(
      { findByEmailWithPassword } as unknown as UsersService,
      { signAsync } as unknown as JwtService,
      config as unknown as ConfigService<EnvironmentVariables, true>,
    );
  });

  it('firma un JWT con token CSRF e non mette il JWT nel body', async () => {
    findByEmailWithPassword.mockResolvedValue(user);
    const res = await service.login({
      email: 'demo@example.com',
      password: 'giusta',
    });
    const csrf = res.response.csrfToken;
    expect(csrf).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(signAsync).toHaveBeenCalledWith({ sub: 'u1', csrf });
    expect(res).toEqual({
      token: 'token',
      response: {
        csrfToken: csrf,
        expiresIn: 3600,
        user: { id: 'u1', email: 'demo@example.com', displayName: 'Demo' },
      },
    });
    expect(JSON.stringify(res.response)).not.toContain('token"');
  });

  it('rifiuta la password errata', async () => {
    findByEmailWithPassword.mockResolvedValue(user);
    await expect(
      service.login({ email: 'demo@example.com', password: 'errata' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('con email inesistente esegue comunque bcrypt (timing uniforme)', async () => {
    findByEmailWithPassword.mockResolvedValue(null);
    const compare = vi.spyOn(bcrypt, 'compare');
    await expect(
      service.login({ email: 'x@example.com', password: 'qualsiasi' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockRestore();
  });
});
