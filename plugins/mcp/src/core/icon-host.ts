import type { PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

const hostOf = (args: { url: string | undefined; protocols: readonly string[] }) => {
  if (args.url === undefined) return undefined
  try {
    const parsed = new URL(args.url)
    if (!args.protocols.includes(parsed.protocol)) return undefined
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
    return host === '' ? undefined : host
  } catch {
    return undefined
  }
}

export const iconHostOf = (args: {
  url?: string | undefined
  serverInfo?: Pick<PodMcpServerInfo, 'websiteUrl'> | undefined
}): string | undefined =>
  hostOf({ url: args.url, protocols: ['https:', 'http:'] }) ??
  hostOf({ url: args.serverInfo?.websiteUrl, protocols: ['https:'] })
