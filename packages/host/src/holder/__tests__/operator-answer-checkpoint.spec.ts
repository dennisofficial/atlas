import { EOperatorRequestOutcome } from '@dltech/atlas-plugin-operator/core'
import { describe, expect, it } from 'bun:test'

import { answerRigOf, CALL, entryOf } from './operator-answer-rig'

describe('operator answers after a checkpoint claim', () => {
  it('does not load the loop window when the folded state has no parked calls', async () => {
    let loads = 0
    const rig = answerRigOf({
      drafts: [],
      loadLoops: async () => {
        loads += 1
      },
    })

    await rig.intake.cancelOpen({ reason: 'the operator sent a message instead of answering' })

    expect(loads).toBe(0)
    expect(rig.appended).toEqual([])
  })

  it('loads parked requests before cancelling them for a new message', async () => {
    let loads = 0
    const rig = answerRigOf({
      loadLoops: async () => {
        loads += 1
      },
    })

    await rig.intake.cancelOpen({ reason: 'the operator sent a message instead of answering' })

    expect(loads).toBe(1)
    expect(rig.appended).toMatchObject([
      { type: 'tool-result', callId: CALL, output: { outcome: EOperatorRequestOutcome.Cancelled } },
    ])
  })

  it('loads the parked request before delivering its answer', async () => {
    let loads = 0
    const rig = answerRigOf({
      loadLoops: async () => {
        loads += 1
      },
    })

    const result = await rig.intake.handle(entryOf())

    expect(loads).toBe(1)
    expect(result.wakesTurn).toBe(true)
    expect(rig.appended).toMatchObject([
      { type: 'tool-result', callId: CALL, output: { outcome: EOperatorRequestOutcome.Delivered } },
    ])
  })
})
