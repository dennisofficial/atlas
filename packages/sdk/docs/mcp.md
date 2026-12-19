# MCP clients

`mcpPlugin` connects the MCP servers you name to an agent built with `createAgent`. Each server is
one `McpServer` with a `McpTransport`. The SDK connects at creation, lists each server’s tools and
adds them to the agent as deferred tools. You can also hand it an MCP client you made with the AI
SDK, or the tool set that client returns. You close the plugin when the agent is done.

You need Bun and an OpenAI-compatible model that supports tool calls. The program below also serves
its own MCP server, so you can watch the whole path before you point it at a real one. You do not
need an Atlas Cloud account.

## 1. Create the program

In an empty directory, install the dependencies. Create `mcp.ts` and add each TypeScript block
below, in order.

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/provider@4 @ai-sdk/openai-compatible zod@4 @modelcontextprotocol/sdk@1
```

`@byatlas/agent-sdk` installs `@ai-sdk/mcp` with it; you do not install that one yourself.
`@modelcontextprotocol/sdk` is only for the demo server in step 2. Your application needs it only
when it hosts a server.

Set `MODEL_BASE_URL` to your server’s base URL including `/v1`, and `MODEL_ID` to a model that
supports tool calls. Set `MODEL_API_KEY` if your server requires one.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { MCPClient } from '@ai-sdk/mcp'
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
```

## 2. Serve the tools

An MCP server is a program that answers JSON-RPC. This one runs as a child process of your
application and speaks over its own stdin and stdout. `registerTool` declares the name, the
description the model reads, the input schema and the annotations. `readOnlyHint: true` tells the
SDK that a call only reads, which sets the tool’s effect and lets your policy treat it as safe.

```ts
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
```

`instructions` reaches the model as a prompt fragment named after the server. A tool that returns
`isError: true` becomes a failed tool result with that text as the reason, so the model can correct
itself in the same turn. Write logs to stderr: anything else on stdout breaks the protocol.

## 3. Choose the transport

A `McpTransport` is either a `McpStdioTransport` for a local process or a `McpHttpTransport` for a
Streamable HTTP endpoint. A stdio transport takes `command`, plus optional `args`, `env` and `cwd`.
An HTTP transport takes `url` and optional `headers`. This program reads `MCP_URL`: set it to use a
remote server and leave it unset to run the local one.

```ts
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
```

Credentials belong in `env` or `headers`, never in the prompt. A stdio child does not inherit your
environment: it sees a short default list such as `HOME`, `PATH` and `USER`, plus the `env` you
pass. The plugin does not add credentials to the prompt. Connect only to trusted servers: their instructions, results and errors can reach the model.

## 4. Connect the server and decide what runs

`mcpPlugin` returns a connected `McpPlugin`. It takes a `McpPluginOptions` with a list of servers
and two timeouts. Every server is connected before it returns, and a server that cannot start
throws, naming the server and the reason. The tool names follow `mcp__<server>__<tool>`, so this
server’s tool is `mcp__orders__order_status`. A server name may use letters, digits, `_` and `-`, cannot
contain `__`, and must be unique across the servers, clients and tool sets you pass.

MCP tools can read files, spend money or change remote state, so make the policy explicit. The
callback below approves `tool_search` and the one read-only tool, and denies everything else.

```ts
const approveReads: ToolApproval = ({ name }) =>
  name === 'tool_search' || name === 'mcp__orders__order_status'
    ? EToolApproval.Approved
    : EToolApproval.Denied
```

