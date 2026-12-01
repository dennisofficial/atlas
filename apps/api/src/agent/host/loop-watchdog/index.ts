import { resolveLoopPolicy } from './loop-watchdog-config'
import { startLoopWatchdog } from './start-loop-watchdog'

export { loopWatchdogEnvOf } from './loop-watchdog-config'

export function startLoopWatchdogFromEnv(env: Record<string, string | undefined>): void {
  const policy = resolveLoopPolicy(env)
  if (!policy) return
  startLoopWatchdog({ policy })
}
