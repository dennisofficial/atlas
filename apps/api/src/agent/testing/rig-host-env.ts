import { join } from 'node:path'

import type { HostKnobs } from './fault-rig'

export const RIG_SECRET = 'fault-rig-secret'

export const RIG_ENCRYPTION_KEY = 'YXRsYXMtZmF1bHQtcmlnLXVudXNlZC1rZXktMzJiISE='

const PROD_PORT_ENV: Record<string, string> = {
  CLOUDFLARE_API_TOKEN: 'fault-rig-unused',
  CLOUDFLARE_ACCOUNT_ID: 'fault-rig-unused',
  CLOUDFLARE_ZONE_ID: 'fault-rig-unused',
}

export const hostEnv = (args: {
  home: string
  sandboxHomeParent: string
  databaseUrl: string
  directUrl: string
  presenceUrl: string
  redisUrl: string
  label: string
  daemonUrl: string
  daemonUrls: Record<string, string> | undefined
  daemonUrlFile: string | undefined
  scriptFile: string
  workspace: string
  knobs: HostKnobs | undefined
  firstChunkFile: string | undefined
  setupScript: string | undefined
}): Record<string, string> => {
  const { knobs } = args
  const daemonUrls = args.daemonUrls ?? knobs?.daemonUrls
  return {
    ATLAS_HOME: args.home,
    SANDBOX_HOME: args.sandboxHomeParent,
    DATABASE_URL: args.databaseUrl,
    DATABASE_DIRECT_URL: args.directUrl,
    PRESENCE_DATABASE_URL: args.presenceUrl,
    REDIS_URL: args.redisUrl,
    HOLDER_ID: args.label,
    DAEMON_URL: args.daemonUrl,
    DAEMON_SECRET: RIG_SECRET,
    SECRETS_ENCRYPTION_KEY: RIG_ENCRYPTION_KEY,
    ATLAS_API_ORIGIN: 'http://127.0.0.1:1',
    SCRIPT_FILE: args.scriptFile,
    WORKSPACE_DIR: args.workspace,
    ...(args.setupScript === undefined ? {} : { SETUP_SCRIPT: args.setupScript }),
    APPEND_RETRY_MS: String(knobs?.appendRetryMs ?? 2_500),
    ...(knobs?.drainCapMs === undefined ? {} : { DRAIN_CAP_MS: String(knobs.drainCapMs) }),
    ...(knobs?.drainAbortCapMs === undefined
      ? {}
      : { DRAIN_ABORT_CAP_MS: String(knobs.drainAbortCapMs) }),
    PING_MS: String(knobs?.pingMs ?? 10_000),
    ...(daemonUrls === undefined ? {} : { DAEMON_URLS: JSON.stringify(daemonUrls) }),
    ...(args.daemonUrlFile === undefined ? {} : { DAEMON_URL_FILE: args.daemonUrlFile }),
    ...(knobs?.noRing === true ? { NO_RING: '1' } : {}),
    ...(knobs?.poolMax === undefined ? {} : { DATABASE_POOL_MAX: String(knobs.poolMax) }),
    ...(knobs?.queryTimeoutMs === undefined
      ? {}
      : { DB_QUERY_TIMEOUT_MS: String(knobs.queryTimeoutMs) }),
    ...(knobs?.toolOutputFile === undefined ? {} : { TOOL_OUTPUT_FILE: knobs.toolOutputFile }),
    ...(knobs?.sweepMs === undefined ? {} : { SWEEP_MS: String(knobs.sweepMs) }),
    ...(knobs?.fault === undefined ? {} : { FAULT: knobs.fault }),
    ...(args.firstChunkFile === undefined ? {} : { FIRST_CHUNK_FILE: args.firstChunkFile }),
    ...(knobs?.plugins === true ? { FAULT_PLUGINS: '1' } : {}),
    ...(knobs?.prodPorts === true ? { RIG_PROD_PORTS: '1', ...PROD_PORT_ENV } : {}),
    ...(knobs?.mcpServersFile === undefined
      ? {}
      : { FAULT_MCP_SERVERS_FILE: join(args.workspace, knobs.mcpServersFile) }),
    ...(knobs?.faultTools === true ? { FAULT_TOOLS: '1' } : {}),
    ...(knobs?.faultResources === true ? { FAULT_RESOURCES: '1' } : {}),
    ...(knobs?.pluginToolGate === undefined
      ? {}
      : { PLUGIN_TOOL_GATE: JSON.stringify(knobs.pluginToolGate) }),
    ...(knobs?.modelRequestsFile === undefined
      ? {}
      : { MODEL_REQUESTS_FILE: knobs.modelRequestsFile }),
    ...(knobs?.scriptedContextWindow === undefined
      ? {}
      : { SCRIPTED_CONTEXT_WINDOW: String(knobs.scriptedContextWindow) }),
    ...(knobs?.rotation === undefined ? {} : { ROTATION_SETTINGS: JSON.stringify(knobs.rotation) }),
    ...(knobs?.mediaStoreRoot === undefined ? {} : { MEDIA_STORE_ROOT: knobs.mediaStoreRoot }),
    ...(knobs?.contextMirrorDir === undefined
      ? {}
      : { CONTEXT_MIRROR_DIR: knobs.contextMirrorDir }),
    ...(knobs?.instanceIdFile === undefined
      ? {}
      : { INSTANCE_ID_FILE: join(args.workspace, knobs.instanceIdFile) }),
    ...(knobs?.remoteDir === undefined
      ? {}
      : { REMOTE_URL: `file://${join(args.workspace, knobs.remoteDir)}` }),
    ...(knobs?.wakeGateFile === undefined
      ? {}
      : { WAKE_GATE_FILE: join(args.workspace, knobs.wakeGateFile) }),
    ...(knobs?.observeGateFile === undefined
      ? {}
      : { OBSERVE_GATE_FILE: join(args.workspace, knobs.observeGateFile) }),
    ...(knobs?.projectFilesFile === undefined
      ? {}
      : { PROJECT_FILES_FILE: join(args.workspace, knobs.projectFilesFile) }),
    ...(knobs?.projectFilesGate === undefined
      ? {}
      : { PROJECT_FILES_GATE: join(args.workspace, knobs.projectFilesGate) }),
    ...(knobs?.signingKey === true ? { RIG_SIGNING_KEY: '1' } : {}),
    ...(knobs?.atlasBot === true ? { RIG_ATLAS_BOT: '1' } : {}),
    ...(knobs?.routineFolderEndpoint === undefined
      ? {}
      : { ROUTINE_FOLDER_ENDPOINT: knobs.routineFolderEndpoint }),
    ...(knobs?.notifyLog === true ? { NOTIFY_FILE: join(args.workspace, 'notify.jsonl') } : {}),
    ...(knobs?.probePort === undefined ? {} : { PROBE_PORT: String(knobs.probePort) }),
    ...(knobs?.podResizeLog === true
      ? { POD_RESIZE_FILE: join(args.workspace, 'pod-resize.jsonl') }
      : {}),
  }
}
