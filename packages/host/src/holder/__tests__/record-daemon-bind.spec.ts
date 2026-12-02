import { describe, expect, it } from 'bun:test'

import { toCallId } from '@dltech/atlas-core'

import type { AppendBody } from '../record/append-drafts'
import { RecordCorruptionError } from '../record/append-drafts'
import { boundDaemonDraftsOf, type DispatchBootLink } from '../record/record-commit'

const CALL_ID = '11111111-1111-4111-8111-111111111111'

const DAEMON_TOOLS: ReadonlySet<string> = new Set(['bash'])

const dispatchOf = (args: { name?: string; bootId?: string | undefined }): AppendBody => ({
  type: 'tool-dispatched',
  callId: toCallId(CALL_ID),
  name: args.name ?? 'bash',
  ...(args.bootId === undefined ? {} : { bootId: args.bootId }),
})

const linkOf = (args: {
  ready: Promise<unknown>
  bootId: string | undefined
}): { link: DispatchBootLink; reads: () => number } => {
  let reads = 0
  const link: DispatchBootLink = {
    linked: () => args.bootId !== undefined,
    bootId: () => args.bootId,
    ready: () => {
      reads += 1
      return args.ready
    },
  }
  return { link, reads: () => reads }
}

const deferred = (): { promise: Promise<void>; resolve(): void } => {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const settledAfter = async <T>(promise: Promise<T>): Promise<T | undefined> =>
  await Promise.race([promise, Promise.resolve(undefined)])

const drain = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
}

describe('binding a daemon dispatch to the pod it runs on', () => {
  it('waits for the link before the draft names its pod, so the record queue stays free', async () => {
    const ready = deferred()
    const { link } = linkOf({ ready: ready.promise, bootId: 'boot-a' })
    const binding = boundDaemonDraftsOf({
      drafts: [dispatchOf({})],
      daemonTools: DAEMON_TOOLS,
      link,
    })

    expect(await settledAfter(binding)).toBeUndefined()

    ready.resolve()
    const [bound] = await binding
    expect(bound).toMatchObject({ type: 'tool-dispatched', bootId: 'boot-a' })
  })

  it('leaves a draft that already names its pod alone, without asking the link again', async () => {
    const ready = deferred()
    const { link, reads } = linkOf({ ready: ready.promise, bootId: 'boot-later' })

    const [bound] = await boundDaemonDraftsOf({
      drafts: [dispatchOf({ bootId: 'boot-b' })],
      daemonTools: DAEMON_TOOLS,
      link,
    })

    expect(bound).toMatchObject({ bootId: 'boot-b' })
    expect(reads()).toBe(0)
  })

  it('does not wait on the pod for a tool that runs in the host', async () => {
    const ready = deferred()
    const { link } = linkOf({ ready: ready.promise, bootId: 'boot-a' })
    const draft = dispatchOf({ name: 'read_file' })

    const [bound] = await boundDaemonDraftsOf({
      drafts: [draft],
      daemonTools: DAEMON_TOOLS,
      link,
    })

    expect(bound).toBe(draft)
  })

  it('refuses a daemon link that reports ready without a boot', async () => {
    const { link } = linkOf({ ready: Promise.resolve(), bootId: undefined })

    await expect(
      boundDaemonDraftsOf({ drafts: [dispatchOf({})], daemonTools: DAEMON_TOOLS, link }),
    ).rejects.toBeInstanceOf(RecordCorruptionError)
  })

  it('stops waiting for the pod when the turn is aborted under the wait', async () => {
    const ready = deferred()
    const { link } = linkOf({ ready: ready.promise, bootId: 'boot-a' })
    const stop = new AbortController()
    let settled = false
    const binding = boundDaemonDraftsOf({
      drafts: [dispatchOf({})],
      daemonTools: DAEMON_TOOLS,
      link,
      signal: stop.signal,
    }).finally(() => {
      settled = true
    })

    await drain()
    expect(settled).toBe(false)

    const stopped = new Error('the operator stopped the turn')
    stop.abort(stopped)
    await expect(binding).rejects.toBe(stopped)

    ready.resolve()
    await drain()
    expect(settled).toBe(true)
  })

  it('does not wait for the pod on a turn that is already aborted', async () => {
    const ready = deferred()
    const { link, reads } = linkOf({ ready: ready.promise, bootId: 'boot-a' })
    const stop = new AbortController()
    stop.abort(new Error('the operator stopped the turn'))

    await expect(
      boundDaemonDraftsOf({
        drafts: [dispatchOf({})],
        daemonTools: DAEMON_TOOLS,
        link,
        signal: stop.signal,
      }),
    ).rejects.toThrow('the operator stopped the turn')
    expect(reads()).toBe(0)
  })
})
