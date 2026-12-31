import { describe, expect, it } from 'bun:test'

import * as core from '@dltech/atlas-core'

import { BOOT_STEP_EVENT_TYPE, EBootStep, EBootStepState } from '../boot-progress-wire'

describe('boot progress vocabulary', () => {
  it('keeps the event type that recorded threads carry', () => {
    expect(BOOT_STEP_EVENT_TYPE).toBe('sandbox-boot-step')
  })

  it('re-exports the core enums instead of a copy', () => {
    expect(EBootStep).toBe(core.EBootStep)
    expect(EBootStepState).toBe(core.EBootStepState)
  })
})
