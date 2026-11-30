import type { Db } from '@dltech/atlas-db'

import type { PodsEnv } from '../env'
import { DAEMON_BUNDLE_ROUTE } from '../http/daemon-bundle-route'
import { agent37InstanceIdsOf } from './agent37/agent37-instance-store'
import { Agent37SandboxProvider } from './agent37/agent37-sandbox-provider'
import type { SandboxProvider } from './sandbox-provider'

export type SandboxProvidersEnv = Pick<
  PodsEnv,
  'daemonBundlePath' | 'daemonSecret' | 'apiOrigin' | 'agent37' | 'publicUrl'
>

const sandboxLog = (line: string): void => {
  console.log(JSON.stringify({ level: 'info', source: 'sandbox', message: line }))
}

export const sandboxProviderOf = (args: {
  env: SandboxProvidersEnv
  db: Db
}): SandboxProvider | null => {
  const agent37 = args.env.agent37
  if (agent37 === null) return null
  return new Agent37SandboxProvider({
    env: agent37,
    daemonBundle: { path: args.env.daemonBundlePath },
    daemonBundleUrl: `${args.env.publicUrl.replace(/\/$/, '')}/${DAEMON_BUNDLE_ROUTE}`,
    daemonSecret: args.env.daemonSecret,
    instances: agent37InstanceIdsOf(args.db),
    log: sandboxLog,
  })
}
