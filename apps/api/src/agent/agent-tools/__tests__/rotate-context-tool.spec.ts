import { describe, expect, it } from 'bun:test'

import { EToolEffect, toThreadId } from '@dltech/atlas-core'

import { ROTATE_CONTEXT_MODEL_TEXT, RotateContextTool } from '../rotate-context-tool'

const tool = new RotateContextTool()

const invoke = (input: unknown): Promise<{ ok: boolean; [key: string]: unknown }> =>
  tool.invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'key-1',
    projectDirectory: '/work/repo',
    activeWorktree: undefined,
    threadId: toThreadId('thr_1'),
  }) as Promise<{ ok: boolean; [key: string]: unknown }>

describe('RotateContextTool', () => {
  it('is the read-only rotate_context tool', () => {
    expect(tool.name).toBe('rotate_context')
    expect(tool.effect).toBe(EToolEffect.Read)
  })

  it('accepts a call without instructions', async () => {
    const outcome = await invoke({})

    expect(outcome.ok).toBe(true)
    expect(outcome.modelText).toBe(ROTATE_CONTEXT_MODEL_TEXT)
  })

  it('accepts instructions for the brief', async () => {
    const outcome = await invoke({ instructions: 'Keep the failing test names.' })

    expect(outcome.ok).toBe(true)
    expect(outcome.modelText).toBe(ROTATE_CONTEXT_MODEL_TEXT)
  })

  it('accepts long instructions', async () => {
    const outcome = await invoke({ instructions: 'x'.repeat(20_000) })

    expect(outcome.ok).toBe(true)
  })

  it('refuses an unknown field', async () => {
    const outcome = await invoke({ brief: 'mine' })

    expect(outcome.ok).toBe(false)
  })

  it('keeps work in place and asks for a verified save before rotating', () => {
    expect(tool.description).toContain('Your files, branch, task list, running shells')
    expect(tool.description).toContain('Answer pending questions first')
    expect(tool.description).toContain('check that the save succeeded')
    expect(tool.description).toContain('$ATLAS_CONTEXT_DIR')
  })

  it('rotates between requests, not between task-list items', () => {
    expect(tool.description).toContain('Call it only after a context notice')
    expect(tool.description).toContain(
      'the whole current request is delivered and you start a different request',
    )
    expect(tool.description).toContain('A completed task-list item')
    expect(tool.description).toContain('so do not call it for them')
  })

  it('lets a sub-agent rotate between two pieces of its brief', () => {
    expect(tool.description).toContain('A sub-agent has one brief')
    expect(tool.description).toContain('after the piece of work it is on, before the next piece')
    expect(tool.description).toContain('Any other thread calls it only in two cases')
  })

  it('allows the end of a task or a step when the limit is close', () => {
    const [, limit = ''] = tool.description.split('a notice says the limit is close')

    expect(limit).toContain('finish the current task and its checks, then call it')
    expect(limit).toContain('at the end of the current step')
  })

  it('puts a notice to rotate now above the current task', () => {
    expect(tool.description).toContain(
      'If a notice says to rotate now, finish only the current step, then call it',
    )
  })
})
