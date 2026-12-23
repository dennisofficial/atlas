import { describe, expect, it } from 'bun:test'

import { EStepEnd, ETurnStatus } from '../index'

describe('the channel vocabulary', () => {
  it('names every way a live step ends', () => {
    expect({ ...EStepEnd } as Record<string, string>).toEqual({
      Completed: 'completed',
      Interrupted: 'interrupted',
      Failed: 'failed',
      Retried: 'retried',
      Detached: 'detached',
    })
  })

  it('names every turn status the turn rows read', () => {
    expect({ ...ETurnStatus } as Record<string, string>).toEqual({
      Completed: 'completed',
      Paused: 'paused',
      Idle: 'idle',
      Interrupted: 'interrupted',
      HandoffPaused: 'relocation-paused',
      Failed: 'failed',
      WaitingForModel: 'waiting-for-model',
    })
  })
})
