import { describe, expect, it } from 'bun:test'

import { EToolEffect, TAKES_NO_PATHS, type ToolOutcome } from '@dltech/atlas-core'

import {
  ESubscriptionAction,
  SubscriptionTool,
  type SubscriptionTargetArgs,
  type SubscriptionToolHooks,
} from '../subscription-tool'

const outcome = (text: string): ToolOutcome => ({
  ok: true,
  output: { text },
  modelText: text,
})

type Recorded = {
  list: number
  subscribe: SubscriptionTargetArgs[]
  unsubscribe: { subscriptionId: string }[]
}

const rig = () => {
  const recorded: Recorded = { list: 0, subscribe: [], unsubscribe: [] }
  const tool = new SubscriptionTool({
    description: 'test subscription tool',
    list: async () => {
      recorded.list += 1
      return outcome('listed')
    },
    subscribe: async (args) => {
      recorded.subscribe.push(args)
      return outcome(`subscribed ${args.provider} ${args.target}`)
    },
    unsubscribe: async (args) => {
      recorded.unsubscribe.push(args)
      return outcome(`unsubscribed ${args.subscriptionId}`)
    },
  })
  return { tool, recorded }
}

const invoke = (args: { tool: SubscriptionTool; input: unknown; signal?: AbortSignal }) =>
  args.tool.invoke({
    input: args.input,
    signal: args.signal ?? new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/work',
    threadId: 't1' as never,
  })

describe('SubscriptionTool', () => {
  it('is one write tool that carries the caller description', () => {
    const { tool } = rig()
    expect(tool.name).toBe('subscription')
    expect(tool.effect).toBe(EToolEffect.Write)
    expect(tool.description).toBe('test subscription tool')
    expect(tool.pathFields).toBe(TAKES_NO_PATHS)
  })

  it('treats only list as safe beside another call', () => {
    const { tool } = rig()
    expect(tool.isConcurrencySafe?.({ action: ESubscriptionAction.List })).toBe(true)
    expect(tool.isConcurrencySafe?.({ action: ESubscriptionAction.Subscribe, provider: 'p' })).toBe(
      false,
    )
    expect(
      tool.isConcurrencySafe?.({ action: ESubscriptionAction.Unsubscribe, subscriptionId: 's' }),
    ).toBe(false)
  })

  it('lists through the hook', async () => {
    const { tool, recorded } = rig()
    expect(await invoke({ tool, input: { action: 'list' } })).toMatchObject({
      ok: true,
      modelText: 'listed',
    })
    expect(recorded.list).toBe(1)
    expect(recorded.subscribe).toEqual([])
    expect(recorded.unsubscribe).toEqual([])
  })

  it('passes the provider, target, cwd and signal to subscribe', async () => {
    const { tool, recorded } = rig()
    const signal = new AbortController().signal
    await invoke({
      tool,
      signal,
      input: { action: 'subscribe', provider: 'github.pull-request', target: 'o/r#2' },
    })
    expect(recorded.subscribe).toEqual([
      { provider: 'github.pull-request', target: 'o/r#2', cwd: '/work', signal },
    ])
  })

  it('passes an empty target when subscribe omits it', async () => {
    const { tool, recorded } = rig()
    await invoke({ tool, input: { action: 'subscribe', provider: 'p' } })
    expect(recorded.subscribe).toEqual([
      { provider: 'p', target: '', cwd: '/work', signal: expect.any(AbortSignal) },
    ])
  })

  it('passes the subscription id to unsubscribe', async () => {
    const { tool, recorded } = rig()
    expect(
      await invoke({ tool, input: { action: 'unsubscribe', subscriptionId: 'sub-1' } }),
    ).toMatchObject({ ok: true, modelText: 'unsubscribed sub-1' })
    expect(recorded.unsubscribe).toEqual([{ subscriptionId: 'sub-1' }])
  })

  it('returns a failing hook outcome unchanged', async () => {
    const hooks: SubscriptionToolHooks = {
      description: 'd',
      list: async () => ({ ok: false, reason: 'no control plane' }),
      subscribe: async () => ({ ok: true, output: null, modelText: '' }),
      unsubscribe: async () => ({ ok: true, output: null, modelText: '' }),
    }
    const tool = new SubscriptionTool(hooks)
    expect(await invoke({ tool, input: { action: 'list' } })).toEqual({
      ok: false,
      reason: 'no control plane',
    })
  })

  it('refuses subscribe without a provider before calling a hook', async () => {
    const { tool, recorded } = rig()
    const result = await invoke({ tool, input: { action: 'subscribe' } })
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.reason).toContain('action subscribe needs provider')
    expect(recorded.subscribe).toEqual([])
  })

  it('refuses unsubscribe without a subscription id before calling a hook', async () => {
    const { tool, recorded } = rig()
    const result = await invoke({ tool, input: { action: 'unsubscribe' } })
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.reason).toContain('action unsubscribe needs subscriptionId')
    expect(recorded.unsubscribe).toEqual([])
  })

  it('refuses an unknown field', async () => {
    const { tool, recorded } = rig()
    const result = await invoke({
      tool,
      input: { action: 'subscribe', provider: 'p', events: ['state'] },
    })
    expect(result.ok).toBe(false)
    expect(recorded.subscribe).toEqual([])
  })
})
