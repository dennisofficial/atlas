# Run tools in a sandbox

`bashTool` and `fileTools` run in your process by default. That is fine for a trusted repository on your own machine. It is not fine for a hosted agent that must not read your API keys or write outside its workspace.

A sandbox is one interface with three implementations. The agent writes files, reads files and runs commands through it. Your process keeps the credentials; the sandbox never sees them.

## Choose a provider

Import the sandbox entry point from `@byatlas/agent-sdk/sandbox`.

```ts
import { local, unprivileged, sandboxTools } from '@byatlas/agent-sdk/sandbox'

const sandbox = local({ workspaceRoot: process.cwd() })
```

`local()` is today's behaviour: `bash -lc` in the working directory and `node:fs` for files. Use it to move an existing agent onto the sandbox interface before you change where it runs.

## Drop privileges for shell commands

`unprivileged` runs every command as another uid with `setpriv`, and passes only the environment you name. The controller keeps its own credentials.

```ts
const sandbox = unprivileged({
  uid: 1000,
  gid: 1000,
  workspaceRoot: '/srv/agent/workspace',
  env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/srv/agent/workspace' },
})
```

The parent environment is not inherited. File tools stay inside the workspace, and a written file belongs to the sandbox uid when the process is root. When the process is not root, commands still run, just without the uid switch.

## Give the agent the tools

Pass the same value to `createAgent`. The agent adds `bash`, `read`, `grep`, `glob`, `write` and `edit` when you pass no `tools`, and runs them through the sandbox.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  sandbox,
  cwd: '/srv/agent/workspace',
})
```

To keep only some tools, build them yourself. `sandboxTools({ sandbox })` returns all six tools over one connection. When more than one place needs the session, create one handle from the provider and pass the handle to each place.

```ts
import { createSandbox, sandboxTools } from '@byatlas/agent-sdk/sandbox'

const sandbox = createSandbox({ provider, sessionId: 'main' })
const tools = sandboxTools({ sandbox })
const agent = createAgent({ model, sandbox, tools, plugins: [instructionsPlugin({ sandbox })] })
```

A handle created with `createSandbox` uses an in-memory state store. Pass a durable `stateStore` to it if a new process must resume the same sandbox.

```ts
const tools = sandboxTools({ sandbox })
const inspect = { read: tools['read'], grep: tools['grep'], glob: tools['glob'] }
const agent = createAgent({ model, sandbox, tools: inspect })
```

Workspace plugins read through the sandbox when you give them the same handle. Without it, the instructions and skills plugins read the host filesystem. A provider passed to both `createAgent` and a plugin creates two sessions; use one handle when you need to share.

```ts
import { instructionsPlugin, skillsPlugin } from '@byatlas/agent-sdk'

const plugins = [instructionsPlugin({ sandbox }), skillsPlugin({ sandbox })]
```

## Vercel Sandbox

`@vercel/sandbox` v5 runs the workspace in a Vercel microVM. Install the optional peer dependency, then use the second entry point.

```ts
import { vercelSandbox } from '@byatlas/agent-sdk/sandbox/vercel'

const sandbox = vercelSandbox({
  image: 'vercel/sandbox/universal',
  networkPolicy: { allow: [{ host: 'api.example.com' }] },
  env: { NODE_ENV: 'production' },
  persistent: true,
})
```

The provider creates a sandbox on first use, reconnects with `Sandbox.get({ name, resume: true })` after a restart, and stops compute when the agent ends. `persistent: true` keeps the files between sessions.

## Check the result

Run a turn and read the tool result. A sandboxed command reports the exit code from the sandbox, not from your process.

```ts
const result = await agent.send('Print the working directory and the current user.')
console.log(result.status)
for (const event of await agent.history()) {
  if (event.type === 'tool-result') {
    console.log(event.name, event.error === undefined ? 'ok' : event.error.message)
  }
}
```

## What survives a restart

The agent prepares the sandbox once and starts it on the first tool call. It writes the provider's `state` into the thread log, so a new process on the same store resumes that sandbox instead of creating another. With `fileStore` or a SQL runtime, the state survives a restart.

`agent.stop()` and `agent.close()` call the provider's `onSessionEnd`. An idle sandbox calls `onSessionIdle` after the provider's `idleTimeoutMs` (five minutes by default), then the next tool call resumes it. Pass `sandboxIdleTimeoutMs: false` to keep it running.

The state event is a plugin row. A new agent over the same thread sees it in `history()` as `sandbox-state`.

## Write a provider

`defineSandboxProvider` takes the same definition as eve's `eve/sandbox/provider`, so one definition runs in both SDKs.

```ts
import { defineSandboxProvider } from '@byatlas/agent-sdk/sandbox'

const provider = defineSandboxProvider({
  name: 'my-sandbox',
  stateProtocolVersion: 1,
  environment: () => ({
    prepare: async (ctx) => ({ template: ctx.templateKey({}) }),
    start: async (ctx, options, artifact) => ({
      connection: connect(ctx.session.id),
      state: { id: ctx.session.id },
    }),
    resume: async (ctx, artifact, state) => connect(state.id),
    onSessionEnd: async (ctx, state, { reason }) => undefined,
  }),
})
```

A connection has `spawn`, `readFile`, `writeFiles`, `removePath` and `stop`. `spawn` returns byte streams, `wait()` and `kill()`. Throw `SandboxSessionGoneError` from `resume` when the sandbox no longer exists; the agent then starts a new one. Add `onSessionIdle` to stop compute when the session is idle.

## See a working example

[`examples/sandbox.ts`](../examples/sandbox.ts) builds all three providers and runs the same agent.
