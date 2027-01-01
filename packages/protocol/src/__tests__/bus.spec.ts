import { describe, expect, it } from 'bun:test'

import { ECloudSetting, EStepEndReason } from '@dltech/atlas-core'

import {
  PG_BACKLOG_CHANGED_CHANNEL,
  PG_CHANGE_CHANNEL,
  backlogChangedOfPayload,
  PG_CLOUD_CHANGED_CHANNEL,
  PG_PROJECTS_CHANGED_CHANNEL,
  cloudChangedOfPayload,
  projectsChangedOfPayload,
  PG_HOST_CHANGE_CHANNEL,
  PG_PRESENCE_LOCK_NAMESPACE,
  PG_WAKE_CHANNEL,
  compareFrameStamp,
  liveFrameSchema,
  type LiveFrame,
  panelHoldKey,
  ESessionChangeDomain,
  sessionChangeSchema,
  sessionLiveBufferKey,
  sessionLiveChannel,
} from '../bus'
import { EStreamBlockKind } from '../stream-constants'

describe('bus names', () => {
  it('names the postgres wake channel', () => {
    expect(PG_WAKE_CHANNEL).toBe('atlas_session_wake')
  })

  it('names the cloud changed channel', () => {
    expect(PG_CLOUD_CHANGED_CHANNEL).toBe('atlas_session_cloud_changed')
  })

  it('names the backlog changed channel and reads its payload', () => {
    expect(PG_BACKLOG_CHANGED_CHANNEL).toBe('atlas_backlog_changed')
    const change = { userId: 'u1', projectId: 'p1' }
    expect(backlogChangedOfPayload(JSON.stringify(change))).toEqual(change)
    expect(backlogChangedOfPayload('not json')).toBeUndefined()
    expect(backlogChangedOfPayload(JSON.stringify({ userId: 'u1' }))).toBeUndefined()
  })

  it('names the projects changed channel', () => {
    expect(PG_PROJECTS_CHANGED_CHANNEL).toBe('atlas_projects_changed')
  })

  it('reads a projects change payload and refuses one without a user', () => {
    expect(projectsChangedOfPayload(JSON.stringify({ userId: 'u1' }))).toEqual({ userId: 'u1' })
    expect(projectsChangedOfPayload('not json')).toBeUndefined()
    expect(projectsChangedOfPayload(JSON.stringify({ userId: '' }))).toBeUndefined()
    expect(projectsChangedOfPayload(JSON.stringify({ userId: 'u1', extra: 1 }))).toBeUndefined()
  })

  it('reads a cloud change payload', () => {
    const payload = JSON.stringify({ sessionId: 's1', settings: [ECloudSetting.McpServers] })

    expect(cloudChangedOfPayload(payload)).toEqual({
      sessionId: 's1',
      settings: [ECloudSetting.McpServers],
    })
  })

  it('refuses a cloud change payload that is not a change', () => {
    expect(cloudChangedOfPayload('not json')).toBeUndefined()
    expect(cloudChangedOfPayload(JSON.stringify({ sessionId: 's1', settings: [] }))).toBeUndefined()
    expect(
      cloudChangedOfPayload(JSON.stringify({ sessionId: 's1', settings: ['unknown'] })),
    ).toBeUndefined()
  })

  it('names the host change channel', () => {
    expect(PG_HOST_CHANGE_CHANNEL).toBe('atlas_host_change')
  })

  it('namespaces presence locks with a fixed int4 key', () => {
    expect(PG_PRESENCE_LOCK_NAMESPACE).toBe(1095060563)
    expect(Number.isInteger(PG_PRESENCE_LOCK_NAMESPACE)).toBe(true)
    expect(PG_PRESENCE_LOCK_NAMESPACE).toBeLessThanOrEqual(2 ** 31 - 1)
  })

  it('names a per-session live channel', () => {
    expect(sessionLiveChannel('session-1')).toBe('atlas:session-live:session-1')
  })

  it('names a per-session panel hold key', () => {
    expect(panelHoldKey('session-1')).toBe('atlas:panel-hold:session-1')
  })

  it('names the session change channel', () => {
    expect(PG_CHANGE_CHANNEL).toBe('atlas_session_changed')
  })

  it('parses a bare change and a full change', () => {
    expect(sessionChangeSchema.parse({ sessionId: 's' })).toEqual({ sessionId: 's' })
    expect(sessionChangeSchema.parse({ sessionId: 's', threadId: 't', headSeq: 0 })).toEqual({
      sessionId: 's',
      threadId: 't',
      headSeq: 0,
    })
  })

  it('parses a payload without domains as an untagged change', () => {
    const parsed = sessionChangeSchema.parse(
      JSON.parse('{"sessionId":"s","threadId":"t","headSeq":4}'),
    )
    expect(parsed.domains).toBeUndefined()
  })

  it('parses and round-trips the change domains', () => {
    const change = {
      sessionId: 's',
      threadId: 't',
      headSeq: 4,
      domains: [ESessionChangeDomain.Record, ESessionChangeDomain.PullRequest],
    }
    expect(sessionChangeSchema.parse(JSON.parse(JSON.stringify(change)))).toEqual(change)
    expect(
      sessionChangeSchema.parse({ sessionId: 's', domains: [ESessionChangeDomain.Worktree] }),
    ).toEqual({ sessionId: 's', domains: [ESessionChangeDomain.Worktree] })
  })

  it('rejects an unknown domain', () => {
    expect(sessionChangeSchema.safeParse({ sessionId: 's', domains: ['nope'] }).success).toBe(false)
  })

  it('rejects empty ids, negative or fractional heads and unknown keys', () => {
    expect(sessionChangeSchema.safeParse({ sessionId: '' }).success).toBe(false)
    expect(sessionChangeSchema.safeParse({ sessionId: 's', headSeq: -1 }).success).toBe(false)
    expect(sessionChangeSchema.safeParse({ sessionId: 's', headSeq: 1.5 }).success).toBe(false)
    expect(sessionChangeSchema.safeParse({ sessionId: 's', extra: 1 }).success).toBe(false)
  })

  it('keeps a worst-case payload far below the 8000 byte NOTIFY limit', () => {
    const id = 'x'.repeat(256)
    const payload = JSON.stringify({
      sessionId: id,
      threadId: id,
      headSeq: Number.MAX_SAFE_INTEGER,
    })
    expect(Buffer.byteLength(payload)).toBeLessThan(1_000)
  })

  it('names a per-session live buffer key', () => {
    expect(sessionLiveBufferKey('session-1')).toBe('atlas:session-live-buf:session-1')
  })
})

