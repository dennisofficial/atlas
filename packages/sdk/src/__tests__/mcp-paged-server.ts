import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'

const tool = (name: string): Tool => ({
  name,
  description: `${name} tool`,
  inputSchema: { type: 'object', properties: {} },
})

const server = new Server(
  { name: 'paged-fixture', version: '1.0.0' },
  { capabilities: { tools: {} } },
)

server.setRequestHandler(ListToolsRequestSchema, async (request) => {
  const cursor = request.params?.cursor
  if (cursor === undefined) return { tools: [tool('one')], nextCursor: 'page-2' }
  if (cursor === 'page-2') return { tools: [tool('two')], nextCursor: 'page-3' }
  return { tools: [tool('three')] }
})

server.setRequestHandler(CallToolRequestSchema, async () => ({
  content: [{ type: 'text', text: 'paged' }],
}))

await server.connect(new StdioServerTransport())
