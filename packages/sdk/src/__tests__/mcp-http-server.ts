import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'

export type HttpFixture = {
  url: string
  hits: string[]
  terminated(): boolean
  close(): Promise<void>
}

const serverOf = (): McpServer => {
  const server = new McpServer(
    { name: 'http-fixture', version: '1.0.0' },
    { instructions: 'HTTP_INSTRUCTIONS', capabilities: { tools: {} } },
  )
  server.registerTool(
    'add',
    {
      description: 'Add two numbers.',
      inputSchema: { a: z.number(), b: z.number() },
      annotations: { readOnlyHint: true },
    },
    async ({ a, b }) => ({ content: [{ type: 'text', text: `sum:${a + b}` }] }),
  )
  return server
}

export const startHttpFixture = async (token: string): Promise<HttpFixture> => {
  const hits: string[] = []
  let terminated = false
  let server: McpServer | undefined
  let transport: StreamableHTTPServerTransport | undefined

  const http = createServer((request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end()
      return
    }
    hits.push(`${request.method ?? 'UNKNOWN'} ${request.url ?? ''}`)
    void (async () => {
      if (transport === undefined) {
        server = serverOf()
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessionclosed: () => {
            terminated = true
          },
        })
        await server.connect(transport)
      }
      await transport.handleRequest(request, response)
    })().catch((error: unknown) => {
      if (!response.headersSent) {
        response.writeHead(500).end(error instanceof Error ? error.message : String(error))
      }
    })
  })
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  const address = http.address()
  if (address === null || typeof address === 'string') throw new Error('the fixture has no port')
  return {
    url: `http://127.0.0.1:${(address as AddressInfo).port}/mcp`,
    hits,
    terminated: () => terminated,
    close: async () => {
      http.closeAllConnections()
      await new Promise<void>((resolve) => http.close(() => resolve()))
      await transport?.close()
      await server?.close()
    },
  }
}
