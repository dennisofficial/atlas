import { describe, expect, it } from 'bun:test'

import { isTurnTaking } from '../../agents/kind'
import { ECompactionDisposition, compactionDisposition } from '../../compaction/disposition'
import { CHILD } from '../../record/checkpoint/key/samples-args'
import { ERetention, retentionOf } from '../../record/retention'
import { ERewindDisposition, rewindDisposition } from '../rewind-disposition'
import { CORE_EVENT_TYPES, eventBodySchema } from '../schema'

const BODY = {
  type: 'agent-files-changed' as const,
  agentId: CHILD,
  filesChanged: { count: 2, added: 12, removed: 3 },
}

const parses = (body: unknown): boolean => eventBodySchema.safeParse(body).success

describe('agent-files-changed', () => {
  it('decodes the running total of files an agent changed', () => {
    expect(eventBodySchema.parse(BODY)).toEqual(BODY)
    expect(CORE_EVENT_TYPES.has('agent-files-changed')).toBe(true)
  })

  it('refuses a body with no filesChanged or a negative count', () => {
    expect(parses({ type: 'agent-files-changed', agentId: CHILD })).toBe(false)
    expect(parses({ ...BODY, filesChanged: { count: -1, added: 0, removed: 0 } })).toBe(false)
  })

  it('never takes a turn', () => {
    expect(isTurnTaking(BODY)).toBe(false)
  })

  it('keeps the latest counts for the client but not for model context or rewind', () => {
    expect(compactionDisposition('agent-files-changed')).toBe(ECompactionDisposition.Drop)
    expect(rewindDisposition('agent-files-changed')).toBe(ERewindDisposition.Discard)
    expect(retentionOf('agent-files-changed')).toBe(ERetention.Latest)
  })
})
