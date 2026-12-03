import { describe, expect, it } from 'bun:test'

import type { PodCrew, PodWorktrees } from '@dltech/atlas-plugin-sdk'

import { fakeCrew, fakeWorktrees, inWorktree, invoke, rig } from './worktree-rig'

describe('agent_spawn with a worktree', () => {
  it('creates the named worktree and spawns the child into it', async () => {
    const crew = fakeCrew()
    const worktrees = fakeWorktrees()
    const { ctx } = rig({ crew: crew.port, worktrees: worktrees.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: 'dennis/child',
      },
    })

    expect(outcome.ok).toBe(true)
    expect(worktrees.calls).toContainEqual({
      method: 'create',
      args: { cwd: '/work', name: 'dennis/child' },
    })
    const spawn = crew.calls.find((call) => call.method === 'spawn')
    expect(spawn?.args).toMatchObject({
      worktree: {
        path: '/work/.atlas/worktrees/dennis/child',
        branch: 'dennis/child',
        base: 'origin/main',
      },
    })
    expect(outcome.ok ? outcome.modelText : '').toContain(
      'It works in /work/.atlas/worktrees/dennis/child on branch dennis/child.',
    )
  })

  it('finishes the mount that creating the worktree does before the child starts', async () => {
    const order: string[] = []
    const worktrees = fakeWorktrees()
    const crew = fakeCrew()
    const mountingWorktrees: PodWorktrees = {
      ...worktrees.port,
      create: async (createArgs) => {
        const entry = await worktrees.port.create(createArgs)
        await new Promise((resolve) => setTimeout(resolve, 5))
        order.push(`mounted ${entry.path}`)
        return entry
      },
    }
    const watchedCrew: PodCrew = {
      ...crew.port,
      spawn: async (spawnArgs) => {
        order.push('spawned')
        return await crew.port.spawn(spawnArgs)
      },
    }
    const { ctx } = rig({ crew: watchedCrew, worktrees: mountingWorktrees })

    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: 'dennis/child',
      },
    })

    expect(outcome.ok).toBe(true)
    expect(order).toEqual(['mounted /work/.atlas/worktrees/dennis/child', 'spawned'])
  })

  it('adopts an existing worktree when the argument matches one git lists', async () => {
    const crew = fakeCrew()
    const { ctx } = rig({ crew: crew.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: '/work/.atlas/worktrees/dennis/wt',
      },
    })

    expect(outcome.ok).toBe(true)
    const spawn = crew.calls.find((call) => call.method === 'spawn')
    expect(spawn?.args).toMatchObject({
      worktree: { path: '/work/.atlas/worktrees/dennis/wt', adopted: true },
    })
  })

  it('creates a worktree for the child while the parent is already in one', async () => {
    const crew = fakeCrew()
    const worktrees = fakeWorktrees()
    const { ctx } = rig({ crew: crew.port, worktrees: worktrees.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: 'dennis/child',
      },
      projectDirectory: inWorktree.path,
      activeWorktree: inWorktree,
    })

    expect(outcome.ok).toBe(true)
    expect(worktrees.calls).toContainEqual({
      method: 'create',
      args: { cwd: inWorktree.path, name: 'dennis/child' },
    })
    const spawn = crew.calls.find((call) => call.method === 'spawn')
    expect(spawn?.args).toMatchObject({ worktree: { branch: 'dennis/child' } })
    expect(spawn?.args).not.toMatchObject({
      worktree: { branch: inWorktree.branch },
    })
  })

  it('shares the parent worktree with a child spawned without one', async () => {
    const crew = fakeCrew()
    const worktrees = fakeWorktrees()
    const { ctx } = rig({ crew: crew.port, worktrees: worktrees.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: { agentType: 'explore', intent: 'look around', brief: 'Report pwd.' },
      projectDirectory: inWorktree.path,
      activeWorktree: inWorktree,
    })

    expect(outcome.ok).toBe(true)
    expect(worktrees.calls.some((call) => call.method === 'create')).toBe(false)
    const spawn = crew.calls.find((call) => call.method === 'spawn')
    expect(spawn?.args).toMatchObject({
      worktree: { path: inWorktree.path, branch: inWorktree.branch, adopted: true },
    })
    expect(outcome.ok ? outcome.modelText : '').toContain(`It works in ${inWorktree.path}`)
  })

  it('spawns a child without a worktree from the main checkout', async () => {
    const crew = fakeCrew()
    const { ctx } = rig({ crew: crew.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: { agentType: 'explore', intent: 'look around', brief: 'Report pwd.' },
    })

    expect(outcome.ok).toBe(true)
    const spawn = crew.calls.find((call) => call.method === 'spawn')
    expect(spawn?.args).not.toHaveProperty('worktree')
  })

  it('refuses an absolute path git does not list instead of creating a branch', async () => {
    const crew = fakeCrew()
    const worktrees = fakeWorktrees()
    const { ctx } = rig({ crew: crew.port, worktrees: worktrees.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: '/work/elsewhere',
      },
    })

    expect(outcome.ok ? '' : outcome.reason).toContain('not a usable worktree name')
    expect(worktrees.calls.some((call) => call.method === 'create')).toBe(false)
    expect(crew.calls).toEqual([])
  })

  it('refuses to spawn when the worktree cannot be entered', async () => {
    const crew = fakeCrew()
    const { ctx } = rig({ crew: crew.port })
    const outcome = await invoke({
      ctx,
      name: 'agent_spawn',
      input: {
        agentType: 'general-purpose',
        intent: 'work the branch',
        brief: 'Do the thing.',
        worktree: '/work',
      },
    })

    expect(outcome.ok ? '' : outcome.reason).toContain('main checkout')
    expect(crew.calls).toEqual([])
  })
})
