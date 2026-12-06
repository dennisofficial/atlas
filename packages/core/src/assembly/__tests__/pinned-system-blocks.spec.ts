import { describe, expect, it } from 'bun:test'

import { EPinnedKey, EPinnedSlot } from '../../context/pinned'
import { contextCarriedAcrossRotation } from '../../context/supersede'
import { ECompactionAnchor, type EventDraft } from '../../events/body'
import type { Event } from '../../events/envelope'
import { projectedEvents } from '../../record/rotation'
import { toCallId } from '../../events/ids'
import type { CompiledPrompt } from '../../prompt/compiled'
import { assemble } from '../assemble'
import { ANTHROPIC_PROVIDER_ID } from '../annotators/cache-breakpoints'
import { defaultAnnotators, defaultRules } from '../pipeline'
import { REPLACES_EARLIER_LINE } from '../rules/context-loaded-block'
import { withoutCacheControl } from './cache-control-fixture'
import { contextFor, log } from './log-fixture'

const compiled: CompiledPrompt = { blocks: [{ text: 'You are Atlas.' }], parts: [], skipped: [] }

const context = (args: { slot: string; key: string; content: string }): EventDraft => ({
  type: 'context-loaded',
  ...args,
})

const instructions = (content: string): EventDraft =>
  context({ slot: EPinnedSlot.Instructions, key: '/repo/AGENTS.md', content })

const memory = (content: string): EventDraft =>
  context({ slot: EPinnedSlot.MemoryIndex, key: EPinnedKey.MemoryIndex, content })

const today = (content: string): EventDraft =>
  context({ slot: EPinnedSlot.Environment, key: EPinnedKey.Today, content })

const personal = context({ slot: EPinnedSlot.Instructions, key: 'personal', content: 'Be terse.' })

const said = (text: string): EventDraft => ({ type: 'user-said', text })

const called = (id: string): EventDraft => ({
  type: 'tool-called',
  callId: toCallId(id),
  name: 'bash',
  input: {},
  ordinal: 0,
})

const resulted = (id: string): EventDraft => ({
  type: 'tool-result',
  callId: toCallId(id),
  name: 'bash',
  output: 'ok',
  modelText: 'ok',
})

const replied = (text: string): EventDraft => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const assembleEvents = (events: readonly Event[]) =>
  assemble({
    rules: defaultRules({ prompt: () => compiled, launchDirectory: '/repo', repoRoot: '/repo' }),
    annotators: defaultAnnotators(),
    ctx: {
      ...contextFor({ events }),
      provider: { id: ANTHROPIC_PROVIDER_ID, modelId: 'claude-opus-5' },
    },
  }).assembled

const assembleLog = (drafts: readonly EventDraft[]) => assembleEvents(log(drafts))

type Assembled = ReturnType<typeof assembleLog>

const steadyMessages = (assembled: Assembled): unknown[] =>
  assembled.messages
    .filter((entry) => entry.volatile !== true)
    .map((entry) => withoutCacheControl(entry.message))

const systemTexts = (assembled: Assembled): string[] => assembled.system.map((block) => block.text)

const messageTexts = (assembled: Assembled): string[] =>
  assembled.messages.map((entry) => JSON.stringify(entry.message))

const occurrences = (args: { assembled: Assembled; text: string }): number =>
  [...systemTexts(args.assembled), ...messageTexts(args.assembled)].filter((entry) =>
    entry.includes(args.text),
  ).length

const TURNS: readonly (readonly EventDraft[])[] = [
  [
    said('start'),
    personal,
    instructions('Rule v1.'),
    memory('Memory v1.'),
    today('Today is Saturday, 2026-12-05.'),
    called('one'),
    resulted('one'),
    replied('done'),
  ],
  [said('again'), called('two'), resulted('two'), replied('done again')],
  [
    said('after midnight'),
    instructions('Rule v2.'),
    memory('Memory v2.'),
    today('Today is Sunday, 2026-12-06.'),
    called('three'),
    resulted('three'),
  ],
  [replied('finished'), said('thanks')],
]

