import { ESandboxWakeFailure } from '@dltech/atlas-core'
import { SandboxUnavailableError } from '@dltech/atlas-host'

import { WakeFailedError, type WakeFailureReport } from './wake-failure'

export const WAKE_DEADLINE_MS = 5 * 60_000

export const abortedWake = (args: {
  signal: AbortSignal
  caller: AbortSignal
  detail?: (() => string) | undefined
  report?: ((message: string) => WakeFailureReport) | undefined
}): Promise<never> =>
  new Promise((_, reject) => {
    const fail = (): void => {
      if (args.caller.aborted)
        return reject(new SandboxUnavailableError('waking the sandbox was cancelled'))
      const message = `the sandbox did not finish waking within 5 minutes${
        args.detail === undefined ? '' : ` (${args.detail()})`
      }`
      if (args.report !== undefined)
        return reject(new WakeFailedError({ message, report: args.report(message) }))
      const expired = new SandboxUnavailableError(message)
      expired.wakeFailure = { failure: ESandboxWakeFailure.Deadline }
      reject(expired)
    }
    if (args.signal.aborted) fail()
    else args.signal.addEventListener('abort', fail, { once: true })
  })
