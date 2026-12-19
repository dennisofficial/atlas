import { describe, expect, it } from 'bun:test'

import type { EventDraft } from '../../../events/body'
import { toCallId, toThreadId } from '../../../events/ids'
import type { Event } from '../../../events/envelope'
import { assemble } from '../../assemble'
import type { RuleContext } from '../../rule'
import { compactedHistory } from '../compacted-history'
import { clippedToolResults } from '../clipped-tool-results'
import { messagesFromEvents } from '../messages-from-events'
import { called, compacted, eventsFrom, said } from '../../../compaction/__tests__/fixture'

const long = (text: string): EventDraft => ({
  type: 'tool-result',
  callId: toCallId('c1'),
  name: 'bash',
  output: { ok: true },
  modelText: text,
})

const contextOf = (events: readonly Event[]): RuleContext => ({
  events,
  threadId: toThreadId('thread-1'),
  step: 0,
  provider: { id: 'anthropic', modelId: 'claude-opus-5' },
})

const toolTextsOf = (events: readonly Event[], limit: number): string[] =>
  assemble({
    rules: [messagesFromEvents(), compactedHistory(), clippedToolResults({ limit })],
    ctx: contextOf(events),
  }).assembled.messages.flatMap((entry) =>
    entry.message.role === 'tool'
      ? entry.message.content.flatMap((part) =>
          part.type === 'tool-result' && part.output.type === 'text' ? [part.output.value] : [],
        )
      : [],
  )

describe('clippedToolResults', () => {
  it('leaves a thread that was never compacted alone', () => {
    const events = eventsFrom([said('go'), called('c1'), long('z'.repeat(100))])
    expect(toolTextsOf(events, 10)).toEqual(['z'.repeat(100)])
  })

  it('shortens a tool result kept beside a compaction', () => {
    const events = eventsFrom([
      said('go'),
      compacted(1, 'a summary'),
      called('c1'),
      long('z'.repeat(100)),
    ])
    const [text] = toolTextsOf(events, 10)
    expect(text).toBe(`${'z'.repeat(10)}…`)
  })

  it('leaves a tool result the summary covers alone', () => {
    const events = eventsFrom([
      said('go'),
      called('c1'),
      long('z'.repeat(100)),
      compacted(3, 'a summary'),
    ])
    expect(toolTextsOf(events, 10)).toEqual([])
  })
})
