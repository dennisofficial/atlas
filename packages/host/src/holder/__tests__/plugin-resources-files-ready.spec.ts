import { describe, expect, it } from 'bun:test'
import { toThreadId } from '@dltech/atlas-core'
import {
  EMPTY_CREW,
  hostViewsOf,
  type ComposedPlugins,
  type PodResource,
} from '@dltech/atlas-plugin-sdk'
import {
  ECallStatus,
  type CallOp,
  type CallResult,
  type DaemonEventFrame,
  type LiveFrame,
} from '@dltech/atlas-protocol'
import { z } from 'zod'

import { FilesReadyGate } from '../../calls/files-ready-gate'
import { WorkspaceGate } from '../../calls/workspace-gate'
import type { HeldSessionDeps } from '../held-session-deps'
import { pluginPodContextsOf } from '../plugin-pod'
import type { PodControlClient } from '../pod-control'
import { refresh } from '../plugin-resource-refresh'
import type { PrepareResult, SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import { fakeEventCache } from './fake-event-cache'

const EXEC: CallOp = { op: 'exec', argv: ['/bin/sh', '-c', 'echo hi'] }

const watchedResourceOf = (loads: string[]): PodResource<string> => ({
  name: 'skills',
  schema: z.string(),
  watch: (directory) => ({ roots: [`${directory}/.agents/skills`] }),
  load: async ({ ctx }) => {
    loads.push('skills')
    await ctx.call({ op: 'watch.status', watchIds: ['resource.skills'] })
    return 'one'
  },
})

const rig = () => {
  const workspaceGate = new WorkspaceGate()
  const filesReadyGate = new FilesReadyGate()
  const attempt = Promise.withResolvers<PrepareResult>()
  workspaceGate.arm(attempt.promise)
  filesReadyGate.arm(attempt.promise)
  const calls: CallOp[] = []
  const loads: string[] = []
  const frames: LiveFrame[] = []
  const resource = watchedResourceOf(loads)
  const invoke = async ({ op }: { op: CallOp }): Promise<CallResult> => {
    calls.push(op)
    if (op.op === 'watch.status') {
      return { status: ECallStatus.Ok, op: 'watch.status', value: { instance: 'i-1', watches: [] } }
    }
    return {
      status: ECallStatus.Ok,
      op: 'exec',
      value: { outcome: 'exited' },
    } as unknown as CallResult
  }
  const runtime = {
    launchDirectory: '/work',
    workspaceGate,
    filesReadyGate,
    plugins: { pod: { resources: [resource] } } as unknown as ComposedPlugins,
    remoteCalls: {
      invoke,
      ack: async () => undefined,
      bootId: () => 'boot-1',
      daemonCapabilities: async () => [],
      onEvent: (listener: (frame: DaemonEventFrame) => void) => () => void listener,
      onReady: (listener: (hello: { bootId: string; restart: boolean }) => void) => () =>
        void listener,
      onClose: (listener: () => void) => () => void listener,
    },
  } as unknown as SessionRuntime
  const deps = {
    sessionId: 'session-1',
    ids: { nextRunId: () => 'run-1' },
    bus: { live: async ({ frame }: { frame: LiveFrame }) => void frames.push(frame) },
    control: {} as PodControlClient,
    pluginViews: hostViewsOf({ hostViews: [], resources: [resource] }),
  } as unknown as HeldSessionDeps
  const record = {
    eventCache: () => fakeEventCache({ events: () => [] }),
    append: async () => undefined,
    hydrate: async () => undefined,
  } as unknown as SessionRecord
  const contexts = pluginPodContextsOf({
    deps,
    runtime,
    record,
    threadId: toThreadId('t1'),
    signal: new AbortController().signal,
    crew: EMPTY_CREW,
  })
  const refreshOf = (): Promise<void> =>
    refresh({
      ctx: contexts.resources,
      resources: [resource],
      projectDirectory: '/work',
      trace: undefined,
      shared: undefined,
      adopt: async () => new Set(),
    })
  return {
    contexts,
    calls,
    loads,
    workspaceGate,
    refreshOf,
    filesReady: () => filesReadyGate.markFilesReady(),
    settleAttempt: (result: PrepareResult) => attempt.resolve(result),
  }
}

const idle = async (work: Promise<unknown>): Promise<string> => {
  let state = 'pending'
  void work.then(
    () => {
      state = 'settled'
    },
    () => {
      state = 'settled'
    },
  )
  for (let ticks = 0; ticks < 20; ticks += 1) await Bun.sleep(1)
  return state
}

describe('the plugin resource refresh and the workspace prepare', () => {
  it('starts its pod calls when the files are ready, before the workspace finished preparing', async () => {
    const harness = rig()
    const refreshing = harness.refreshOf()

    expect(await idle(refreshing)).toBe('pending')
    expect(harness.calls).toEqual([])

    harness.filesReady()
    await refreshing

    expect(harness.calls.map((call) => call.op)).toEqual([
      'watch.status',
      'watch.start',
      'watch.status',
    ])
    expect(harness.loads).toEqual(['skills'])
    expect(harness.workspaceGate.settled).toBe('pending')
  })

  it('leaves the tool calls waiting for the whole prepare once the files are ready', async () => {
    const harness = rig()
    const toolCall = harness.contexts.ctx.call(EXEC)

    harness.filesReady()
    expect(await idle(toolCall)).toBe('pending')
    expect(harness.calls).toEqual([])

    harness.settleAttempt({ ok: true })
    expect((await toolCall).status).toBe(ECallStatus.Ok)
    expect(harness.calls).toEqual([EXEC])
  })

  it('keeps the refresh waiting when the attempt fails before the files were mounted', async () => {
    const harness = rig()
    const refreshing = harness.refreshOf()

    harness.settleAttempt({ ok: false, reason: 'the clone failed' })
    await refreshing

    expect(harness.calls).toEqual([])
    expect(harness.loads).toEqual([])
  })
})
