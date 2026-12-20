import type { ReferenceGroupProse } from './reference-prose-types'

const toolMembers = {
  name: 'The tool name the model calls.',
  description: 'What the tool does, shown to the model.',
  effect: 'Whether the call reads, writes or destroys.',
  inputSchema: 'A Zod schema; the loop validates the input before the tool runs.',
}

const claimMembers = {
  pathFields:
    'The input fields that name a path. `TAKES_NO_PATHS` when none do; absent means the tool may touch paths it cannot name.',
  claimsDeeds:
    'A claim of the deeds the call performs, for a host that classifies risk before it approves the call.',
  isConcurrencySafe:
    'Whether one parsed input may run beside other calls. Absent or false runs the call alone.',
  revealsWholeFile:
    'Whether the result gave the model a whole file, for a host that tracks what the model has read.',
  revealsLinesOf: 'The files whose lines the result showed the model.',
  cloudSettingsChangedBy:
    'The Cloud settings a successful call changed, so the host reloads what depends on them.',
}

export const coreToolGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Tools',
    intro:
      'The prebuilt tools `bashTool`, `fileTools` and `PathOutsideRootError` come from `@byatlas/agent-sdk/tools` and are documented on the tools reference page. Import other symbols from `@byatlas/agent-sdk`. Pass AI SDK tools or `ToolDefinition` instances in `tools`. Every tool call the model makes is dispatched through the loop, so limits, approvals and the event stream see it.',
    entries: [
      {
        name: 'ToolDefinition',
        summary:
          'The tool base class the loop understands. Set `deferred: true` on a subclass to keep the tool out of the first step until the model picks it with `tool_search`. The optional claims tell a host what the call touches.',
        members: {
          ...toolMembers,
          ...claimMembers,
          invoke: 'Runs the call and returns its outcome. `SchemaTool` implements this for you.',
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
          signal: 'Aborts when the turn is interrupted, stopped or handed off.',
          idempotencyKey: 'The run and call id of this call, stable when the loop retries it.',
          projectDirectory: 'The agent’s working directory.',
          homeDirectory: 'The home directory, when known.',
          activeWorktree: 'The worktree the turn is in, when one was entered.',
          threadId: 'The thread the call belongs to.',
          onOutput:
            'Streams a `stdout` or `stderr` chunk to `tool-output` listeners while the call runs.',
          threadRequest:
            'Asks the host for the assembled thread and its tools, for a tool that runs its own model call.',
          sandbox:
            'The sandbox session, when the agent runs one: its files, processes and workspace root.',
        },
      },
      {
        name: 'ToolOutcome',
        summary:
          'What a tool returns: a result for the model, a failure reason it can read and retry, or a parked call that waits for a result from outside the turn.',
      },
      {
        name: 'ToolDeclaration',
        summary:
          'The metadata the loop keeps for one tool: its name, description and effect, plus the claims it makes.',
        members: {
          name: toolMembers.name,
          description: toolMembers.description,
          effect: toolMembers.effect,
          deferred: 'Kept out of the model’s tool list until `tool_search` selects it.',
          inputSchema: 'The Zod schema the loop validates the input with.',
          jsonSchema: 'A JSON schema to show the model instead of converting `inputSchema`.',
          ...claimMembers,
        },
      },
      {
        name: 'EToolEffect',
        summary: 'What a call may do to the world. AI SDK tools are treated as destructive.',
        members: {
          Read: 'Changes nothing. Recovery may run the call again when its result is missing.',
          Write: 'Adds or changes data. A dispatched call with no recorded result is not replayed.',
          Destructive:
            'Removes or overwrites data, or may do either. Treated as the riskiest effect; a dispatched call with no recorded result is not replayed.',
        },
      },
      {
        name: 'TAKES_NO_PATHS',
        summary: 'The `pathFields` value for a tool that touches no files.',
      },
      {
        name: 'TOOL_SEARCH_NAME',
        summary: 'The name of the built-in tool the model calls to discover a deferred tool.',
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
          'The event union: live step events, appended core events and the turn outcome. Read custom plugin rows from `history()`.',
      },
      {
        name: 'AgentEventOf',
        summary: 'The member of `AgentEvent` for one kind, which is what a listener receives.',
      },
    ],
  },
]

export const toolsPageGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Prebuilt tools',
    intro: [
      'Import these from `@byatlas/agent-sdk/tools`. Each one resolves every path inside a root or a sandbox session, and each runs through the same dispatcher as your own tools.',
      '`fileTools` returns a `ToolSet` of `read`, `grep`, `glob`, `write`, `edit` and `multi_edit`. `bashTool` returns a `ToolSet` with one `bash` tool. Background shells and live stdin need Atlas Cloud; the SDK schema has no `background` or `input` field.',
      '',
      '**Tool parameters**',
      '',
      '| Tool | Input | Notes |',
      '| ---- | ----- | ----- |',
      '| `read` | `{ path, offset?, limit? }` | `offset` is one-based and counts lines. `limit` defaults to 2000. |',
      '| `grep` | `{ pattern, path?, glob?, caseInsensitive?, context?, headLimit?, offset? }` | `headLimit` defaults to 250 matches; `offset` is 0-based and skips that many matches. |',
      '| `glob` | `{ pattern, path? }` | Returns absolute paths, newest first. A pattern that leaves the root matches nothing. |',
      '| `write` | `{ path, content }` | Creates the directories above the file. |',
      '| `edit` | `{ path, oldString, newString, replaceAll? }` | `oldString` must match exactly and be unique unless `replaceAll` is true. |',
      '| `multi_edit` | `{ path, edits: [{ oldString, newString, replaceAll? }] }` | Applies in order and writes once. |',
      '| `bash` | `{ command, description?, workdir?, timeoutMs? }` | Runs `bash -lc`; `timeoutMs` defaults to 120000 and caps at 600000. |',
    ].join('\n'),
    entries: [
      {
        name: 'bashTool',
        summary:
          'A `ToolSet` with one `bash` tool that runs shell commands with `bash -lc` in one directory or sandbox session. Background shells and live stdin need Atlas Cloud.',
        members: {
          options: 'The directory to run in, or the sandbox to run through.',
          cwd: 'The directory the command runs in. Required without `sandbox`.',
          timeoutMs: 'Kill the command group after this long. Defaults to 120000.',
          env: 'Extra environment variables for the command.',
          sandbox: 'Run through this sandbox session instead of the host.',
        },
      },
      {
        name: 'fileTools',
        summary:
          'AI SDK tools `read`, `grep`, `glob`, `write`, `edit` and `multi_edit`, with every path resolved inside `root`. A path that escapes it throws `PathOutsideRootError`.',
        members: {
          options: 'The root the tools may touch, or the session to run through.',
          root: 'The directory the tools may touch. Required without `sandbox`.',
          sandbox: 'Run through this sandbox session instead of the host.',
        },
      },
      {
        name: 'PathOutsideRootError',
        summary: 'A `fileTools` path resolved outside its root.',
      },
    ],
  },
]
