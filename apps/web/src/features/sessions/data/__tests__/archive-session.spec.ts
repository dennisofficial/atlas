import { describe, expect, it } from 'bun:test'

import { archiveSessionWithBrowser } from '../archive-session'

const SESSION_ID = 'session-browser'

describe('archiveSessionWithBrowser', () => {
  it('releases native pages only after the session archive succeeds', async () => {
    const calls: string[] = []
    const result = await archiveSessionWithBrowser({
      sessionId: SESSION_ID,
      archived: true,
      archive: async () => {
        calls.push('archive')
        return { archived: true }
      },
      closeBrowser: async ({ sessionId }) => {
        calls.push(`close:${sessionId}`)
        return true
      },
    })
    expect(calls).toEqual(['archive', `close:${SESSION_ID}`])
    expect(result).toEqual({ archived: true })
  })

  it('preserves a restored session browser and does not release after an archive failure', async () => {
    const released: string[] = []
    const closeBrowser = async ({ sessionId }: { sessionId: string }) => {
      released.push(sessionId)
      return true
    }
    await archiveSessionWithBrowser({
      sessionId: SESSION_ID,
      archived: false,
      archive: async () => ({ archived: false }),
      closeBrowser,
    })
    await expect(
      archiveSessionWithBrowser({
        sessionId: SESSION_ID,
        archived: true,
        archive: async () => {
          throw new Error('archive refused')
        },
        closeBrowser,
      }),
    ).rejects.toThrow('archive refused')
    expect(released).toEqual([])
  })
})
