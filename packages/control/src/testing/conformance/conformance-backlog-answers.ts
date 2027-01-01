import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogRefusal,
  EBacklogState,
  EPublisher,
} from '@dltech/atlas-core'

import { BacklogInvalidError } from '../../errors'
import { backlogHelpers, backlogRoutine, OPERATOR, SCOPE, sessionActor } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { makeHarness, PROJECT, T0, type Harness } from './support'

const question = {
  question: 'Delete the exporter?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'nobody reads it',
}

export function describeControlPlaneBacklogAnswers(params: ConformanceParams): void {
  describe(`ControlPlane backlog answers (${params.name})`, () => {
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      plane = makeHarness(params.makeStore()).plane
      backlog = backlogHelpers(plane)
      await plane.createRoutine(backlogRoutine('sweep'))
      await backlog.add('first', { routineId: 'sweep' })
      await backlog.openSession('asker', { routineId: 'sweep' })
      await backlog.claim(1, 'asker', ['apps/web'])
    })

    const askAs = (sessionId: string) =>
      backlog.change(1, { type: EBacklogChange.Ask, question }, sessionActor(sessionId))

    const askedAt = async (): Promise<string> =>
      (await backlog.read(1)).item.decision?.askedAt ?? ''

    const answerAt = async (args: { askedAt: string; option?: string; text?: string }) =>
      plane.backlog.answer({
        scope: SCOPE,
        by: OPERATOR,
        request: {
          number: 1,
          askedAt: args.askedAt,
          answer: { option: args.option, text: args.text },
          fresh: { sessionId: `fresh-${crypto.randomUUID()}`, mainThreadId: crypto.randomUUID() },
        },
      })

    const answer = async (option = 'Yes') => answerAt({ askedAt: await askedAt(), option })

    it('sends the answer to the session that asked, which holds the item again', async () => {
      await askAs('asker')
      const { outcome, delivery } = await answer()
      expect(delivery).toMatchObject({ sessionId: 'asker', restoredSessionIds: [] })
      expect(outcome).toMatchObject({
        ok: true,
        item: {
          state: EBacklogState.InProgress,
          sessionId: 'asker',
          area: ['apps/web'],
          decision: { answer: { option: 'Yes' } },
        },
      })
      const messages = await backlog.messages('asker')
      expect(messages).toHaveLength(1)
      expect(messages[0]).toContain('My answer: Yes')
      expect(messages[0]).toContain('This session holds the item.')
    })

    it('acts once on an answer that is sent twice, also at the same time', async () => {
      await askAs('asker')
      const at = await askedAt()
      const sent = await Promise.all([
        answerAt({ askedAt: at, option: 'Yes' }),
        answerAt({ askedAt: at, option: 'Yes' }),
      ])
      await answerAt({ askedAt: at, option: 'Yes' })
      expect(sent.every(({ outcome }) => outcome.ok)).toBe(true)
      expect(sent.filter(({ delivery }) => delivery !== null)).toHaveLength(1)
      expect(await backlog.messages('asker')).toHaveLength(1)
      const other = await answerAt({ askedAt: at, option: 'No' })
      expect(other.outcome).toMatchObject({ ok: false, refusal: EBacklogRefusal.NotAsked })
      expect(await backlog.messages('asker')).toHaveLength(1)
    })

    it('restores an archived session once and gives it the answer', async () => {
      await askAs('asker')
      await plane.setSessionArchived({ sessionId: 'asker', archivedAt: T0 })
      const at = await askedAt()
      const sent = await Promise.all([
        answerAt({ askedAt: at, option: 'Yes' }),
        answerAt({ askedAt: at, option: 'Yes' }),
      ])
      expect(sent.map(({ delivery }) => delivery?.restoredSessionIds).filter(Boolean)).toEqual([
        ['asker'],
      ])
      expect((await plane.readSession({ sessionId: 'asker' }))?.archivedAt).toBeNull()
      expect((await backlog.read(1)).item.sessionId).toBe('asker')
      expect(await backlog.messages('asker')).toHaveLength(1)
    })

    it('starts a new run of the routine when the session is gone', async () => {
      await askAs('asker')
      await params.forgetSession('asker')
      const { delivery } = await answer()
      const sessionId = delivery?.sessionId ?? ''
      expect(sessionId).toStartWith('fresh-')
      expect(await plane.readSession({ sessionId })).toMatchObject({
        routineId: 'sweep',
        projectId: PROJECT,
      })
      const messages = await backlog.messages(sessionId)
      expect(messages).toHaveLength(1)
      for (const part of ['#1: first', 'first is wrong', 'My answer: Yes']) {
        expect(messages[0]).toContain(part)
      }
      expect((await backlog.read(1)).item.sessionId).toBe(sessionId)
    })

    it('publishes the new run the way its routine publishes', async () => {
      await plane.updateRoutine({
        routineId: 'sweep',
        userId: SCOPE.userId,
        patch: { publisher: EPublisher.AtlasBot },
        at: T0,
      })
      await askAs('asker')
      await params.forgetSession('asker')
      const { delivery } = await answer()
      const sessionId = delivery?.sessionId ?? ''
      expect(await plane.readSession({ sessionId })).toMatchObject({
        publisher: EPublisher.AtlasBot,
      })
    })

    it('still delivers the answer when another session works in the same files', async () => {
      await askAs('asker')
      await backlog.add('second')
      await backlog.openSession('other')
      await backlog.claim(2, 'other', ['apps/web/src'])
      const { outcome } = await answer()
      expect(outcome).toMatchObject({
        ok: true,
        item: { state: EBacklogState.Found, sessionId: null },
      })
      const [message] = await backlog.messages('asker')
      expect(message).toContain('My answer: Yes')
      expect(message).toContain('does not hold the item')
      expect(message).toContain('Claim it before you work on it')
      expect((await answer('No')).outcome).toMatchObject({ refusal: EBacklogRefusal.NotAsked })
      expect(await backlog.messages('asker')).toHaveLength(1)
    })

    it('refuses an answer to an older question, and a wrong option wakes nobody', async () => {
      await askAs('asker')
      await plane.setSessionArchived({ sessionId: 'asker', archivedAt: T0 })
      await expect(answerAt({ askedAt: 'earlier', option: 'Yes' })).rejects.toThrow(
        BacklogInvalidError,
      )
      expect((await answer('Maybe')).outcome).toMatchObject({
        ok: false,
        refusal: EBacklogRefusal.UnknownOption,
      })
      expect((await plane.readSession({ sessionId: 'asker' }))?.archivedAt).toBe(T0)
      expect((await backlog.read(1)).item.state).toBe(EBacklogState.NeedsDecision)
    })

    it('links the sessions that found, asked about and worked on the item', async () => {
      await plane.backlog.add({
        ...SCOPE,
        by: sessionActor('asker'),
        draft: { title: 'second', routineId: null, problem: 'wrong', evidence: '' },
      })
      await backlog.openSession('worker')
      await backlog.claim(2, 'worker')
      await backlog.change(2, { type: EBacklogChange.Ask, question }, sessionActor('worker'))
      const { item, entries } = await backlog.read(2)
      expect(item.sessions).toEqual({
        found: { sessionId: 'asker', title: 'Title asker' },
        asked: { sessionId: 'worker', title: 'Title worker' },
        worked: { sessionId: 'worker', title: 'Title worker' },
      })
      expect(entries.at(-1)?.kind).toBe(EBacklogEntryKind.Asked)
    })

    it('lists the open decisions of every project of the user and of nobody else', async () => {
      const second = { ...SCOPE, projectId: 'project-2' }
      await params.seedProject({ projectId: second.projectId, name: 'Runbox' })
      await plane.backlog.add({
        ...second,
        by: OPERATOR,
        draft: { title: 'elsewhere', routineId: null, problem: 'wrong', evidence: '' },
      })
      await plane.backlog.change({
        ...second,
        by: OPERATOR,
        number: 1,
        changes: [{ type: EBacklogChange.Ask, question }],
      })
      await askAs('asker')
      const open = async (userId: string) =>
        (await plane.backlog.decisions({ userId })).items
          .map((item) => `${item.projectName}: ${item.title}`)
          .sort()
      expect(await open(SCOPE.userId)).toEqual(['Atlas: first', 'Runbox: elsewhere'])
      expect(await open('user-2')).toEqual([])
      await answer()
      expect(await open(SCOPE.userId)).toEqual(['Runbox: elsewhere'])
    })
  })
}
