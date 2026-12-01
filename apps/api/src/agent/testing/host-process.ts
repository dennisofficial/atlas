import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import { composeCommands } from '@dltech/atlas-commands'
import { ControlPlane } from '@dltech/atlas-control'
import {
  nativeCommandHandlers,
  nativeCommands,
  nativeControlHandlersOf,
  resize,
} from '@dltech/atlas-native-commands'
import { hostFoldVersionOf } from '../host-fold-version'
import { composedPluginsOf, controlEventSchema, hostViewsOfComposed } from '../registered-plugins'
import { ERunFailureKind, ModelPort } from '@dltech/atlas-core'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createDb, createPool } from '@dltech/atlas-db'
import { RandomIds } from '../runtime/random-ids'
import {
  SessionHolder,
  systemTimers,
  DRAIN_IN_FLIGHT_CAP_MS,
  type NotifyDispatch,
} from '@dltech/atlas-host'
import { createPgHostPresence } from '../presence/pg-host-presence'
import { startHostWatch, type HostWatch } from '../presence/pg-host-watch'
import { logFieldsOf } from '@dltech/atlas-observability'
import { TurnFault } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'

import { createHostBus } from '../bus/host-bus'
import { startPgWakeListener } from '../bus/pg-wake-listener'
import { createRedisLiveFrames } from '../bus/redis-live-frames'
import { createRedisPodCallBus } from '../bus/redis-pod-call-bus'
import { recordingModelOf } from './model-requests'
import { routedModelOf, scriptRoutesOf } from './script-routing'
import { createSessionRuntimeFactory } from '../runtime/session-runtime-factory'
import { contextDirOf } from '../runtime/session-paths'
import { DiskContextContentStore } from './disk-context-content-store'
import { diskMediaOf } from './disk-media-store'
import { FixedEndpointSandboxProvider } from './fixed-endpoint-sandbox-provider'
import { faultedPlane, faultSandbox, hostFaultOf } from './host-faults'
import { podResizeViewHooksOf } from './rig-pod-resize'
import { JsonLog, testSource } from './rig-config'
import { LogTracer } from './rig-tracer'
import { rigPluginsOf } from './gated-tools'
import { mcpConfigOfRig } from './rig-mcp-config'
import { rigPodControlOf } from './rig-pod-control'
import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podResizeHandlerOf } from '../../_lib/pod-resize/pod-resize-handler'
import { HopLog } from './rig-hops'
import { startHostProbe } from './rig-probe'
import { numberEnv, requireEnv } from './rig-env'

const daemonUrls = (): Record<string, string> | undefined => {
  const raw = process.env.DAEMON_URLS
  if (raw === undefined || raw === '') return undefined
  return JSON.parse(raw) as Record<string, string>
}

class FirstChunkMarker extends ModelPort {
  private marked = false

  constructor(
    private readonly inner: ModelPort,
    private readonly path: string,
  ) {
    super()
  }

  get identity(): ModelPort['identity'] {
    return this.inner.identity
  }

  step: ModelPort['step'] = (args) => {
    const onChunk = args.onChunk
    return this.inner.step({
      ...args,
      onChunk: (chunk) => {
        if (!this.marked && chunk.type === 'text-delta') {
          this.marked = true
          writeFileSync(this.path, '1')
        }
        return onChunk?.(chunk) ?? chunk
      },
    })
  }
}

const withFirstChunkMarker = (model: ModelPort): ModelPort => {
  const path = process.env.FIRST_CHUNK_FILE
  if (path === undefined || path === '') return model
  return new FirstChunkMarker(model, path)
}

const recordModelOf = (args: { model: ModelPort; host: string; sessionId: string }): ModelPort => {
  const path = process.env.MODEL_REQUESTS_FILE
  if (path === undefined || path === '') return args.model
  return recordingModelOf({ inner: args.model, path, host: args.host, sessionId: args.sessionId })
}

const tapToolOutput = (liveFrames: ReturnType<typeof createRedisLiveFrames>): void => {
  const path = process.env.TOOL_OUTPUT_FILE
  if (path === undefined || path === '') return
  const live = liveFrames.live.bind(liveFrames)
  liveFrames.live = (args) => {
    if (args.frame.type === 'tool-output') appendFileSync(path, args.frame.text)
    return live(args)
  }
}

const noPodResizeDispatcher: JobsProjectDispatcher = {
  dispatch: async () => ({ runId: 'test-host-process' }),
}

