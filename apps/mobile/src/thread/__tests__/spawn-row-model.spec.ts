import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { ESpawnDetailTone, formatElapsed, type SpawnItem } from '@dltech/atlas-client/transcript'
import { EBrand } from '@dltech/atlas-ui/brand'

import {
  ESpawnGlyph,
  spawnGroupHeaderLayoutOf,
  spawnGroupModelOf,
  spawnRowLayoutOf,
  spawnRowModelOf,
} from '../spawn-row-model'
import { ERowKind, type CardRow } from '../row-types'

const START = '2026-11-08T20:00:00.000Z'
const at = (seconds: number): string => new Date(Date.parse(START) + seconds * 1000).toISOString()

const memberOf = (extra: Partial<SpawnItem> = {}): CardRow => ({
  kind: ERowKind.Spawn,
  ...spawnOf(extra),
})

const spawnOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  at: START,
  ...extra,
})

describe('spawnRowModelOf', () => {
  it('marks a running spawn and shows the files it has already touched', () => {
    const model = spawnRowModelOf({
      item: spawnOf({
        brief: 'Read the vault',
        files: { count: 2, added: 10, removed: 3 },
      }),
      now: Date.parse(at(90)),
    })

    expect(model.glyph).toBe(ESpawnGlyph.Running)
    expect(model.files).toEqual({ count: 2, added: 10, removed: 3 })
    expect(model.detail?.text).toBe('Read the vault')
    expect(model.detail?.live).toBe(true)
    expect(model.elapsed).toBe(formatElapsed(90_000))
  })

  it('has no files summary for a running spawn that has not edited yet', () => {
    const model = spawnRowModelOf({ item: spawnOf(), now: Date.parse(at(30)) })

    expect(model.glyph).toBe(ESpawnGlyph.Running)
    expect(model.files).toBeUndefined()
  })

  it('maps settled tones to their glyphs', () => {
    const glyphOf = (status: EAgentStatus) =>
      spawnRowModelOf({ item: spawnOf({ status }), now: 0 }).glyph

    expect(glyphOf(EAgentStatus.Finished)).toBe(ESpawnGlyph.Done)
    expect(glyphOf(EAgentStatus.Stopped)).toBe(ESpawnGlyph.Stopped)
    expect(glyphOf(EAgentStatus.Failed)).toBe(ESpawnGlyph.Failed)
  })

  it('keeps the files of a settled spawn', () => {
    const model = spawnRowModelOf({
      item: spawnOf({
        status: EAgentStatus.Finished,
        files: { count: 4, added: 20, removed: 1 },
      }),
      now: Date.parse(at(120)),
    })

    expect(model.files).toEqual({ count: 4, added: 20, removed: 1 })
  })

  it('shows a failure as an error detail', () => {
    const model = spawnRowModelOf({
      item: spawnOf({
        status: EAgentStatus.Failed,
        errorText: 'Typecheck failed after 3 attempts',
      }),
      now: 0,
    })

    expect(model.glyph).toBe(ESpawnGlyph.Failed)
    expect(model.detail?.tone).toBe(ESpawnDetailTone.Error)
    expect(model.detail?.text).toBe('Typecheck failed after 3 attempts')
  })

  it('falls back to the agent type when the intent is blank', () => {
    const model = spawnRowModelOf({ item: spawnOf({ intent: '   ' }), now: 0 })

    expect(model.title).toBe('explore')
    expect(model.agentType).toBe('explore')
  })

  it('reads the short model label and provider from the spawn model', () => {
    const model = spawnRowModelOf({
      item: spawnOf({ model: { ref: 'anthropic/claude-opus-4-5', label: 'Claude Opus 5.5' } }),
      now: 0,
    })

    expect(model.model).toEqual({
      providerId: 'anthropic',
      modelId: 'claude-opus-4-5',
      label: 'Opus 5.5',
    })
  })

  it('has no model when the spawn carries none', () => {
    expect(spawnRowModelOf({ item: spawnOf(), now: 0 }).model).toBeNull()
  })
})

describe('spawnRowLayoutOf', () => {
  it('keeps every label and the files summary on a wide row', () => {
    expect(spawnRowLayoutOf({ width: 600 })).toEqual({
      agentType: true,
      modelLabel: true,
      files: true,
    })
  })

  it('drops the agent type and model label on a phone-width row but keeps files', () => {
    expect(spawnRowLayoutOf({ width: 390 })).toEqual({
      agentType: false,
      modelLabel: false,
      files: true,
    })
  })

  it('drops the files summary on a very narrow row', () => {
    expect(spawnRowLayoutOf({ width: 360 })).toEqual({
      agentType: false,
      modelLabel: false,
      files: false,
    })
  })
})

describe('spawnGroupModelOf', () => {
  it('summarises the counts, the wall-clock span and the titles', () => {
    const model = spawnGroupModelOf({
      members: [
        memberOf({ agentId: 'a', status: EAgentStatus.Finished, at: START, endedAt: at(120) }),
        memberOf({ agentId: 'b', status: EAgentStatus.Failed, at: at(30), endedAt: at(90) }),
      ],
      now: Date.parse(at(200)),
    })

    expect(model.title).toBe('2 sub-agents')
    expect(model.counts).toBe('1 done, 1 failed')
    expect(model.span).toBe(formatElapsed(120_000))
    expect(model.running).toBe(false)
  })

  it('marks the header stopped when every member was stopped', () => {
    const model = spawnGroupModelOf({
      members: [
        memberOf({ agentId: 'a', status: EAgentStatus.Stopped, endedAt: at(60) }),
        memberOf({ agentId: 'b', status: EAgentStatus.Stopped, endedAt: at(60) }),
      ],
      now: 0,
    })

    expect(model).toMatchObject({ counts: '2 stopped', stopped: true, failed: false })
  })

  it('builds a brand tile per member and a letter tile without a brand', () => {
    const model = spawnGroupModelOf({
      members: [
        memberOf({
          agentId: 'a',
          model: { ref: 'anthropic/claude-opus-4-5', label: 'Claude Opus 5.5' },
        }),
        memberOf({ agentId: 'b', agentType: 'researcher', status: EAgentStatus.Finished }),
      ],
      now: 0,
    })

    expect(model.tiles).toHaveLength(2)
    expect(model.tiles[0]).toEqual({
      key: 'a',
      brand: EBrand.Anthropic,
      letter: 'O',
      live: true,
    })
    expect(model.tiles[1]).toEqual({
      key: 'b',
      brand: undefined,
      letter: 'R',
      live: false,
    })
  })

  it('caps the header tiles at five and counts the rest', () => {
    const members = Array.from({ length: 7 }, (_value, index) =>
      memberOf({ agentId: `agent_${index}` }),
    )

    const model = spawnGroupModelOf({ members, now: 0 })

    expect(model.tiles).toHaveLength(5)
    expect(model.more).toBe(2)
  })
})

describe('spawnGroupHeaderLayoutOf', () => {
  it('shows the counts on a wide header', () => {
    expect(spawnGroupHeaderLayoutOf({ width: 896 })).toEqual({ counts: true })
  })

  it('keeps the counts visible at every width', () => {
    expect(spawnGroupHeaderLayoutOf({ width: 390 })).toEqual({ counts: true })
  })
})
