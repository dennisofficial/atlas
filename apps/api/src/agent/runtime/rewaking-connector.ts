import { SandboxUnavailableError } from '@dltech/atlas-core'
import { webSocketConnector, type DaemonConnector } from '@dltech/atlas-host'

import type { DaemonEndpoint } from '@dltech/atlas-pods/sandbox/sandbox-provider'

const FAILED_CONNECTS_BEFORE_REWAKE = 2
export const REWAKES_BEFORE_GIVING_UP = 3

export const rewakingConnector = (args: {
  sessionId: string
  first: Promise<DaemonEndpoint>
  wake(): Promise<DaemonEndpoint>
  signal: AbortSignal
  daemonSettled?: (() => Promise<void>) | undefined
  recoverConnect?: (() => Promise<boolean>) | undefined
}): (() => Promise<DaemonConnector>) => {
  let endpoint: Promise<DaemonEndpoint> = args.first
  let failedConnects = 0
  let rewakesWithoutConnect = 0
  let endpointRejected = false

  const unavailable = (reason: string): SandboxUnavailableError =>
    new SandboxUnavailableError(`sandbox for ${args.sessionId} is unavailable: ${reason}`)

  const nextEndpoint = (): Promise<DaemonEndpoint> => {
    if (endpointRejected) {
      if (args.signal.aborted) throw unavailable('the session lifetime ended')
      endpointRejected = false
      failedConnects = 0
      endpoint = args.wake()
      return endpoint
    }
    if (failedConnects < FAILED_CONNECTS_BEFORE_REWAKE) return endpoint
    if (args.signal.aborted) throw unavailable('the session lifetime ended')
    if (rewakesWithoutConnect >= REWAKES_BEFORE_GIVING_UP) {
      rewakesWithoutConnect = 0
      throw unavailable(`its daemon did not answer after ${REWAKES_BEFORE_GIVING_UP} wakes`)
    }
    failedConnects = 0
    rewakesWithoutConnect += 1
    endpoint = args.wake()
    return endpoint
  }

  const urlOfNextEndpoint = async (): Promise<string> => {
    const pending = nextEndpoint()
    try {
      return (await pending).url
    } catch (error) {
      endpointRejected = true
      throw error
    }
  }

  const recovered = async (): Promise<boolean> => {
    try {
      return (await args.recoverConnect?.()) === true
    } catch {
      return false
    }
  }

  return async () => {
    let url: string
    try {
      url = await urlOfNextEndpoint()
    } catch (error) {
      if (error instanceof SandboxUnavailableError) throw error
      failedConnects = FAILED_CONNECTS_BEFORE_REWAKE
      const reason = error instanceof Error ? error.message : String(error)
      throw unavailable(`wake failed: ${reason}`)
    }
    await args.daemonSettled?.()
    const connect = webSocketConnector({ url })
    const attempt: DaemonConnector = async (handlers) => {
      try {
        const socket = await connect(handlers)
        failedConnects = 0
        rewakesWithoutConnect = 0
        return socket
      } catch (error) {
        failedConnects += 1
        throw error
      }
    }
    return async (handlers) => {
      try {
        return await attempt(handlers)
      } catch (error) {
        if (!(await recovered())) throw error
        return await attempt(handlers)
      }
    }
  }
}
