import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { UsersService } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { LoginResponseDto } from './dto/login-response.dto.js';
import type { JwtPayload } from './jwt-payload.js';
import { newCsrfToken } from './session.js';

/** Esito del login: il token va solo nel cookie, il resto nel body. */
export interface LoginResult {
  token: string;
  response: LoginResponseDto;
}

@Injectable()
export class AuthService {
  /**
   * Hash fittizio con lo stesso costo di quelli reali: un'email inesistente
   * richiede lo stesso tempo di una password errata, così la risposta non
   * rivela quali email sono registrate.
   */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async login({ email, password }: LoginDto): Promise<LoginResult> {
    const user = await this.usersService.findByEmailWithPassword(email);
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const valid = await bcrypt.compare(password, hash);

    if (!user || !valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email o password non corrette.',
      });
    }

    const csrfToken = newCsrfToken();
    const payload: JwtPayload = { sub: user.id, csrf: csrfToken };
    return {
      token: await this.jwtService.signAsync(payload),
      response: {
        csrfToken,
        expiresIn: this.config.get('JWT_EXPIRES_IN', { infer: true }),
        user: UserResponseDto.fromEntity(user),
      },
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= bcrypt.hash(
      randomBytes(32).toString('hex'),
      this.config.get('BCRYPT_ROUNDS', { infer: true }),
    );
    return this.dummyHash;
  }
}
