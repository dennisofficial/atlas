import { EOperatorRequestOutcome } from '@dltech/atlas-plugin-operator/core'
import { describe, expect, it } from 'bun:test'

import { answerRigOf, CALL, cancelEntryOf, entryOf, VALUE } from './operator-answer-rig'

describe('an operator answer while the sandbox wakes', () => {
  it('leaves a value pending and makes no pod call before the wake', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    const outcome = await rig.intake.handle(entryOf(), { podless: true })

    expect(outcome).toEqual({ wakesTurn: false, pending: true })
    expect(rig.calls).toEqual([])
    expect(rig.appended).toEqual([])
  })

  it('closes a cancel at once before the wake', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    const outcome = await rig.intake.handle(cancelEntryOf(), { podless: true })

    expect(outcome.wakesTurn).toBe(true)
    expect(rig.calls).toEqual([])
    expect(rig.appended).toMatchObject([
      { type: 'tool-result', callId: CALL, output: { outcome: EOperatorRequestOutcome.Cancelled } },
    ])
  })

  it('asks the pod port with the turn signal and never waits inside handle', async () => {
    const signals: AbortSignal[] = []
    const rig = answerRigOf({
      kind: 'shell',
      podReady: async (signal) => {
        signals.push(signal)
        return false
      },
    })
    const turn = new AbortController()

    expect(await rig.intake.podReady(turn.signal)).toBe(false)
    expect(signals).toEqual([turn.signal])
    expect(await rig.intake.handle(entryOf())).toEqual({ wakesTurn: true })
    expect(signals).toHaveLength(1)
  })

  it('treats a session without a pod port as ready', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    expect(await rig.intake.podReady(AbortSignal.abort())).toBe(true)
  })
})

describe('a shell answer', () => {
  it('presses Enter after the value', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    await rig.intake.handle(entryOf())

    expect(rig.calls[0]).toMatchObject({ op: 'shells.write', data: `${VALUE}\n` })
    expect(rig.appended[0]).toMatchObject({ output: { bytes: VALUE.length + 1 } })
  })

  it('does not press Enter twice when the value ends with a newline', async () => {
    const rig = answerRigOf({ kind: 'shell' })

    await rig.intake.handle(entryOf({ value: `${VALUE}\n` }))

    expect(rig.calls[0]).toMatchObject({ data: `${VALUE}\n` })
  })

  it('writes a file answer unchanged', async () => {
    const rig = answerRigOf()

    await rig.intake.handle(entryOf())

    expect(rig.calls[1]).toMatchObject({ op: 'writeFile', content: VALUE })
  })
})
