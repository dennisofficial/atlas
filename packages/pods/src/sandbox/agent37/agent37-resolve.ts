import type { SandboxTarget } from '../sandbox-provider'

import type { Agent37Client } from './agent37-client'
import { agent37CreateBodyOf } from './agent37-create'
import { waitForAgent37Instance } from './agent37-daemon'
import {
  agent37InstanceNameOf,
  type Agent37Env,
  type Agent37InstanceIds,
} from './agent37-instances'
import { AGENT37_NO_DEADLINE_MS } from './agent37-poll'
import { agent37WakeFailureOf } from './agent37-provider-failure'

export type Agent37Resolved = {
  instanceId: string
  sandboxName: string
  created: boolean
  createCallMs?: number
  createRunningMs?: number
}

export const resolveAgent37Instance = async (args: {
  target: SandboxTarget
  client: Agent37Client
  env: Agent37Env
  instances: Agent37InstanceIds
  daemonBundleUrl: string
  token: (args: { podSessionId: string }) => string
  signal: AbortSignal
  monotonicNow?: (() => number) | undefined
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  log?: ((line: string) => void) | undefined
}): Promise<Agent37Resolved> => {
  const { client } = args
  const podSessionId = args.target.sandboxSessionId
  const sandboxName = agent37InstanceNameOf(podSessionId)
  const known = await args.instances.find({ podSessionId })
  if (known !== null) return { instanceId: known, sandboxName, created: false }
  const now = args.monotonicNow ?? (() => performance.now())
  const creatingAt = now()
  const creatingAtWallMs = Date.now()
  const instance = await client.create(
    agent37CreateBodyOf({
      env: args.env,
      podSessionId,
      sandboxName,
      token: args.token({ podSessionId }),
      bundleUrl: args.daemonBundleUrl,
      ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
      ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
      ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
    }),
  )
  const createdAt = now()
  args.log?.(`agent37 created instance ${instance.id} for ${podSessionId}`)
  await args.instances.remember({ podSessionId, instanceId: instance.id })
  await waitForAgent37Instance({
    client,
    instanceId: instance.id,
    budgetMs: AGENT37_NO_DEADLINE_MS,
    signal: args.signal,
    givenUp: ({ instance: seen, waitedMs }) =>
      agent37WakeFailureOf({
        instance: seen,
        elapsedMs: waitedMs,
        wakeStartedAtMs: creatingAtWallMs,
      }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
  const runningAt = now()
  args.signal.throwIfAborted()
  const readAt = new Date().toISOString()
  const declared = await client.get({ id: instance.id })
  await args.instances.seedStatus({
    podSessionId,
    instanceId: instance.id,
    status: declared.status,
    at: readAt,
  })
  return {
    instanceId: instance.id,
    sandboxName,
    created: true,
    createCallMs: Math.max(0, createdAt - creatingAt),
    createRunningMs: Math.max(0, runningAt - createdAt),
  }
}
