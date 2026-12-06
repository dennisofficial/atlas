import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import { ECompactionAnchor, type EventDraft } from '../../events/body'
import { toCallId } from '../../events/ids'
import { EPinnedKey, EPinnedSlot, pinnedContextIds, pinnedContextOf } from '../pinned'

const memory = (content: string): EventDraft => ({
  type: 'context-loaded',
  slot: EPinnedSlot.MemoryIndex,
  key: EPinnedKey.MemoryIndex,
  content,
})

const instructions = (args: { key: string; content: string }): EventDraft => ({
  type: 'context-loaded',
  slot: EPinnedSlot.Instructions,
  key: args.key,
  content: args.content,
})

const step: EventDraft = {
  type: 'tool-called',
  callId: toCallId('call'),
  name: 'bash',
  input: {},
  ordinal: 0,
}

const said: EventDraft = { type: 'user-said', text: 'go' }

const compacted: EventDraft = {
  type: 'history-compacted',
  anchor: ECompactionAnchor.Prefix,
  fromSeq: 1,
  throughSeq: 2,
  summary: 'summary',
  replaced: 1,
}

const contentsOf = (drafts: readonly EventDraft[]): string[] =>
  pinnedContextOf({ events: log(drafts) }).map(({ event }) => event.content)

describe('pinnedContextOf', () => {
  it('pins the version recorded before the first model step', () => {
    expect(contentsOf([memory('one'), said, step, memory('two'), step])).toEqual(['one'])
  })

  it('pins the latest version of the opening when several land before the first step', () => {
    expect(contentsOf([memory('one'), memory('two'), step, memory('three')])).toEqual(['two'])
  })

  it('pins nothing for a slot whose first version lands after the first step', () => {
    expect(contentsOf([said, step, memory('late')])).toEqual([])
  })

  it('moves the pin to the latest version at a compaction boundary', () => {
    expect(
      contentsOf([memory('one'), step, memory('two'), compacted, memory('three'), step]),
    ).toEqual(['three'])
  })

  it('keeps the pin across a boundary when nothing new was recorded', () => {
    expect(contentsOf([memory('one'), step, memory('two'), compacted, step])).toEqual(['two'])
  })

  it('pins every key of a slot-wide pin in record order', () => {
    expect(
      contentsOf([
        instructions({ key: 'personal', content: 'p' }),
        instructions({ key: '/repo/AGENTS.md', content: 'r' }),
        step,
        instructions({ key: '/repo/apps/AGENTS.md', content: 'nested' }),
      ]),
    ).toEqual(['p', 'r'])
  })

  it('orders pins by declaration, not by record order', () => {
    expect(
      contentsOf([memory('m'), instructions({ key: 'personal', content: 'p' }), step]),
    ).toEqual(['p', 'm'])
  })

  it('unpins a slot whose pinned version is empty', () => {
    expect(contentsOf([memory('one'), step, memory(''), compacted, step])).toEqual([])
  })

  it('ignores context that no pin names', () => {
    const events = log([{ type: 'context-loaded', slot: 'plan', key: 'k', content: 'x' }, step])
    expect(pinnedContextIds({ events }).size).toBe(0)
  })
})
