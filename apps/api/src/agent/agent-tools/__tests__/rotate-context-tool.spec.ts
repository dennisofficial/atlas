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

  it('refuses instructions over 2000 characters', async () => {
    const outcome = await invoke({ instructions: 'x'.repeat(2001) })

    expect(outcome.ok).toBe(false)
  })

  it('refuses an unknown field', async () => {
    const outcome = await invoke({ brief: 'mine' })

    expect(outcome.ok).toBe(false)
  })

  it('says what stays and when to use it', () => {
    expect(tool.description).toContain('Your files, branch, task list, running shells')
    expect(tool.description).toContain('at a natural break')
  })
})
