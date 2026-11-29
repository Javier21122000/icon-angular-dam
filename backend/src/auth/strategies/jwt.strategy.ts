import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { User } from '../../users/entities/user.entity.js';
import { UsersService } from '../../users/users.service.js';
import type { AuthSession, JwtPayload } from '../jwt-payload.js';
import { assertCsrf, readCookie, sessionCookieName } from '../session.js';

const bearer = ExtractJwt.fromAuthHeaderAsBearerToken();

/** Richiesta con la sessione autenticata (impostata da JwtStrategy.validate). */
export type AuthenticatedRequest = Request & { authSession?: AuthSession };

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService<EnvironmentVariables, true>,
    private readonly usersService: UsersService,
  ) {
    const cookie = sessionCookieName(
      config.get('NODE_ENV', { infer: true }) === 'production',
    );
    super({
      // Authorization esplicito per i client non-browser; altrimenti il cookie HttpOnly.
      jwtFromRequest: ExtractJwt.fromExtractors([
        bearer,
        (req: Request) => readCookie(req, cookie),
      ]),
      secretOrKey: config.get('JWT_SECRET', { infer: true }),
      algorithms: ['HS256'],
      ignoreExpiration: false,
      passReqToCallback: true,
    });
  }

  /**
   * L'utente viene ricaricato a ogni richiesta: un account eliminato perde subito l'accesso.
   * Con il cookie, le richieste che modificano dati richiedono anche l'header CSRF.
   */
  async validate(
    req: AuthenticatedRequest,
    payload: JwtPayload,
  ): Promise<User> {
    const source = bearer(req) ? 'bearer' : 'cookie';
    if (source === 'cookie') assertCsrf(req, payload.csrf);
    const user =
      typeof payload.sub === 'string'
        ? await this.usersService.findById(payload.sub)
        : null;
    if (!user) throw new UnauthorizedException();
    req.authSession = {
      source,
      csrf: typeof payload.csrf === 'string' ? payload.csrf : null,
      exp: typeof payload.exp === 'number' ? payload.exp : 0,
    };
    return user;
  }
}
