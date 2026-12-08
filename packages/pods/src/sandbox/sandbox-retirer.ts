import type { Db } from '@dltech/atlas-db'

import { PLATFORM_CREDENTIAL_GAP } from '../config/platform-credentials'
import type { PodsEnv } from '../env'
import { SandboxNotConfiguredError } from '../runtime/sandbox-not-configured-error'
import { liveAgent37Client, type Agent37Client } from './agent37/agent37-client'
import { unlinkAgent37Instance } from './agent37/agent37-instance-store'
import { retireAgent37Instance } from './agent37/agent37-retire'

export type SandboxRetirer = {
  retire(args: { podSessionId: string; instanceId: string }): Promise<void>
  unlink(args: { podSessionId: string; instanceId: string }): Promise<boolean>
}

export const sandboxRetirerOf = (args: {
  client: Agent37Client | null
  unlink: SandboxRetirer['unlink']
  log?: ((line: string) => void) | undefined
}): SandboxRetirer => ({
  retire: async ({ podSessionId, instanceId }) => {
    if (args.client === null) throw new SandboxNotConfiguredError(PLATFORM_CREDENTIAL_GAP)
    await retireAgent37Instance({ client: args.client, instanceId, podSessionId, log: args.log })
  },
  unlink: (unlinkArgs) => args.unlink(unlinkArgs),
})

export const podRetirerOf = (args: {
  env: Pick<PodsEnv, 'agent37'>
  db: Db
  log?: ((line: string) => void) | undefined
}): SandboxRetirer =>
  sandboxRetirerOf({
    client:
      args.env.agent37 === null ? null : liveAgent37Client({ apiKey: args.env.agent37.apiKey }),
    unlink: (unlinkArgs) => unlinkAgent37Instance({ db: args.db, ...unlinkArgs }),
    log: args.log,
  })
