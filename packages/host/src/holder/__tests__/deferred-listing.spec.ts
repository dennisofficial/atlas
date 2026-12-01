import { describe, expect, it } from 'bun:test'

import { DEFERRED_TOOLS_SOURCE, EToolEffect, type Assembled } from '@dltech/atlas-core'
import { z } from 'zod'

import { deferredListingHook } from '../deferred-listing'

const assembled: Assembled = { system: [], messages: [] }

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

const runner = (names: readonly string[]) =>
  deferredListingHook({ declarations: () => names.map((name) => deferred(name)) })

describe('the host deferred listing hook', () => {
  it('appends one system block that says how to run them, then the names by group', async () => {
    const next = await runner(['mcp__docs__search', 'mcp__events__list', 'routine']).run({
      assembled,
      trace: [],
      signal: new AbortController().signal,
    })

    expect(next.system).toHaveLength(1)
    expect(next.system[0]?.source).toBe(DEFERRED_TOOLS_SOURCE)
    const text = next.system[0]?.text ?? ''
    expect(text).toContain('can be found and loaded with tool_search')
    expect(text).toContain('callable on the following step')
    expect(text).toContain('stays callable without another search')
    expect(text).not.toContain('call_tool')
    expect(text).not.toContain('not loaded')
    expect(text).toContain('docs: mcp__docs__search')
    expect(text).toContain('events: mcp__events__list')
    expect(text).toContain('atlas: routine')
  })

  it('adds nothing when no tool is deferred', async () => {
    const eager = {
      name: 'read',
      description: 'Read a file',
      effect: EToolEffect.Read,
      inputSchema: z.object({}),
    }
    const hook = deferredListingHook({ declarations: () => [eager] })

    expect(await hook.run({ assembled, trace: [], signal: new AbortController().signal })).toBe(
      assembled,
    )
  })

  it('lists every deferred name on every step, discovered or not', async () => {
    const hook = runner(['mcp__docs__search', 'mcp__events__list'])
    const first = await hook.run({ assembled, trace: [], signal: new AbortController().signal })
    const later = await hook.run({ assembled, trace: [], signal: new AbortController().signal })

    expect(first.system).toHaveLength(1)
    expect(later.system[0]).toEqual(first.system[0])
    expect(later.system[0]?.text).toContain('docs: mcp__docs__search')
    expect(later.system[0]?.text).toContain('events: mcp__events__list')
  })
})