describe('step live frames', () => {
  const key = { runId: 'run-1', step: 3, attempt: 0 }

  it('parses step-start, delta and step-end', () => {
    const start: LiveFrame = { type: 'step-start', key, afterSeq: 4, at: { epoch: 2, n: 0 } }
    expect(liveFrameSchema.parse(start)).toEqual(start)
    const delta: LiveFrame = {
      type: 'delta',
      key,
      block: 'b1',
      kind: EStreamBlockKind.Reasoning,
      from: 4,
      text: 'hi',
      at: { epoch: 2, n: 1 },
    }
    expect(liveFrameSchema.parse(delta)).toEqual(delta)
    const end: LiveFrame = {
      type: 'step-end',
      key,
      reason: EStepEndReason.Aborted,
      at: { epoch: 2, n: 2 },
    }
    expect(liveFrameSchema.parse(end)).toEqual(end)
  })

  it('parses a tool-input delta with its tool name and rejects an empty one', () => {
    const delta: LiveFrame = {
      type: 'delta',
      key,
      block: 'call-1',
      kind: EStreamBlockKind.ToolInput,
      tool: 'write',
      from: 0,
      text: '{"a"',
      at: { epoch: 2, n: 1 },
    }
    expect(liveFrameSchema.parse(delta)).toEqual(delta)
    expect(liveFrameSchema.safeParse({ ...delta, tool: '' }).success).toBe(false)
  })

  it('rejects a bad kind, a bad reason, a negative offset, a bad key and unknown keys', () => {
    const delta = {
      type: 'delta',
      key,
      block: 'b1',
      kind: 'text',
      from: 0,
      text: '',
      at: { epoch: 0, n: 0 },
    }
    expect(liveFrameSchema.safeParse({ ...delta, kind: 'tool' }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ ...delta, from: -1 }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ ...delta, extra: 1 }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ ...delta, at: undefined }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ ...delta, at: { epoch: 0, n: -1 } }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ type: 'step-end', key, reason: 'done' }).success).toBe(false)
    expect(liveFrameSchema.safeParse({ type: 'step-start', key: { runId: 'r' } }).success).toBe(
      false,
    )
  })
})

describe('compareFrameStamp', () => {
  it('orders by epoch first, then n', () => {
    const cmp = (left: [number, number], right: [number, number]): number =>
      compareFrameStamp({
        left: { epoch: left[0], n: left[1] },
        right: { epoch: right[0], n: right[1] },
      })
    expect(cmp([1, 99], [2, 0])).toBeLessThan(0)
    expect(cmp([2, 0], [1, 99])).toBeGreaterThan(0)
    expect(cmp([2, 3], [2, 4])).toBeLessThan(0)
    expect(cmp([2, 3], [2, 3])).toBe(0)
  })
})
