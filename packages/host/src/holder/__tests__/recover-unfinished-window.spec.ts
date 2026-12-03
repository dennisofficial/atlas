import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'
import {
  EInputConsumed,
  toRunId,
  type InboxEntry,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { CommandIntake } from '../command-intake'
import { WindowNotLoadedError } from '../record/record-window'
import type { SessionRecord } from '../record/record-adapter'
import { recoverUnfinishedCommands } from '../recover-unfinished-commands'
import { fakeEventCache } from './fake-event-cache'
import { THREAD_ID } from './rotation-rig'

const SUMMARISE_KIND = 'command:summarise'

const stamped = (draft: RecordEventBody, seq: number): RecordEvent =>
  ({
    ...draft,
    seq,
    id: `event-${seq}`,
    threadId: THREAD_ID,
    runId: toRunId('run-1'),
    epoch: 1,
    at: '2026-12-03T21:26:50.000Z',
  }) as unknown as RecordEvent

const unfinishedSummarise = (inboxId: number): RecordEvent[] => [
  stamped(
    { type: 'input-posted', inboxId, kind: SUMMARISE_KIND, postedAt: '2026-12-03T21:26:48.000Z' },
    1,
  ),
  stamped({ type: 'input-consumed', inboxId, consumed: EInputConsumed.Command }, 2),
]

const recoveryOver = (events: readonly RecordEvent[]) => {
  let loaded = false
  const replayed: number[] = []
  const record = {
    eventCache: () => ({
      ...fakeEventCache({ events: () => events }),
      ready: async () => {
        loaded = true
      },
    }),
  } as unknown as SessionRecord
  const intake = {
    skillsForPass: () => [],
    replay: async ({ entry }: { entry: InboxEntry }) => {
      if (!loaded) throw new WindowNotLoadedError()
      replayed.push(entry.inboxId)
    },
  } as unknown as CommandIntake
  const plane = {
    readInboxEntry: async ({ inboxId }: { inboxId: number }) => ({
      inboxId,
      kind: SUMMARISE_KIND,
      payload: '{"throughSeq":1}',
    }),
  } as unknown as ControlPlane
  const run = () => recoverUnfinishedCommands({ intake, plane, sessionId: 'session-1', record })
  return { run, replayed: () => replayed, loaded: () => loaded }
}

describe('recovering an unfinished command after a takeover', () => {
  it('loads the record window before it replays the command', async () => {
    const recovery = recoveryOver(unfinishedSummarise(166))

    await recovery.run()

    expect(recovery.replayed()).toEqual([166])
  })

  it('leaves the window unloaded when no command is unfinished', async () => {
    const recovery = recoveryOver([])

    await recovery.run()

    expect(recovery.loaded()).toBe(false)
  })
})
