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

  it('waits for the pod and delivers the value once it is ready', async () => {
    const pod = Promise.withResolvers<boolean>()
    const rig = answerRigOf({ kind: 'shell', podReady: () => pod.promise })

    const handling = rig.intake.handle(entryOf())
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(rig.calls).toEqual([])
    pod.resolve(true)

    expect(await handling).toEqual({ wakesTurn: true })
    expect(rig.calls.map((op) => op.op)).toEqual(['shells.write'])
  })

  it('keeps the value pending and closes nothing when the wake fails', async () => {
    const rig = answerRigOf({ kind: 'shell', podReady: async () => false })

    const outcome = await rig.intake.handle(entryOf())

    expect(outcome).toEqual({ wakesTurn: false, pending: true })
    expect(rig.calls).toEqual([])
    expect(rig.appended).toEqual([])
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
