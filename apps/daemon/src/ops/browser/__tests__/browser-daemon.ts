import { randomUUID } from 'node:crypto'

import {
  DAEMON_LINK_PROTOCOL_MIN_VERSION,
  DAEMON_LINK_PROTOCOL_VERSION,
  EDaemonCapability,
} from '@dltech/atlas-protocol'
import { DaemonEngine } from '@dltech/atlas-protocol/engine'
import { z } from 'zod'

import { DiskCallStore, daemonHomeFromEnv } from '../../../disk-store'
import { protectionReportOf } from '../../../protection'
import { listenWebSocket } from '../../../transport'
import { BROWSER_ACCOUNT } from '../account'
import { browserGroup } from '../index'
import { confined, type Confinement } from '../jail'
import { currentAccount } from './browser-rig'

export const BROWSER_SPEC_ENV = 'ATLAS_BROWSER_SPEC'

export const browserSpecSchema = z.object({
  dir: z.string(),
  chromium: z.string(),
  xvfb: z.string(),
  real: z.boolean(),
  stall: z.enum(['chrome', 'Xvfb']).optional(),
  actDeadlineMs: z.number().optional(),
})

export type BrowserSpec = z.infer<typeof browserSpecSchema>

const stalled =
  (args: { confine: Confinement; binary: BrowserSpec['stall'] }): Confinement =>
  (call) => {
    const cmd = args.confine(call)
    if (args.binary === undefined || !call.cmd[0]?.endsWith(`/${args.binary}`)) return cmd
    return ['/bin/sh', '-c', 'sleep 2; exec "$@"', 'sh', ...cmd]
  }

const serve = async (): Promise<void> => {
  const spec = browserSpecSchema.parse(JSON.parse(process.env[BROWSER_SPEC_ENV] ?? ''))
  const token = process.env.DAEMON_TOKEN ?? ''
  const home = daemonHomeFromEnv(process.env)
  const engine = new DaemonEngine({
    bootId: randomUUID(),
    version: 'spec',
    protocol: DAEMON_LINK_PROTOCOL_VERSION,
    minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
    token,
    store: new DiskCallStore(home),
    groups: [
      browserGroup({
        env: process.env,
        home,
        browserDir: spec.dir,
        chromiumPath: spec.chromium,
        xvfbPath: spec.xvfb,
        browserActDeadlineMs: spec.actDeadlineMs,
        browserAccount: spec.real ? BROWSER_ACCOUNT : currentAccount(),
        browserConfinement: stalled({
          confine: spec.real ? confined : ({ cmd }) => [...cmd],
          binary: spec.stall,
        }),
      }),
    ],
    capabilities: [EDaemonCapability.BrowserAct],
    health: () => ({ protection: protectionReportOf({ enabled: false }) }),
    onFault: ({ error }) => console.error(error),
  })
  await engine.open()
  const listener = listenWebSocket({
    engine,
    port: 0,
    token,
    version: 'spec',
    protocol: DAEMON_LINK_PROTOCOL_VERSION,
    minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
    drain: () => undefined,
    restart: () => undefined,
    cpu: () => ({ usageUsec: null }),
  })
  console.log(`atlas-daemon spec listening on ${listener.port} bootId=${randomUUID()}`)
}

if (import.meta.main) await serve()
