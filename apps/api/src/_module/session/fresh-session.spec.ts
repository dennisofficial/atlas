import { ForbiddenException } from '@nestjs/common'
import { describe, expect, it } from 'bun:test'
import { assertFreshSession, FRESH_SESSION_WINDOW_MS } from './fresh-session'

const NOW = new Date('2026-10-29T12:00:00.000Z')
const authCreatedAgo = (ms: number) => ({
  userId: 'u',
  sessionId: 's',
  email: 'u@test.local',
  sessionCreatedAt: new Date(NOW.getTime() - ms),
})
const confirmationsOf = (confirmed: boolean) => ({
  recentlyConfirmed: async () => confirmed,
})

describe('assertFreshSession', () => {
  it('accepts a session with a current confirmation even when the session is old', async () => {
    await expect(
      assertFreshSession({
        auth: authCreatedAgo(FRESH_SESSION_WINDOW_MS * 2),
        confirmations: confirmationsOf(true),
        now: NOW,
      }),
    ).resolves.toBeUndefined()
  })

  it('refuses a brand-new session that has no confirmation', async () => {
    await expect(
      assertFreshSession({
        auth: authCreatedAgo(0),
        confirmations: confirmationsOf(false),
        now: NOW,
      }),
    ).rejects.toThrow(ForbiddenException)
  })
})
