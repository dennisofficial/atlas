import { describe, expect, it } from 'bun:test'

import { ELane } from '../../context/envelope'
import { EMessageOrigin, type EventDraft } from '../../events/body'
import { CORE_EVENT_TYPES } from '../../events/schema'
import { assemble } from '../assemble'
import { defaultRules } from '../pipeline'
import { EMPTY_PROMPT } from '../rules/system-prompt'
import { contextFor, log } from './log-fixture'

import { CORE_SAMPLES as SAMPLES } from '../../record/checkpoint/key/core-samples'
const PROJECT_DIRECTORY = '/w'

const RESERVED_TAGS: readonly string[] = Object.values(ELane)

const userTextsOf = (drafts: readonly EventDraft[]): readonly string[] => {
  const { assembled } = assemble({
    rules: defaultRules({ prompt: () => EMPTY_PROMPT, launchDirectory: PROJECT_DIRECTORY }),
    ctx: contextFor({ events: log(drafts) }),
  })

  return assembled.messages
    .flatMap((entry) => (entry.message.role === 'user' ? entry.message.content : []))
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
}

const startsWithReservedTag = (text: string): boolean =>
  RESERVED_TAGS.some((tag) => text.startsWith(`<${tag}`))

const unenveloped = (drafts: readonly EventDraft[]): readonly string[] =>
  userTextsOf(drafts).filter((text) => !startsWithReservedTag(text))

describe('every core event type renders its model-visible text through an envelope', () => {
  it('has a sample for every core event type', () => {
    // The mapped type pins this at compile time; the runtime check catches a type that drifted.
    expect(Object.keys(SAMPLES).sort()).toEqual([...CORE_EVENT_TYPES].sort())
  })

  const offenders = Object.entries(SAMPLES).flatMap(([type, draft]) =>
    unenveloped([draft]).map((text) => `${type}: ${text.slice(0, 120)}`),
  )

  it('opens every user message part with a reserved tag, type by type', () => {
    expect(offenders).toEqual([])
  })

  // `history-compacted` and `rotated` cut the log, so they are checked one at a time above.
  const COMBINED: readonly EventDraft[] = Object.entries(SAMPLES)
    .filter(([type]) => type !== 'history-compacted' && type !== 'rotated')
    .map(([, draft]) => draft)

  it('opens every part of a combined log with a reserved tag', () => {
    expect(userTextsOf(COMBINED).length).toBeGreaterThan(15)
    expect(unenveloped(COMBINED)).toEqual([])
  })

  it('keeps assistant text bare, because the model wrote it', () => {
    const { assembled } = assemble({
      rules: defaultRules({ prompt: () => EMPTY_PROMPT, launchDirectory: PROJECT_DIRECTORY }),
      ctx: contextFor({ events: log([SAMPLES['assistant-said']]) }),
    })

    const assistant = assembled.messages
      .flatMap((entry) => (entry.message.role === 'assistant' ? entry.message.content : []))
      .flatMap((part) => (part.type === 'text' ? [part.text] : []))

    expect(assistant).toContain('on it')
  })

  it('renders nothing that a client-side lane has to explain away', () => {
    // A conversation the operator and a sub-agent both spoke into names its speakers in the lane.
    const texts = userTextsOf([
      { type: 'user-said', text: 'a sub-agent line', via: EMessageOrigin.ChildAgent },
      { type: 'user-said', text: 'a sibling session line', sender: { session: 'ses_2' } },
    ])

    expect(texts.filter((text) => !startsWithReservedTag(text))).toEqual([])
    expect(texts.some((text) => text.startsWith(`<${ELane.Agent}`))).toBe(true)
  })
})
