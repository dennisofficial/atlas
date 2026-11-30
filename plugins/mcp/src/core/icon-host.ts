import type { PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/

const isPublicLookingHost = (host: string): boolean => {
  if (!host.includes('.')) return false
  if (host.startsWith('[') || host.includes(':')) return false
  if (host === 'localhost' || host.endsWith('.localhost')) return false
  return !IPV4.test(host)
}

const parsedOf = (args: {
  url: string | undefined
  protocols: readonly string[]
}): URL | undefined => {
  if (args.url === undefined) return undefined
  try {
    const parsed = new URL(args.url)
    return args.protocols.includes(parsed.protocol) ? parsed : undefined
  } catch {
    return undefined
  }
}

const publicHostOf = (parsed: URL): string | undefined => {
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  return isPublicLookingHost(host) ? host : undefined
}

export const iconHostOf = (args: {
  url?: string | undefined
  serverInfo?: Pick<PodMcpServerInfo, 'websiteUrl'> | undefined
}): string | undefined => {
  const server = parsedOf({ url: args.url, protocols: ['https:', 'http:'] })
  if (server !== undefined) return publicHostOf(server)
  const website = parsedOf({ url: args.serverInfo?.websiteUrl, protocols: ['https:'] })
  return website === undefined ? undefined : publicHostOf(website)
}
