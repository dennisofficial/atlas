import { Module } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import type { TracePort } from '@dltech/atlas-observability'
import {
  AnalyticsModule,
  SecretCipher,
  TRACE_FOR,
  sessionNamerOf,
  type SessionNamer,
} from '../../../agent'
import { EnvService } from '../../../_core/config/env/env.service'
import { SESSION_NAMER, ThreadTitlingService } from './thread-titling.service'

@Module({
  imports: [AnalyticsModule],
  providers: [
    ThreadTitlingService,
    {
      provide: SESSION_NAMER,
      useFactory: (env: EnvService, traceFor: (distinctId: string) => TracePort): SessionNamer =>
        sessionNamerOf({
          db,
          cipher: new SecretCipher(env.get('SECRETS_ENCRYPTION_KEY')),
          traceFor,
        }),
      inject: [EnvService, TRACE_FOR],
    },
  ],
  exports: [ThreadTitlingService],
})
export class ThreadTitlingModule {}
