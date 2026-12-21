import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

const originOf = (value: string): string | null => {
  try {
    const { protocol, origin } = new URL(value)
    return protocol === 'http:' || protocol === 'https:' ? origin : null
  } catch {
    return null
  }
}

export function previewPortForUrl(args: { url: string; ports: PreviewPort[] }): PreviewPort | null {
  const origin = originOf(args.url)
  if (origin === null) return null
  return (
    args.ports.find(
      (port) => originOf(port.url) === origin || originOf(port.frameSrc ?? '') === origin,
    ) ?? null
  )
}
