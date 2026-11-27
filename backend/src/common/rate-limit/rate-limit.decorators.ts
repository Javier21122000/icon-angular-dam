import { applyDecorators, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { RateLimitGuard } from './rate-limit.guard.js';

/**
 * Ogni rotta limitata applica solo il proprio throttler: senza SkipThrottle
 * il guard applicherebbe tutti quelli registrati.
 */
export const LoginRateLimit = () =>
  applyDecorators(UseGuards(RateLimitGuard), SkipThrottle({ upload: true }));

export const UploadRateLimit = () =>
  applyDecorators(UseGuards(RateLimitGuard), SkipThrottle({ login: true }));
