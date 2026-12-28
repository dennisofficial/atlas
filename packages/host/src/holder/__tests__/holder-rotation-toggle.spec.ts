import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { rotationOver } from './rotation-rig'

const rotated = (appended: readonly unknown[]): boolean =>
  appended.some((draft) => (draft as { type?: string }).type === 'rotated')

describe('a pending rotation with the toggle off', () => {
  it('does not rotate an automatic pending and does not hold deliveries', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      settings: { autoRotateEnabled: false },
      pending: { auto: { percent: 90 } },
    })

    expect(await rotation.hasPending()).toBe(false)
    expect(await rotation.holdBeforeIntake({ delivering: ['agent-1'] })).toEqual(new Set())
    await rotation.releasePending()

    expect(rotated(appended)).toBe(false)
  })

  it('still rotates a pending the operator asked for', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      settings: { autoRotateEnabled: false },
      pending: { instructions: 'ship it' },
    })

    expect(await rotation.hasPending()).toBe(true)
    await rotation.releasePending()

    expect(rotated(appended)).toBe(true)
  })
})
