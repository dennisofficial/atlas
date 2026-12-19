import { describe, expect, it } from 'bun:test'

import { toRunId } from '@dltech/atlas-core'

import { ETurnStatus } from '../turn-outcome'
import { rigOf, sayDraft, THREAD } from '../../__tests__/exit-fixture'
import { FakeTool } from '../../testing'

const answerTool = (): FakeTool => new FakeTool('final_answer', '{"answer":"42"}')

describe('a turn ends on a settled call that says so', () => {
  it('stops before asking the model again', async () => {
    const tool = answerTool()
    const rig = rigOf({
      script: [
        { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: '42' } }] },
        { text: 'the model would run again' },
      ],
      tools: [tool],
      overrides: { endsTurn: (call) => call.name === 'final_answer' && call.ok },
    })
    await rig.record.append({ threadId: THREAD, runId: toRunId('run-1'), drafts: [sayDraft('go')] })
    const outcome = await rig.runner.runTurn({ threadId: THREAD })
    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(rig.model.requests).toHaveLength(1)
  })

  it('keeps going when the call fails', async () => {
    const rig = rigOf({
      script: [
        { calls: [{ callId: 'c1', name: 'missing_tool', input: {} }] },
        { text: 'recovered' },
      ],
      overrides: { endsTurn: (call) => call.name === 'final_answer' },
    })
    await rig.record.append({ threadId: THREAD, runId: toRunId('run-1'), drafts: [sayDraft('go')] })
    const outcome = await rig.runner.runTurn({ threadId: THREAD })
    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(rig.model.requests).toHaveLength(2)
  })

  it('does not end a later turn on a result from an earlier one', async () => {
    const tool = answerTool()
    const rig = rigOf({
      script: [
        { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: '42' } }] },
        { text: 'a new turn' },
      ],
      tools: [tool],
      overrides: { endsTurn: (call) => call.name === 'final_answer' && call.ok },
    })
    await rig.record.append({ threadId: THREAD, runId: toRunId('run-1'), drafts: [sayDraft('go')] })
    await rig.runner.runTurn({ threadId: THREAD })
    await rig.record.append({
      threadId: THREAD,
      runId: toRunId('run-2'),
      drafts: [sayDraft('again')],
    })
    const outcome = await rig.runner.runTurn({ threadId: THREAD })
    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(rig.model.requests).toHaveLength(2)
  })
})
