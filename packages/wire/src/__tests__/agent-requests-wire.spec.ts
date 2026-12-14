import { describe, expect, it } from 'bun:test'

import {
  agentOutcomeWireSchema,
  EAgentStatus,
  resumeAgentParamsSchema,
  sayToAgentParamsSchema,
  stopAgentParamsSchema,
  takeBackPendingParamsSchema,
  takeBackPendingReplySchema,
} from '../index'

describe('the take-back-pending request', () => {
  it('parses its params', () => {
    expect(String(takeBackPendingParamsSchema.parse({ threadId: 'brn_cloud' }).threadId)).toBe(
      'brn_cloud',
    )
  })

  it('parses a reply with nothing to take back', () => {
    expect(takeBackPendingReplySchema.parse({ taken: null })).toEqual({ taken: null })
  })

  it('parses a reply carrying the taken message with its attachments and context', () => {
    const reply = {
      taken: {
        text: 'actually, do X',
        images: [{ path: '/tmp/shot.png', mediaType: 'image/png', data: 'aGVsbG8=' }],
        files: [{ path: '/tmp/a.txt', mediaType: 'text/plain', data: 'aGk=', filename: 'a.txt' }],
        context: [{ type: 'context-loaded', slot: 'skill', key: 'commit', content: 'prose' }],
      },
    }

    expect(takeBackPendingReplySchema.parse(reply)).toEqual(reply)
  })

  it('drops a reply whose taken message has no text', () => {
    expect(takeBackPendingReplySchema.safeParse({ taken: { images: [], files: [] } }).success).toBe(
      false,
    )
  })
})

describe('the agent-steer params', () => {
  it('keep a say-to-agent carrying text, images and files like a send would', () => {
    const params = {
      threadId: 'brn_main',
      agentId: 'brn_child',
      text: 'keep the commits conventional',
      images: [{ path: '/tmp/shot.png', mediaType: 'image/png', data: 'aGVsbG8=' }],
      files: [{ path: '/tmp/note.md', mediaType: 'text/markdown', data: 'aGVsbG8=' }],
    }

    expect(JSON.stringify(sayToAgentParamsSchema.parse(params))).toBe(JSON.stringify(params))
  })

  it('reject a say-to-agent whose text is missing — a steer must carry the message', () => {
    const params = { threadId: 'brn_main', agentId: 'brn_child' }

    expect(sayToAgentParamsSchema.safeParse(params).success).toBe(false)
  })

  it('reject a resume or stop request that names no agent', () => {
    expect(resumeAgentParamsSchema.safeParse({ threadId: 'brn_main' }).success).toBe(false)
    expect(stopAgentParamsSchema.safeParse({ threadId: 'brn_main' }).success).toBe(false)
  })
})

describe('the agent outcome reply', () => {
  it('parses a successful outcome with the agent snapshot the roster already carries', () => {
    const parsed = agentOutcomeWireSchema.parse({
      ok: true,
      snapshot: {
        agentId: 'brn_child',
        spawnedBy: 'brn_main',
        agentType: 'explore',
        intent: 'map the registry',
        status: EAgentStatus.Running,
        turns: 3,
        toolCalls: 9,
        startedAt: '2026-10-02T20:00:00.000Z',
      },
    })

    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(String(parsed.snapshot.agentId)).toBe('brn_child')
      expect(parsed.snapshot.turns).toBe(3)
      expect(parsed.snapshot.lastTool).toBeUndefined()
    }
  })

  it("round-trips a refusal with the registry's prose reason unchanged", () => {
    const outcome = { ok: false as const, reason: 'agent brn_child is already taking a step' }

    expect(agentOutcomeWireSchema.parse(outcome)).toEqual(outcome)
  })

  it('rejects an outcome that claims success without the snapshot', () => {
    expect(agentOutcomeWireSchema.safeParse({ ok: true, reason: 'fine' }).success).toBe(false)
    expect(agentOutcomeWireSchema.safeParse({ ok: false }).success).toBe(false)
  })
})
