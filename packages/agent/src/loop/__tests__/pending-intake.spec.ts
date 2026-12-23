import { describe, expect, it } from 'bun:test'

import { toThreadId, type EventDraft } from '@dltech/atlas-core'

import { InMemoryAgentRecord, InMemoryIntake, SequentialIds } from '../../testing'
import { appendPending } from '../pending-intake'

const THREAD = toThreadId('thr_1')
const NOTICE: EventDraft = { type: 'user-said', text: 'notice' }

const rigOf = () => {
  const ids = new SequentialIds()
  const record = new InMemoryAgentRecord(ids)
  const intake = new InMemoryIntake()
  intake.enqueue({ drafts: [NOTICE] })
  return { ids, record, intake, threadId: THREAD }
}

describe('taking in a pending input', () => {
  it('acknowledges a drain once its drafts are in the record', async () => {
    const rig = rigOf()

    const result = await appendPending(rig)

    expect(result).toEqual({ ok: true, drained: true, wakesTurn: true })
    expect(rig.record.eventsOf(THREAD)).toMatchObject([NOTICE])
    expect(rig.intake.acknowledged).toEqual([[NOTICE]])
    expect(rig.intake.released).toEqual([])
  })

  it('gives a drain back when the record refuses it, so the next step takes it in', async () => {
    const rig = rigOf()
    const cause = new Error('the append failed')
    rig.record.failNextAppend(cause)

    expect(await appendPending(rig)).toEqual({ ok: false, cause })
    expect(rig.intake.acknowledged).toEqual([])
    expect(rig.intake.released).toEqual([[NOTICE]])

    await appendPending(rig)
    expect(rig.record.eventsOf(THREAD)).toMatchObject([NOTICE])
  })

  it('gives a drain back when the turn aborts while the intake prepares', async () => {
    const rig = rigOf()
    const turn = new AbortController()
    const cause = new Error('the operator stopped the turn')
    const intake: Pick<InMemoryIntake, 'prepare'> = {
      prepare: async (args) => {
        const drain = await rig.intake.prepare(args)
        turn.abort(cause)
        return drain
      },
    }

    expect(await appendPending({ ...rig, intake, signal: turn.signal })).toEqual({
      ok: false,
      cause,
    })
    expect(rig.record.eventsOf(THREAD)).toEqual([])
    expect(rig.intake.acknowledged).toEqual([])
    expect(rig.intake.released).toEqual([[NOTICE]])
  })
})
