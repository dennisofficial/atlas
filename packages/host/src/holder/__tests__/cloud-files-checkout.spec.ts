import { describe, expect, it } from 'bun:test'

import {
  EToolEffect,
  toCallId,
  toThreadId,
  type ToolCall,
  type ToolOutcome,
} from '@dltech/atlas-core'

import { cloudSyncHooksOf } from '../cloud-sync-hook'
import type { SessionRecord } from '../record/record-adapter'
import { THREAD } from './turn-log-fixture'

const ENTERED = {
  enteredWorktree: { path: '/repo/.atlas/worktrees/entered', branch: 'entered' },
}

const SPAWNED = {
  agentId: 'agent-1',
  agentType: 'builder',
  intent: 'build',
  worktree: { path: '/repo/.atlas/worktrees/spawned', branch: 'spawned' },
}

const callOf = (name: string): ToolCall => ({
  callId: toCallId('call-1'),
  name,
  input: {},
  effect: EToolEffect.Write,
  threadId: toThreadId(THREAD),
})

const rigOf = (args: { fail?: boolean; mountedCheckouts?: Set<string> } = {}) => {
  const mounted: string[] = []
  const warnings: unknown[] = []
  const hooks = cloudSyncHooksOf({
    record: {
      eventCache: () => ({ bookkeeping: () => ({ factsWithPrefix: () => [] }) }),
    } as unknown as Pick<SessionRecord, 'eventCache'>,
    mountCheckout: async ({ directory }) => {
      mounted.push(directory)
      if (args.fail === true) throw new Error('the sandbox refused the write')
    },
    ...(args.mountedCheckouts === undefined ? {} : { mountedCheckouts: args.mountedCheckouts }),
    append: async () => undefined,
    podReady: () => true,
    log: {
      warn: (line: unknown) => warnings.push(line),
      info: () => {},
      error: () => {},
    } as never,
  })
  const hook = hooks
    .afterTool(() => undefined)
    .find((entry) => entry.name === 'cloud-files-checkout')
  if (hook === undefined) throw new Error('the checkout mount hook is missing')
  const run = (args: { name: string; result: ToolOutcome }): Promise<unknown> =>
    hook.run({
      call: callOf(args.name),
      result: args.result,
      projectDirectory: '/repo',
      signal: new AbortController().signal,
    })
  return { mounted, warnings, run }
}

describe('the Cloud file mount after a tool', () => {
  it('mounts the repository files into a worktree the session just entered', async () => {
    const { mounted, run } = rigOf()

    await run({ name: 'enter_worktree', result: { ok: true, output: ENTERED, modelText: 'moved' } })

    expect(mounted).toEqual(['/repo/.atlas/worktrees/entered'])
  })

  it('mounts them into the worktree a sub-agent was given', async () => {
    const { mounted, run } = rigOf()

    await run({ name: 'agent_spawn', result: { ok: true, output: SPAWNED, modelText: 'started' } })

    expect(mounted).toEqual(['/repo/.atlas/worktrees/spawned'])
  })

  it('mounts nothing after another tool', async () => {
    const { mounted, run } = rigOf()

    await run({ name: 'bash', result: { ok: true, output: { stdout: 'done' }, modelText: 'done' } })
    await run({ name: 'enter_worktree', result: { ok: false, reason: 'the name is taken' } })

    expect(mounted).toEqual([])
  })

  it('keeps the tool result when the mount fails, and warns', async () => {
    const { warnings, run } = rigOf({ fail: true })

    await expect(
      run({ name: 'enter_worktree', result: { ok: true, output: ENTERED, modelText: 'moved' } }),
    ).resolves.toEqual({})
    expect(warnings).toHaveLength(1)
  })

  it('mounts nothing for a worktree that creating it already mounted', async () => {
    const mountedCheckouts = new Set(['/repo/.atlas/worktrees/entered'])
    const { mounted, run } = rigOf({ mountedCheckouts })

    await run({ name: 'enter_worktree', result: { ok: true, output: ENTERED, modelText: 'moved' } })
    expect(mounted).toEqual([])
    expect([...mountedCheckouts]).toEqual([])

    await run({ name: 'enter_worktree', result: { ok: true, output: ENTERED, modelText: 'moved' } })
    expect(mounted).toEqual(['/repo/.atlas/worktrees/entered'])
  })
})
