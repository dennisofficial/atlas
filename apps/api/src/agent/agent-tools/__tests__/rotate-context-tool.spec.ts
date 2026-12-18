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

  it('rotates only between tasks, after the work in flight is finished', () => {
    expect(tool.description).toContain('Use only between tasks')
    expect(tool.description).toContain('all work in flight is finished')
    expect(tool.description).toContain('after you mark a task-list item completed')
    expect(tool.description).toContain('Never call it in the middle of a task or a check')
  })
})
