import { backlogDraftOf } from '@dltech/atlas-client/backlog'
import { describe, expect, it } from 'bun:test'

import { saveBacklogDraft } from '../form/backlog-save'
import { itemOf, setupBacklog } from './backlog-fixtures'

const before = backlogDraftOf({ item: itemOf() })

describe('saving the form of an item', () => {
  it('adds a new item and gives back its number', async () => {
    const { client, requests } = setupBacklog({ 'backlog.add': itemOf({ number: 9 }) })
    const draft = { title: ' Slow list ', problem: 'It stalls.', evidence: '', routineId: 'rt_1' }
    expect(
      await saveBacklogDraft({
        client,
        projectId: 'p1',
        number: undefined,
        before: backlogDraftOf({}),
        draft,
      }),
    ).toEqual({ ok: true, createdNumber: 9 })
    expect(requests[0]?.input).toEqual({
      projectId: 'p1',
      title: 'Slow list',
      problem: 'It stalls.',
      evidence: '',
      routineId: 'rt_1',
    })
  })

  it('sends only what changed', async () => {
    const { client, requests } = setupBacklog({ 'backlog.update': { ok: true, item: itemOf() } })
    const draft = { ...before, title: 'Flaky spec in CI' }
    await saveBacklogDraft({ client, projectId: 'p1', number: 1, before, draft })
    expect(requests[0]?.input).toEqual({ projectId: 'p1', number: 1, title: 'Flaky spec in CI' })
  })

  it('sends nothing when nothing changed', async () => {
    const { client, requests } = setupBacklog({})
    expect(
      await saveBacklogDraft({ client, projectId: 'p1', number: 1, before, draft: before }),
    ).toEqual({ ok: true })
    expect(requests).toEqual([])
  })

  it('shows the words of a refused change', async () => {
    const { client } = setupBacklog({
      'backlog.update': { ok: false, message: 'The item is closed.', item: itemOf() },
    })
    const draft = { ...before, problem: 'Different.' }
    expect(await saveBacklogDraft({ client, projectId: 'p1', number: 1, before, draft })).toEqual({
      ok: false,
      reason: 'The item is closed.',
    })
  })

  it('asks for a title before it sends anything', async () => {
    const { client, requests } = setupBacklog({})
    const draft = { ...before, title: '  ' }
    expect(await saveBacklogDraft({ client, projectId: 'p1', number: 1, before, draft })).toEqual({
      ok: false,
      reason: 'Give the item a title',
    })
    expect(requests).toEqual([])
  })
})