A tool without `readOnlyHint` is a write, and `destructiveHint` makes it destructive. To ask a
person instead, return `EToolApproval.UserApproval` and answer with `respondToApproval`; see
[Decide which tools can run](./controls.md#decide-which-tools-can-run).

## 5. Bring a client or a tool set

`mcpPlugin` builds a client for each server. When you already have a client, for example one that
signed in with OAuth, pass it under `clients`. Any `McpClient` fits, so the `createMCPClient` result
from `@ai-sdk/mcp` works as it is. The record key is the name the tools use, and the plugin closes
the client when the plugin closes, so close it in one place only.

```ts
const adopt = (client: MCPClient) => mcpPlugin({ clients: { orders: client } })
```

A tool set from `client.tools()` needs no client at all. Use it when you want to keep the client,
for example in a server that shares one client between agents. The plugin adds the tools and closes
nothing it did not create.

```ts
const adoptTools = async (client: MCPClient) =>
  mcpPlugin({ tools: { orders: await client.tools() } })
```

Every source, whether server, client or tool set, follows the same naming rule, and names cannot be
repeated.

The plugin also takes `protocolVersionDiscovery`. It defaults to `false`, because the probe for the
modern MCP protocol costs a second on stdio against a server that only speaks the legacy handshake.
Set it to `true` when your server requires the modern handshake.

## 6. Build the agent and ask

Server tools are deferred: the model sees their names, but not their schemas, until it calls
`tool_search`. That keeps a large server from spending context on every step. Give the model the
rule to search first, and a step budget that leaves room for the search, the call and the answer.

```ts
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
```

`connectTimeoutMs` bounds each startup request and the tool listing; `callTimeoutMs` bounds each
tool call. Both default to 30 seconds. A tool that answers with a long-running task is refused
rather than followed.

Finish the file with the two entry points. `bun mcp.ts` runs the agent; `bun mcp.ts --serve` runs
the server alone, which is how the plugin starts it.

## 7. Check it

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun mcp.ts "Where is order 1042?"
```

The first model request offers only `tool_search`, and the tool’s name appears in the deferred
listing in the prompt. The answer and the rows below follow it. Your wording varies; the tool rows
should match:

```text
Order 1042 shipped with DHL.
called tool_search {"query":"order"}
result tool_search 1 deferred tool matched; callable on your next step:

mcp__orders__order_status
Read one order's shipping status by its four-digit number.
called mcp__orders__order_status {"orderNumber":"1042"}
result mcp__orders__order_status order 1042: shipped 2026-12-11 with DHL, tracking JD014600003128445
```

Read the rows, not only the answer. A `called` row with the wrong arguments means the description
or the schema is unclear. If the answer states a tracking number and no `result` row carries it,
the model guessed: tighten the system prompt.

Then check the failure case:

```sh
bun mcp.ts "Where is order 9999?"
```

You should see `result mcp__orders__order_status No order 9999 in this shop.` and an answer that
asks for the number. If the turn fails with `the 'orders' MCP server could not be started`, run
`bun mcp.ts --serve` on its own and read the error; a missing dependency or a crash at startup is
shown there, not in the agent turn.

To use a remote server, set `MCP_URL` to its Streamable HTTP endpoint. Remove the local server from
your own code when you no longer need it:

```sh
MCP_URL=https://mcp.example.com/mcp MCP_TOKEN="$MCP_TOKEN" bun mcp.ts "Where is order 1042?"
```

An HTTP server that needs a login takes the token in `headers`; a local one takes it in `env`. In
both cases, pass it at connect time as in step 3.

## 8. Close the plugin

`await mcp.close()` closes every connection, including a client you passed in, and requests
termination of HTTP sessions. Cleanup is best effort, and a second close is safe. After close, the
tools fail with `the 'orders' MCP server is not connected` instead of hanging. A stdio child keeps
the process alive, so close the plugin in a `finally` block, and in a request-per-agent server close
it before you return the response.

## See a working example

[Open the complete MCP client](../examples/mcp.ts). It serves the order tool, connects over stdio,
applies the read-only policy and prints every tool call and result from the thread record.

```sh
cp node_modules/@byatlas/agent-sdk/examples/mcp.ts .
bun mcp.ts "Where is order 1042?"
bun mcp.ts "Where is order 9999?"
```

The same program talks to a hosted server when `MCP_URL` is set.
