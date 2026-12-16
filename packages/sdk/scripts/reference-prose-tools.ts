import type { ReferenceGroupProse } from './reference-prose-types'

const toolMembers = {
  name: 'The tool name the model calls.',
  description: 'What the tool does, shown to the model.',
  effect: 'Whether the call reads, writes or destroys.',
  inputSchema: 'A Zod schema; the loop validates the input before the tool runs.',
}

export const toolGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Tools',
    intro:
      'Pass AI SDK tools or `ToolDefinition` instances in `tools`. Every tool call the model makes is dispatched through the loop, so limits, approvals and the event stream see it.',
    entries: [
      {
        name: 'ToolDefinition',
        summary:
          'The tool base class the loop understands. Set `deferred: true` to keep a tool out of the first step until the model picks it with `tool_search`.',
        members: {
          ...toolMembers,
          deferred: 'Discoverable through `tool_search`, not declared up front.',
        },
      },
      {
        name: 'SchemaTool',
        summary: 'A `ToolDefinition` whose input is validated before `run` sees it.',
        members: {
          ...toolMembers,
          pathFields: 'The input fields that name a path. `TAKES_NO_PATHS` when none do.',
          run: 'Protected. Runs the tool with the parsed input.',
          invoke: 'Validates the raw input, then calls `run`.',
        },
        exampleFile: 'custom-tool',
      },
      {
        name: 'ToolRun',
        summary: 'What `SchemaTool.run` receives.',
        members: {
          input: 'The parsed input.',
          signal: 'Aborted when the turn is interrupted.',
          idempotencyKey: 'Stable key for a retried call.',
          projectDirectory: 'The agent’s working directory.',
          homeDirectory: 'The home directory, when known.',
          threadId: 'The thread the call belongs to.',
        },
      },
      {
        name: 'ToolOutcome',
        summary:
          'What a tool returns: a result for the model, or a failure reason it can read and retry.',
      },
      {
        name: 'ToolDeclaration',
        summary: 'The metadata the loop keeps for one tool: its name, description and effect.',
      },
      {
        name: 'EToolEffect',
        summary: 'What a call may do to the world. AI SDK tools are treated as destructive.',
      },
      {
        name: 'TAKES_NO_PATHS',
        summary: 'The `pathFields` value for a tool that touches no files.',
      },
      {
        name: 'TOOL_SEARCH_NAME',
        summary: 'The name of the built-in tool the model calls to discover a deferred tool.',
      },
      {
        name: 'bashTool',
        summary: 'An AI SDK tool that runs shell commands with `bash -lc` in one directory.',
        members: {
          cwd: 'The directory the command runs in.',
          timeoutMs: 'Kill the command group after this long. Defaults to 120000.',
          env: 'Extra environment variables for the command.',
        },
      },
      {
        name: 'fileTools',
        summary:
          'AI SDK tools `read`, `grep`, `glob`, `write` and `edit`, with every path resolved inside `root`. A path that escapes it throws `PathOutsideRootError`.',
        members: {
          root: 'The directory the tools may touch.',
        },
      },
      {
        name: 'PathOutsideRootError',
        summary: 'A `fileTools` path resolved outside its root.',
      },
    ],
  },
  {
    title: 'Events',
    intro:
      'Subscribe with `agent.on(kind, listener)` or read the stream with `agent.events()`. Every kind carries the narrow member for that name.',
    entries: [
      {
        name: 'AgentEvent',
        summary:
          'The event union: the loop’s step events, each stored row as it is appended, and the turn’s outcome.',
      },
      {
        name: 'AgentEventOf',
        summary: 'The member of `AgentEvent` for one kind, which is what a listener receives.',
      },
    ],
  },
]
