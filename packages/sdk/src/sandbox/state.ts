import type { RunId, ThreadId } from '@dltech/atlas-core'
import { z } from 'zod'

import { defineSdkPlugin } from '../define-plugin'
import type { SdkRecord } from '../store-record'
import type { SandboxStateRecord, SandboxStateStore } from './types'

export const sandboxStateBody = z.object({
  type: z.literal('sandbox-state'),
  provider: z.string(),
  protocol: z.number(),
  artifact: z.unknown(),
  state: z.unknown(),
})

/** Declares the durable event that stores a sandbox provider's state in the thread log. */
export const sandboxStatePlugin = () =>
  defineSdkPlugin({ name: 'sandbox-state', events: [sandboxStateBody] })

const latestOf = (rows: readonly unknown[]): SandboxStateRecord | undefined => {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const parsed = sandboxStateBody.safeParse(rows[index])
    if (!parsed.success) continue
    return {
      provider: parsed.data.provider,
      protocol: parsed.data.protocol,
      artifact: parsed.data.artifact as SandboxStateRecord['artifact'],
      state: parsed.data.state as SandboxStateRecord['state'],
    }
  }
  return undefined
}

/** A `SandboxStateStore` backed by the thread log, so a new process resumes the same sandbox. */
export const recordSandboxStateStore = (args: {
  readonly record: SdkRecord
  readonly threadId: ThreadId
  readonly newRunId: () => RunId
}): SandboxStateStore => ({
  load: async () => latestOf(await args.record.rows(args.threadId)),
  save: async (record) =>
    args.record.appendBodies({
      threadId: args.threadId,
      runId: args.newRunId(),
      drafts: [{ type: 'sandbox-state', ...record }],
    }),
})
