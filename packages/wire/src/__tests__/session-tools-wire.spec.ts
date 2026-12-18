import { describe, expect, it } from 'bun:test'

import { EChangeScope, readGitChangesParamsSchema, serviceSnapshotWireSchema } from '../index'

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
