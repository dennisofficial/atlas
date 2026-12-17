import type { Command } from '@dltech/atlas-commands'
import { messageOf } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { LeaseLostError } from './record/lease-lost-error'

const LOST_SESSION_ERROR_NAMES: ReadonlySet<string> = new Set(['AbortError', 'TurnAbortedError'])

export const sessionLostOf = (error: unknown): boolean =>
  error instanceof LeaseLostError ||
  (error instanceof Error && LOST_SESSION_ERROR_NAMES.has(error.name))

export const refuseFailedCommand = async (params: {
  error: unknown
  command: Command
  refuse: (reason: string) => Promise<void>
  log?: LogPort | undefined
}): Promise<void> => {
  const { error, command, log } = params
  if (sessionLostOf(error)) throw error
  const reason = messageOf(error)
  log?.error({
    source: 'holder.command',
    message: `${command.spec.name} failed: ${reason}`,
    ...logFieldsOf({ error }),
  })
  try {
    await params.refuse(reason)
  } catch (refusalError) {
    log?.error({
      source: 'holder.command',
      message: `${command.spec.name} could not record its refusal`,
      ...logFieldsOf({ error: refusalError }),
    })
    throw refusalError
  }
}
