import { describe, expect, it } from 'bun:test'
import type { PodCrew, PodWorktrees } from '@dltech/atlas-plugin-sdk'

import { fakeCrew, fakeWorktrees, inWorktree, invoke, rig } from './worktree-rig'

const THROWS = [
  { label: 'an Error', thrown: new Error('git failed'), reason: 'git failed' },
  {
    label: 'an object with a message',
    thrown: { message: 'git failed' },
    reason: '[object Object]',
  },
]

const throwing = (thrown: unknown) => async (): Promise<never> => {
  throw thrown
}

const worktreesWith = (patch: Partial<PodWorktrees>): PodWorktrees => ({
  ...fakeWorktrees().port,
  ...patch,
})

const reasonOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? '' : outcome.reason

describe.each(THROWS)('a port that throws $label', ({ thrown, reason }) => {
  it('enter_worktree by name refuses with its message', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ create: throwing(thrown) }) })
    const outcome = await invoke({ ctx, name: 'enter_worktree', input: { name: 'dennis/new' } })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('enter_worktree by path refuses when the listing fails', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ list: throwing(thrown) }) })
    const outcome = await invoke({ ctx, name: 'enter_worktree', input: { path: inWorktree.path } })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('enter_worktree by path refuses when the inspection fails', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ inspect: throwing(thrown) }) })
    const outcome = await invoke({ ctx, name: 'enter_worktree', input: { path: inWorktree.path } })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('worktree_list refuses with its message', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ list: throwing(thrown) }) })
    const outcome = await invoke({ ctx, name: 'worktree_list', input: {} })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('exit_worktree remove refuses when the inspection fails', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ inspect: throwing(thrown) }) })
    const outcome = await invoke({
      ctx,
      name: 'exit_worktree',
      input: { action: 'remove' },
      projectDirectory: inWorktree.path,
      activeWorktree: inWorktree,
    })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('exit_worktree remove refuses when the removal fails', async () => {
    const { ctx } = rig({ worktrees: worktreesWith({ remove: throwing(thrown) }) })
    const outcome = await invoke({
      ctx,
      name: 'exit_worktree',
      input: { action: 'remove' },
      projectDirectory: inWorktree.path,
      activeWorktree: inWorktree,
    })
    expect(reasonOf(outcome)).toBe(reason)
  })

  it('agent_list refuses with its message', async () => {
    const crew: PodCrew = {
      ...fakeCrew().port,
      list: () => {
        throw thrown
      },
    }
    const outcome = await invoke({ ctx: rig({ crew }).ctx, name: 'agent_list', input: {} })
    expect(reasonOf(outcome)).toBe(reason)
  })
})
