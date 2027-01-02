import { appendFileSync, existsSync, readFileSync } from 'node:fs'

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
import { ModelPort } from '@dltech/atlas-core'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createDb, createPool } from '@dltech/atlas-db'
import { RandomIds } from '../runtime/random-ids'
import {
  SessionHolder,
  systemTimers,
  DRAIN_IN_FLIGHT_CAP_MS,
  DRAIN_STREAM_ABORT_CAP_MS,
  type CommandOutputPort,
  type NotifyDispatch,
} from '@dltech/atlas-host'
import { createPgHostPresence } from '../presence/pg-host-presence'
import { startHostWatch, type HostWatch } from '../presence/pg-host-watch'
import { logFieldsOf } from '@dltech/atlas-observability'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { commandOutputRelayOf, createCommandOutputBus } from '../bus/command-output-bus'
import { createHostBus } from '../bus/host-bus'
import { startPgWakeListener } from '../bus/pg-wake-listener'
import { createRedisLiveFrames } from '../bus/redis-live-frames'
import { createRedisPodCallBus } from '../bus/redis-pod-call-bus'
import { recordModelOf, scriptedStepsOf, withFirstChunkMarker } from './rig-model-wrappers'
import { observeGateOf } from './observe-gate'
import { routedModelOf, scriptRoutesOf } from './script-routing'
import { rigContextMirrorOf, rigOperatorOf, rigRuntimeFactoryOf } from './rig-session-wiring'
import { diskMediaOf } from './disk-media-store'
import { rigProjectFilesSourceOf } from './rig-project-files'
import { rigRoutineFoldersOf } from './rig-routine-folder'
import { FixedEndpointSandboxProvider } from './fixed-endpoint-sandbox-provider'
import { faultedPlane, faultSandbox, hostFaultOf } from './host-faults'
import { podResizeViewHooksOf } from './rig-pod-resize'
import { JsonLog, testSource } from './rig-config'
import { LogTracer } from './rig-tracer'
import { rigGithubOf } from './rig-bot'
import { rigPluginsOf } from './gated-tools'
import { mcpConfigOfRig } from './rig-mcp-config'
import { mcpControlPort, offlineMacLink } from '../config/mcp-control'
import { mcpServerPort } from '../config/mcp-servers'
import { McpTaskPoller } from '../mcp-tasks/poller'
import { rigPodControlOf } from './rig-pod-control'
import { rigSigningKeyOf } from './rig-signing-key'
import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { podResizeHandlerOf } from '../../_lib/pod-resize/pod-resize-handler'
import { HopLog } from './rig-hops'
import { startHostProbe } from './rig-probe'
import { rigHolderTimersOf } from './rig-timers'
import { numberEnv, requireEnv } from './rig-env'

const daemonUrls = (): Record<string, string> | undefined => {
  const raw = process.env.DAEMON_URLS
  if (raw === undefined || raw === '') return undefined
  return JSON.parse(raw) as Record<string, string>
}

