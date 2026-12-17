import { describe, expect, it } from 'bun:test'
import { ETurnEndedBy, ETurnOutcome, toCallId, type RecordEventBody } from '@dltech/atlas-core'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

import {
  assembleTranscript,
  browserGroupsOf,
  durableEntries,
  EEntryKind,
  type ToolCall,
} from '../../transcript'
import { EStreamConnectionState } from '../connection-machine'
import { memorySessionLog } from '../session-log'
import { createSessionFollower, type SessionFollower } from '../session-follower'
import { transcriptEventsOf } from '../transcript-events'
import { createFakeScheduler, eventsMessage, headOf, mintEvents, userSaid } from './support'

const CALL = toCallId('call-1')

const ACTIVITY = JSON.stringify({ tabId: 'tab-1', host: 'dashboard.stripe.com' })

const outputFrame = (text: string, callId = 'call-1'): StreamServerMessage => ({
  type: 'frame',
  id: 's1',
  frame: { type: 'tool-output', callId, text },
})

const clicked: RecordEventBody = {
  type: 'tool-called',
  callId: CALL,
  name: 'browser',
  input: { action: 'click', tabId: 'tab-1', x: 4, y: 8 },
  ordinal: 0,
}

const settled: RecordEventBody = {
  type: 'tool-result',
  callId: CALL,
  name: 'browser',
  output: { ok: true, tabId: 'tab-1', host: 'dashboard.stripe.com', message: 'clicked' },
}

const setup = () => {
  const follower = createSessionFollower({
    sessionId: 'session-1',
    log: memorySessionLog(),
    scheduler: createFakeScheduler().scheduler,
    onResnap: () => undefined,
  })
  const before = mintEvents({ bodies: [userSaid('go')] })
  follower.handleMessage(eventsMessage({ id: 's1', events: before, live: true }))
  return { follower, head: { current: headOf(before) } }
}

const send = (args: {
  follower: SessionFollower
  head: { current: ReturnType<typeof headOf> }
  bodies: readonly RecordEventBody[]
}): void => {
  const events = mintEvents({ bodies: args.bodies, from: args.head.current })
  args.head.current = headOf(events)
  args.follower.handleMessage(eventsMessage({ id: 's1', events, live: true }))
}

const callsOf = (follower: SessionFollower): readonly ToolCall[] => {
  const snapshot = follower.getSnapshot()
  const model = assembleTranscript({
    durable: durableEntries({ events: transcriptEventsOf(snapshot.events) }),
    live: [],
    outputs: snapshot.toolOutputs,
  })
  return model.entries.flatMap((entry) =>
    entry.kind === EEntryKind.ToolsRan ? [...entry.run.calls] : [],
  )
}

describe('the session follower tool output', () => {
  it('carries browser.started stdout from the stream into the call and its browser group', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame(ACTIVITY))

    const calls = callsOf(follower)
    expect(calls.map((call) => call.liveOutput)).toEqual([ACTIVITY])

    const [group] = browserGroupsOf(calls)
    expect(group).toMatchObject({
      title: 'dashboard.stripe.com',
      running: true,
      actions: [{ label: 'Clicking', running: true }],
    })
  })

  it('accumulates frames for one call and keeps a bounded tail', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame('x'.repeat(70_000)))
    follower.handleMessage(outputFrame('end'))
    const text = follower.getSnapshot().toolOutputs.get(CALL) ?? ''
    expect(text.length).toBe(60_000)
    expect(text.endsWith('end')).toBe(true)
  })

  it('keeps setup output out of the tool tail', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame('resolving\n', 'setup:session-1'))
    expect(follower.getSnapshot().toolOutputs.size).toBe(0)
    expect(follower.getSnapshot().setupOutput).toBe('resolving\n')
  })

  it('clears a call once its result lands', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame(ACTIVITY))
    send({ follower, head, bodies: [settled] })
    expect(follower.getSnapshot().toolOutputs.size).toBe(0)

    const [group] = browserGroupsOf(callsOf(follower))
    expect(group).toMatchObject({ running: false, actions: [{ label: 'Clicked' }] })
  })

  it('clears a call once it is denied', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame(ACTIVITY))
    send({
      follower,
      head,
      bodies: [{ type: 'tool-denied', callId: CALL, name: 'browser', reason: 'no' }],
    })
    expect(follower.getSnapshot().toolOutputs.size).toBe(0)
  })

  it('clears every tail when the turn ends', () => {
    const { follower, head } = setup()
    send({ follower, head, bodies: [clicked] })
    follower.handleMessage(outputFrame(ACTIVITY))
    send({
      follower,
      head,
      bodies: [
        {
          type: 'turn-ended',
          turnId: 'turn-1',
          outcome: ETurnOutcome.Interrupted,
          by: ETurnEndedBy.Operator,
        },
      ],
    })
    expect(follower.getSnapshot().toolOutputs.size).toBe(0)
  })

  it('clears on disconnect and on resubscribe', () => {
    for (const drop of [
      () => {
        const { follower, head } = setup()
        send({ follower, head, bodies: [clicked] })
        follower.handleMessage(outputFrame(ACTIVITY))
        follower.setConnection(EStreamConnectionState.Backoff)
        return follower
      },
      () => {
        const { follower, head } = setup()
        send({ follower, head, bodies: [clicked] })
        follower.handleMessage(outputFrame(ACTIVITY))
        follower.markResubscribing()
        return follower
      },
    ]) {
      expect(drop().getSnapshot().toolOutputs.size).toBe(0)
    }
  })
})
