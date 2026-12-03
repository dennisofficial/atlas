import { describe, expect, it } from 'bun:test'

import {
  EHeldAction,
  EInputConsumed,
  ESetupPhase,
  EShellStatus,
  type InboxEntry,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { eventsOf, posted, snapshotOf } from './held-snapshot-fixture'
import type { SessionRuntime } from '../ports'

const runtimeOf = (shells: { asked: number }): SessionRuntime =>
  ({
    runningShells: async () => {
      shells.asked += 1
      return 0
    },
  }) as unknown as SessionRuntime

const actionOf = async (args: {
  events: readonly RecordEvent[]
  resumeAfterSeq?: number
}): Promise<EHeldAction> => (await snapshotOf(args)).action

describe('readHeldAction over the pending log', () => {
  it('starts a turn for a message posted in the log with no staging row', async () => {
    expect(await actionOf({ events: eventsOf([posted()]) })).toBe(EHeldAction.StartTurn)
  })

  it('starts the answering turn once the log has said the message it posted', async () => {
    expect(
      await actionOf({
        events: eventsOf([posted(), { type: 'user-said', text: 'm4', inboxId: 4 }]),
      }),
    ).toBe(EHeldAction.StartTurn)
  })

  it('waits when nothing is pending in the inbox or the log', async () => {
    expect(await actionOf({ events: [] })).toBe(EHeldAction.Wait)
  })
})

describe('readHeldAction after a consumed stop', () => {
  const stopped = (): RecordEventBody => ({
    type: 'input-consumed',
    inboxId: 9,
    consumed: EInputConsumed.Stop,
  })

  it('does not start a turn for a stop left between the prompt and its first reply', async () => {
    expect(await actionOf({ events: eventsOf([said('go'), stopped()]) })).toBe(EHeldAction.Wait)
  })

  it('does not resume the stopped turn on a take-over that folds the whole log', async () => {
    const interrupted: RecordEventBody = {
      type: 'assistant-said',
      parts: [{ type: 'text', text: 'working' }],
      interrupted: true,
      stopped: true,
    }
    expect(
      await actionOf({ events: eventsOf([said('go'), interrupted, stopped()]), resumeAfterSeq: 0 }),
    ).toBe(EHeldAction.Wait)
  })

  it('starts a turn again once the operator prompts after the stop', async () => {
    expect(await actionOf({ events: eventsOf([said('go'), stopped(), said('try again')]) })).toBe(
      EHeldAction.StartTurn,
    )
  })
})

const noticePosted = (): RecordEventBody => ({
  type: 'input-posted',
  inboxId: 7,
  kind: 'event',
  postedAt: '2026-11-12T03:00:00.000Z',
  event: {
    type: 'sandbox-setup-reported',
    text: 'setup finished after 1.2s',
    failed: false,
    phase: ESetupPhase.Finished,
  },
})

describe('readHeldAction over a notice the drain has not reached', () => {
  it('starts a turn for a staged notice with no operator message', async () => {
    expect(await actionOf({ events: eventsOf([noticePosted()]) })).toBe(EHeldAction.StartTurn)
  })

  it('does not start another turn for a notice the drain already consumed', async () => {
    const events = eventsOf([
      noticePosted(),
      { type: 'input-consumed', inboxId: 7, consumed: EInputConsumed.Message },
    ])
    expect(await actionOf({ events })).toBe(EHeldAction.Wait)
  })
})

const inboxMessageOf = (args: { inboxId: number; text: string }): InboxEntry => ({
  sessionId: 'session-1',
  inboxId: args.inboxId,
  kind: 'message',
  payload: JSON.stringify({ text: args.text }),
  postedAt: '2026-11-12T03:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const inboxNoticeOf = (inboxId: number): InboxEntry => ({
  sessionId: 'session-1',
  inboxId,
  kind: 'event',
  payload: JSON.stringify({
    event: {
      type: 'sandbox-setup-reported',
      text: 'setup finished after 1.2s',
      failed: false,
      phase: ESetupPhase.Finished,
    },
    clientId: 'sandbox-setup-finished:session-1',
  }),
  postedAt: '2026-11-12T03:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const COMMAND_KIND = 'command:service'

const inboxCommandOf = (inboxId: number): InboxEntry => ({
  sessionId: 'session-1',
  inboxId,
  kind: COMMAND_KIND,
  payload: JSON.stringify({ action: 'restart', serviceId: 'svc-1' }),
  postedAt: '2026-11-12T03:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

describe('readHeldAction over a command the holder has not run yet', () => {
  it('waits for a pending command instead of starting a turn', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([]),
      inbox: [inboxCommandOf(5)],
      commandKind: COMMAND_KIND,
    })
    expect(snapshot.action).toBe(EHeldAction.Wait)
  })

  it('holds the pod past the idle deadline for a pending command', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([]),
      inbox: [inboxCommandOf(5)],
      commandKind: COMMAND_KIND,
    })
    expect(snapshot.action).not.toBe(EHeldAction.Release)
  })

  it('starts a turn once a message joins the pending command', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([]),
      inbox: [inboxCommandOf(5), inboxMessageOf({ inboxId: 6, text: 'go' })],
      commandKind: COMMAND_KIND,
    })
    expect(snapshot.action).toBe(EHeldAction.StartTurn)
  })
})

