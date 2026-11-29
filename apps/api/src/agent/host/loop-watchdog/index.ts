import { resolveLoopPolicy } from './loop-watchdog-config'
import { startLoopWatchdog } from './start-loop-watchdog'

export function startLoopWatchdogFromEnv(env: Record<string, string | undefined>): void {
  const policy = resolveLoopPolicy(env)
  if (!policy) return
  startLoopWatchdog({ policy })
}
