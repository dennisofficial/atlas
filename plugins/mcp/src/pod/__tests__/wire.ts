export type WireRequest = { headers: Record<string, string>; body: Record<string, unknown> }

export type WireProxy = {
  url: string
  requests: WireRequest[]
  stop: () => Promise<void>
}

export const wireProxyOf = (upstream: () => string): WireProxy => {
  const requests: WireRequest[] = []
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request: Request) => {
      const text = await request.text()
      if (text !== '')
        requests.push({
          headers: Object.fromEntries(new Headers(request.headers).entries()),
          body: JSON.parse(text) as Record<string, unknown>,
        })
      return await fetch(
        new Request(upstream(), {
          method: request.method,
          headers: request.headers,
          ...(text === '' ? {} : { body: text }),
        }),
      )
    },
  })
  return {
    url: `http://127.0.0.1:${server.port}/mcp`,
    requests,
    stop: async () => {
      await server.stop(true)
    },
  }
}

export const authorizationOf = (requests: readonly WireRequest[]): (string | undefined)[] =>
  requests.map((request) => request.headers['authorization'])
