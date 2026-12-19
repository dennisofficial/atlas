import type { ReferenceGroupProse } from './reference-prose-types'

export const folderGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Agent folder',
    intro:
      'Keep the prompt, the model, the tools and the MCP connections in files. `loadAgentFolder` reads one folder without creating an agent; `createAgentFromFolder` loads it and builds the agent.',
    entries: [
      {
        name: 'AgentFolder',
        summary: 'What one agent folder contains, after it is read.',
        members: {
          model: 'The model from `agent.ts`, when the folder has one.',
          systemPrompt:
            '`instructions.md` and the `instructions/` directory, joined with a blank line.',
          providerOptions: '`providerOptions` from `agent.ts`.',
          tools: 'One `ToolDefinition` per module in `tools/`, in file name order.',
          plugins: 'The skills plugin when `skills/` exists.',
          mcpServers: '`connections/` servers, ready for `mcpPlugin({ servers })`.',
        },
      },
      {
        name: 'loadAgentFolder',
        summary: 'Reads one agent folder without creating an agent.',
        members: {
          directory: 'The folder to read.',
        },
      },
      {
        name: 'createAgentFromFolder',
        summary: 'Loads one agent folder and returns the agent it describes.',
        members: {
          directory: 'The folder to read.',
          overrides:
            'Options that replace what the folder configures. A `model` here wins over `agent.ts`.',
        },
      },
      {
        name: 'AgentFolderOverrides',
        summary:
          'The options `createAgentFromFolder` accepts: every `createAgent` option, with a `model` and `tools` override.',
        members: {
          model: 'The model to use instead of the one in `agent.ts`.',
          tools: 'Tools added to the ones in `tools/`.',
          runtime: 'A durable runtime, instead of a store.',
          toolApproval: 'Which tool calls must wait for an answer.',
        },
      },
      {
        name: 'defineAgent',
        summary: 'Types `agent.ts`: a model and optional provider options.',
        members: {
          config: 'The model and provider options the folder exports.',
          model: 'The model, a gateway model id, or a function that returns one.',
          providerOptions: 'Provider options sent on every model call.',
        },
      },
      {
        name: 'AgentConfig',
        summary: 'What `agent.ts` default-exports.',
        members: {
          model: 'The model, a gateway model id, or a function that returns one.',
          providerOptions: 'Provider options sent on every model call.',
        },
      },
      {
        name: 'defineMcpClientConnection',
        summary: 'Types a module in `connections/`: a Streamable HTTP MCP server.',
        members: {
          config: 'The server URL and headers.',
          url: 'The MCP server’s Streamable HTTP endpoint.',
          headers: 'Headers sent on every request, for example an API key header.',
        },
      },
      {
        name: 'McpConnectionConfig',
        summary: 'A connection module in an agent folder.',
        members: {
          url: 'The MCP server’s Streamable HTTP endpoint.',
          headers: 'Headers sent on every request, for example an API key header.',
        },
      },
    ],
  },
]
