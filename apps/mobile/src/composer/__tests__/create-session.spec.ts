import { mintEvents } from '@dltech/atlas-client/stream-fixture'
import { EInputConsumed } from '@dltech/atlas-core'
import { afterEach, describe, expect, it } from 'bun:test'

import { createSession, type CreateSessionApi } from '../create-session'
import { settlementOf } from '../../thread/session/staged-send'
import { stagedStore } from '../../thread/session/staged-store'

type CreateInput = Parameters<CreateSessionApi['sessions']['create']['mutate']>[0]

const fakeApi = () => {
  const created: CreateInput[] = []
  const api: CreateSessionApi = {
    sessions: {
      create: {
        mutate: async (input) => {
          created.push(input)
          return { sessionId: 'ses_1' }
        },
      },
    },
  }
  return { api, created }
}

const MEDIA = {
  id: `media:${'a'.repeat(64)}`,
  name: 'shot.png',
  mediaType: 'image/png',
  size: 4,
  content: { store: 'media' as const, hash: 'a'.repeat(64) },
}

afterEach(() => stagedStore.settle({ sessionId: 'ses_1', clientIds: new Set(['c1']) }))

describe('createSession', () => {
  it('gives the first message back when a stop lands before the agent reads it', async () => {
    const fake = fakeApi()
    const sessionId = await createSession({
      api: fake.api,
      projectId: 'p1',
      clientId: 'c1',
      text: 'hello',
      attachments: [MEDIA],
    })
    const clientId = fake.created[0]?.firstMessage?.clientId ?? ''

    const settlement = settlementOf({
      staged: stagedStore.stagedOf(sessionId),
      events: mintEvents({
        bodies: [
          {
            type: 'input-posted',
            inboxId: 1,
            kind: 'message',
            postedAt: '2026-12-29T10:00:00.000Z',
            message: { text: 'hello', clientId },
          },
          { type: 'input-consumed', inboxId: 1, consumed: EInputConsumed.Discarded },
        ],
      }),
      ownedInboxIds: new Set(),
    })

    expect(settlement.restored).toEqual([{ text: 'hello', attachments: [MEDIA] }])
    expect(settlement.kept).toEqual([])
    expect(stagedStore.sentClientIdsOf(sessionId)).toContain('c1')
  })

  it('stages nothing when the create fails', async () => {
    const api: CreateSessionApi = {
      sessions: {
        create: {
          mutate: async () => {
            throw new Error('offline')
          },
        },
      },
    }
    await expect(
      createSession({ api, projectId: 'p1', clientId: 'c1', text: 'hello' }),
    ).rejects.toThrow('offline')
    expect(stagedStore.stagedOf('ses_1')).toEqual([])
  })

  it('creates a v2 session with its first message in one call', async () => {
    const fake = fakeApi()
    const sessionId = await createSession({
      api: fake.api,
      projectId: 'p1',
      clientId: 'c1',
      text: 'hello',
    })
    expect(sessionId).toBe('ses_1')
    expect(fake.created).toEqual([
      { projectId: 'p1', firstMessage: { text: 'hello', clientId: 'c1' } },
    ])
  })

  it('carries the picked model, its effort and the fast flag on create', async () => {
    const fake = fakeApi()
    await createSession({
      api: fake.api,
      projectId: 'p1',
      clientId: 'c1',
      text: 'hello',
      model: 'claude-opus-4',
      effort: 'high',
      fast: true,
    })
    expect(fake.created).toEqual([
      {
        projectId: 'p1',
        model: 'claude-opus-4',
        effort: 'high',
        fast: true,
        firstMessage: { text: 'hello', clientId: 'c1' },
      },
    ])
  })

  it('creates a session with no project by omitting the project id', async () => {
    const fake = fakeApi()
    const sessionId = await createSession({
      api: fake.api,
      projectId: null,
      clientId: 'c1',
      text: 'hello',
      model: 'claude-opus-4',
    })
    expect(sessionId).toBe('ses_1')
    expect(fake.created).toEqual([
      { model: 'claude-opus-4', firstMessage: { text: 'hello', clientId: 'c1' } },
    ])
    expect('projectId' in (fake.created[0] ?? {})).toBe(false)
  })

  it('carries the attachments of the first message', async () => {
    const fake = fakeApi()
    await createSession({
      api: fake.api,
      projectId: 'p1',
      clientId: 'c1',
      text: '',
      attachments: [MEDIA],
    })
    expect(fake.created).toEqual([
      { projectId: 'p1', firstMessage: { text: '', clientId: 'c1', attachments: [MEDIA] } },
    ])
  })

  it('sends no model fields when the composer stays on Default', async () => {
    const fake = fakeApi()
    await createSession({
      api: fake.api,
      projectId: 'p1',
      clientId: 'c1',
      text: 'hello',
      model: undefined,
      effort: undefined,
      fast: undefined,
    })
    expect(fake.created).toEqual([
      { projectId: 'p1', firstMessage: { text: 'hello', clientId: 'c1' } },
    ])
  })
})
