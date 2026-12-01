import { configureSharedPool, DEFAULT_TRANSACTION_TIMEOUT_MS } from '@dltech/atlas-db'
import { serverAnalytics } from './agent'
import { JsonLog } from './agent/host/json-log'
import { loopWatchdogEnvOf, startLoopWatchdogFromEnv } from './agent/host/loop-watchdog'
import { handleTransactionTimeout } from './agent/host/transaction-timeout'
import { hydrateEnvFromTierFile } from './api/hydrate-env'
import { assertHostBoot } from './api/host-boot'
import { validatedEnvService } from './_core/config/env/validated-env'
import { mountMacLink } from './agent/mac-link/mount'
import { createApp } from './create-app'

hydrateEnvFromTierFile()
const env = validatedEnvService()

const SHARED_POOL_QUERY_TIMEOUT_MS = DEFAULT_TRANSACTION_TIMEOUT_MS

const log = new JsonLog()
configureSharedPool({
  queryTimeoutMs: SHARED_POOL_QUERY_TIMEOUT_MS,
  onTransactionTimeout: (report) =>
    handleTransactionTimeout({ report, log, errors: serverAnalytics().errors }),
})

await assertHostBoot()
startLoopWatchdogFromEnv(loopWatchdogEnvOf(env))

const app = await createApp()
mountMacLink(app)

await app.listen(env.get('PORT'))
