# Put an agent in a folder

An agent folder keeps the prompt, the model and the tools in files. You write no wiring code, and the layout matches Vercel eve's, so an eve agent folder opens here with changed import paths.

`loadAgentFolder(dir)` reads the files and returns the pieces of [`CreateAgentOptions`](./getting-started.md). `createAgentFromFolder(dir, overrides)` reads them and builds the agent in one call.

## The layout

```text
agent/
  agent.ts
  instructions.md
  instructions/
  tools/
    weather.ts
  skills/
    release/
      SKILL.md
  connections/
    issues.ts
```

Every path is optional except a model, which comes from `agent.ts` or from your overrides. Add only the files you use.

## 1. Write the prompt

`instructions.md` is the system prompt:

```markdown
You are a release assistant. Answer in one sentence.
```

For a longer prompt, add `instructions/`. The loader reads each `.md` file there in file name order, after `instructions.md`, and joins the parts with a blank line. It does not read subdirectories.

## 2. Choose the model

`agent.ts` selects the model. `defineAgent` types the config; the loader also accepts a plain default export.

```ts
import { defineAgent } from '@byatlas/agent-sdk/folder'

export default defineAgent({
  model: 'anthropic/claude-opus-4.5',
  providerOptions: { gateway: { tags: ['release-agent'] } },
})
```

`model` takes the same values as `createAgent`: a gateway model id, an AI SDK model, a `ModelPort`, or a function. `providerOptions` goes on every model call. The model is required here when the file exists; leave the file out to pass the model in your overrides.

## 3. Add one tool per file

Each module in `tools/` is one tool, and the file name is the tool name. Export an AI SDK `tool()`, a `ToolDefinition` instance, or a `ToolDefinition` class as the default export.

```ts
import { tool } from 'ai'
import { z } from 'zod'

export default tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, celsius: 18 }),
})
```

`weather.ts` becomes the `weather` tool. The loader ignores a module named `*.test.*` or `*.spec.*`, and it does not read subdirectories.

## 4. Add skills

A `skills/` directory turns on [`skillsPlugin`](./skills.md) with that directory. It uses the same forms: a folder with `SKILL.md`, or one `.md` file.

```text
agent/skills/release/SKILL.md
```

The listing and the `skill` tool work as the [skills guide](./skills.md) describes; you pass no plugin options.

## 5. Name the MCP servers

A file in `connections/` names one Streamable HTTP MCP server, and the file name is the server name. The loader returns these servers and never connects to them, because a connection holds a socket that you must close.

```ts
import { defineMcpClientConnection } from '@byatlas/agent-sdk/folder'

export default defineMcpClientConnection({
  url: 'https://mcp.linear.app/mcp',
  headers: { authorization: `Bearer ${process.env.LINEAR_TOKEN ?? ''}` },
})
```

Pass `mcpServers` to [`mcpPlugin`](./mcp.md) when you want their tools:

```ts
import { createAgent, mcpPlugin } from '@byatlas/agent-sdk'
import { loadAgentFolder } from '@byatlas/agent-sdk/folder'

const folder = await loadAgentFolder('agent')
const mcp = await mcpPlugin({ servers: folder.mcpServers })
const agent = createAgent({
  ...folder,
  model: 'anthropic/claude-opus-4.5',
  plugins: [...folder.plugins, mcp],
})
```

Close `mcp` in a `finally` block. `createAgentFromFolder` does not connect these servers, so it has nothing to close.

## 6. Build the agent

The short form builds the agent and returns it:

```ts
import { createAgentFromFolder } from '@byatlas/agent-sdk/folder'

const agent = await createAgentFromFolder('agent', { analytics: false })
const reply = await agent.send('Which release is next?')
```

The second argument takes every `createAgent` option, and it wins over the folder. You can replace `model`, `systemPrompt`, `providerOptions` and `plugins`, and add tools. Folder tools and extra tools run together.

To read the pieces yourself, spread the folder into `createAgent`:

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { loadAgentFolder } from '@byatlas/agent-sdk/folder'

const folder = await loadAgentFolder('agent')
const agent = createAgent({ ...folder, model: 'anthropic/claude-opus-4.5' })
```

`loadAgentFolder` returns `model`, `systemPrompt`, `providerOptions`, `tools`, `plugins` and `mcpServers`. A missing folder, a config without a model, a duplicate tool name and a module with no usable default export each throw an error that names the path.

## Check the result

Run a turn and read the tools the model was offered:

```ts
const agent = await createAgentFromFolder('agent', { analytics: false })
await agent.send('hello')
console.log((await agent.history()).length > 0 ? 'ran' : 'empty')
```

If the prompt is missing, check that `instructions.md` is at the folder root, not inside `instructions/`. If a tool is missing, check that the file is a direct child of `tools/` and ends in `.ts`, `.js` or `.mjs`.

## Bun and Node

The loader reads files with `node:fs`, so the subpath is Node-only; the rest of the SDK stays portable. Bun imports a `.ts` module directly. On Node 22, name tool modules and `agent.ts` with `.js` or `.mjs`, or run Node with a TypeScript loader. Node cannot import a `.ts` file on its own.

## See a working example

[`examples/agent-folder/agent.ts`](../examples/agent-folder/agent.ts) and [`examples/agent-folder/tools/weather.ts`](../examples/agent-folder/tools/weather.ts) are the config and the tool of a small agent. Add an `instructions.md`, then run the program from step 6 with `agent-folder` as the directory.
