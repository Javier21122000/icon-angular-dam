import { type ExecutionContext, Injectable } from '@nestjs/common';
import {
  ThrottlerException,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';

/**
 * ThrottlerGuard con due adattamenti:
 * - tracker per utente quando la richiesta è autenticata (il guard JWT globale
 *   viene eseguito prima dei guard di rotta), altrimenti per IP. Così più
 *   operatori dietro la stessa rete aziendale non si bloccano a vicenda.
 * - header standard `Retry-After` (secondi) anche per i throttler con nome,
 *   che altrimenti invierebbero solo `Retry-After-<nome>`.
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as { id?: string } | undefined;
    return user?.id ? `user:${user.id}` : `ip:${await super.getTracker(req)}`;
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const res = context.switchToHttp().getResponse<Response>();
    res.setHeader('Retry-After', String(Math.max(1, detail.timeToBlockExpire)));
    throw new ThrottlerException();
  }
}

export type RateLimitedRequest = Request & { user?: { id: string } };
