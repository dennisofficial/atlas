import { beforeEach, describe, expect, it } from 'bun:test'

import type { PrStateRow } from '@dltech/atlas-control'
import {
  ESessionChangeDomain,
  EStreamSubscribeKind,
  EStreamSurface,
  STREAM_PROTOCOL_VERSION,
  type SessionChange,
} from '@dltech/atlas-protocol'

import { createFollowSubscriptions } from '../follow-port'
import type { OutgoingFrame } from '../subscription-port'
import { VIEW_COALESCE_MS } from '../session-views'
import { FollowRig, OWNER, SESSION, said } from './follow-rig'
import { until } from './until'

const prState = (state: string): PrStateRow => ({
  repo: 'acme/app',
  number: 7,
  title: 'PR 7',
  state,
  headSha: 'b2',
  checksRunning: 0,
  checksPassed: 2,
  checksFailed: 0,
  checksExpected: 0,
  mergeQueued: false,
  autoMerge: false,
  mergeable: true,
  updatedAt: '2026-11-02T12:00:00.000Z',
})

describe('sessions list targeted refresh', () => {
  let rig: FollowRig

  const listen = async (): Promise<void> => {
    await rig.open().handle({ type: 'subscribe', id: 'list', kind: EStreamSubscribeKind.Sessions })
  }

  const announce = (change: SessionChange): Promise<void> =>
    rig.store.transact((tx) => tx.announce(change))

  const pullRequestOf = (frame: OutgoingFrame | undefined): unknown =>
    frame?.type === 'upsert' ? (frame.row as { pullRequest?: { state: string } }).pullRequest : null

  const snapshotPullRequest = (index: number): unknown => {
    const row = rig.frames('snapshot')[index]?.rows[0]
    return row !== undefined && 'pullRequest' in row ? row.pullRequest : undefined
  }

  beforeEach(async () => {
    rig = new FollowRig()
    await rig.seed({ events: 1 })
    await rig.store.transact((tx) =>
      tx.insertSessionPullRequests([{ sessionId: SESSION, repo: 'acme/app', number: 7 }]),
    )
    rig.store.setPrState(prState('open'))
  })

  it('reads no digest SQL for a worktree-only change', async () => {
    await listen()
    await rig.settled()
    const digests = rig.digestReads
    const pullRequests = rig.pullRequestReads
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.Worktree] })
    await rig.settled()
    expect(rig.digestReads).toBe(digests)
    expect(rig.pullRequestReads).toBe(pullRequests)
    expect(rig.frames('upsert')).toEqual([])
  })

  it('skips the status view read for a worktree-only change but not for a pull request change', async () => {
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    const reads = rig.statusReads
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.Worktree] })
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(reads)
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.PullRequest] })
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(reads + 1)
  })

  it('updates the row from a pull request state change that adds no event head', async () => {
    await listen()
    await rig.settled()
    expect(snapshotPullRequest(0)).toMatchObject({ state: 'open' })
    const digests = rig.digestReads
    rig.store.setPrState(prState('merged'))
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.PullRequest] })
    await until(() => rig.frames('upsert').length === 1, 'pull request upsert')
    expect(pullRequestOf(rig.frames('upsert')[0])).toMatchObject({ state: 'merged' })
    expect(rig.digestReads).toBe(digests)
    expect(rig.pullRequestReads).toBe(1)
  })

  it('still updates the head and unread state at once on an append', async () => {
    await listen()
    await rig.settled()
    const digests = rig.digestReads
    await rig.append([said('more')])
    await until(() => rig.frames('upsert').length === 1, 'append upsert')
    expect(rig.frames('upsert')[0]?.row.headSeq).toBe(2)
    expect(rig.digestReads).toBeGreaterThan(digests)
  })

  it('does a full refresh for an untagged change', async () => {
    await listen()
    await rig.settled()
    const digests = rig.digestReads
    const pullRequests = rig.pullRequestReads
    await announce({ sessionId: SESSION })
    await until(() => rig.digestReads > digests, 'full refresh')
    expect(rig.pullRequestReads).toBe(pullRequests)
  })

  it('ends with the new head and the new pull request when the changes overlap', async () => {
    await listen()
    await rig.settled()
    rig.store.setPrState(prState('merged'))
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.PullRequest] })
    await rig.append([said('more')])
    await until(() => rig.frames('upsert').some((frame) => frame.row.headSeq === 2), 'both')
    await rig.settled()
    const last = rig.frames('upsert').at(-1)
    expect(last?.row.headSeq).toBe(2)
    expect(pullRequestOf(last)).toMatchObject({ state: 'merged' })
  })

  it('rebuilds every list from a snapshot on a gap', async () => {
    await listen()
    await rig.settled()
    rig.store.setPrState(prState('closed'))
    rig.emitGap()
    await until(() => rig.frames('snapshot').length === 2, 'gap snapshot')
    expect(snapshotPullRequest(1)).toMatchObject({ state: 'closed' })
  })

  it('shows two feed consumers the same pull request change', async () => {
    const second: OutgoingFrame[] = []
    const other = createFollowSubscriptions({
      plane: rig.plane,
      timers: rig.timers,
      log: undefined,
      feed: { onChange: (listener) => rig.store.onChange(listener), onGap: () => () => undefined },
    })
    await other
      .open({
        userId: OWNER,
        version: STREAM_PROTOCOL_VERSION,
        surface: EStreamSurface.Web,
        send: (message) => {
          second.push(message)
          return 0
        },
        bufferedAmount: () => 0,
        close: () => undefined,
      })
      .handle({ type: 'subscribe', id: 'list', kind: EStreamSubscribeKind.Sessions })
    await listen()
    await rig.settled()
    rig.store.setPrState(prState('merged'))
    await announce({ sessionId: SESSION, domains: [ESessionChangeDomain.PullRequest] })
    await until(
      () => rig.frames('upsert').length === 1 && second.some((frame) => frame.type === 'upsert'),
      'both consumers',
    )
    expect(pullRequestOf(second.find((frame) => frame.type === 'upsert'))).toMatchObject({
      state: 'merged',
    })
    expect(pullRequestOf(rig.frames('upsert')[0])).toMatchObject({ state: 'merged' })
    await other.close()
  })
})
