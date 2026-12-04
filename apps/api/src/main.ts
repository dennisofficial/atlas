import { configureSharedPool, DEFAULT_TRANSACTION_TIMEOUT_MS } from '@dltech/atlas-db'
import { serverAnalytics } from './agent'
import { JsonLog } from './agent/host/json-log'
import { loopWatchdogEnvOf, startLoopWatchdogFromEnv } from './agent/host/loop-watchdog'
import { reportProcessCrashes } from './agent/host/process-crash'
import { handleTransactionTimeout } from './agent/host/transaction-timeout'
import { hydrateEnvFromTierFile } from './api/hydrate-env'
import { bootableHostEnv } from './api/host-boot'
import { validatedEnvService } from './_core/config/env/validated-env'
import { deployEnvOf } from './_lib/version/api-version'
import { mountMacLink } from './agent/mac-link/mount'
import { createApp } from './create-app'

const source = hydrateEnvFromTierFile()
const env = validatedEnvService(source)

const SHARED_POOL_QUERY_TIMEOUT_MS = DEFAULT_TRANSACTION_TIMEOUT_MS

const log = new JsonLog()
const observability = serverAnalytics(deployEnvOf(env))
reportProcessCrashes({
  process,
  errors: observability.errors,
  log,
  flush: () => observability.analytics.flush(),
  exit: (code) => process.exit(code),
})
configureSharedPool({
  queryTimeoutMs: SHARED_POOL_QUERY_TIMEOUT_MS,
  onTransactionTimeout: (report) =>
    handleTransactionTimeout({ report, log, errors: observability.errors }),
})

const agentEnv = await bootableHostEnv(source)
startLoopWatchdogFromEnv(loopWatchdogEnvOf(env))

const app = await createApp({ agentEnv, env })
mountMacLink(app)

await app.listen(env.get('PORT'))
