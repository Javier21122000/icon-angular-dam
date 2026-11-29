import { applyDecorators, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { RateLimitGuard } from './rate-limit.guard.js';

export const THROTTLER_NAMES = ['login', 'upload', 'analyze'] as const;
type ThrottlerName = (typeof THROTTLER_NAMES)[number];

/**
 * Applica solo il throttler indicato: senza SkipThrottle il guard
 * applicherebbe tutti quelli registrati in RateLimitModule.
 */
const only = (name: ThrottlerName) =>
  applyDecorators(
    UseGuards(RateLimitGuard),
    SkipThrottle(
      Object.fromEntries(
        THROTTLER_NAMES.filter((n) => n !== name).map((n) => [n, true]),
      ),
    ),
  );

export const LoginRateLimit = () => only('login');
export const UploadRateLimit = () => only('upload');
export const AnalyzeRateLimit = () => only('analyze');
