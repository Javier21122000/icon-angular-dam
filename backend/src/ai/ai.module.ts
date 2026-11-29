import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { AiCompatibilityService } from './ai-compatibility.service.js';
import { AI_PROVIDERS, AiService } from './ai.service.js';
import { buildAiProviders } from './providers/ai-provider.registry.js';

@Module({
  providers: [
    {
      provide: AI_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) =>
        buildAiProviders(config),
    },
    AiService,
    AiCompatibilityService,
  ],
  exports: [AiService, AiCompatibilityService],
})
export class AiModule {}
