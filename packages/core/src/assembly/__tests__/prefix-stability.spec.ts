import { describe, expect, it } from 'bun:test'

import { EContextSlot } from '../../context/slot'
import type { EventDraft } from '../../events/body'
import { toCallId } from '../../events/ids'
import { EWorktreeExit } from '../../events/body'
import type { CompiledPrompt } from '../../prompt/compiled'
import { assemble } from '../assemble'
import { ANTHROPIC_PROVIDER_ID } from '../annotators/cache-breakpoints'
import { defaultAnnotators, defaultRules } from '../pipeline'
import { REPLACES_EARLIER_LINE } from '../rules/context-loaded-block'
import { contextFor, log } from './log-fixture'

const LAUNCH = '/repo'
const TREE = '/repo/.atlas/worktrees/topic'
const NESTED_KEY = '/repo/apps/api/AGENTS.md'

const compiled: CompiledPrompt = { blocks: [{ text: 'You are Atlas.' }], parts: [], skipped: [] }

const context = (args: { slot: string; key?: string; content: string }): EventDraft => ({
  type: 'context-loaded',
  slot: args.slot,
  key: args.key ?? 'additional-context',
  content: args.content,
})

const called = (args: { id: string; name: string; input?: unknown }): EventDraft => ({
  type: 'tool-called',
  callId: toCallId(args.id),
  name: args.name,
  input: args.input ?? {},
  ordinal: 0,
})

const resulted = (args: { id: string; name: string }): EventDraft => ({
  type: 'tool-result',
  callId: toCallId(args.id),
  name: args.name,
  output: 'ok',
  modelText: 'ok',
})

const said = (text: string): EventDraft => ({ type: 'user-said', text })

const replied = (text: string): EventDraft => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

type Step = { arrivals: readonly EventDraft[]; model: readonly EventDraft[] }

const STEPS: readonly Step[] = [
  {
    arrivals: [
      context({ slot: 'access', key: 'grants', content: 'access one' }),
      context({ slot: EContextSlot.SkillListing, key: 'skills', content: 'skill list' }),
      said('plan the work'),
    ],
    model: [called({ id: 'plan-1', name: 'task_write' })],
  },
  {
    arrivals: [
      resulted({ id: 'plan-1', name: 'task_write' }),
      context({ slot: 'plan', content: 'plan one' }),
      context({ slot: EContextSlot.NestedInstructions, key: NESTED_KEY, content: 'nested one' }),
    ],
    model: [called({ id: 'plan-2', name: 'task_write' })],
  },
  {
    arrivals: [
      resulted({ id: 'plan-2', name: 'task_write' }),
      context({ slot: 'plan', content: 'plan two' }),
      context({ slot: 'skill-suggestion', key: 'latest', content: 'suggest one' }),
    ],
    model: [replied('entering a worktree'), called({ id: 'enter', name: 'enter_worktree' })],
  },
  {
    arrivals: [
      resulted({ id: 'enter', name: 'enter_worktree' }),
      { type: 'worktree-entered', path: TREE, branch: 'topic', base: 'origin/main' },
      context({ slot: 'access', key: 'grants', content: 'access two' }),
      context({ slot: EContextSlot.NestedInstructions, key: NESTED_KEY, content: 'nested two' }),
    ],
    model: [replied('done in the worktree')],
  },
  {
    arrivals: [
      said('now leave it'),
      context({ slot: 'skill-suggestion', key: 'latest', content: 'suggest two' }),
      context({ slot: EContextSlot.NestedInstructions, key: NESTED_KEY, content: '' }),
    ],
    model: [called({ id: 'exit', name: 'exit_worktree' })],
  },
  {
    arrivals: [
      resulted({ id: 'exit', name: 'exit_worktree' }),
      { type: 'worktree-exited', path: TREE, action: EWorktreeExit.Keep, returnTo: LAUNCH },
      context({ slot: 'plan', content: 'plan three' }),
    ],
    model: [replied('back on main')],
  },
  { arrivals: [said('thanks')], model: [] },
]

const isEmptyRecord = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === 0

const withoutCacheControl = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutCacheControl)
  if (typeof value !== 'object' || value === null) return value
  const kept = Object.entries(value).flatMap(([key, inner]): [string, unknown][] => {
    if (key === 'cacheControl') return []
    const stripped = withoutCacheControl(inner)
    return isEmptyRecord(stripped) && isEmptyRecord(inner) === false ? [] : [[key, stripped]]
  })
  return Object.fromEntries(kept)
}

const assembleLog = (drafts: readonly EventDraft[]) =>
  assemble({
    rules: defaultRules({ prompt: () => compiled, launchDirectory: LAUNCH, repoRoot: LAUNCH }),
    annotators: defaultAnnotators(),
    ctx: {
      ...contextFor({ events: log(drafts) }),
      provider: { id: ANTHROPIC_PROVIDER_ID, modelId: 'claude-opus-5' },
    },
  }).assembled

const requests = (): readonly unknown[][] => {
  const drafts: EventDraft[] = []
  const sent: unknown[][] = []
  for (const step of STEPS) {
    drafts.push(...step.arrivals)
    const assembled = assembleLog(drafts)
    sent.push(
      assembled.messages
        .filter((entry) => entry.volatile !== true)
        .map((entry) => withoutCacheControl(entry.message)),
    )
    drafts.push(...step.model)
  }
  return sent
}

const textsOf = (messages: readonly unknown[]): string[] => messages.map((m) => JSON.stringify(m))

describe('the cached prefix across context updates', () => {
  it('sends each request as an exact prefix of the next one', () => {
    const sent = requests()

    for (const [index, messages] of sent.entries()) {
      const next = sent[index + 1]
      if (next === undefined) continue
      expect(next.slice(0, messages.length)).toEqual(messages)
    }
  })

  it('shows the old plan in place and the new one marked as its replacement', () => {
    const sent = requests()
    const texts = textsOf(sent[2] ?? [])
    const oldAt = texts.findIndex((text) => text.includes('plan one'))
    const newAt = texts.findIndex((text) => text.includes('plan two'))

    expect(oldAt).toBeGreaterThanOrEqual(0)
    expect(newAt).toBeGreaterThan(oldAt)
    expect(texts[newAt]).toContain(REPLACES_EARLIER_LINE)
    expect(texts[oldAt]).not.toContain(REPLACES_EARLIER_LINE)
  })

  it('keeps every earlier workspace note and appends one per move', () => {
    const last = textsOf(requests().at(-1) ?? [])
    const notes = last.filter((text) => text.includes('Project directory'))

    expect(notes).toHaveLength(3)
    expect(notes[0]).toContain('Project directory: /repo.')
    expect(notes[1]).toContain(`Project directory: ${TREE}`)
    expect(notes[2]).toContain('Project directory: /repo.')
  })
})
