import { describe, expect, it } from 'bun:test'

import {
  EChangeScope,
  pendingEditReplySchema,
  readGitChangesParamsSchema,
  serviceSnapshotWireSchema,
  updatePendingParamsSchema,
} from '../index'

describe('git changes wire', () => {
  it('accepts exactly the three scopes', () => {
    for (const scope of Object.values(EChangeScope)) {
      expect(readGitChangesParamsSchema.safeParse({ scope }).success).toBe(true)
    }
    expect(Object.values(EChangeScope).map(String)).toEqual(['all', 'uncommitted', 'last-commit'])
    expect(readGitChangesParamsSchema.safeParse({ scope: 'staged' }).success).toBe(false)
    expect(String(EChangeScope.LastCommit)).toBe('last-commit')
  })
})

describe('pending edit wire', () => {
  it('wants a thread, an id and non-empty text to update', () => {
    expect(
      updatePendingParamsSchema.safeParse({ threadId: 't', id: 'pending-1', text: 'x' }).success,
    ).toBe(true)
    expect(
      updatePendingParamsSchema.safeParse({ threadId: 't', id: 'pending-1', text: '' }).success,
    ).toBe(false)
    expect(pendingEditReplySchema.safeParse({ outcome: 'reserved' }).success).toBe(true)
  })
})

describe('service snapshot exposure', () => {
  it('keeps the exposure a service start returned', () => {
    const exposure = { containerPort: 3000, hostPort: 3000, url: 'https://x.test' }
    const parsed = serviceSnapshotWireSchema.parse({
      serviceId: 'svc_1',
      command: 'bun dev',
      description: 'dev server',
      status: 'running',
      logPath: '/tmp/log',
      startedAt: '2026-10-26T00:00:00.000Z',
      exposure,
    })
    expect(parsed.exposure).toEqual(exposure)
  })
})
