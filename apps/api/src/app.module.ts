import type { DynamicModule } from '@nestjs/common'
import type { EnvService } from './_core/config/env/env.service'
import { AgentModule } from './agent'
import type { AgentHostEnv } from './agent'
import { AnalyticsModule } from './agent'
import { ApiModule } from './api/api.module'
import { HostDrainHook } from './api/host-drain-hook'
import { DrainStateService } from './api/platform/health/drain-state.service'
import { HealthModule } from './api/platform/health/health.module'

export class AppModule {
  static forRoot({ agentEnv, env }: { agentEnv: AgentHostEnv; env: EnvService }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AnalyticsModule,
        ApiModule.forRoot(env),
        HealthModule,
        AgentModule.forRoot(agentEnv),
      ],
      providers: [
        {
          provide: HostDrainHook,
          useFactory: (drain: DrainStateService) => new HostDrainHook(drain),
          inject: [DrainStateService],
        },
      ],
    }
  }
}
