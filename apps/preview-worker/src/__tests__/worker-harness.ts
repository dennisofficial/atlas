import { handlePreviewRequest } from '../worker'
import type { TunnelWait } from '../tunnel-wait'

export const HOST = 'https://3000-abcdefghij.byatlas.dev'
export const INSTANT_TUNNEL_WAIT: TunnelWait = {
  budgetMs: 0,
  tries: 1,
  intervalMs: 0,
  now: () => 0,
  sleep: async () => undefined,
}

export function recorder(response: () => Response) {
  const seen: Request[] = []
  return {
    seen,
    upstream: async (request: Request) => {
      seen.push(request)
      return response()
    },
  }
}

export async function run(args: {
  url: string
  init?: RequestInit
  response: () => Response
  domain?: string
  tunnelWait?: TunnelWait
}) {
  const { url, init, response, domain, tunnelWait } = args
  const upstream = recorder(response)
  const result = await handlePreviewRequest({
    request: new Request(url, init),
    upstream: upstream.upstream,
    domain,
    tunnelWait,
  })
  return { result, seen: upstream.seen }
}
