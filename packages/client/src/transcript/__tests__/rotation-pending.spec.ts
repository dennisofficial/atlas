import { describe, expect, it } from 'bun:test'

import { deriveTranscript } from '../derive-transcript'
import { EEntryKind } from '../transcript-model'
import type { EventDraft } from '@dltech/atlas-core'
import { toThreadId } from '@dltech/atlas-core'
import { log } from './fixture'

const entriesOf = (drafts: readonly EventDraft[]) => {
  const events = log(drafts)
  return deriveTranscript({ events, signals: [] }).entries
}

describe('the pending rotation line', () => {
  it('says the context rotates when the sub-agents finish', () => {
    const entries = entriesOf([
      {
        type: 'rotation-pending',
        agents: [
          { agentId: 'agent-1', agentType: 'explore' },
          { agentId: 'agent-2', agentType: 'builder' },
        ],
        auto: { percent: 90 },
      },
    ])

    expect(entries[0]).toMatchObject({
      kind: EEntryKind.RotationPending,
      key: 'event-1',
      text: 'context will rotate when 2 sub-agents finish',
    })
  })

  it('says /rotate waits when the operator asked for the rotation', () => {
    const entries = entriesOf([
      {
        type: 'rotation-pending',
        agents: [{ agentId: 'agent-1', agentType: 'explore' }],
        instructions: 'ship the migration first',
      },
    ])

    expect(entries[0]?.text).toBe('/rotate waits for 1 sub-agent')
  })

  it('says /rotate waits when the operator typed it with no instructions', () => {
    const entries = entriesOf([
      {
        type: 'rotation-pending',
        agents: [{ agentId: 'agent-1', agentType: 'explore' }],
      },
    ])

    expect(entries[0]?.text).toBe('/rotate waits for 1 sub-agent')
  })

  it('stands where the event landed in the timeline', () => {
    const entries = entriesOf([
      {
        type: 'agent-reported',
        agentId: toThreadId('agent-1'),
        agentType: 'explore',
        intent: 'one',
        prose: 'one done',
      },
      {
        type: 'rotation-pending',
        agents: [{ agentId: 'agent-2', agentType: 'builder' }],
        auto: { percent: 88 },
      },
      { type: 'user-said', text: 'carry on' },
    ])

    expect(entries.map((entry) => entry.kind)).toEqual([
      EEntryKind.AgentReported,
      EEntryKind.RotationPending,
      EEntryKind.OperatorSaid,
    ])
  })
})
