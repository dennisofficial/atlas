import { describe, expect, it } from 'bun:test'

import {
  EAgentRestart,
  EAgentStart,
  EAgentStatus,
  EEffort,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { applyPage, EMPTY_WINDOW } from '../session-window'
import { agentOf } from '../../transcript/agent-status'
import { spawnItemsOf } from '../../transcript/spawns'
import { transcriptEventsOf } from '../transcript-events'
import { headOf, mintEvents } from './support'

const agent = { agentId: toThreadId('child'), agentType: 'builder', intent: 'edit' }
const SPAWNED_ON = { ref: 'anthropic/a', label: 'A', effort: EEffort.High, fast: false }
const PICKED = { ref: 'openai/b', label: 'B', effort: EEffort.Low, fast: true }

const spawned: RecordEventBody = {
  ...agent,
  type: 'agent-spawned',
  mode: EAgentStart.Fresh,
  model: SPAWNED_ON,
}
const picked: RecordEventBody = {
  type: 'agent-model-set',
  agentId: agent.agentId,
  model: PICKED,
}
const ended: RecordEventBody = {
  ...agent,
  type: 'agent-ended',
  status: EAgentStatus.Finished,
  prose: 'done',
  turns: 1,
  toolCalls: 1,
}
const restarted: RecordEventBody = {
  ...agent,
  type: 'agent-restarted',
  via: EAgentRestart.Message,
}

const modelsOf = (bodies: RecordEventBody[]) => {
  const events = mintEvents({ bodies })
  const window = applyPage({ window: EMPTY_WINDOW, page: { events, head: headOf(events) } })
  return {
    card: spawnItemsOf({
      events: transcriptEventsOf(window.events),
      lifecycle: transcriptEventsOf(window.foldable),
    })[0]?.model,
    agent: agentOf({ events: window.foldable, agentId: agent.agentId })?.model,
  }
}

describe('the model a client shows for a sub-agent', () => {
  it('is the spawned model until someone picks another', () => {
    expect(modelsOf([spawned])).toEqual({ card: SPAWNED_ON, agent: SPAWNED_ON })
    expect(modelsOf([spawned, picked])).toEqual({ card: PICKED, agent: PICKED })
  })

  it('stays the picked one when the main thread is rewound to before the pick', () => {
    const rewound: RecordEventBody = { type: 'history-rewound', toSeq: 1 }
    expect(modelsOf([spawned, picked, rewound])).toEqual({ card: PICKED, agent: PICKED })
  })

  it('stays the picked one after the sub-agent ends and restarts', () => {
    expect(modelsOf([spawned, picked, ended])).toEqual({ card: PICKED, agent: PICKED })
    expect(modelsOf([spawned, picked, ended, restarted])).toEqual({ card: PICKED, agent: PICKED })
  })
})
