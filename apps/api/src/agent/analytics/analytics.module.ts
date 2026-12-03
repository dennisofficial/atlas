import { Global, Module, type OnApplicationShutdown, type Provider } from '@nestjs/common'
import type { ErrorReporter, ProductAnalytics, TracePort } from '@dltech/atlas-observability'

import { EnvService } from '../../_core/config/env/env.service'
import { deployEnvOf } from '../../_lib/version/api-version'
import { serverAnalytics } from './singleton'
import { ERROR_REPORTER, PRODUCT_ANALYTICS, TRACE_FOR } from './tokens'

const analyticsProvider: Provider = {
  provide: PRODUCT_ANALYTICS,
  useFactory: (env: EnvService): ProductAnalytics => serverAnalytics(deployEnvOf(env)).analytics,
  inject: [EnvService],
}

const traceForProvider: Provider = {
  provide: TRACE_FOR,
  useFactory: (env: EnvService): ((distinctId: string) => TracePort) =>
    serverAnalytics(deployEnvOf(env)).traceFor,
  inject: [EnvService],
}

const errorReporterProvider: Provider = {
  provide: ERROR_REPORTER,
  useFactory: (env: EnvService): ErrorReporter => serverAnalytics(deployEnvOf(env)).errors,
  inject: [EnvService],
}

class AnalyticsShutdown implements OnApplicationShutdown {
  constructor(private readonly analytics: ProductAnalytics) {}

  async onApplicationShutdown(): Promise<void> {
    await this.analytics.flush()
  }
}

const analyticsShutdownProvider: Provider = {
  provide: AnalyticsShutdown,
  useFactory: (analytics: ProductAnalytics) => new AnalyticsShutdown(analytics),
  inject: [PRODUCT_ANALYTICS],
}

@Global()
@Module({
  providers: [
    analyticsProvider,
    traceForProvider,
    errorReporterProvider,
    analyticsShutdownProvider,
  ],
  exports: [PRODUCT_ANALYTICS, TRACE_FOR, ERROR_REPORTER],
})
export class AnalyticsModule {}
