import { DAEMON_PORT } from '@dltech/atlas-protocol'

import type { DaemonEndpoint, EPodStart } from '../sandbox-provider'

import type { Agent37Client } from './agent37-client'
import type { Agent37InstanceIds } from './agent37-instances'
import type { Agent37Resolved } from './agent37-resolve'
import type { Agent37Instance } from './agent37-types'

export const AGENT37_DAEMON_PORT = DAEMON_PORT
export const AGENT37_SIGNED_TTL_SECONDS = 7 * 24 * 60 * 60

// https://www.agent37.com/docs/agents-api/urls — every port answers at
// `https://{instanceId}-{port}.agent37.app`, and WebSocket upgrades pass through. The host's
// connector cannot set request headers, so the socket authenticates with a signed URL whose
// `a37_token` the edge consumes; our own daemon token still rides the hello frame.
export const agent37EndpointOf = async (args: {
  client: Agent37Client
  instanceId: string
  token: string
  sandboxName: string
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  start?: EPodStart | undefined
}): Promise<DaemonEndpoint> => {
  const signed = await args.client.signedUrl({
    id: args.instanceId,
    port: AGENT37_DAEMON_PORT,
    ttlSeconds: AGENT37_SIGNED_TTL_SECONDS,
  })
  return {
    url: signed.replace(/^https:/, 'wss:'),
    token: args.token,
    sandboxName: args.sandboxName,
    ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
    ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
    ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
    ...(args.start === undefined ? {} : { start: args.start }),
  }
}

export const agent37SeededEndpointOf = async (args: {
  client: Agent37Client
  instances: Agent37InstanceIds
  podSessionId: string
  resolved: Agent37Resolved
  token: string
  start: EPodStart
  instance: Agent37Instance
  readAt: string
}): Promise<DaemonEndpoint> => {
  const { resolved, instance } = args
  const [, endpoint] = await Promise.all([
    resolved.created
      ? undefined
      : args.instances.seedStatus({
          podSessionId: args.podSessionId,
          instanceId: resolved.instanceId,
          status: instance.status,
          at: args.readAt,
        }),
    agent37EndpointOf({
      client: args.client,
      instanceId: resolved.instanceId,
      token: args.token,
      sandboxName: resolved.sandboxName,
      start: args.start,
      ...(instance.resources?.cpu === undefined ? {} : { vcpus: instance.resources.cpu }),
      ...(instance.resources?.memory === undefined ? {} : { memoryGb: instance.resources.memory }),
      ...(instance.resources?.disk === undefined ? {} : { diskGb: instance.resources.disk }),
    }),
  ])
  return endpoint
}