const notifyOf = () => {
  const path = process.env.NOTIFY_FILE
  if (path === undefined || path === '') return {}
  return { notify: recordingNotifyOf(path) }
}

const mediaOf = () => {
  const root = process.env.MEDIA_STORE_ROOT
  if (root === undefined || root === '') return {}
  const media = diskMediaOf({ root })
  return { mediaStore: media.store, media: media.signer }
}

const contextMirrorOf = () => {
  const root = process.env.CONTEXT_MIRROR_DIR
  if (root === undefined || root === '') return {}
  return {
    contextMirror: {
      content: new DiskContextContentStore({ root }),
      contextDir: (sessionId: string) => contextDirOf(sessionId, process.env.SANDBOX_HOME),
    },
  }
}

const recordingNotifyOf =
  (path: string): NotifyDispatch =>
  async (send) => {
    appendFileSync(
      path,
      `${JSON.stringify({
        sessionId: send.sessionId,
        threadId: send.threadId,
        seq: send.seq,
        moment: send.moment,
        verdict: send.decision.verdict,
        holdMs: send.decision.holdMs,
        pending: send.decision.pending,
        operatorTurn: send.decision.operatorTurn,
      })}\n`,
    )
  }

const testTokens = () => ({
  issue: async (): Promise<never> => {
    throw new Error('unused')
  },
})

const authFaultOf = (thrown: unknown): TurnFault | undefined => {
  if (typeof thrown !== 'object' || thrown === null) return undefined
  const fault = (thrown as { fault?: unknown }).fault
  if (fault !== 'auth') return undefined
  const message = (thrown as { message?: unknown }).message
  return new TurnFault({
    kind: ERunFailureKind.Auth,
    message: typeof message === 'string' ? message : 'the provider refused the credential',
  })
}

const scriptedStepsOf = (steps: readonly ScriptedModelStep[]): ScriptedModelStep[] =>
  steps.map((step) => {
    if (!('throws' in step)) return step
    const fault = authFaultOf(step.throws)
    return fault === undefined ? step : { throws: fault }
  })

