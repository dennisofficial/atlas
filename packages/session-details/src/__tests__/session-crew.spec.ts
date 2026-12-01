import { expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { sessionViewOutputSchema } from '@dltech/atlas-protocol'

import { sessionViewModelOf } from '../session-view-model'
import { sessionViewFixture } from './session-view.fixture'

it('orders the session crew through the shared plugin ordering', () => {
  const row = {
    agentType: 'explore',
    intent: 'Read the tree',
    turns: 0,
    toolCalls: 0,
    startedAt: '2026-11-28T10:00:00.000Z',
  }
  const view = sessionViewOutputSchema.parse({
    ...sessionViewFixture,
    pluginViews: {
      crew: [
        { ...row, agentId: 'ended', status: EAgentStatus.Finished },
        { ...row, agentId: 'blocked', status: EAgentStatus.Blocked },
        { ...row, agentId: 'running', status: EAgentStatus.Running },
      ],
    },
  })
  const model = sessionViewModelOf(view)
  expect(model.crewRows.map((row) => row.agentId)).toEqual(['running', 'blocked', 'ended'])
  expect(model.crew).toEqual({ running: 1, total: 3 })
})

it('lists only sub-agents in the crew and keeps teammates for agent identity', () => {
  const row = {
    intent: 'Work the slice',
    turns: 0,
    toolCalls: 0,
    startedAt: '2026-11-28T10:00:00.000Z',
    status: EAgentStatus.Running,
  }
  const view = sessionViewOutputSchema.parse({
    ...sessionViewFixture,
    pluginViews: {
      crew: [
        { ...row, agentId: 'mate', agentType: 'teammate' },
        { ...row, agentId: 'sub', agentType: 'explore' },
      ],
    },
  })
  const model = sessionViewModelOf(view)
  expect(model.crewRows.map((row) => row.agentId)).toEqual(['sub'])
  expect(model.crew).toEqual({ running: 1, total: 1 })
  expect(model.agentRows.map((row) => row.agentId).sort()).toEqual(['mate', 'sub'])
})