describe('the prompt a take-over says was waiting', () => {
  it('counts no prompt for a notice the inbox still holds', async () => {
    const snapshot = await snapshotOf({ events: eventsOf([]), inbox: [inboxNoticeOf(7)] })
    expect(snapshot.promptWaiting).toBe(false)
  })

  it('counts no prompt for a notice the log still holds', async () => {
    const snapshot = await snapshotOf({ events: eventsOf([noticePosted()]) })
    expect(snapshot.promptWaiting).toBe(false)
  })

  it('counts no prompt for a shell ending the reply never saw', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([said('watch it'), replied(), shellEnded()]),
    })
    expect(snapshot.promptWaiting).toBe(false)
  })

  it('counts the operator prompt the inbox still holds', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([]),
      inbox: [inboxMessageOf({ inboxId: 4, text: 'go' })],
    })
    expect(snapshot.promptWaiting).toBe(true)
  })

  it('counts the operator prompt the log has posted and not drained', async () => {
    const snapshot = await snapshotOf({ events: eventsOf([posted()]) })
    expect(snapshot.promptWaiting).toBe(true)
  })

  it('counts no prompt once the log has drained the prompt it posted', async () => {
    const snapshot = await snapshotOf({
      events: eventsOf([
        posted(),
        { type: 'input-consumed', inboxId: 4, consumed: EInputConsumed.Message },
      ]),
    })
    expect(snapshot.promptWaiting).toBe(false)
  })
})

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

const replied = (): RecordEventBody => ({ type: 'assistant-said', parts: [] })

const shellEnded = (): RecordEventBody => ({
  type: 'background-shell-ended',
  shellId: 'shell-1',
  command: 'bun run build',
  status: EShellStatus.Exited,
  exitCode: 0,
  output: '',
  droppedCharacters: 0,
  remainingCharacters: 0,
})

describe('readHeldAction over a shell ending that lands after the turn', () => {
  it('starts a turn for an ending the reply never saw', async () => {
    expect(await actionOf({ events: eventsOf([said('watch it'), replied(), shellEnded()]) })).toBe(
      EHeldAction.StartTurn,
    )
  })

  it('waits once the reply follows the ending', async () => {
    expect(
      await actionOf({
        events: eventsOf([said('watch it'), shellEnded(), replied()]),
      }),
    ).toBe(EHeldAction.Wait)
  })

  it('does not start another turn for an ending a turn already covered', async () => {
    const events = eventsOf([said('watch it'), replied(), shellEnded()])
    expect(await actionOf({ events, resumeAfterSeq: events.length })).toBe(EHeldAction.Wait)
  })
})

describe('the idle shell count', () => {
  it('probes a prepared, idle workspace', async () => {
    const shells = { asked: 0 }
    const snapshot = await snapshotOf({ events: [], runtime: runtimeOf(shells) })

    expect(snapshot.action).toBe(EHeldAction.Release)
    expect(shells.asked).toBe(1)
  })

  it('does not probe a workspace that has not prepared yet', async () => {
    const shells = { asked: 0 }
    const snapshot = await snapshotOf({
      events: [],
      prepared: false,
      runtime: runtimeOf(shells),
    })

    expect(snapshot.action).toBe(EHeldAction.Prepare)
    expect(shells.asked).toBe(0)
  })
})

describe('a start hold on the lease', () => {
  it('waits instead of releasing while the hold runs', async () => {
    const snapshot = await snapshotOf({
      events: [],
      runtime: runtimeOf({ asked: 0 }),
      holdUntil: '2026-11-12T03:05:00.000Z',
    })

    expect(snapshot.action).toBe(EHeldAction.Wait)
  })

  it('releases once the hold has passed', async () => {
    const snapshot = await snapshotOf({
      events: [],
      runtime: runtimeOf({ asked: 0 }),
      holdUntil: '1969-12-31T23:59:59.000Z',
    })

    expect(snapshot.action).toBe(EHeldAction.Release)
  })

  it('decides on the time the slow shell count ends, not on the time it began', async () => {
    const clock = { now: 0 }
    const runtime = {
      runningShells: async () => {
        clock.now = 10_000
        return 0
      },
    } as unknown as SessionRuntime

    const snapshot = await snapshotOf({
      events: [],
      now: () => clock.now,
      holdUntil: new Date(5_000).toISOString(),
      runtime,
    })

    expect(snapshot.action).toBe(EHeldAction.Release)
  })

  it('does not ask the workspace for a shell count once the hold has ended', async () => {
    const shells = { asked: 0 }
    const snapshot = await snapshotOf({
      events: [],
      runtime: runtimeOf(shells),
      holdUntil: '1969-12-31T23:59:59.000Z',
    })

    expect(snapshot.action).toBe(EHeldAction.Release)
    expect(shells.asked).toBe(0)
  })
})
