import { describe, expect, it } from 'bun:test'

import {
  initialHostState,
  spawnFileOfText,
  type InboxEntry,
  type SpawnFile,
} from '@dltech/atlas-core'

import { seedContextFiles } from '../context-seed'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

const SESSION = 'session-seed'
const AT = '2026-11-25T00:00:00.000Z'
const INBOX_ID = 7
const FILES: readonly SpawnFile[] = [spawnFileOfText({ path: 'plan.md', text: 'the plan' })]

const entryOf = (files: readonly unknown[] = FILES): InboxEntry => ({
  sessionId: SESSION,
  inboxId: INBOX_ID,
  kind: 'message',
  threadId: null,
  senderSessionId: null,
  postedAt: AT,
  consumedSeq: null,
  payload: JSON.stringify({ text: 'read the plan', files }),
})

const seedWith = async (
  entries: readonly InboxEntry[] | undefined,
): Promise<{ placed: (readonly SpawnFile[])[]; reads: number[] }> => {
  const placed: (readonly SpawnFile[])[] = []
  const reads: number[] = []
  const deps = {
    sessionId: SESSION,
    plane: {
      readInboxEntry: async (params: { inboxId: number }) => {
        reads.push(params.inboxId)
        return entryOf()
      },
    },
  } as unknown as HeldSessionDeps
  const runtime = {
    placeContextFiles: async (params: { files: readonly SpawnFile[] }) => {
      placed.push(params.files)
      return { written: params.files.length, refused: [] }
    },
  } as unknown as SessionRuntime
  const record = {
    eventCache: () => ({
      hostState: () => ({
        ...initialHostState,
        marks: { ...initialHostState.marks, firstPostedInboxId: INBOX_ID },
      }),
    }),
  } as unknown as SessionRecord
  await seedContextFiles({
    deps,
    runtime,
    record,
    ...(entries === undefined ? {} : { entries }),
  })
  return { placed, reads }
}

const recordOf = (): SessionRecord =>
  ({
    eventCache: () => ({
      hostState: () => ({
        ...initialHostState,
        marks: { ...initialHostState.marks, firstPostedInboxId: INBOX_ID },
      }),
    }),
  }) as unknown as SessionRecord

describe('seeding the first message context files', () => {
  it('places them from the entries decide already read, without a second inbox read', async () => {
    const { placed, reads } = await seedWith([entryOf()])

    expect(placed).toEqual([FILES])
    expect(reads).toEqual([])
  })

  it('reads the entry when the snapshot does not carry it', async () => {
    const { placed, reads } = await seedWith([{ ...entryOf(), inboxId: INBOX_ID + 1 }])

    expect(placed).toEqual([FILES])
    expect(reads).toEqual([INBOX_ID])
  })

  it('reads the entry when the caller has no snapshot', async () => {
    const { placed, reads } = await seedWith(undefined)

    expect(placed).toEqual([FILES])
    expect(reads).toEqual([INBOX_ID])
  })
  it('places nothing for text files of a spawn stored before files were base64, as they were placed then', async () => {
    const { placed } = await seedWith([entryOf([{ path: 'plan.md', text: 'the plan' }])])

    expect(placed).toEqual([])
  })

  it('reads a placement that threw as the reason, with no Error prefix', async () => {
    const deps = {
      sessionId: SESSION,
      plane: { readInboxEntry: async () => entryOf() },
    } as unknown as HeldSessionDeps
    const runtime = {
      placeContextFiles: async () => {
        throw new Error('boom')
      },
    } as unknown as SessionRuntime

    const outcome = await seedContextFiles({
      deps,
      runtime,
      record: recordOf(),
      entries: [entryOf()],
    })

    expect(outcome).toEqual({
      ok: false,
      reason: 'could not place the attached context files: boom',
    })
  })

  it('reads a placement that threw a value that is not an Error as the string it becomes', async () => {
    const deps = {
      sessionId: SESSION,
      plane: { readInboxEntry: async () => entryOf() },
    } as unknown as HeldSessionDeps
    const runtime = {
      placeContextFiles: async () => {
        throw { message: 'nope' }
      },
    } as unknown as SessionRuntime

    const outcome = await seedContextFiles({
      deps,
      runtime,
      record: recordOf(),
      entries: [entryOf()],
    })

    expect(outcome).toEqual({
      ok: false,
      reason: 'could not place the attached context files: [object Object]',
    })
  })

  it('reads a throw from the inbox read as the reason, with no Error prefix', async () => {
    const deps = {
      sessionId: SESSION,
      plane: {
        readInboxEntry: async () => {
          throw new Error('boom')
        },
      },
    } as unknown as HeldSessionDeps
    const runtime = {
      placeContextFiles: async () => ({ written: 0, refused: [] }),
    } as unknown as SessionRuntime

    const outcome = await seedContextFiles({ deps, runtime, record: recordOf() })

    expect(outcome).toEqual({
      ok: false,
      reason: 'could not read the attached context files: boom',
    })
  })

  it('reads an inbox read that threw a value that is not an Error as the string it becomes', async () => {
    const deps = {
      sessionId: SESSION,
      plane: {
        readInboxEntry: async () => {
          throw { message: 'nope' }
        },
      },
    } as unknown as HeldSessionDeps
    const runtime = {
      placeContextFiles: async () => ({ written: 0, refused: [] }),
    } as unknown as SessionRuntime

    const outcome = await seedContextFiles({ deps, runtime, record: recordOf() })

    expect(outcome).toEqual({
      ok: false,
      reason: 'could not read the attached context files: [object Object]',
    })
  })
})
