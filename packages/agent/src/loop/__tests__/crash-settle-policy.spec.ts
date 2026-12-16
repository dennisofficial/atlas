import { describe, expect, it } from 'bun:test'

import {
  EToolEffect,
  toCallId,
  toRunId,
  toThreadId,
  type EventDraft,
  type PendingCall,
} from '@dltech/atlas-core'

import { InMemoryAgentRecord, SequentialIds } from '../../testing'
import { ECrashedCall, settleCrashedCalls } from '../dispatch-recovery'
import { crashSettlePolicyOf } from '../crash-settle-policy'

const THREAD = toThreadId('thread-under-test')
const RUN = toRunId('run-under-test')

const call = (args: { name: string; callId: string }): PendingCall => ({
  callId: toCallId(args.callId),
  name: args.name,
  input: {},
  ordinal: 0,
  runId: RUN,
  threadId: THREAD,
})

const effectOf = (name: string): EToolEffect | undefined => {
  if (name === 'read_file') return EToolEffect.Read
  if (name === 'write_file') return EToolEffect.Write
  if (name === 'service') return EToolEffect.Destructive
  return undefined
}

const policyOf = (args: {
  name: string
  ownedByDaemon?: boolean
  ownedByRecordedStep?: boolean
}): ECrashedCall =>
  crashSettlePolicyOf({
    call: call({ name: args.name, callId: 'call-1' }),
    effectOf,
    ...(args.ownedByDaemon === undefined
      ? {}
      : { ownedByDaemon: () => args.ownedByDaemon === true }),
    ...(args.ownedByRecordedStep === undefined
      ? {}
      : { ownedByRecordedStep: () => args.ownedByRecordedStep === true }),
  })

const recordWith = async (drafts: readonly EventDraft[]): Promise<InMemoryAgentRecord> => {
  const record = new InMemoryAgentRecord(new SequentialIds())
  await record.append({ threadId: THREAD, runId: RUN, drafts })
  return record
}

const dispatched = (callId: string, name: string): EventDraft[] => [
  { type: 'tool-called', callId: toCallId(callId), name, ordinal: 0 },
  { type: 'tool-dispatched', callId: toCallId(callId), name },
]

describe('the crash settle policy', () => {
  it('holds a read so it runs again', () => {
    expect(policyOf({ name: 'read_file' })).toBe(ECrashedCall.Hold)
  })

  it('interrupts a write whose result was never recorded', () => {
    expect(policyOf({ name: 'write_file' })).toBe(ECrashedCall.Interrupt)
  })

  it('interrupts a destructive call', () => {
    expect(policyOf({ name: 'service' })).toBe(ECrashedCall.Interrupt)
  })

  it('interrupts a call whose tool it cannot name', () => {
    expect(policyOf({ name: 'gone' })).toBe(ECrashedCall.Interrupt)
  })

  it('holds a call the daemon owns', () => {
    expect(policyOf({ name: 'bash', ownedByDaemon: true })).toBe(ECrashedCall.Hold)
  })

  it('holds a call that recorded a step', () => {
    expect(policyOf({ name: 'service', ownedByRecordedStep: true })).toBe(ECrashedCall.Hold)
  })

  it('interrupts a call that neither owner claims', () => {
    expect(policyOf({ name: 'service', ownedByDaemon: false, ownedByRecordedStep: false })).toBe(
      ECrashedCall.Interrupt,
    )
  })
})

describe('settling crashed calls', () => {
  it('records an interrupted result for the write and leaves the read pending', async () => {
    const record = await recordWith([
      ...dispatched('call-write', 'write_file'),
      ...dispatched('call-read', 'read_file'),
    ])

    await settleCrashedCalls({
      record,
      ids: new SequentialIds(),
      threadId: THREAD,
      settleOf: (pending) => crashSettlePolicyOf({ call: pending, effectOf }),
    })

    const results = record.eventsOf(THREAD).filter((event) => event.type === 'tool-result')

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      callId: toCallId('call-write'),
      name: 'write_file',
      interrupted: true,
    })
  })

  it('records nothing a second time for the same claim', async () => {
    const record = await recordWith(dispatched('call-write', 'write_file'))
    const settle = () =>
      settleCrashedCalls({
        record,
        ids: new SequentialIds(),
        threadId: THREAD,
        settleOf: (pending) => crashSettlePolicyOf({ call: pending, effectOf }),
      })

    await settle()
    await settle()

    const results = record.eventsOf(THREAD).filter((event) => event.type === 'tool-result')

    expect(results).toHaveLength(1)
  })
})
