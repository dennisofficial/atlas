import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import type { Lease, ModelPort } from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { HostBus, HostPresence } from '@dltech/atlas-host'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { createPgHostPresence } from '../presence/pg-host-presence'
import { RandomIds } from '../runtime/random-ids'
import { SessionHolder, systemTimers, type PodControlClient } from '@dltech/atlas-host'
import type { ComposedPlugins } from '@dltech/atlas-plugin-sdk'

import { hostFoldVersionOf } from '../host-fold-version'
import { hostViewsOfComposed } from '../registered-plugins'

import type { LocalSandboxProvider } from '../testing/local-sandbox-provider'
import { createSessionRuntimeFactory } from '../runtime/session-runtime-factory'
import { fakeModelSourceOf } from '../testing/model-source'
import type { ConfigSource } from '../config/agent-host-config'

process.env.ATLAS_HOME = mkdtempSync(join(tmpdir(), 'atlas-api-agent-e2e-'))
const E2E_DISCOVERY_ROOT = mkdtempSync(join(tmpdir(), 'atlas-api-agent-e2e-repos-'))
const E2E_WORKSPACE = mkdtempSync(join(E2E_DISCOVERY_ROOT, 'workspace-'))

export const E2E_SECRET = 'e2e-daemon-secret'

export type InMemoryBus = HostBus & {
  reset(): void
  wake(sessionId: string): Promise<void>
  wakes: string[]
  lives: { key: string; frame: unknown }[]
}

export const makeInMemoryBus = (): InMemoryBus => {
  const listeners = new Set<(sessionId: string) => void>()
  const holdListeners = new Set<(hold: { sessionId: string; ttlMs: number }) => void>()
  const wakes: string[] = []
  const lives: { key: string; frame: unknown }[] = []
  return {
    onWake(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    onResync() {
      return () => {}
    },
    async wake(sessionId) {
      wakes.push(sessionId)
      for (const listener of [...listeners]) listener(sessionId)
    },
    async live({ key, frame }) {
      lives.push({ key, frame })
    },
    async panelHold(hold) {
      for (const listener of [...holdListeners]) listener(hold)
    },
    onPanelHold(listener) {
      holdListeners.add(listener)
      return () => {
        holdListeners.delete(listener)
      }
    },
    reset() {
      wakes.length = 0
      lives.length = 0
    },
    wakes,
    lives,
  }
}

export const sourceFor = (setupScript = ''): ConfigSource => ({
  read: async () => {
    const model = { configured: false as const, gap: 'scripted model in test' }
    return {
      userId: 'user-1',
      projectId: 'proj-1',
      model,
      models: fakeModelSourceOf(model),
      classifier: { on: false, reason: 'no classifier model is set' },
      rotation: { autoRotateAtPercent: 85 },
      sandbox: {
        configured: true,
        credentials: { apiKey: 'test-key' },
      },
      workspace: { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript },
      skills: [],
    }
  },
  models: async () => fakeModelSourceOf({ configured: false, gap: 'scripted model in test' }),
})

export const noGithub = (): { read(): Promise<string | null> } => ({ read: async () => null })

export const unusedTokens = (): { issue(): Promise<never> } => ({
  issue: async () => {
    throw new Error('unused')
  },
})

export class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }

  dump(name: string): string {
    const lines = this.entries.map(
      (entry) => `${entry.severity} ${entry.source} ${entry.message} ${entry.error ?? ''}`,
    )
    return `${name}: ${lines.join(' | ') || 'empty'}`
  }
}

export type TestPresence = HostPresence & { hostId(): number }

export const makePresence = (args: { url: string; label: string }): TestPresence => {
  const inner = createPgHostPresence(args)
  let registered: number | undefined
  return {
    ...inner,
    register: async () => {
      registered = await inner.register()
      return registered
    },
    hostId: () => {
      if (registered === undefined) throw new Error(`host ${args.label} has not registered`)
      return registered
    },
  }
}

export const makeHolder = (args: {
  presence: HostPresence
  plane: ControlPlane
  bus: InMemoryBus
  sandbox: LocalSandboxProvider
  scripts: Record<string, ScriptedModelStep[]>
  log?: CollectingLog | undefined
  setupScript?: string | undefined
  launchDirectory?: string | undefined
  plugins?: ComposedPlugins | undefined
  control?: PodControlClient | undefined
  modelFor?: ((args: { sessionId: string }) => ModelPort) | undefined
  sweepMs?: number | undefined
}): SessionHolder => {
  const timers = { now: () => Date.now(), ...systemTimers }
  const pluginViews = args.plugins === undefined ? [] : hostViewsOfComposed(args.plugins)
  return new SessionHolder({
    presence: args.presence,
    plane: args.plane,
    bus: args.bus,
    timers,
    runtimes: createSessionRuntimeFactory({
      config: sourceFor(args.setupScript),
      tokens: unusedTokens(),
      github: noGithub(),
      sandbox: args.sandbox,
      daemonSecret: E2E_SECRET,
      timers,
      modelFor:
        args.modelFor ?? (({ sessionId }) => new ScriptedModel(args.scripts[sessionId] ?? [])),
      launchDirectory: args.launchDirectory ?? E2E_WORKSPACE,
      ...(args.plugins === undefined ? {} : { plugins: args.plugins }),
    }),
    pluginViews,
    foldVersion: hostFoldVersionOf(pluginViews),
    ids: new RandomIds(),
    ...(args.control === undefined ? {} : { control: args.control }),
    ...(args.sweepMs === undefined ? {} : { sweepMs: args.sweepMs }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
}

export type ReadEvent = { seq: number; type: string; event: unknown }

export const readAllEvents = async (args: {
  plane: ControlPlane
  threadId: string
}): Promise<ReadEvent[]> => {
  const page = await args.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1_000,
    visible: true,
  })
  return page.events.map((row) => ({ seq: row.seq, type: row.type, event: row }))
}

export const waitForSeq = async (args: {
  plane: ControlPlane
  threadId: string
  want: (events: readonly ReadEvent[]) => boolean
  timeoutMs?: number | undefined
}): Promise<ReadEvent[]> => {
  const deadline = Date.now() + (args.timeoutMs ?? 30_000)
  let last: ReadEvent[] = []
  while (Date.now() < deadline) {
    last = await readAllEvents({ plane: args.plane, threadId: args.threadId })
    if (args.want(last)) return last
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(
    `timed out; last events: ${last.map((row) => `${row.seq}:${row.type}`).join(', ')}`,
  )
}

export const isDoneResult = (row: ReadEvent): boolean => {
  if (row.type !== 'tool-result') return false
  const result = row.event as { output?: unknown; interrupted?: boolean }
  if (result.interrupted === true) return false
  if (typeof result.output !== 'object' || result.output === null) return false
  const output = result.output as { stdout?: unknown; exitCode?: unknown }
  return (
    output.exitCode === 0 && typeof output.stdout === 'string' && output.stdout.includes('done')
  )
}

export const waitForLease = async (args: {
  plane: ControlPlane
  sessionId: string
  hostId: number
  timeoutMs?: number | undefined
}): Promise<Lease> => {
  const deadline = Date.now() + (args.timeoutMs ?? 30_000)
  for (;;) {
    const current = await args.plane.currentLease({ sessionId: args.sessionId })
    if (current.live && current.lease.holderHostId === args.hostId) return current.lease
    if (Date.now() > deadline) {
      throw new Error(
        `timed out waiting for host ${args.hostId} to hold ${args.sessionId}: ${JSON.stringify(current)}`,
      )
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}
