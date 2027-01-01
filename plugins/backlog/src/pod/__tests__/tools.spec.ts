import { describe, expect, it } from 'bun:test'
import {
  EBacklogActor,
  EBacklogEntryKind,
  EBacklogRefusal,
  EBacklogState,
  EToolEffect,
} from '@dltech/atlas-core'

import { backlogPod } from '..'
import { entryRow, fakeBacklog, invoke, itemRow, rig, textOf, toolOf } from './support'

const ask = {
  action: 'ask',
  item: 12,
  question: 'Delete the old path?',
  options: ['Delete it', 'Keep it'],
  recommended: 'Delete it',
  why: 'nothing calls it',
}

describe('the backlog tool', () => {
  it('declares one tool, which no child is denied', () => {
    const { ctx } = rig()
    expect(backlogPod.tools?.(ctx).map((tool) => tool.name)).toEqual(['backlog'])
    expect(backlogPod.childDeny).toBeUndefined()
  })

  it('writes, and only the two read actions are concurrency safe', () => {
    const tool = toolOf(rig().ctx)
    expect(tool.effect).toBe(EToolEffect.Write)
    expect(tool.isConcurrencySafe?.({ action: 'list' })).toBe(true)
    expect(tool.isConcurrencySafe?.({ action: 'read' })).toBe(true)
    for (const action of ['add', 'update', 'claim', 'release', 'ask']) {
      expect(tool.isConcurrencySafe?.({ action })).toBe(false)
    }
  })

  it('names every action and the rules an agent needs, within the house limit', () => {
    const { description } = toolOf(rig().ctx)
    expect(description.length).toBeLessThanOrEqual(1_200)
    for (const action of ['list', 'read', 'add', 'update', 'claim', 'release', 'ask']) {
      expect(description).toContain(`- ${action}`)
    }
    expect(description).toContain('Search first')
    expect(description).toContain('path:line')
    expect(description).toContain('files or folders you will change')
    expect(description).toContain('with its reason')
    expect(description).toContain('arrives as a message in the main thread of this session')
  })

  it('list passes the search on and shows who holds what', async () => {
    const held = itemRow({
      state: EBacklogState.InProgress,
      sessionId: 'sess-2',
      holderTitle: 'Fix retries',
      area: ['packages/host'],
    })
    const dropped = itemRow({
      number: 3,
      title: 'Slow boot',
      state: EBacklogState.Dropped,
      reason: 'not reproducible',
    })
    const fake = fakeBacklog({ items: [held, dropped] })
    const outcome = await invoke({
      ctx: rig(fake.port).ctx,
      input: { action: 'list', query: 'retry', routine: 'all' },
    })

    expect(fake.calls).toEqual([{ action: 'list', input: { query: 'retry', routine: 'all' } }])
    expect(textOf(outcome)).toBe(
      [
        'Backlog of this project: 2 items.',
        '#12 [in-progress] Retry loses the queue | held by session "Fix retries" (sess-2) | area: packages/host',
        '#3 [dropped] Slow boot | dropped: not reproducible',
      ].join('\n'),
    )
  })

  it('list says which routine it shows and how to see the rest', async () => {
    const fake = fakeBacklog({ items: [], scope: { routineId: 'r1', name: 'Nightly' } })
    const outcome = await invoke({ ctx: rig(fake.port).ctx, input: { action: 'list' } })

    expect(textOf(outcome)).toBe(
      'No open item in the backlog of routine "Nightly" (r1). Pass routine "all" to see every item of the project.',
    )
  })

  it('read shows the evidence, the decision with its answer, the sessions and the history', async () => {
    const item = itemRow({
      decision: {
        question: 'Delete it?',
        options: ['Yes', 'No'],
        recommended: 'Yes',
        why: 'unused',
        askedAt: '2027-01-01T09:00:00.000Z',
        askedBy: 'sess-1',
        answer: { option: 'No', text: 'Still in use', at: '2027-01-01T10:00:00.000Z' },
      },
      sessions: { found: null, asked: { sessionId: 'sess-1', title: 'Audit' }, worked: null },
    })
    const entries = [
      entryRow(),
      entryRow({
        kind: EBacklogEntryKind.Asked,
        actor: EBacklogActor.Session,
        sessionId: 'sess-1',
        sessionTitle: 'Audit',
        note: 'Delete it?',
      }),
    ]
    const fake = fakeBacklog({ item, entries })
    const text = textOf(
      await invoke({ ctx: rig(fake.port).ctx, input: { action: 'read', item: 12 } }),
    )

    expect(text).toContain('Evidence:\npackages/host/src/holder/queue.ts:40')
    expect(text).toContain('- Yes (recommended)')
    expect(text).toContain('Answer (2027-01-01T10:00:00.000Z): No\nStill in use')
    expect(text).toContain('- asked by session "Audit" (sess-1)')
    expect(text).toContain('asked by session "Audit" (sess-1): Delete it?')
    expect(text).toContain('added by operator')
  })

  it('read keeps the newest history and says how much it left out', async () => {
    const entries = Array.from({ length: 25 }, (_, index) => entryRow({ note: `n${index}` }))
    const fake = fakeBacklog({ entries })
    const text = textOf(
      await invoke({ ctx: rig(fake.port).ctx, input: { action: 'read', item: 12 } }),
    )

    expect(text).toContain('History (5 older entries left out):')
    expect(text).not.toContain(': n4\n')
    expect(text).toContain(': n24')
  })

  it('add sends the draft and names the new item', async () => {
    const fake = fakeBacklog({ item: itemRow({ number: 14, routineName: 'Nightly' }) })
    const outcome = await invoke({
      ctx: rig(fake.port).ctx,
      input: {
        action: 'add',
        title: 'Retry loses the queue',
        problem: 'A retry drops the queued message.',
        evidence: 'queue.ts:40',
        place: 'top',
      },
    })

    expect(fake.calls).toEqual([
      {
        action: 'add',
        input: {
          title: 'Retry loses the queue',
          problem: 'A retry drops the queued message.',
          evidence: 'queue.ts:40',
          routine: undefined,
          place: 'top',
        },
      },
    ])
    expect(textOf(outcome)).toBe('Added #14 "Retry loses the queue" with routine "Nightly".')
  })

  it('update turns a state into the change it needs', async () => {
    const fake = fakeBacklog()
    const { ctx } = rig(fake.port)
    await invoke({
      ctx,
      input: { action: 'update', item: 12, state: 'dropped', reason: 'works as designed' },
    })
    await invoke({
      ctx,
      input: {
        action: 'update',
        item: 12,
        state: 'shipped',
        pullRequest: { repo: 'acme/app', number: 7 },
      },
    })

    expect(fake.calls.map((call) => call.input)).toMatchObject([
      { number: 12, to: { state: 'dropped', reason: 'works as designed' } },
      { number: 12, to: { state: 'shipped' }, pullRequest: { repo: 'acme/app', number: 7 } },
    ])
  })

  it('claim says what the session holds', async () => {
    const item = itemRow({ state: EBacklogState.InProgress, area: ['packages/host'] })
    const fake = fakeBacklog({ item })
    const outcome = await invoke({
      ctx: rig(fake.port).ctx,
      input: { action: 'claim', item: 12, area: ['packages/host'] },
    })

    expect(fake.calls).toEqual([
      { action: 'claim', input: { number: 12, area: ['packages/host'] } },
    ])
    expect(textOf(outcome)).toBe(
      'This session holds #12 "Retry loses the queue" (state: in-progress). Area: packages/host.',
    )
  })

  it('a refused claim is a normal result that names the holder', async () => {
    const fake = fakeBacklog({
      outcome: {
        ok: false,
        refusal: EBacklogRefusal.Held,
        message: '#12 is held by session "Fix retries" (sess-2) since 2027-01-01T08:00:00.000Z',
        holder: { sessionId: 'sess-2', title: 'Fix retries' },
        item: itemRow({ state: EBacklogState.InProgress, sessionId: 'sess-2' }),
      },
    })
    const outcome = await invoke({
      ctx: rig(fake.port).ctx,
      input: { action: 'claim', item: 12, area: ['src'] },
    })

    expect(outcome.ok).toBe(true)
    expect(textOf(outcome)).toBe(
      'Not claimed: #12 is held by session "Fix retries" (sess-2) since 2027-01-01T08:00:00.000Z.',
    )
  })

  it('release passes the note', async () => {
    const fake = fakeBacklog()
    const outcome = await invoke({
      ctx: rig(fake.port).ctx,
      input: { action: 'release', item: 12, note: 'the test is still red' },
    })

    expect(fake.calls).toEqual([
      { action: 'release', input: { number: 12, note: 'the test is still red' } },
    ])
    expect(textOf(outcome)).toBe('Released #12 "Retry loses the queue" (state: found).')
  })

  it('ask tells the agent that the claim ended and not to poll', async () => {
    const outcome = await invoke({ ctx: rig().ctx, input: ask })
    const text = textOf(outcome)

    expect(text).toContain('The claim ended')
    expect(text).toContain('answers in the app')
    expect(text).toContain('as a message')
    expect(text).toContain('Do not poll')
  })

  it('carries a failure of the port through as the reason', async () => {
    const reason = 'this session has no Atlas Cloud project, and a backlog belongs to a project'
    const { ctx } = rig(fakeBacklog({ failure: reason }).port)
    for (const input of [
      { action: 'list' },
      { action: 'read', item: 1 },
      { action: 'add', title: 'a', problem: 'b' },
      { action: 'update', item: 1, title: 'a' },
      { action: 'claim', item: 1, area: ['src'] },
      { action: 'release', item: 1 },
      ask,
    ]) {
      const outcome = await invoke({ ctx, input })
      expect(outcome.ok).toBe(false)
      expect(textOf(outcome)).toBe(reason)
    }
  })

  it('refuses a missing field with a message that names the action', async () => {
    const { ctx } = rig()
    const claim = await invoke({ ctx, input: { action: 'claim', item: 1 } })
    expect(textOf(claim)).toContain('action "claim" needs area')
    const add = await invoke({ ctx, input: { action: 'add' } })
    expect(textOf(add)).toContain('action "add" needs title')
    expect(textOf(add)).toContain('action "add" needs problem')
    const asked = await invoke({ ctx, input: { action: 'ask', item: 1 } })
    for (const field of ['question', 'options', 'recommended', 'why']) {
      expect(textOf(asked)).toContain(`action "ask" needs ${field}`)
    }
  })

  it.each([
    [{ action: 'update', item: 1 }, 'changes nothing'],
    [{ action: 'update', item: 1, state: 'dropped' }, 'needs reason'],
    [{ action: 'update', item: 1, title: 'a', reason: 'b' }, 'reason goes with state'],
    [{ action: 'update', item: 1, title: 'a', note: 'b' }, 'takes note with state'],
    [{ ...ask, options: ['one'] }, 'options'],
    [{ ...ask, recommended: 'Neither' }, 'recommended must be one of options'],
    [{ ...ask, options: ['Delete it', 'Delete it'] }, 'each option must be different'],
    [{ action: 'add', title: 'a', problem: 'b', routine: 'all' }, 'works with action "list" only'],
    [{ action: 'claim', item: 1, area: [] }, 'area'],
    [{ action: 'pause' }, 'action'],
    [{ action: 'list', projectId: 'p2' }, 'projectId'],
  ])('refuses %o', async (input, message) => {
    const fake = fakeBacklog()
    const outcome = await invoke({ ctx: rig(fake.port).ctx, input })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain(message)
    expect(fake.calls).toEqual([])
  })
})
