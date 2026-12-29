import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { EMcpTaskLinkAction, EMcpTaskStatus, ESessionStatus } from '@dltech/atlas-core'
import { parseServerMessage } from '@dltech/atlas-protocol'

import { VIEW_COALESCE_MS } from '../session-views'
import { FollowRig, said, SESSION, THREAD } from './follow-rig'

describe('session view', () => {
  let rig: FollowRig

  beforeEach(() => {
    rig = new FollowRig()
  })

  afterEach(() => {
    rig.dispose()
  })

  const views = () =>
    rig.frames('view').flatMap((frame) => (frame.name === 'session' ? [{ ...frame }] : []))

  it('sends the status at the head once a subscription is owned', async () => {
    await rig.seed({ events: 2 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    expect(views()).toEqual([
      {
        type: 'view',
        id: 'sub-1',
        name: 'session',
        at: 2,
        value: expect.objectContaining({
          at: 2,
          status: expect.objectContaining({ lease: { epoch: 1, holderHostId: 1, live: false } }),
          spend: expect.objectContaining({ rows: [] }),
        }),
      },
    ])
  })

  it('coalesces a burst of appends into one read per window', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    const before = rig.statusReads
    for (let n = 0; n < 10; n += 1) await rig.append([said(`burst ${n}`)])
    await rig.settled()
    expect(rig.statusReads).toBe(before)
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(before + 1)
    expect(views().at(-1)?.at).toBe(11)
  })

  it('re-reads on a lease change that carries no head', async () => {
    rig.store.markHostPresent(1)
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    expect(views().at(-1)?.value.status.lease.live).toBe(true)
    await rig.plane.revoke({ sessionId: SESSION, wantsHolder: false })
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(views().at(-1)?.value.status.lease).toEqual({
      epoch: 2,
      holderHostId: null,
      live: false,
    })
  })

  it('sends nothing when a re-read finds the same view', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    await rig.plane.wake({ sessionIds: [SESSION] })
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(2)
    expect(views()).toHaveLength(1)
  })

  it('resends an unchanged state when the head it was read at moves', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    await rig.append([said('again')])
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(views().map((view) => view.at)).toEqual([1, 2])
    expect(views()[1]?.value.status.state).toBe(
      views()[0]?.value.status.state ?? ESessionStatus.Idle,
    )
  })

  it('re-reads a change for the head its stored view claims when that view was read early', async () => {
    await rig.seed({ events: 2 })
    rig.scriptedViewAt.push(1)
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    expect(views().map((view) => view.at)).toEqual([1])
    await rig.store.transact((tx) =>
      tx.announce({ sessionId: SESSION, threadId: THREAD, headSeq: 1 }),
    )
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(2)
    expect(views().map((view) => view.at)).toEqual([1, 2])
  })

  it('refreshes the view when an events page advances past the view it delivered', async () => {
    await rig.seed({ events: 2 })
    rig.scriptedViewAt.push(1)
    await rig.subscribe({ session: rig.open() })
    await rig.untilSeq(2)
    expect(rig.statusReads).toBe(1)
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(2)
    expect(views().map((view) => view.at)).toEqual([1, 2])
  })

  it('gives a second subscriber the cached view without another read', async () => {
    await rig.seed({ events: 1 })
    const session = rig.open()
    await rig.subscribe({ session })
    await rig.settled()
    await rig.subscribe({ session, id: 'sub-2' })
    await rig.settled()
    expect(rig.statusReads).toBe(1)
    expect(views().map((view) => view.id)).toEqual(['sub-1', 'sub-2'])
  })

  it('recomputes on a change that carries no head, such as a pull request state write', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    const before = rig.statusReads
    await rig.store.transact((tx) => tx.announce({ sessionId: SESSION }))
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(rig.statusReads).toBe(before + 1)
  })

  it('sends a version 2 watcher the session view and a version 1 watcher the status of the same read', async () => {
    await rig.seed({ events: 2 })
    const modern = rig.open('user-a', 2)
    const legacy = rig.open('user-a', 1)
    await rig.subscribe({ session: modern, id: 'new' })
    await rig.subscribe({ session: legacy, id: 'old' })
    await rig.settled()
    const frames = rig.frames('view')
    const fresh = frames.find((frame) => frame.id === 'new')
    const old = frames.find((frame) => frame.id === 'old')
    expect(fresh?.name).toBe('session')
    expect(old?.name).toBe('status')
    expect(old?.at).toBe(fresh?.at)
    expect(old?.value).toEqual(fresh?.name === 'session' ? fresh.value.status : undefined)
    expect(rig.statusReads).toBe(1)
  })

  it('shows a version 1 watcher a start failure as failed and a version 2 watcher as start-failed', async () => {
    await rig.seed({ events: 0 })
    await rig.append([
      { type: 'workspace-prepared' },
      { type: 'session-start-failed', reason: 'no sandbox', inboxHead: 1, permanent: true },
    ])
    await rig.subscribe({ session: rig.open('user-a', 2), id: 'new' })
    await rig.subscribe({ session: rig.open('user-a', 1), id: 'old' })
    await rig.settled()
    const states = Object.fromEntries(
      rig
        .frames('view')
        .flatMap((frame) =>
          frame.name === 'prompts'
            ? []
            : [[frame.id, frame.name === 'session' ? frame.value.status.state : frame.value.state]],
        ),
    )
    expect(states).toEqual({ new: ESessionStatus.StartFailed, old: ESessionStatus.Failed })
    for (const frame of rig.sent) {
      expect(parseServerMessage(JSON.parse(JSON.stringify(frame))).ok).toBe(true)
    }
    const old = rig.frames('view').find((frame) => frame.id === 'old')
    expect(old?.name).toBe('status')
  })

  it('sends the open MCP tasks only to a client that can read them', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open('user-a', 5), id: 'new' })
    await rig.subscribe({ session: rig.open('user-a', 4), id: 'installed' })
    await rig.settled()
    const keysOf = (id: string) =>
      Object.keys(views().find((frame) => frame.id === id)?.value ?? {})

    expect(keysOf('new')).toContain('mcpTasks')
    expect(keysOf('installed')).toContain('subscriptions')
    expect(keysOf('installed')).not.toContain('mcpTasks')
  })

  it('gives an installed client the links in the form it can read', async () => {
    await rig.seed({ events: 1 })
    const { task } = await rig.plane.startMcpTask({
      sessionId: SESSION,
      threadId: THREAD,
      toolCallId: 'call-1',
      server: 'hosts',
      serverUrl: 'https://hosts.example.com/mcp',
      tool: 'create_node',
      serverTaskId: 'server-task-1',
      discover: {},
      pollIntervalMs: 2_000,
    })
    await rig.plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 1 })
    const url = 'https://hosts.example.com/go/abc'
    await rig.plane.updateMcpTask({
      id: task.id,
      leaseOwner: 'a',
      status: EMcpTaskStatus.InputRequired,
      links: [
        { key: 'approval', url, message: 'Approve the node' },
        { key: 'sign-in', url, message: 'Sign in' },
      ],
    })
    await rig.plane.answerMcpTaskLink({
      sessionId: SESSION,
      taskId: task.id,
      key: 'approval',
      action: EMcpTaskLinkAction.Accept,
    })
    await rig.subscribe({ session: rig.open('user-a', 7), id: 'new' })
    await rig.subscribe({ session: rig.open('user-a', 6), id: 'one-link' })
    await rig.subscribe({ session: rig.open('user-a', 5), id: 'installed' })
    await rig.settled()
    const taskOf = (id: string) => views().findLast((frame) => frame.id === id)?.value.mcpTasks?.[0]

    expect(taskOf('new')?.links).toMatchObject([
      { key: 'approval', opened: true },
      { key: 'sign-in', opened: false },
    ])
    expect(taskOf('new')).not.toHaveProperty('link')
    expect(taskOf('one-link')?.link).toMatchObject({ key: 'sign-in', url, opened: false })
    expect(taskOf('one-link')).not.toHaveProperty('links')
    expect(taskOf('installed')).not.toHaveProperty('link')
    expect(taskOf('installed')).not.toHaveProperty('links')
    expect(taskOf('installed')?.statusMessage).toBe(`Approve the node ${url}\nSign in ${url}`)
  })

  const prompts = () =>
    rig.frames('view').flatMap((frame) => (frame.name === 'prompts' ? [frame] : []))

  it('sends every operator message of the thread as its own part', async () => {
    await rig.seed({ events: 2 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    expect(prompts().map((frame) => frame.value.prompts.map((mark) => mark.preview))).toEqual([
      ['m0', 'm1'],
    ])
  })

  it('sends the marks again only when they change', async () => {
    await rig.seed({ events: 1 })
    await rig.subscribe({ session: rig.open() })
    await rig.settled()
    const before = prompts().length
    await rig.append([{ type: 'fact-recorded', key: 'note', kind: 'note' }])
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(prompts()).toHaveLength(before)
    await rig.append([said('next')])
    rig.timers.advance(VIEW_COALESCE_MS)
    await rig.settled()
    expect(prompts()).toHaveLength(before + 1)
    expect(
      prompts()
        .at(-1)
        ?.value.prompts.map((mark) => mark.preview),
    ).toEqual(['m0', 'next'])
  })

  it('holds the marks back from a watcher that cannot read the part', async () => {
    await rig.seed({ events: 2 })
    await rig.subscribe({ session: rig.open('user-a', 3) })
    await rig.settled()
    expect(prompts()).toHaveLength(0)
  })

  it('gives a second subscriber the cached marks without another read', async () => {
    await rig.seed({ events: 2 })
    const session = rig.open()
    await rig.subscribe({ session })
    await rig.settled()
    const reads = rig.promptReads
    await rig.subscribe({ session, id: 'sub-2' })
    await rig.settled()
    expect(rig.promptReads).toBe(reads)
    expect(prompts().map((frame) => frame.id)).toEqual(['sub-1', 'sub-2'])
  })
})
