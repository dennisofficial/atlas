import { describe, expect, it } from 'bun:test'

import {
  killShellReplySchema,
  readShellOutputParamsSchema,
  setThreadModelParamsSchema,
} from '../index'

describe('the set-thread-model params', () => {
  it('keep retarget true, false and omitted exactly as sent', () => {
    const model = { ref: 'anthropic/claude-opus-5', effort: 'high' }
    const requests = [
      { threadId: 'thread-1', model },
      { threadId: 'thread-1', model, retarget: true },
      { threadId: 'thread-1', model, retarget: false },
    ]

    for (const params of requests) {
      expect(JSON.stringify(setThreadModelParamsSchema.parse(params))).toBe(JSON.stringify(params))
    }
  })

  it('reject a retarget that is not a boolean', () => {
    const params = {
      threadId: 'thread-1',
      model: { ref: 'anthropic/claude-opus-5', effort: 'high' },
      retarget: 'yes',
    }

    expect(setThreadModelParamsSchema.safeParse(params).success).toBe(false)
  })
})

describe('the process-control ops', () => {
  const shell = {
    shellId: 'shell-1',
    threadId: 'thread-1',
    command: 'bun run dev',
    description: 'dev server',
    status: 'running',
    startedAt: '2026-10-28T10:00:00.000Z',
    lastOutputAt: '2026-10-28T10:00:01.000Z',
    totalCharacters: 12,
    awaitingInput: false,
  }

  it('rejects a shell-output read whose character budget is not positive', () => {
    const params = { threadId: 'thread-1', shellId: 'shell-1' }

    expect(readShellOutputParamsSchema.safeParse({ ...params, characters: 0 }).success).toBe(false)
    expect(readShellOutputParamsSchema.safeParse({ ...params, characters: 1 }).success).toBe(true)
  })

  it('accepts both arms of a kill reply and refuses an ok arm without a snapshot', () => {
    expect(killShellReplySchema.safeParse({ ok: true, snapshot: shell }).success).toBe(true)
    expect(killShellReplySchema.safeParse({ ok: false, reason: 'gone' }).success).toBe(true)
    expect(killShellReplySchema.safeParse({ ok: true }).success).toBe(false)
  })
})
