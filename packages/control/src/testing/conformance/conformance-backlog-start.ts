import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogRefusal,
  EBacklogState,
} from '@dltech/atlas-core'

import { backlogHelpers, OPERATOR, SCOPE } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { makeHarness, PROJECT, T0, type Harness } from './support'

const question = {
  question: 'Delete it?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'nobody reads it',
}

export function describeControlPlaneBacklogStart(params: ConformanceParams): void {
  describe(`ControlPlane backlog start and announcements (${params.name})`, () => {
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      plane = makeHarness(params.makeStore()).plane
      backlog = backlogHelpers(plane)
      await backlog.add('first', { evidence: 'a.ts:1' })
    })

    const start = (sessionId: string, text?: string) =>
      plane.backlog.start({
        scope: SCOPE,
        by: OPERATOR,
        request: { number: 1, sessionId, mainThreadId: `${sessionId}-thread`, text },
      })

    const talk = (sessionId: string, text: string) =>
      plane.backlog.talk({
        scope: SCOPE,
        by: OPERATOR,
        request: { number: 1, sessionId, mainThreadId: `${sessionId}-thread`, text },
      })

    it('creates a session that holds the item and has it as its first message', async () => {
      const { outcome } = await start('s1', 'Keep it small.')
      expect(outcome).toMatchObject({
        ok: true,
        item: { state: EBacklogState.InProgress, sessionId: 's1', holderTitle: 'first' },
      })
      const [text] = await backlog.messages('s1')
      for (const part of ['#1: first', 'first is wrong', 'a.ts:1', 'Keep it small.']) {
        expect(text).toContain(part)
      }
      expect((await backlog.read(1)).entries.at(-1)).toMatchObject({
        kind: EBacklogEntryKind.Claimed,
        sessionId: 's1',
      })
    })

    it('talks about a question without claiming the item, and links the session', async () => {
      await backlog.change(1, { type: EBacklogChange.Ask, question })
      expect((await start('s1')).outcome).toMatchObject({ refusal: EBacklogRefusal.Undecided })
      const { outcome } = await talk('s2', 'Why is this wrong?')
      expect(outcome).toMatchObject({
        ok: true,
        item: {
          state: EBacklogState.NeedsDecision,
          sessionId: null,
          sessions: { worked: { sessionId: 's2', title: 'first' } },
        },
      })
      const [text] = await backlog.messages('s2')
      expect(text).toContain('Why is this wrong?')
      expect(text).toContain('Open question: Delete it?')
    })

    it('creates no session when the item is held', async () => {
      await start('s1')
      const { outcome, modelRef } = await start('s2')
      expect(outcome).toMatchObject({
        ok: false,
        refusal: EBacklogRefusal.Held,
        holder: { sessionId: 's1' },
      })
      expect(modelRef).toBeNull()
      expect(await plane.readSession({ sessionId: 's2' })).toBeUndefined()
    })

    it('announces every write, the end of a claim included, and no refusal or read', async () => {
      const heard = () => params.backlogChanges(PROJECT)
      expect(await heard()).toBe(1)
      await backlog.openSession('a')
      await backlog.claim(1, 'a')
      expect(await heard()).toBe(2)
      await backlog.claim(1, 'a')
      await backlog.openSession('b')
      await backlog.claim(1, 'b')
      await backlog.read(1)
      await plane.backlog.list(SCOPE)
      expect(await heard()).toBe(2)
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: T0 })
      expect(await heard()).toBe(3)
    })
  })
}
