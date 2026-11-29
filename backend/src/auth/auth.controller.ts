import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { LoginRateLimit } from '../common/rate-limit/rate-limit.decorators.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import type { User } from '../users/entities/user.entity.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { LoginDto } from './dto/login.dto.js';
import type { LoginResponseDto } from './dto/login-response.dto.js';
import {
  assertTrustedOrigin,
  clearSessionCookieOptions,
  sessionCookieName,
  sessionCookieOptions,
} from './session.js';
import type { AuthenticatedRequest } from './strategies/jwt.strategy.js';

@Controller('auth')
export class AuthController {
  private readonly secure: boolean;
  private readonly maxAgeSeconds: number;
  /** Origini da cui un browser può fare login/logout (stesso dominio in produzione). */
  private readonly origins: string[];

  constructor(
    private readonly authService: AuthService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.secure = config.get('NODE_ENV', { infer: true }) === 'production';
    this.maxAgeSeconds = config.get('JWT_EXPIRES_IN', { infer: true });
    this.origins = [
      ...config
        .get('FRONTEND_ORIGIN', { infer: true })
        .split(',')
        .map((o) => o.trim()),
      new URL(config.get('PUBLIC_API_URL', { infer: true })).origin,
    ];
  }

  /**
   * Il login non crea risorse: 200, non 201.
   * Rate limit per IP: oltre la soglia risponde 429 RATE_LIMITED con Retry-After.
   * Il JWT è impostato solo nel cookie HttpOnly; il body contiene il token CSRF.
   */
  @Public()
  @LoginRateLimit()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    assertTrustedOrigin(req, this.origins);
    const { token, response } = await this.authService.login(dto);
    res.cookie(
      sessionCookieName(this.secure),
      token,
      sessionCookieOptions({
        secure: this.secure,
        maxAgeSeconds: this.maxAgeSeconds,
      }),
    );
    res.setHeader('Cache-Control', 'no-store');
    return response;
  }

  /**
   * Ripresa della sessione dopo un refresh o un riavvio del frontend: il cookie
   * è verificato dal guard globale (firma, scadenza, utente esistente).
   */
  @Get('session')
  session(
    @CurrentUser() user: User,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): LoginResponseDto {
    const session = req.authSession;
    if (!session?.csrf) throw new UnauthorizedException();
    res.setHeader('Cache-Control', 'no-store');
    return {
      csrfToken: session.csrf,
      expiresIn: Math.max(0, session.exp - Math.floor(Date.now() / 1000)),
      user: UserResponseDto.fromEntity(user),
    };
  }

  /**
   * Pubblico e idempotente: cancella il cookie anche se la sessione è già
   * scaduta. Il JWT resta crittograficamente valido fino alla scadenza, ma il
   * browser non lo possiede più.
   */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): void {
    assertTrustedOrigin(req, this.origins);
    res.clearCookie(
      sessionCookieName(this.secure),
      clearSessionCookieOptions(this.secure),
    );
    res.setHeader('Cache-Control', 'no-store');
  }

  @Get('me')
  me(@CurrentUser() user: User): UserResponseDto {
    return UserResponseDto.fromEntity(user);
  }
}
