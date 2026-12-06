import { describe, expect, it } from 'bun:test'

import {
  EPinnedKey,
  EPinnedSlot,
  EToolEffect,
  toThreadId,
  type HookOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { deferredListingHook } from '../deferred-listing'

const deferred = (
  name: string,
): {
  name: string
  description: string
  effect: EToolEffect
  deferred: true
  inputSchema: z.ZodType
} => ({
  name,
  description: `${name} does something`,
  effect: EToolEffect.Read,
  deferred: true,
  inputSchema: z.object({}),
})

const turn = { threadId: toThreadId('thread'), projectDirectory: '/w' }

const listingOf = (outcome: HookOutcome): string => {
  const [draft] = outcome.drafts ?? []
  if (draft?.type !== 'context-loaded') throw new Error('expected one context draft')
  expect(draft.slot).toBe(EPinnedSlot.DeferredTools)
  expect(draft.key).toBe(EPinnedKey.DeferredTools)
  return draft.content
}

const runner = (names: readonly string[]) =>
  deferredListingHook({ declarations: () => names.map((name) => deferred(name)) })

describe('the host deferred listing hook', () => {
  it('records one context block that says how to run them, then the names by group', async () => {
    const text = listingOf(
      await runner(['mcp__docs__search', 'mcp__events__list', 'routine']).run(turn),
    )

    expect(text).toContain('can be found and loaded with tool_search')
    expect(text).toContain('callable on the following step')
    expect(text).toContain('stays callable without another search')
    expect(text).not.toContain('call_tool')
    expect(text).not.toContain('not loaded')
    expect(text).toContain('docs: mcp__docs__search')
    expect(text).toContain('events: mcp__events__list')
    expect(text).toContain('atlas: routine')
  })

  it('records an empty block when no tool is deferred, so an earlier listing retires', async () => {
    const eager = {
      name: 'read',
      description: 'Read a file',
      effect: EToolEffect.Read,
      inputSchema: z.object({}),
    }
    const hook = deferredListingHook({ declarations: () => [eager] })

    expect(listingOf(await hook.run(turn))).toBe('')
  })

  it('lists every deferred name on every turn, discovered or not', async () => {
    const hook = runner(['mcp__docs__search', 'mcp__events__list'])
    const first = listingOf(await hook.run(turn))
    const later = listingOf(await hook.run(turn))

    expect(later).toBe(first)
    expect(later).toContain('docs: mcp__docs__search')
    expect(later).toContain('events: mcp__events__list')
  })
})
