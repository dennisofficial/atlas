import type { DaemonFrame } from '../frames'

export const helloReplyOf = (args: {
  bootId: string
  version: string
  capabilities?: readonly string[] | undefined
  protocol?: number | undefined
  minProtocol?: number | undefined
}): DaemonFrame => ({
  kind: 'hello-reply',
  bootId: args.bootId,
  version: args.version,
  capabilities: [...(args.capabilities ?? [])],
  ...(args.protocol === undefined ? {} : { protocol: args.protocol }),
  ...(args.minProtocol === undefined ? {} : { minProtocol: args.minProtocol }),
})