const tappedOutput = (output: CommandOutputPort): CommandOutputPort => {
  const path = process.env.TOOL_OUTPUT_FILE
  if (path === undefined || path === '') return output
  return {
    open: (call) => {
      const tail = output.open(call)
      return {
        push: (text) => {
          appendFileSync(path, text)
          tail.push(text)
        },
        close: () => tail.close(),
      }
    },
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

const projectFilesOf = () => {
  const file = process.env.PROJECT_FILES_FILE
  if (file === undefined || file === '') return {}
  const gate = process.env.PROJECT_FILES_GATE
  return {
    projectFiles: rigProjectFilesSourceOf({
      file,
      ...(gate === undefined || gate === '' ? {} : { gate }),
    }),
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

const main = async (): Promise<void> => {
  const probePort = process.env.PROBE_PORT
  const hops = new HopLog(probePort !== undefined)
  if (probePort !== undefined) startHostProbe({ port: Number(probePort), hops })
  const holderLabel = requireEnv('HOLDER_ID')
  const daemonSecret = requireEnv('DAEMON_SECRET')
  const daemonUrl = requireEnv('DAEMON_URL')
  const workspace = requireEnv('WORKSPACE_DIR')
  const sandboxHomeParent = requireEnv('SANDBOX_HOME')
  const scripts = JSON.parse(readFileSync(requireEnv('SCRIPT_FILE'), 'utf8')) as Record<
    string,
    ScriptedModelStep[]
  >

  const pool = createPool(requireEnv('DATABASE_URL'), {
    queryTimeoutMs: numberEnv('DB_QUERY_TIMEOUT_MS', 10_000),
  })
  const db = createDb(pool)
  const log = new JsonLog()
  const mcpEnv = {
    databaseUrl: requireEnv('DATABASE_URL'),
    secretsEncryptionKey: requireEnv('SECRETS_ENCRYPTION_KEY'),
  }
  const mcpConfig =
    mcpConfigOfRig(process.env.FAULT_MCP_SERVERS_FILE).mcpConfig ?? mcpServerPort(mcpEnv)
  const composedPlugins = composedPluginsOf({
    jinaApiKey: process.env.JINA_API_KEY,
    ...mcpEnv,
    mcpConfig,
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
  const mcpControl = mcpControlPort({
    env: {
      ...mcpEnv,
      publicUrl: process.env.ATLAS_API_ORIGIN ?? 'http://127.0.0.1:1',
      trustedOrigins: [],
    },
    macLink: offlineMacLink,
    plane,
  })
  const liveFrames = createRedisLiveFrames({ url: requireEnv('REDIS_URL'), log })
  const commandOutput = createCommandOutputBus({ url: requireEnv('REDIS_URL'), log })
  const podCalls = createRedisPodCallBus({ url: requireEnv('REDIS_URL'), log })
  const wakes = startPgWakeListener({ url: requireEnv('DATABASE_DIRECT_URL'), log })
  const bus = hops.busOf(
    createHostBus({
      wakes,
      liveFrames,
      commandOutput: tappedOutput(commandOutputRelayOf(commandOutput)),
    }),
  )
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
  const observeGate = observeGateOf({ path: process.env.OBSERVE_GATE_FILE })
  const scriptedContextWindow = numberEnv('SCRIPTED_CONTEXT_WINDOW', 0) || undefined
  const modelFor = (args: { sessionId: string }): ModelPort => {
    const { sessionId } = args
    const generation = (generations.get(sessionId) ?? 0) + 1
    generations.set(sessionId, generation)
    const script = scripts[`${sessionId}@${generation}`] ?? scripts[sessionId] ?? []
    const plain = (): ModelPort =>
      new ScriptedModel(scriptedStepsOf(script), undefined, existsSync, scriptedContextWindow)
    const routes = scriptRoutesOf({ sessionId, host: holderLabel, scripts })
    const model =
      routes.length === 0
        ? plain()
        : routedModelOf({
            routes,
            fallback: plain,
            fileExists: existsSync,
            contextWindow: scriptedContextWindow,
          })
    return hops.modelOf({
      model: observeGate.modelOf(
        withFirstChunkMarker(recordModelOf({ model, host: holderLabel, sessionId })),
      ),
      sessionId,
    })
  }
  let shuttingDown = false
  const holder = new SessionHolder({
    presence,
    plane,
    bus,
    timers: rigHolderTimersOf({
      draining: () => shuttingDown,
      drainAbortCapMs: numberEnv('DRAIN_ABORT_CAP_MS', DRAIN_STREAM_ABORT_CAP_MS),
    }),
    runtimes: observeGate.runtimesOf(
      rigRuntimeFactoryOf({
        sandboxHomeParent,
        runtimeArgs: {
          config: testSource(),
          tokens: testTokens(),
          ...rigGithubOf(process.env.RIG_ATLAS_BOT),
          ...rigSigningKeyOf(process.env.RIG_SIGNING_KEY),
          sandbox,
          daemonSecret,
          timers,
          modelFor,
          launchDirectory: workspace,
          panelHolds: (sessionId) => held?.demandOf().panel.countOf(sessionId) ?? 0,
          plugins: rigPluginsOf(composedPlugins),
          ...mediaOf(),
          ...projectFilesOf(),
          ...rigRoutineFoldersOf(),
          routineBacklog: plane.backlog,
          ...(probePort === undefined ? {} : { traceFor: () => new LogTracer(log) }),
          log,
          pingMs: numberEnv('PING_MS', 10_000),
        },
      }),
    ),
    ids: new RandomIds(),
    appendRetryMs: numberEnv('APPEND_RETRY_MS', 2_500),
    drainCapMs: numberEnv('DRAIN_CAP_MS', DRAIN_IN_FLIGHT_CAP_MS),
    sweepMs: numberEnv('SWEEP_MS', 20_000),
    commands: composeCommands([...nativeCommands, ...composedPlugins.commands]),
    commandHandlers: nativeCommandHandlers,
    podCommands: [composedPlugins.pod.commands],
    control: rigPodControlOf({ db, plane }),
    mcp: (sessionId) => mcpControl.of(sessionId),
    pluginViews: hostViews,
    foldVersion: hostFoldVersionOf(hostViews),
    controlHandlers: new Map([
      ...nativeControlHandlersOf({ suggestName: async () => null }),
      [resize.spec.name, podResizeHandlerOf({ plane, dispatcher: noPodResizeDispatcher })],
    ]),
    log,
    podCallBus: podCalls,
    ...rigContextMirrorOf(sandboxHomeParent),
    ...rigOperatorOf(sandboxHomeParent),
    ...notifyOf(),
    onHostIdChanged: () => watch?.recompute(),
  })
  held = holder
  await holder.start()
  const poller = new McpTaskPoller({ plane, config: mcpConfig, mcp: mcpControl, log })
  poller.onApplicationBootstrap()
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

  const shutdown = async (): Promise<void> => {
    if (shuttingDown) process.exit(1)
    shuttingDown = true
    log.info({ source: 'host-process', message: 'draining' })
    await poller.beforeApplicationShutdown()
    await holder.drain()
    await watch?.close()
    await pgPresence.close()
    await wakes.close()
    await liveFrames.close()
    await commandOutput.close()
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
