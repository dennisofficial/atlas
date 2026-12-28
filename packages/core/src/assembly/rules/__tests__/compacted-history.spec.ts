import { describe, expect, it } from 'bun:test'

import { ECompactionAnchor } from '../../../events/body'
import { ERiskDimension } from '../../../policy/classifier/dimension'
import { EGrantScope } from '../../../policy/classifier/grant'
import { ESubscriptionActor } from '../../../subscriptions/subscription'
import {
  compactedRange,
  eventsFrom,
  loaded,
  replied,
  said,
} from '../../../compaction/__tests__/fixture'
import type { Event } from '../../../events/envelope'
import { toThreadId } from '../../../events/ids'
import { assemble } from '../../assemble'
import type { RuleContext } from '../../rule'
import { compactedHistory } from '../compacted-history'
import { operatorSaidAs } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'

const contextOf = (events: readonly Event[]): RuleContext => ({
  events,
  threadId: toThreadId('thread-1'),
  step: 0,
  provider: { id: 'anthropic', modelId: 'claude-opus-5' },
})

const promptOf = (events: readonly Event[]) =>
  assemble({
    rules: [messagesFromEvents(), compactedHistory()],
    ctx: contextOf(events),
  }).assembled.messages.map((entry) => ({
    role: entry.message.role,
    text: entry.message.content.map((part) => ('text' in part ? part.text : part.type)).join(' '),
  }))

