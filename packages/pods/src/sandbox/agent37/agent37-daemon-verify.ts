import type { DeadlineHold } from '../wake-deadline'
import type { DaemonHello } from '../sandbox-provider'

import type { Agent37Client } from './agent37-client'
import {
  agent37BundleVersionOf,
  daemonSkewOf,
  EDaemonSkew,
  pinnedDaemonBundleUrlOf,
  waitForAgent37Daemon,
  type Agent37DaemonBundle,
} from './agent37-daemon'
import { repairAgent37IfWedged } from './agent37-lifecycle'

export const verifyAgent37Daemon = async (args: {
  client: Agent37Client
  instanceId: string
  token: string
  bundle: Agent37DaemonBundle
  bundleUrl: string
  budgetMs: number
  signal: AbortSignal
  hold?: DeadlineHold | undefined
  hello?: DaemonHello | undefined
  log?: ((line: string) => void) | undefined
}): Promise<boolean> => {
  const { client } = args
  const version = await agent37BundleVersionOf(args.bundle.path)
  const want = { version, url: pinnedDaemonBundleUrlOf({ url: args.bundleUrl, version }) }
  if (
    args.hello !== undefined &&
    daemonSkewOf({
      report: {
        version: args.hello.version,
        protocol: args.hello.protocol,
        minProtocol: args.hello.minProtocol,
      },
      want,
    }) === EDaemonSkew.Compatible
  ) {
    return false
  }
  return await waitForAgent37Daemon({
    client,
    instanceId: args.instanceId,
    want,
    token: args.token,
    budgetMs: args.budgetMs,
    signal: args.signal,
    repair: () =>
      repairAgent37IfWedged({
        client,
        id: args.instanceId,
        signal: args.signal,
        ...(args.hold === undefined ? {} : { hold: args.hold }),
        ...(args.log === undefined ? {} : { log: args.log }),
      }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
}
