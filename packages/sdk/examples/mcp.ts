import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

import {
  EToolApproval,
  createAgent,
  mcpPlugin,
  type McpTransport,
  type ToolApproval,
} from '@byatlas/agent-sdk'

const SERVE_FLAG = '--serve'

const provider = createOpenAICompatible({
  name: 'tools',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  ...(process.env.MODEL_API_KEY ? { apiKey: process.env.MODEL_API_KEY } : {}),
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const ORDERS: Readonly<Record<string, string>> = {
  '1042': 'shipped 2026-12-11 with DHL, tracking JD014600003128445',
  '1043': 'processing since 2026-12-15, no tracking yet',
}

const serve = async (): Promise<void> => {
  const server = new McpServer(
    { name: 'orders', version: '1.0.0' },
    {
      capabilities: { tools: {} },
      instructions: 'The orders server holds this shop’s live shipping data.',
    },
  )

  server.registerTool(
    'order_status',
    {
      description: "Read one order's shipping status by its four-digit number.",
      inputSchema: { orderNumber: z.string().regex(/^\d{4}$/) },
      annotations: { readOnlyHint: true },
    },
    async ({ orderNumber }) => {
      const status = ORDERS[orderNumber]
      if (status === undefined) {
        return {
          content: [{ type: 'text', text: `No order ${orderNumber} in this shop.` }],
          isError: true,
        }
      }
      return { content: [{ type: 'text', text: `order ${orderNumber}: ${status}` }] }
    },
  )

  await server.connect(new StdioServerTransport())
}
const token = process.env.MCP_TOKEN

const transport: McpTransport = process.env.MCP_URL
  ? {
      kind: 'http',
      url: process.env.MCP_URL,
      ...(token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } }),
    }
  : {
      kind: 'stdio',
      command: process.execPath,
      args: [fileURLToPath(new URL(import.meta.url)), SERVE_FLAG],
      ...(token === undefined ? {} : { env: { MCP_TOKEN: token } }),
    }
const approveReads: ToolApproval = ({ name }) =>
  name === 'tool_search' || name === 'mcp__orders__order_status'
    ? EToolApproval.Approved
    : EToolApproval.Denied
const main = async (): Promise<void> => {
  const mcp = await mcpPlugin({
    servers: [{ name: 'orders', transport }],
    connectTimeoutMs: 15_000,
    callTimeoutMs: 10_000,
  })

  try {
    const agent = createAgent({
      model,
      plugins: [mcp],
      toolApproval: approveReads,
      maxSteps: 6,
      timeoutMs: 120_000,
      systemPrompt: [
        'You answer customers about this shop’s orders.',
        'Search for the order tool before you use it for the first time.',
        'State only what the tool returned, and never guess a status or a date.',
        'If the tool reports no such order, ask for the number.',
        'Answer in one sentence.',
      ].join('\n'),
    })

    const result = await agent.send(process.argv[2] ?? 'Where is order 1042?')

    if (result.status === 'failed') throw new Error(result.message)
    if (result.status !== 'completed') throw new Error(`Turn ended: ${result.status}`)

    console.log(result.text ?? '(no text)')

    for (const row of await agent.history()) {
      if (row.type === 'tool-called') console.log('called', row.name, JSON.stringify(row.input))
      if (row.type === 'tool-result') {
        console.log('result', row.name, row.error?.message ?? row.modelText)
      }
    }
  } finally {
    await mcp.close()
  }
}

if (process.argv.includes(SERVE_FLAG)) await serve()
else await main()