const main = async (): Promise<void> => {
  const probePort = process.env.PROBE_PORT
  const hops = new HopLog(probePort !== undefined)
  if (probePort !== undefined) startHostProbe({ port: Number(probePort), hops })
  const holderLabel = requireEnv('HOLDER_ID')
  const daemonSecret = requireEnv('DAEMON_SECRET')
  const daemonUrl = requireEnv('DAEMON_URL')
  const workspace = requireEnv('WORKSPACE_DIR')
  const scripts = JSON.parse(readFileSync(requireEnv('SCRIPT_FILE'), 'utf8')) as Record<
    string,
    ScriptedModelStep[]
  >

  const pool = createPool(requireEnv('DATABASE_URL'), {
    queryTimeoutMs: numberEnv('DB_QUERY_TIMEOUT_MS', 10_000),
  })
  const db = createDb(pool)
  const log = new JsonLog()
  const composedPlugins = composedPluginsOf({
    jinaApiKey: process.env.JINA_API_KEY,
    databaseUrl: requireEnv('DATABASE_URL'),
    secretsEncryptionKey: requireEnv('SECRETS_ENCRYPTION_KEY'),
    ...mcpConfigOfRig(process.env.FAULT_MCP_SERVERS_FILE),
  })
  const realPlane = new ControlPlane({
    store: new PostgresControlStore(db),
    eventSchema: controlEventSchema,
    pluginViews: composedPlugins.views,
    ...podResizeViewHooksOf({ path: process.env.POD_RESIZE_FILE, log }),
  })
  const hostViews = hostViewsOfComposed(composedPlugins)
  const fault = hostFaultOf(process.env.FAULT)
  const plane = faultedPlane({ plane: realPlane, fault, log })
  const liveFrames = createRedisLiveFrames({ url: requireEnv('REDIS_URL'), log })
  tapToolOutput(liveFrames)
  const podCalls = createRedisPodCallBus({ url: requireEnv('REDIS_URL'), log })
  const wakes = startPgWakeListener({ url: requireEnv('DATABASE_DIRECT_URL'), log })
  const bus = hops.busOf(createHostBus({ wakes, liveFrames }))
  const timers = { now: () => Date.now(), ...systemTimers }
  const sandbox = new FixedEndpointSandboxProvider({
    url: daemonUrl,
    daemonSecret,
    urls: daemonUrls(),
    urlFile: process.env.DAEMON_URL_FILE,
    wakeGateFile: process.env.WAKE_GATE_FILE,
    instanceIdFile: process.env.INSTANCE_ID_FILE,
  })
  faultSandbox({ sandbox, fault, log })
  const pgPresence = createPgHostPresence({
    url: requireEnv('PRESENCE_DATABASE_URL'),
    label: holderLabel,
    log,
  })
  let hostId = -1
  const presence = {
    ...pgPresence,
    register: async () => {
      hostId = await pgPresence.register()
      return hostId
    },
  }
  let watch: HostWatch | undefined
  let held: SessionHolder | undefined
  const generations = new Map<string, number>()
  const holder = new SessionHolder({
    presence,
    plane,
    bus,
    timers,
    runtimes: createSessionRuntimeFactory({
      config: testSource(),
      tokens: testTokens(),
      github: { read: async () => null },
      sandbox: sandbox,
      daemonSecret,
      timers,
      modelFor: ({ sessionId }) => {
        const generation = (generations.get(sessionId) ?? 0) + 1
        generations.set(sessionId, generation)
        const script = scripts[`${sessionId}@${generation}`] ?? scripts[sessionId] ?? []
        const plain = (): ModelPort =>
          new ScriptedModel(scriptedStepsOf(script), undefined, existsSync)
        const routes = scriptRoutesOf({ sessionId, host: holderLabel, scripts })
        const model =
          routes.length === 0
            ? plain()
            : routedModelOf({ routes, fallback: plain, fileExists: existsSync })
        return hops.modelOf({
          model: withFirstChunkMarker(recordModelOf({ model, host: holderLabel, sessionId })),
          sessionId,
        })
      },
      launchDirectory: workspace,
      sandboxHome: process.env.SANDBOX_HOME,
      panelHolds: (sessionId) => held?.demandOf().panel.countOf(sessionId) ?? 0,
      plugins: rigPluginsOf(composedPlugins),
      ...(probePort === undefined ? {} : { traceFor: () => new LogTracer(log) }),
      ...mediaOf(),
      log,
      pingMs: numberEnv('PING_MS', 10_000),
    }),
    ids: new RandomIds(),
    appendRetryMs: numberEnv('APPEND_RETRY_MS', 2_500),
    drainCapMs: numberEnv('DRAIN_CAP_MS', DRAIN_IN_FLIGHT_CAP_MS),
    sweepMs: numberEnv('SWEEP_MS', 20_000),
    commands: composeCommands([...nativeCommands, ...composedPlugins.commands]),
    commandHandlers: nativeCommandHandlers,
    podCommands: [composedPlugins.pod.commands],
    control: rigPodControlOf({ db, plane }),
    pluginViews: hostViews,
    foldVersion: hostFoldVersionOf(hostViews),
    controlHandlers: new Map([
      ...nativeControlHandlersOf({ suggestName: async () => null }),
      [resize.spec.name, podResizeHandlerOf({ plane, dispatcher: noPodResizeDispatcher })],
    ]),
    log,
    podCallBus: podCalls,
    ...contextMirrorOf(),
    ...notifyOf(),
    onHostIdChanged: () => watch?.recompute(),
  })
  held = holder
  await holder.start()
  if (process.env.NO_RING !== '1') {
    watch = startHostWatch({
      url: requireEnv('PRESENCE_DATABASE_URL'),
      selfId: () => holder.hostId(),
      ring: () => holder.ring(),
      onHostChange: (listener) => wakes.onHostChange(listener),
      log,
    })
  }
  log.info({ source: 'host-process', message: `started hostId=${hostId} label=${holderLabel}` })

  let shuttingDown = false
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) process.exit(1)
    shuttingDown = true
    log.info({ source: 'host-process', message: 'draining' })
    await holder.drain()
    await watch?.close()
    await pgPresence.close()
    await wakes.close()
    await liveFrames.close()
    await podCalls.close()
    await pool.end()
    process.exit(0)
  }
  const handleSignal = (): void => {
    shutdown().catch((error: unknown) => {
      log.error({ source: 'host-process', message: 'shutdown failed', ...logFieldsOf({ error }) })
      process.exit(1)
    })
  }
  process.on('SIGTERM', handleSignal)
  process.on('SIGINT', handleSignal)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
