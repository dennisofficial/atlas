import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '../../control-plane'
import type { ConformanceParams } from './conformance'
import { createSessionParams, SESSION, T0, THREAD, USER } from './support'

const TITLED = 'titled'
const BRIEF = 'a needle in the haystack'

export function describeControlPlaneFirstMessageText(params: ConformanceParams): void {
  describe(`ControlPlane first message text (${params.name})`, () => {
    let plane: ControlPlane

    beforeEach(async () => {
      await params.reset()
      plane = new ControlPlane({ store: params.makeStore(), clock: () => T0 })
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      await plane.createSession(
        createSessionParams({ sessionId: TITLED, mainThreadId: 't-titled', title: 'Kept' }),
      )
      for (const sessionId of [SESSION, TITLED]) {
        await plane.post({
          sessionId,
          kind: 'message',
          payload: JSON.stringify({ text: BRIEF, via: 'operator' }),
        })
      }
    })

    const digestOf = async (args: {
      sessionId: string
      search?: string
      includeFirstMessageText?: boolean
    }) => (await plane.listSessionDigests({ userId: USER, limit: 10, ...args }))[0]

    it('leaves the text out for a titled session and keeps the message time', async () => {
      const digest = await digestOf({ sessionId: TITLED })
      expect(digest?.firstMessageText).toBeNull()
      expect(digest?.firstMessageAt).toBe(T0)
    })

    it('gives the text of an untitled session until it has a title', async () => {
      expect((await digestOf({ sessionId: SESSION }))?.firstMessageText).toBe(BRIEF)
      await plane.titleUntitledSession({ sessionId: SESSION, title: 'Named' })
      expect((await digestOf({ sessionId: SESSION }))?.firstMessageText).toBeNull()
    })

    it('gives the text of a titled session to a caller that asks for it', async () => {
      const digest = await digestOf({ sessionId: TITLED, includeFirstMessageText: true })
      expect(digest?.firstMessageText).toBe(BRIEF)
    })

    it('finds a titled session by its first message alone', async () => {
      const digest = await digestOf({ sessionId: TITLED, search: 'needle' })
      expect(digest?.firstMessageText).toBe(BRIEF)
    })

    it('counts an archived titled session by its first message alone', async () => {
      await plane.setSessionArchived({ sessionId: TITLED, archivedAt: T0 })
      expect(await plane.countSessionBuckets({ userId: USER, search: 'needle' })).toEqual({
        archived: 1,
      })
    })
  })
}
