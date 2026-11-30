import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  foldHostState,
  initialHostState,
  toRunId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { AppendBody } from '../record/append-drafts'
import type { SessionRecord } from '../record/record-adapter'
import { recordPrepare } from '../prepare-record'

const threadId = toThreadId('thread-1')
const runId = toRunId('run-1')

const logOf = (bodies: RecordEventBody[]): RecordEvent[] =>
  chainEvents({ threadId, runId, epoch: 1, at: new Date(0).toISOString(), bodies })

const recordOf = (args: { events: RecordEvent[]; appended: AppendBody[] }): SessionRecord =>
  ({
    composedEvents: async () => args.events,
    eventCache: () => ({
      hostState: () => foldHostState({ state: initialHostState, events: args.events }),
    }),
    append: async (append: { drafts: readonly AppendBody[] }) => {
      args.appended.push(...append.drafts)
    },
  }) as unknown as SessionRecord

const prepared = async (args: {
  events: RecordEvent[]
  instanceId: string | undefined
}): Promise<string[]> => {
  const appended: AppendBody[] = []
  await recordPrepare({
    record: recordOf({ events: args.events, appended }),
    threadId,
    runId,
    inboxHead: 0,
    result: { ok: true, ...(args.instanceId === undefined ? {} : { instanceId: args.instanceId }) },
    attempt: undefined,
    resuming: false,
    started: [],
    lostSetup: [],
  })
  return appended.flatMap((draft) =>
    draft.type === 'workspace-prepared' ? [draft.instanceId ?? 'none'] : [],
  )
}

describe('recording a full prepare', () => {
  it('records the instance it ran on', async () => {
    expect(await prepared({ events: logOf([]), instanceId: 'inst-2' })).toEqual(['inst-2'])
  })

  it('skips an id-less workspace-prepared when an earlier one holds an instance', async () => {
    const events = logOf([{ type: 'workspace-prepared', instanceId: 'inst-1' }])
    expect(await prepared({ events, instanceId: undefined })).toEqual([])
  })

  it('records an id-less workspace-prepared when no earlier one holds an instance', async () => {
    const events = logOf([{ type: 'workspace-prepared' }])
    expect(await prepared({ events, instanceId: undefined })).toEqual(['none'])
  })
})
