import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogActor, EBacklogState, EPublisher } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { EBacklogRoutineWord } from '@dltech/atlas-plugin-sdk'
import { INBOX_KIND_MESSAGE, inboxMessageSchema } from '@dltech/atlas-protocol'

import { localBacklogOf } from '../local-backlog-control'

const USER = 'usr_1'
const PROJECT = 'prj_1'
const SCOPE = { userId: USER, projectId: PROJECT }
const ROUTINE = 'rtn_sweep'
const NOW = '2027-01-01T10:00:00.000Z'

describe('localBacklogOf', () => {
  const database = useTestDatabase()
  const { db } = database()
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  const control = localBacklogOf({ db, plane })

  const openSession = async (args: {
    sessionId: string
    projectId?: string | null
    routineId?: string
  }): Promise<string> => {
    const threadId = `${args.sessionId}-thread`
    await plane.createSession({
      sessionId: args.sessionId,
      userId: USER,
      projectId: args.projectId === undefined ? PROJECT : args.projectId,
      title: `Title ${args.sessionId}`,
      mainThreadId: threadId,
      routineId: args.routineId,
    })
    return threadId
  }

  const addRoutine = (routineId: string) =>
    plane.createRoutine({
      routineId,
      userId: USER,
      projectId: PROJECT,
      name: 'Sweep',
      prompt: 'look for work',
      cron: '0 5 * * *',
      timezone: 'UTC',
      once: false,
      enabled: true,
      modelRef: null,
      modelEffort: null,
      modelFast: null,
      publisher: EPublisher.Operator,
      jobKind: null,
      nextRunAt: NOW,
      lastRunAt: null,
      lastSessionId: null,
      createdAt: NOW,
      updatedAt: NOW,
    })

  const add = (args: { threadId: string; title: string; routine?: string; stepKey?: string }) =>
    control.add({ ...args, problem: `${args.title} is wrong` })

  const titlesOf = async (args: { threadId: string; routine?: string }) =>
    (await control.list(args)).items.map((item) => item.title)

  beforeEach(async () => {
    await seedUser({ db, id: USER })
    await db.orm.public.Project.create({
      id: PROJECT,
      name: 'Atlas',
      ownerUserId: USER,
      createdById: USER,
      repo: null,
    })
  })

  it('adds one item when an add runs twice with the same step key', async () => {
    const threadId = await openSession({ sessionId: 'one' })
    const call = { threadId, title: 'Flaky spec', stepKey: 'call-1.backlog.add' }

    const first = await add(call)
    const replay = await add(call)

    expect(replay.number).toBe(first.number)
    expect(await titlesOf({ threadId })).toEqual(['Flaky spec'])
  })

  it('tells the second session which session has the item', async () => {
    const first = await openSession({ sessionId: 'one' })
    const second = await openSession({ sessionId: 'two' })
    const { number } = await add({ threadId: first, title: 'Flaky spec' })

    const claimed = await control.claim({ threadId: first, number, area: ['apps/api'] })
    const refused = await control.claim({ threadId: second, number, area: ['apps/web'] })

    expect(claimed).toMatchObject({ ok: true, item: { sessionId: 'one', area: ['apps/api'] } })
    expect(refused).toMatchObject({
      ok: false,
      holder: { sessionId: 'one', title: 'Title one' },
    })
    expect(refused.item.sessionId).toBe('one')
  })

  it('repeats a refused claim on a replay, and decides again on a new call', async () => {
    const first = await openSession({ sessionId: 'one' })
    const second = await openSession({ sessionId: 'two' })
    const { number } = await add({ threadId: first, title: 'Flaky spec' })
    await control.claim({ threadId: first, number, area: ['apps/api'] })
    const call = { threadId: second, number, area: ['apps/web'] }

    const refused = await control.claim({ ...call, stepKey: 'call-1.backlog.claim' })
    await control.release({ threadId: first, number })
    const replay = await control.claim({ ...call, stepKey: 'call-1.backlog.claim' })
    const held = (await control.read({ threadId: second, number })).item.sessionId
    const again = await control.claim({ ...call, stepKey: 'call-2.backlog.claim' })

    expect(refused.ok).toBe(false)
    expect(replay).toEqual(refused)
    expect(held).toBeNull()
    expect(again).toMatchObject({ ok: true, item: { sessionId: 'two' } })
  })

  it('claims for the session when a nested thread calls', async () => {
    const main = await openSession({ sessionId: 'one' })
    await db.orm.public.Thread.create({
      id: 'nested',
      sessionId: 'one',
      headSeq: 0,
      headHash: '',
      visibility: 'visible',
      createdAt: new Date(NOW),
    })
    const { number } = await add({ threadId: main, title: 'Flaky spec' })

    const claimed = await control.claim({ threadId: 'nested', number, area: ['apps/api'] })

    expect(claimed).toMatchObject({ ok: true, item: { sessionId: 'one' } })
  })

  it('defaults to the routine of the run for list and add', async () => {
    await addRoutine(ROUTINE)
    const plain = await openSession({ sessionId: 'plain' })
    const run = await openSession({ sessionId: 'run', routineId: ROUTINE })

    const loose = await add({ threadId: plain, title: 'loose' })
    const swept = await add({ threadId: run, title: 'swept' })

    expect(loose.routineId).toBeNull()
    expect(swept.routineId).toBe(ROUTINE)
    expect(await titlesOf({ threadId: run })).toEqual(['swept'])
    expect(await titlesOf({ threadId: run, routine: EBacklogRoutineWord.All })).toEqual([
      'loose',
      'swept',
    ])
    expect(await titlesOf({ threadId: run, routine: EBacklogRoutineWord.None })).toEqual(['loose'])
    expect(await titlesOf({ threadId: plain })).toEqual(['loose', 'swept'])
    expect(await titlesOf({ threadId: plain, routine: ROUTINE })).toEqual(['swept'])
    expect((await control.list({ threadId: run })).scope).toEqual({
      routineId: ROUTINE,
      name: 'Sweep',
    })
  })

  it('lets a run add an item with no routine', async () => {
    await addRoutine(ROUTINE)
    const run = await openSession({ sessionId: 'run', routineId: ROUTINE })

    const item = await add({ threadId: run, title: 'loose', routine: EBacklogRoutineWord.None })

    expect(item.routineId).toBeNull()
  })

  it('ignores the routine of a run after the routine is deleted', async () => {
    await addRoutine(ROUTINE)
    const run = await openSession({ sessionId: 'run', routineId: ROUTINE })
    await plane.deleteRoutine({ routineId: ROUTINE, userId: USER })

    const item = await add({ threadId: run, title: 'after' })

    expect(item.routineId).toBeNull()
    expect((await control.list({ threadId: run })).scope).toBeNull()
    await expect(control.list({ threadId: run, routine: ROUTINE })).rejects.toThrow(
      `this project has no routine ${ROUTINE}`,
    )
  })

  it('searches dropped items when a query has no states', async () => {
    const threadId = await openSession({ sessionId: 'one' })
    const { number } = await add({ threadId, title: 'Flaky spec' })
    await control.update({
      threadId,
      number,
      to: { state: EBacklogState.Dropped, reason: 'the spec is correct' },
    })

    expect((await control.list({ threadId })).items).toEqual([])
    expect((await control.list({ threadId, query: 'flaky' })).items).toMatchObject([
      { number, state: EBacklogState.Dropped, reason: 'the spec is correct' },
    ])
  })

  it('keeps the report of an item and what its drop depends on', async () => {
    const threadId = await openSession({ sessionId: 'one' })
    const basis = { commit: 'c4fe593f9', files: ['apps/web/src/theme.ts'] }
    const item = await control.add({
      threadId,
      title: 'Old tokens',
      problem: 'Nothing should read them.',
      report: '## Readers',
    })
    await control.update({
      threadId,
      number: item.number,
      to: { state: EBacklogState.Dropped, reason: 'the widgets read them', basis },
    })

    const { item: read } = await control.read({ threadId, number: item.number })
    expect(read).toMatchObject({ report: '## Readers', basis })
  })

  it('shows the answer of the operator after an ask', async () => {
    const threadId = await openSession({ sessionId: 'asker' })
    const { number } = await add({ threadId, title: 'Old table' })
    await control.claim({ threadId, number, area: ['packages/db'] })

    const asked = await control.ask({
      threadId,
      number,
      question: 'Drop the table?',
      options: ['Drop it', 'Keep it'],
      recommended: 'Drop it',
      why: 'nothing reads it',
    })
    expect(asked).toMatchObject({
      ok: true,
      item: { state: EBacklogState.NeedsDecision, sessionId: null },
    })

    const askedAt = (await control.read({ threadId, number })).item.decision?.askedAt ?? ''
    await plane.backlog.answer({
      scope: SCOPE,
      by: { kind: EBacklogActor.Operator },
      request: {
        number,
        askedAt,
        answer: { option: 'Keep it' },
        fresh: { sessionId: 'fresh', mainThreadId: 'fresh-thread' },
      },
    })

    const read = await control.read({ threadId, number })
    expect(read.item.decision?.answer).toMatchObject({ option: 'Keep it' })
    const inbox = await plane.readInbox({
      sessionId: 'asker',
      afterId: 0,
      limit: 20,
      forThread: null,
    })
    const messages = inbox
      .filter((entry) => entry.kind === INBOX_KIND_MESSAGE)
      .map((entry) => inboxMessageSchema.parse(JSON.parse(entry.payload)).text)
    expect(messages.join('\n')).toContain('Keep it')
  })

  it('refuses a session with no project', async () => {
    const threadId = await openSession({ sessionId: 'loose', projectId: null })

    await expect(control.list({ threadId })).rejects.toThrow('has no Atlas Cloud project')
    await expect(add({ threadId, title: 'nowhere' })).rejects.toThrow('has no Atlas Cloud project')
  })

  it('refuses an item number that does not exist', async () => {
    const threadId = await openSession({ sessionId: 'one' })

    await expect(control.read({ threadId, number: 99 })).rejects.toThrow('99')
  })
})
