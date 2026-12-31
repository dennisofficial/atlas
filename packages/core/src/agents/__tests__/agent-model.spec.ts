import { describe, expect, it } from 'bun:test'

import { ECompactionDisposition, compactionDisposition } from '../../compaction/disposition'
import { eventBodySchema } from '../../events/schema'
import { EEffort } from '../../models/effort-ladder'
import { spawnedChildrenOf } from '../../record/checkpoint/oracles/spawned-children'
import { CHILD } from '../../record/checkpoint/key/samples-args'
import { isDurable } from '../../record/durability'
import { ERetention, retentionOf } from '../../record/retention'
import type { Event } from '../../events/envelope'
import { agentChoiceOf, agentModelOf, sameModelChoice } from '../agent-model'
import { isTurnTaking } from '../kind'
import { EAgentStart } from '../start'

const CHOICE = {
  ref: { providerId: 'anthropic', modelId: 'claude-sonnet-5' },
  effort: EEffort.High,
  fast: true,
}
const MODEL = agentModelOf({ choice: CHOICE, label: 'Sonnet 5' })
const BODY = { type: 'agent-model-set' as const, agentId: CHILD, model: MODEL }

describe('the recorded model of a sub-agent', () => {
  it('gives back the choice it was made from', () => {
    expect(agentChoiceOf(MODEL)).toEqual(CHOICE)
  })

  it('gives no choice for a log that recorded no effort or an unreadable reference', () => {
    expect(agentChoiceOf(undefined)).toBeUndefined()
    expect(agentChoiceOf({ ref: MODEL.ref, label: MODEL.label })).toBeUndefined()
    expect(agentChoiceOf({ ...MODEL, ref: 'sonnet' })).toBeUndefined()
  })

  it('compares the model, the effort and fast mode', () => {
    expect(sameModelChoice(CHOICE, { ...CHOICE })).toBe(true)
    expect(sameModelChoice(CHOICE, { ...CHOICE, effort: EEffort.Low })).toBe(false)
    expect(sameModelChoice(CHOICE, { ...CHOICE, fast: false })).toBe(false)
  })
})

describe('agent-model-set', () => {
  it('decodes, takes no turn, and stays for the client but not for the model', () => {
    expect(eventBodySchema.parse(BODY)).toEqual(BODY)
    expect(isTurnTaking(BODY)).toBe(false)
    expect(compactionDisposition('agent-model-set')).toBe(ECompactionDisposition.Drop)
    expect(retentionOf('agent-model-set')).toBe(ERetention.All)
    expect(isDurable('agent-model-set')).toBe(true)
  })

  it('replaces the spawned model of the child it names', () => {
    const spawned = {
      type: 'agent-spawned',
      agentId: CHILD,
      agentType: 'builder',
      intent: 'build it',
      mode: EAgentStart.Fresh,
      model: { ref: 'openai/b', label: 'B', effort: EEffort.Low, fast: false },
      seq: 1,
      at: '2026-12-31T10:00:00.000Z',
    } as unknown as Event
    const set = { ...BODY, seq: 2, at: '2026-12-31T10:01:00.000Z' } as unknown as Event
    expect(spawnedChildrenOf([spawned])[0]?.model?.ref).toBe('openai/b')
    expect(spawnedChildrenOf([spawned, set])[0]?.model).toEqual(MODEL)
  })
})