describe('compactedHistory', () => {
  it('leaves a thread that was never compacted exactly as the content rules built it', () => {
    const events = eventsFrom([said('hello'), replied('hi'), said('again')])

    expect(promptOf(events)).toEqual([
      { role: 'user', text: operatorSaidAs('hello') },
      { role: 'assistant', text: 'hi' },
      { role: 'user', text: operatorSaidAs('again') },
    ])
  })

  it('drops the turns the watermark covers, even though the log still holds them', () => {
    const events = eventsFrom([
      said('build the parser'),
      replied('done'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'A parser was written.' }),
      said('now the formatter'),
    ])

    expect(promptOf(events)).toEqual([
      {
        role: 'user',
        text: expect.stringMatching(
          /^<system-context source="compaction"[^>]*>\n[\s\S]*Earlier turns of this thread, compacted to save context:\n\nA parser was written\.\n<\/system-context>$/,
        ),
      },
      { role: 'user', text: operatorSaidAs('now the formatter') },
    ])
  })

  it('keeps loaded context, because it is current content rather than history', () => {
    const events = eventsFrom([
      loaded('project-instructions', '/repo/CLAUDE.md', 'Never use as any.'),
      said('build the parser'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'A parser was written.' }),
      said('now the lexer'),
    ])

    const prompt = promptOf(events)

    expect(prompt).toHaveLength(3)
    expect(prompt[0]?.text).toContain('Never use as any.')
    expect(prompt[1]?.text).toContain('A parser was written.')
    expect(prompt[2]).toEqual({ role: 'user', text: operatorSaidAs('now the lexer') })
  })

  it('carries only the latest version of a context block the compacted range replaced', () => {
    const events = eventsFrom([
      loaded('plan', 'additional-context', 'old plan'),
      replied('working'),
      loaded('plan', 'additional-context', 'new plan'),
      said('build the parser'),
      compactedRange({ fromSeq: 1, throughSeq: 4, summary: 'A parser was written.' }),
      said('now the lexer'),
    ])

    const text = promptOf(events)
      .map((entry) => entry.text)
      .join('\n')

    expect(text).not.toContain('old plan')
    expect(text).toContain('new plan')
  })

  it('keeps a block the compaction carried even after a later version arrives', () => {
    const events = eventsFrom([
      loaded('plan', 'additional-context', 'old plan'),
      said('build the parser'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'A parser was written.' }),
      replied('working'),
      loaded('plan', 'additional-context', 'new plan'),
    ])

    const text = promptOf(events)
      .map((entry) => entry.text)
      .join('\n')

    expect(text.indexOf('old plan')).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('new plan')).toBeGreaterThan(text.indexOf('old plan'))
  })

  it('carries nothing for a block retired inside the compacted range', () => {
    const events = eventsFrom([
      loaded('plan', 'additional-context', 'old plan'),
      replied('working'),
      loaded('plan', 'additional-context', ''),
      compactedRange({ fromSeq: 1, throughSeq: 3, summary: 'A parser was written.' }),
      said('now the lexer'),
    ])

    const prompt = promptOf(events)

    expect(prompt.map((entry) => entry.text).join('\n')).not.toContain('plan')
    expect(prompt).toHaveLength(2)
  })

  it('renders a prefix and a suffix summary each at its own position', () => {
    const events = eventsFrom([
      said('one'),
      replied('two'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'the opening exchange' }),
      said('the middle'),
      replied('four'),
      compactedRange({
        fromSeq: 5,
        throughSeq: 5,
        summary: 'everything after the middle',
        anchor: ECompactionAnchor.Suffix,
      }),
    ])

    expect(promptOf(events).map((entry) => entry.text)).toEqual([
      expect.stringContaining('the opening exchange'),
      operatorSaidAs('the middle'),
      expect.stringContaining('everything after the middle'),
    ])
  })

  it('still renders the summary when the rows it covered were deleted', () => {
    const events = eventsFrom([
      compactedRange({ fromSeq: 1, throughSeq: 1, summary: 'everything before' }),
      said('what survived'),
    ])

    expect(promptOf(events).map((entry) => entry.text)).toEqual([
      expect.stringContaining('everything before'),
      operatorSaidAs('what survived'),
    ])
  })

  it('keeps an operator subscription inside the compacted range in view', () => {
    const events = eventsFrom([
      {
        type: 'subscription-created',
        subscriptionId: 'sub-1',
        provider: 'github.pull-request',
        target: '#42',
        label: 'the PR',
        createdBy: ESubscriptionActor.Operator,
      },
      said('watch that PR'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'the operator set a watch' }),
      said('and?'),
    ])

    const prompt = promptOf(events)

    expect(prompt.some((entry) => entry.text.includes('subscribed this thread to the PR'))).toBe(
      true,
    )
    expect(prompt.some((entry) => entry.text.includes('the operator set a watch'))).toBe(true)
  })

  it('spares a granted permission from the cut a renderable neighbour takes', () => {
    const events = eventsFrom([
      {
        type: 'permission-granted',
        grantId: 'grant-1',
        dimensions: [ERiskDimension.Contention],
        scope: EGrantScope.Thread,
        subject: 'worktree:eng-412-sidebar',
        reason: 'the operator approved it in the drawer',
      },
      replied('asking about the worktree'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'the grant conversation' }),
      said('carry on'),
    ])

    const texts = promptOf(events).map((entry) => entry.text)

    expect(texts.some((text) => text.includes('asking about the worktree'))).toBe(false)
    expect(texts.some((text) => text.includes('the grant conversation'))).toBe(true)
  })

  it('keeps each summary once and in order when a later one spans an earlier', () => {
    const events = eventsFrom([
      said('one'),
      replied('answer one'),
      compactedRange({ fromSeq: 1, throughSeq: 2, summary: 'the opening' }),
      said('two'),
      replied('answer two'),
      compactedRange({ fromSeq: 4, throughSeq: 5, summary: 'the middle' }),
      said('three'),
      replied('answer three'),
      compactedRange({ fromSeq: 6, throughSeq: 8, summary: 'the recent part' }),
      said('four'),
    ])

    const texts = promptOf(events).map((entry) => entry.text)
    const at = (phrase: string): number => texts.findIndex((text) => text.includes(phrase))

    expect(at('the opening')).toBeGreaterThanOrEqual(0)
    expect(at('the opening')).toBeLessThan(at('the middle'))
    expect(at('the middle')).toBeLessThan(at('the recent part'))
    expect(at('the recent part')).toBeLessThan(texts.length - 1)
    expect(texts.at(-1)).toContain('four')
    expect(texts.join('\n').match(/the middle/g)).toHaveLength(1)
    expect(texts.some((text) => text.includes('answer two'))).toBe(false)
  })

  it('hides a said turn inside the compacted range from the model', () => {
    const events = eventsFrom([
      said('secret from the past'),
      compactedRange({ fromSeq: 1, throughSeq: 1, summary: 'old business' }),
      said('now'),
    ])

    const texts = promptOf(events).map((entry) => entry.text)

    expect(texts.some((text) => text.includes('secret from the past'))).toBe(false)
    expect(texts.some((text) => text.includes('old business'))).toBe(true)
  })
})
