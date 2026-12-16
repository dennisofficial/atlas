import { ValidationPipe, VersioningType } from '@nestjs/common'
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface'
import { HttpAdapterHost, NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { ProductAnalytics } from '@dltech/atlas-observability'
import helmet from 'helmet'
import type { AgentHostEnv } from './agent'
import { PRODUCT_ANALYTICS } from './agent'
import { ApiLatencyInterceptor } from './api/api-latency.interceptor'
import { GlobalExceptionFilter } from './api/global-exception.filter'
import { trustedOriginsOf } from './api/platform/desktop-auth/trusted-origins'
import { REQUEST_ID_HEADER, requestIdMiddleware } from './api/request-id.middleware'
import type { EnvService } from './_core/config/env/env.service'
import { decodeAtlasB64Body } from './_lib/atlas-b64-body'
import { JSON_BODY_LIMIT } from './_lib/body-limits'
import { sseCompression } from './_lib/http/sse-compression'
import {
  AGENT37_WEBHOOK_BODY_LIMIT,
  GITHUB_WEBHOOK_BODY_LIMIT,
  webhookJsonParser,
} from './_lib/webhook-body-limit'

const VALIDATION_PIPE_OPTIONS = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
}

export const originAllowed = (args: {
  origin: string | undefined
  trustedOrigins: ReadonlySet<string>
  agentOrigins: readonly string[]
}): boolean =>
  args.origin === undefined ||
  args.trustedOrigins.has(args.origin) ||
  args.agentOrigins.includes(args.origin)

export const corsOptionsFor = (args: {
  trustedOrigins: ReadonlySet<string>
  agentOrigins: readonly string[]
}): CorsOptions => ({
  origin: (origin, allow) =>
    allow(
      null,
      originAllowed({
        origin,
        trustedOrigins: args.trustedOrigins,
        agentOrigins: args.agentOrigins,
      }),
    ),
  credentials: true,
  allowedHeaders: [
    'authorization',
    'content-type',
    'atlas-client-version',
    'trpc-accept',
    REQUEST_ID_HEADER,
    'cache-control',
    'last-event-id',
  ],
  exposedHeaders: ['set-auth-token', REQUEST_ID_HEADER],
})

export async function createApp(args: {
  agentEnv: AgentHostEnv
  env: EnvService
}): Promise<NestExpressApplication> {
  const { agentEnv, env } = args
  const { AppModule } = await import('./app.module.js')
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot({ agentEnv, env }),
    {
      rawBody: true,
    },
  )

  app.use(requestIdMiddleware())
  app.use(helmet())
  app.use(sseCompression())
  const trustedOrigins = trustedOriginsOf(env)
  // The web app calls api.byatlas.io cross-origin with the session cookie, so credentialed CORS
  // needs a specific echoed origin: TRUSTED_ORIGINS ∪ WEB_ORIGIN, plus the agent's own list.
  app.enableCors(corsOptionsFor({ trustedOrigins, agentOrigins: agentEnv.trustedOrigins }))
  // Unauthenticated webhook routes get tight body caps well under the global limit: the HMAC is
  // verified only after buffering, so anything bigger must be refused before it is read.
  app.use('/v1/github/hooks', webhookJsonParser({ limit: GITHUB_WEBHOOK_BODY_LIMIT }))
  app.use('/v1/webhooks/agent37', webhookJsonParser({ limit: AGENT37_WEBHOOK_BODY_LIMIT }))
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT })
  app.use('/v1/trpc', decodeAtlasB64Body)
  app.set('trust proxy', 1)
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })
  app.useGlobalPipes(new ValidationPipe(VALIDATION_PIPE_OPTIONS))
  app.useGlobalFilters(new GlobalExceptionFilter(app.get(HttpAdapterHost).httpAdapter))
  app.useGlobalInterceptors(
    new ApiLatencyInterceptor({ analytics: app.get<ProductAnalytics>(PRODUCT_ANALYTICS) }),
  )

  app.enableShutdownHooks([], { useProcessExit: true })

  await app.init()
  return app
}
