import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  chainEvents,
  defaultPipeline,
  EMPTY_PROMPT,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  EToolEffect,
  refKey,
  ToolDefinition,
  toRunId,
  toThreadId,
  type ModelPort,
  type ModelRef,
  type RecordEventBody,
  type ThreadId,
} from '@dltech/atlas-core'
import { ScriptedModel, SequentialIds, fakeToolRegistry } from '@dltech/atlas-agent/testing'

import { RIG_MODEL_CHOICE } from '../../__tests__/rig-runtime'
import type { HeldSessionDeps } from '../../held-session-deps'
import type { HostTimers, SessionRuntime } from '../../ports'
import type { SessionRecord } from '../../record/record-adapter'
import { CrewRoom } from '../crew-room'
import type { OpenChild } from '../open-children'
import { fakeEventCache } from '../../__tests__/fake-event-cache'

const SESSION = 'session-settled'
const PARENT = toThreadId('thread-settled-parent')
const CHILD = toThreadId('thread-settled-child')
const AT = '2026-01-01T00:00:00.000Z'

const CHILD_LOG: readonly RecordEventBody[] = [
  { type: 'user-said', text: 'start the long job' },
  { type: 'background-shell-started', shellId: 'sh-1', command: 'sleep 30' },
  { type: 'assistant-said', parts: [{ type: 'text', text: 'waiting for the job' }] },
]

const flush = async (): Promise<void> => {
  for (let index = 0; index < 40; index += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

const timers: HostTimers = {
  now: () => Date.now(),
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  random: () => 0.5,
}

const depsOf = (plane: ControlPlane): HeldSessionDeps =>
  ({
    sessionId: SESSION,
    plane,
    ids: new SequentialIds(),
    timers,
    appendRetryMs: 5,
    bus: {
      live: async () => undefined,
      panelHold: async () => undefined,
      onWake: () => () => undefined,
      onResync: () => () => undefined,
      onPanelHold: () => () => undefined,
    },
  }) as unknown as HeldSessionDeps

const parentRecordOf = (): SessionRecord =>
  ({
    ownEvents: async () => [],
    eventCache: () => ({ ...fakeEventCache({ events: () => [] }), loopState: () => ({}) }),
    append: async () => [],
  }) as unknown as SessionRecord

const countingModel = (calls: { steps: number }): ModelPort => {
  const base = new ScriptedModel([{ text: 'the sub-agent must not resume' }])
  return {
    identity: base.identity,
    step: async (args) => {
      calls.steps += 1
      return base.step(args)
    },
  }
}

const runtimeOf = (model: ModelPort): SessionRuntime =>
  ({
    model,
    modelOf: () => model,
    modelChoice: RIG_MODEL_CHOICE,
    choiceFor: (request: { root?: typeof RIG_MODEL_CHOICE }) => request.root ?? RIG_MODEL_CHOICE,
    modelLabelOf: (ref: ModelRef) => refKey(ref),
    tools: fakeToolRegistry([] as ToolDefinition[]),
    daemonTools: new Set<string>(),
    effectOf: () => EToolEffect.Read,
    assembly: defaultPipeline({ prompt: () => EMPTY_PROMPT, launchDirectory: '/w' }),
    normalizeFailure: ({ message }: { message: string }) => ({
      kind: EProviderFailureKind.Network,
      scope: EProviderFailureScope.Route,
      retry: EProviderRetry.Transient,
      message,
    }),
    launchDirectory: '/w',
    remoteCalls: {
      invoke: async () => {
        throw new Error('no daemon in this spec')
      },
      onEvent: () => () => undefined,
      onReady: () => () => undefined,
      linked: () => false,
    },
  }) as unknown as SessionRuntime

const rigOf = async (calls: { steps: number }) => {
  const store = new InMemoryControlStore({ clock: () => new Date().toISOString() })
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: PARENT,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: 1 })
  await plane.createThread({ threadId: CHILD, sessionId: SESSION })
  const seeded = await plane.append({
    threadId: CHILD,
    epoch: lease.epoch,
    events: chainEvents({
      threadId: CHILD,
      runId: toRunId('run-child'),
      epoch: lease.epoch,
      at: AT,
      bodies: CHILD_LOG,
    }),
  })
  expect(seeded.ok).toBe(true)
  const room = new CrewRoom({
    deps: depsOf(plane),
    runtime: runtimeOf(countingModel(calls)),
    parentRecord: parentRecordOf(),
    parentThreadId: PARENT,
    epoch: lease.epoch,
    signal: new AbortController().signal,
    onLeaseLost: () => undefined,
  })
  return { plane, room }
}

const childOf = (agentId: ThreadId): OpenChild => ({
  agentId,
  agentType: 'general-purpose',
  intent: 'wait',
  group: undefined,
  spawnedAt: AT,
  worktree: undefined,
})

describe('a settlement-only adopted sub-agent', () => {
  it('does not start a model call when a new message arrives while it waits on a shell', async () => {
    const calls = { steps: 0 }
    const { room } = await rigOf(calls)

    await room.adoptAllSettled([childOf(CHILD)])
    await flush()
    expect(calls.steps).toBe(0)

    await room.say({ agentId: CHILD, text: 'a message the archived session must not act on' })
    await flush()

    expect(calls.steps).toBe(0)
    await room.stopAll()
  }, 20_000)
})
