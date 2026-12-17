import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer(
  { name: 'stdio-fixture', version: '1.0.0' },
  { instructions: 'STDIO_INSTRUCTIONS', capabilities: { tools: {} } },
)

server.registerTool(
  'echo',
  {
    description: 'Echo the given text.',
    inputSchema: { text: z.string() },
    annotations: { readOnlyHint: true },
  },
  async ({ text }) => ({ content: [{ type: 'text', text: `echo:${text}` }] }),
)

server.registerTool(
  'structured',
  { description: 'Greet someone by name.', inputSchema: { name: z.string() } },
  async ({ name }) => ({
    content: [{ type: 'text', text: 'ignored by the renderer' }],
    structuredContent: { greeting: `hi ${name}` },
  }),
)

server.registerTool(
  'picture',
  { description: 'Return a tiny picture.', annotations: { readOnlyHint: true } },
  async () => ({
    content: [
      { type: 'text', text: 'one picture' },
      { type: 'image', data: 'aGk=', mimeType: 'image/png' },
    ],
  }),
)

server.registerTool('broken', { description: 'Always report a tool error.' }, async () => ({
  content: [{ type: 'text', text: 'tools broke' }],
  isError: true,
}))

server.registerTool(
  'huge',
  { description: 'Return a result over the model text cap.', annotations: { readOnlyHint: true } },
  async () => ({ content: [{ type: 'text', text: `HEAD-${'x'.repeat(31_000)}-TAIL` }] }),
)

server.registerTool(
  'slow',
  { description: 'Answer after a delay.', annotations: { readOnlyHint: true } },
  async () => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    return { content: [{ type: 'text', text: 'slow done' }] }
  },
)

server.registerTool(
  'wipe',
  { description: 'Delete everything.', annotations: { destructiveHint: true } },
  async () => ({ content: [{ type: 'text', text: 'wiped' }] }),
)

server.registerTool(
  'environment',
  { description: 'Report the token and whether an ambient variable is visible.' },
  async () => ({
    content: [
      {
        type: 'text',
        text: `FIXTURE_TOKEN=${process.env['FIXTURE_TOKEN'] ?? 'missing'};AMBIENT_SECRET=${process.env['AMBIENT_SECRET'] ?? 'missing'}`,
      },
    ],
  }),
)

const transport = new StdioServerTransport()

await server.connect(transport)
