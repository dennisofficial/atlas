import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { toRunId } from '@dltech/atlas-core'

import { TurnControls, type ControlResult } from '../controls/index'

const completed = (text?: string): ControlResult => ({
  status: ETurnStatus.Completed,
  runId: toRunId('run_1'),
  text,
})

const interrupted: ControlResult = {
  status: ETurnStatus.Interrupted,
  runId: toRunId('run_1'),
  committed: true,
  text: undefined,
}

describe('turn controls: the result', () => {
  test('a completed turn carries no output of its own', async () => {
    const turn = new TurnControls({})
    const finished = await turn.finish(completed('{"answer":"42"}'))
    expect(finished.output).toBeUndefined()
  })

  test('a turn without a final reply carries no output and no error', async () => {
    const turn = new TurnControls({})
    const finished = await turn.finish(interrupted)
    expect(finished.output).toBeUndefined()
  })
})
