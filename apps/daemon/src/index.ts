import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'

import { messageOf } from '@dltech/atlas-core'
import {
  DAEMON_LINK_PROTOCOL_MIN_VERSION,
  DAEMON_LINK_PROTOCOL_VERSION,
  DAEMON_PORT,
  DAEMON_PORT_ENV,
  DAEMON_RESTART_HINT_ENV,
  EDaemonCapability,
  TERMINAL_SOCKET_PORT,
  TERMINAL_SOCKET_PORT_ENV,
  WEB_ORIGINS_ENV,
} from '@dltech/atlas-protocol'
import { DaemonEngine } from '@dltech/atlas-protocol/engine'
import { CGROUP_ROOT } from '@dltech/atlas-sandbox'

import { isAtlasVolumeMounted } from './atlas-volume'
import { startBoxSweeper } from './box-sweeper'
import { ATLAS_VOLUME_BUN_CACHE, sanitizeChildEnv, withVolumeBunCache } from './child-env'
import { daemonCpuReadingOf } from './cpu'
import { DiskCallStore, daemonHomeFromEnv } from './disk-store'
import { daemonGroups } from './ops'
import { TerminalHub } from './ops/terminal/hub'
import { CGROUP_ROOT_ENV, protectDaemon, workMemory } from './protection'
import { listenTerminalSocket, webOriginsOf } from './terminal-socket'
import { listenWebSocket } from './transport'
import { DAEMON_VERSION } from './version'

const required = (args: { env: Record<string, string | undefined>; name: string }): string => {
  const value = args.env[args.name]
  if (value === undefined || value.trim() === '') {
    throw new Error(`atlas-daemon refuses to start without ${args.name}`)
  }
  return value
}

const env = process.env
let token: string
try {
  token = required({ env, name: 'DAEMON_TOKEN' })
  required({ env, name: 'ATLAS_SANDBOX_NAME' })
} catch (error) {
  console.error(messageOf(error))
  process.exit(78)
}
delete env.DAEMON_TOKEN

const home = daemonHomeFromEnv(env)
const protection = protectDaemon(env)
startBoxSweeper({ root: env[CGROUP_ROOT_ENV] ?? CGROUP_ROOT })
const atlasVolumeMounted = (): boolean => {
  try {
    return isAtlasVolumeMounted(readFileSync('/proc/mounts', 'utf8'))
  } catch {
    return false
  }
}
const ensureBunCacheDir = (): void => {
  try {
    mkdirSync(ATLAS_VOLUME_BUN_CACHE, { recursive: true })
  } catch (error) {
    console.error(`atlas-daemon could not create ${ATLAS_VOLUME_BUN_CACHE}: ${String(error)}`)
  }
}
const atlasVolume = atlasVolumeMounted()
if (atlasVolume) ensureBunCacheDir()
const childEnv = withVolumeBunCache({ env: sanitizeChildEnv(env), atlasVolume })
const bootId = randomUUID()
const terminals = new TerminalHub()
const engine = new DaemonEngine({
  bootId,
  version: DAEMON_VERSION,
  protocol: DAEMON_LINK_PROTOCOL_VERSION,
  minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
  token,
  store: new DiskCallStore(home),
  groups: daemonGroups({ env: childEnv, home, terminals }),
  capabilities: [
    EDaemonCapability.ExecDeadline,
    EDaemonCapability.ExecOutputLimit,
    EDaemonCapability.McpRequest,
    EDaemonCapability.CancelScope,
    EDaemonCapability.Browser,
    EDaemonCapability.BrowserAct,
  ],
  health: () => {
    const memory = workMemory(env)
    return { protection, ...(memory === undefined ? {} : { memory }) }
  },
  onFault: ({ key, error }) => {
    console.error(`atlas-daemon fault${key === undefined ? '' : ` on ${key}`}:`, error)
  },
})
await engine.open()

const terminalSocket = listenTerminalSocket({
  port: Number(env[TERMINAL_SOCKET_PORT_ENV] ?? TERMINAL_SOCKET_PORT),
  daemonToken: token,
  webOrigins: webOriginsOf(env[WEB_ORIGINS_ENV]),
  terminals,
})

let drained = false
const handleDrain = (deadlineMs: number): void => {
  if (drained) return
  drained = true
  console.log('atlas-daemon draining')
  void engine
    .drain({ deadlineMs })
    .then(() => {
      terminalSocket.closeAll('draining')
      listener.stop()
      return engine.stop()
    })
    .then(() => process.exit(0))
}

const handleRestart = async (bundleUrl?: string | undefined): Promise<void> => {
  if (drained) return
  drained = true
  const hintPath = env[DAEMON_RESTART_HINT_ENV]
  if (bundleUrl !== undefined && hintPath !== undefined && hintPath !== '') {
    await writeFile(hintPath, `${bundleUrl}\n`).catch((error: unknown) => {
      console.error(`atlas-daemon could not record its restart bundle: ${String(error)}`)
    })
  }
  console.log('atlas-daemon restarting')
  terminalSocket.closeAll('restarted')
  setTimeout(() => {
    listener.stop()
    void engine.stop().then(() => process.exit(0))
  }, 100)
}

const listener = listenWebSocket({
  engine,
  port: Number(env[DAEMON_PORT_ENV] ?? DAEMON_PORT),
  token,
  version: DAEMON_VERSION,
  protocol: DAEMON_LINK_PROTOCOL_VERSION,
  minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
  drain: handleDrain,
  restart: handleRestart,
  cpu: () => daemonCpuReadingOf(),
})

const handleSignal = (): void => {
  listener.stop()
  terminalSocket.closeAll('draining')
  void engine.stop().then(() => process.exit(0))
}
process.on('SIGTERM', handleSignal)
process.on('SIGINT', handleSignal)

console.log(
  `atlas-daemon ${DAEMON_VERSION} listening on ${listener.port} bootId=${bootId} protection=${JSON.stringify(protection)} terminalSocket=${terminalSocket.port}`,
)
