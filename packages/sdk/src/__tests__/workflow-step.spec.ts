import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { runAgentTurnStep } from '../workflow/step'

import { agentOf, askOnce, database, writeTool } from './workflow-fixture'

describe('runAgentTurnStep', () => {
  test('answers a first turn and returns a value the workflow can persist', async () => {
    const db = await database()
    const turn = await runAgentTurnStep({
      createAgent: () => agentOf({ db, script: [{ text: 'answered' }] }),
      threadId: 'wf-turn',
      input: 'hello',
    })

    expect(turn.status).toBe(ETurnStatus.Completed)
    expect(turn.text).toBe('answered')
    expect(JSON.parse(JSON.stringify(turn))).toEqual(turn)
  })

  test('a second step resumes the same thread, then reports idle', async () => {
    const db = await database()
    const build = (script: readonly ScriptedModelStep[]) => () => agentOf({ db, script })

    const first = await runAgentTurnStep({
      createAgent: build([{ text: 'one' }]),
      threadId: 'wf-second',
      input: 'first',
    })
    expect(first.text).toBe('one')

    const second = await runAgentTurnStep({
      createAgent: build([{ text: 'two' }]),
      threadId: 'wf-second',
      input: 'second',
    })
    expect(second.text).toBe('two')

    const idle = await runAgentTurnStep({
      createAgent: build([]),
      threadId: 'wf-second',
    })
    expect(idle.status).toBe(ETurnStatus.Idle)
  })

  test('asks for approval, then runs the call once when the answer arrives', async () => {
    const db = await database()
    const ran: string[] = []
    const build = (script: readonly ScriptedModelStep[]) => () =>
      agentOf({ db, script, tools: writeTool(() => ran.push('write')) })

    const asked = await runAgentTurnStep({
      createAgent: build(askOnce),
      threadId: 'wf-approval',
      input: 'write it',
    })
    expect(asked.status).toBe(ETurnStatus.Paused)
    expect(asked.callId).toBe('c1')
    expect(typeof asked.reason).toBe('string')
    expect(ran).toEqual([])

    const answered = await runAgentTurnStep({
      createAgent: build([{ text: 'done' }]),
      threadId: 'wf-approval',
      answer: { callId: 'c1', approved: true },
    })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('done')
    expect(ran).toEqual(['write'])
  })
})
