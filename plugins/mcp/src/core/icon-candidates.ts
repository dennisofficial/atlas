import type { PodMcpIconRef, PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

const TARGET_EDGE_PX = 64

const DATA_IMAGE = /^data:image\/(png|jpeg|webp|svg\+xml)[;,]/i

const UNKNOWN_DISTANCE = Number.MAX_SAFE_INTEGER

export type McpIconCandidates = { light: PodMcpIconRef[]; dark: PodMcpIconRef[] }

const originOf = (url: string | undefined): string | undefined => {
  if (url === undefined) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : undefined
  } catch {
    return undefined
  }
}

const websiteHostOf = (serverInfo: PodMcpServerInfo | undefined): string | undefined => {
  try {
    const parsed = new URL(serverInfo?.websiteUrl ?? '')
    return parsed.protocol === 'https:' ? parsed.host : undefined
  } catch {
    return undefined
  }
}

const isAllowed = (args: {
  icon: PodMcpIconRef
  serverOrigin: string | undefined
  websiteHost: string | undefined
}): boolean => {
  if (args.serverOrigin !== undefined && DATA_IMAGE.test(args.icon.src)) return true
  let parsed: URL
  try {
    parsed = new URL(args.icon.src)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  if (args.serverOrigin !== undefined) return parsed.origin === args.serverOrigin
  return args.websiteHost !== undefined && parsed.host === args.websiteHost
}

const edgesOf = (sizes: readonly string[] | undefined): number[] =>
  (sizes ?? []).flatMap((size) => {
    const match = /^(\d+)x(\d+)$/i.exec(size.trim())
    return match === null ? [] : [Number(match[1])]
  })

const isVector = (icon: PodMcpIconRef): boolean =>
  icon.mimeType?.toLowerCase() === 'image/svg+xml' ||
  /^data:image\/svg\+xml/i.test(icon.src) ||
  /\.svg(\?|#|$)/i.test(icon.src) ||
  (icon.sizes ?? []).some((size) => size.trim().toLowerCase() === 'any')

const distanceOf = (icon: PodMcpIconRef): number => {
  const edges = edgesOf(icon.sizes)
  if (edges.length === 0) return UNKNOWN_DISTANCE
  return Math.min(...edges.map((edge) => Math.abs(edge - TARGET_EDGE_PX)))
}

const rankOf = (icon: PodMcpIconRef): [number, number] => [
  isVector(icon) ? 1 : 0,
  isVector(icon) ? 0 : distanceOf(icon),
]

const bySuitability = (left: PodMcpIconRef, right: PodMcpIconRef): number => {
  const [leftKind, leftDistance] = rankOf(left)
  const [rightKind, rightDistance] = rankOf(right)
  return leftKind - rightKind || leftDistance - rightDistance
}

export const serverIconCandidatesOf = (args: {
  serverInfo: PodMcpServerInfo | undefined
  serverUrl?: string | undefined
}): McpIconCandidates => {
  const serverOrigin = originOf(args.serverUrl)
  const websiteHost = websiteHostOf(args.serverInfo)
  const allowed = (args.serverInfo?.icons ?? [])
    .filter((icon) => isAllowed({ icon, serverOrigin, websiteHost }))
    .sort(bySuitability)
  return {
    light: allowed.filter((icon) => icon.theme !== 'dark'),
    dark: allowed.filter((icon) => icon.theme !== 'light'),
  }
}
