import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  DAEMON_LINK_PROTOCOL_MIN_VERSION,
  DAEMON_LINK_PROTOCOL_VERSION,
  EDaemonCapability,
  EProtection,
} from '@dltech/atlas-protocol'
import { DaemonEngine, daemonToken } from '@dltech/atlas-protocol/engine'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'

import { DiskCallStore } from '../../../daemon/src/disk-store'
import { daemonGroups } from '../../../daemon/src/ops'
import { listenWebSocket } from '../../../daemon/src/transport'
import { daemonCpuReadingOf } from '../../../daemon/src/cpu'

const FARM_VERSION = 'bench-farm'

const startOne = async (args: { sessionId: string; secret: string; root: string }) => {
  const home = join(args.root, args.sessionId)
  const daemonHome = join(home, 'daemon')
  mkdirSync(daemonHome, { recursive: true })
  const token = daemonToken({ secret: args.secret, sandboxName: sandboxNameOf(args.sessionId) })
  const env = { PATH: process.env.PATH, HOME: home, ATLAS_DAEMON_HOME: daemonHome }
  const engine = new DaemonEngine({
    bootId: randomUUID(),
    version: FARM_VERSION,
    token,
    store: new DiskCallStore(daemonHome),
    groups: daemonGroups({ env, home }),
    capabilities: [
      EDaemonCapability.ExecDeadline,
      EDaemonCapability.McpRequest,
      EDaemonCapability.CancelScope,
    ],
    health: () => ({
      protection: {
        cgroups: { status: EProtection.Unsupported },
        oomScoreAdj: { status: EProtection.Unsupported },
      },
    }),
    onFault: ({ error }) => console.error('farm daemon fault', error),
  })
  await engine.open()
  const listener = listenWebSocket({
    engine,
    port: 0,
    token,
    version: FARM_VERSION,
    protocol: DAEMON_LINK_PROTOCOL_VERSION,
    minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
    drain: () => undefined,
    restart: () => undefined,
    cpu: () => daemonCpuReadingOf(),
  })
  return `ws://127.0.0.1:${listener.port}`
}

const main = async (): Promise<void> => {
  const [secret, ...sessionIds] = process.argv.slice(2)
  if (secret === undefined) throw new Error('usage: daemon-farm.ts <secret> <sessionId>...')
  const root = mkdtempSync(join(tmpdir(), 'atlas-host-bench-farm-'))
  const urls: Record<string, string> = {}
  for (const sessionId of sessionIds) urls[sessionId] = await startOne({ sessionId, secret, root })
  console.log(`FARM ${JSON.stringify(urls)}`)
}

await main()
