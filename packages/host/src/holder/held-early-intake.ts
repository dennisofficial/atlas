import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { SessionRuntime } from './ports'

export type DrainInput = () => Promise<unknown>

export const drainInputBeforeWake = async (args: {
  sessionId: string
  runtime: SessionRuntime | undefined
  drain: DrainInput | undefined
  turnStarted: Promise<void>
  log?: LogPort | undefined
}): Promise<void> => {
  const { runtime, drain } = args
  if (drain === undefined || runtime?.sandboxWake === undefined) return
  if (runtime.workspaceGate === undefined || runtime.workspaceGate.settled === 'prepared') return
  await args.turnStarted
  try {
    await drain()
  } catch (error) {
    args.log?.warn({
      source: 'holder.turn',
      message: `recording the waiting input of ${args.sessionId} before the sandbox wake failed`,
      ...logFieldsOf({ error }),
    })
  }
}