const assemblies = (): readonly Assembled[] => {
  const drafts: EventDraft[] = []
  return TURNS.map((turn) => {
    drafts.push(...turn)
    return assembleLog(drafts)
  })
}

describe('pinned system blocks across mid-thread changes', () => {
  it('keeps the system prompt byte-identical, shows each new version once in messages, and only appends', () => {
    const sent = assemblies()
    const first = sent[0]
    if (first === undefined) throw new Error('no assembly')

    for (const assembled of sent) {
      expect(JSON.stringify(assembled.system)).toBe(JSON.stringify(first.system))
    }
    expect(systemTexts(first)).toEqual([
      'You are Atlas.',
      'Be terse.',
      'Rule v1.',
      'Memory v1.',
      'Today is Saturday, 2026-12-05.',
    ])

    const last = sent.at(-1)
    if (last === undefined) throw new Error('no assembly')
    for (const text of ['Rule v2.', 'Memory v2.', 'Today is Sunday, 2026-12-06.']) {
      expect(occurrences({ assembled: last, text })).toBe(1)
      expect(systemTexts(last).some((entry) => entry.includes(text))).toBe(false)
      const message = messageTexts(last).find((entry) => entry.includes(text))
      expect(message).toContain(REPLACES_EARLIER_LINE)
    }
    for (const text of ['Rule v1.', 'Memory v1.', 'Be terse.']) {
      expect(occurrences({ assembled: last, text })).toBe(1)
    }

    for (const [index, assembled] of sent.entries()) {
      const next = sent[index + 1]
      if (next === undefined) continue
      const messages = steadyMessages(assembled)
      expect(steadyMessages(next).slice(0, messages.length)).toEqual(messages)
    }
  })

  it('puts the system cache breakpoint on the last pinned block', () => {
    const [first] = assemblies()
    const marked = (first?.system ?? []).filter((block) => block.providerOptions !== undefined)

    expect(marked.map((block) => block.text)).toEqual(['Today is Saturday, 2026-12-05.'])
  })

  it('moves the pin at a compaction and never shows the pinned version twice', () => {
    const compacted: EventDraft = {
      type: 'history-compacted',
      anchor: ECompactionAnchor.Prefix,
      fromSeq: 1,
      throughSeq: 12,
      summary: 'earlier work',
      replaced: 4,
    }
    const drafts = [...TURNS.flat(), compacted, called('four')]
    const assembled = assembleLog(drafts)

    expect(systemTexts(assembled)).toContain('Rule v2.')
    expect(systemTexts(assembled)).not.toContain('Rule v1.')
    expect(occurrences({ assembled, text: 'Rule v2.' })).toBe(1)
    expect(occurrences({ assembled, text: 'Rule v1.' })).toBe(0)
  })

  it('moves the pin at a rotation and does not carry the pinned version as a message', () => {
    const rotated: EventDraft = { type: 'rotated', handoff: 'brief' }
    const drafts = [...TURNS.flat(), rotated, said('continue'), called('four')]
    const assembled = assembleLog(drafts)

    expect(systemTexts(assembled)).toContain('Memory v2.')
    expect(occurrences({ assembled, text: 'Memory v2.' })).toBe(1)
    expect(occurrences({ assembled, text: 'Memory v1.' })).toBe(0)
  })

  it('keeps every pinned block after a rotation on the projected log the model reads', () => {
    const before = TURNS.flat()
    const carried = contextCarriedAcrossRotation(log(before))
    const rotated: EventDraft = { type: 'rotated', handoff: 'brief' }
    const drafts = [...before, rotated, ...carried, said('continue'), called('four')]
    const assembled = assembleEvents(projectedEvents(log(drafts)))

    for (const text of ['Be terse.', 'Rule v2.', 'Memory v2.', 'Sunday, 2026-12-06']) {
      expect(systemTexts(assembled).some((block) => block.includes(text))).toBe(true)
      expect(occurrences({ assembled, text })).toBe(1)
    }
  })
})
