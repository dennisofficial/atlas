import { describe, expect, it } from 'bun:test'
import { EFinishReason } from '@dltech/atlas-core'

import { FALLBACK_TRANSCRIPT_CHARS, fallbackBriefOf, needsFallbackBrief } from '../fallback-brief'
import { eventsFrom, replied, said } from '../../rewind/__tests__/fixture'

describe('needsFallbackBrief', () => {
  it('asks for a fallback on an empty brief or a content-filter finish', () => {
    expect(needsFallbackBrief({ text: '', finishReason: EFinishReason.Stop })).toBe(true)
    expect(needsFallbackBrief({ text: 'part', finishReason: EFinishReason.ContentFilter })).toBe(
      true,
    )
    expect(needsFallbackBrief({ text: 'the brief', finishReason: EFinishReason.Stop })).toBe(false)
  })
})

describe('fallbackBriefOf', () => {
  it('keeps the end of a long transcript and the operator messages', () => {
    const filler = Array.from({ length: 100 }, (_, index) =>
      replied(`${index} ${'x'.repeat(1_000)}`),
    )
    const events = eventsFrom([said('the opening request'), ...filler, replied('the last reply')])
    const brief = fallbackBriefOf({
      events,
      fromSeq: 0,
      throughSeq: events.at(-1)?.seq ?? 0,
      finishReason: EFinishReason.ContentFilter,
    })

    expect(brief).toContain('## Messages since the last rotation')
    expect(brief).toContain('the opening request')
    expect(brief).toContain('[earlier lines left out]')
    expect(brief).toContain('the last reply')
    expect(brief).not.toContain('## Rotation instructions')
    expect(brief.length).toBeLessThan(FALLBACK_TRANSCRIPT_CHARS + 2_000)
  })
})
