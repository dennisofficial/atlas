# Run tools in a sandbox

`bashTool` and `fileTools` run in your process by default. That is fine for a trusted repository on your own machine. It is not fine for a hosted agent that must not read your API keys or run as your user.

A sandbox moves the workspace behind two ports: `FileSystemPort` for files and `ProcessPort` for commands. The tools are the same tools Atlas Cloud runs. Your process keeps the credentials; the sandbox never sees them.

## Start with the default

Import the default provider from `@byatlas/agent-sdk/sandbox`.

```ts
import { local } from '@byatlas/agent-sdk/sandbox'

const sandbox = local({ workspaceRoot: process.cwd() })
```

`local` runs in the SDK's process: `node:fs` for files and a child process for commands. It is exactly what you had before, on the same ports. Use it to move an agent onto the ports before you change where it runs.

## Pass the sandbox to the agent

`createAgent` adds `bash`, `read`, `write`, `edit`, `multi_edit`, `glob` and `grep` when you pass a sandbox and no `tools`, and runs them through it.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  sandbox,
  cwd: process.cwd(),
})
```

Pass `sandbox` instead of `cwd` or `root` to build the tools yourself. `sandboxTools({ sandbox })` returns every tool over one session.

```ts
const tools = sandboxTools({ sandbox })
const inspect = { read: tools['read'], grep: tools['grep'], glob: tools['glob'] }
const agent = createAgent({ model, sandbox, tools: inspect })
```

The instructions and skills plugins read through the sandbox when you give them the same session. Create one session and pass it to each place that needs it; a provider passed twice creates two independent sessions.

```ts
import { createSandboxSession, sandboxTools } from '@byatlas/agent-sdk/sandbox'

const sandbox = createSandboxSession({ provider, sessionId: 'main' })
const tools = sandboxTools({ sandbox })
const agent = createAgent({ model, sandbox, tools, plugins: [instructionsPlugin({ sandbox })] })
```

## Drop privileges for commands and file calls

`unprivileged` runs every command and every file call as another uid with `setpriv`, and passes only the environment you name. Reads, writes, `stat`, directory listings and globs run in a uid-dropped worker process, so a root-owned `0400` file in the workspace is unreadable through `read`, `grep` and `glob`, and a root-owned file cannot be overwritten. A worker keeps the path confinement itself; the controller never resolves a path on its behalf.

```ts
import { unprivileged } from '@byatlas/agent-sdk/sandbox'

const sandbox = unprivileged({
  uid: 1000,
  gid: 1000,
  workspaceRoot: '/srv/agent/workspace',
  env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/srv/agent/workspace' },
})
```

The parent environment is not inherited. Every executable, not only `bash`, runs as the uid: the wrapper is applied to the whole command, so `ripgrep` and any tool you call run as the sandbox user.

The provider does not change ownership. The workspace and every directory the agent writes to must be owned by `uid:gid`, or world-writable. A workspace owned by another user makes the first `write` fail with an error that names the owning uid. Read a file the uid cannot read fails the same way. Fix ownership before the first tool call, for example with `chown -R 1000:1000 /srv/agent/workspace`.

Switching the uid needs root. `unprivileged()` throws when your process is not root, because a silent fallback would run the agent as your own user. Pass `isolate: false` to run as the current user on a developer machine.

### Let the agent read a place it cannot write

A grant file often sits outside the workspace, in a root-owned directory the agent can traverse. Pass it in `readRoots`. The agent may read every path inside a read root. `read`, `grep`, `glob`, `write`, `edit` and `multi_edit` are confined to the workspace and the read roots, and only the workspace is writable. `bash` is different: it runs as the sandbox uid and can write anything that uid can reach, including `/tmp` and any world-writable directory.

```ts
const sandbox = unprivileged({
  uid: 1000,
  gid: 1000,
  workspaceRoot: '/srv/agent/workspace',
  readRoots: ['/var/lib/agent-access'],
})
```

`read`, `grep`, `glob`, `sandboxFiles` and `instructionsPlugin` accept an absolute path in a read root. A read root keeps the same symlink check as the workspace: a link that leaves its root is refused. A write resolves the last link too, so a dangling link inside the workspace cannot create a file outside it. `grep`'s directory walk follows no symlink, even one that stays inside the root; an explicit symlinked path you pass it is read. `local` takes `readRoots` too, so you can try the same layout without changing the uid.

`sandboxFiles({ sandbox, projectDirectory })` maps host paths under `projectDirectory` to the workspace root. A path that is already inside the workspace root passes through unchanged, so the instructions and skills plugins work when the workspace is nested under `process.cwd()`. Set `projectDirectory` when the workspace is not under `process.cwd()`.

## Vercel Sandbox

`@vercel/sandbox` v5 runs the workspace in a Vercel microVM. Install the optional peer dependency, then use the second entry point.

```ts
import { vercelSandbox } from '@byatlas/agent-sdk/sandbox/vercel'

const sandbox = vercelSandbox({
  image: 'vercel/sandbox/universal',
  networkPolicy: { allow: ['api.example.com'] },
  env: { NODE_ENV: 'production' },
  persistent: true,
})
```

The provider creates a sandbox on first use, reconnects with `Sandbox.get({ name, resume: true })` after a restart, and stops compute when the agent ends. `persistent: true` keeps the files between sessions. `networkPolicy` is the `NetworkPolicy` type from `@vercel/sandbox`, so the compiler checks the allow list.

A sandbox that no longer exists is the only reason to start a new one. Any other `Sandbox.get` failure, such as a rate limit or a network error, is raised to the caller and the saved sandbox stays in the thread log. A file change that exits non-zero adds the sandbox stderr to the error.

## Run an eve provider

If you already define a sandbox for eve, wrap it. eve stays an optional peer dependency of this adapter only.

```sh
bun add eve@^1.21.0
```

Pass the value `provider.environment(options)` returns, not the provider itself. The SDK reads eve's provider runtime from that environment and drives eve's own lifecycle: `prepare`, `start`, `resume`, `onSessionIdle` and `onSessionEnd`. It never calls `open()`, which eve only allows inside `defineSandbox()`.

```ts
import { HostSandbox } from 'eve/sandbox/host'
import { fromEveSandbox } from '@byatlas/agent-sdk/sandbox/eve'

const sandbox = fromEveSandbox(HostSandbox.environment({ cwd: process.cwd() }))
```

The SDK calls `prepare` on the first start and keeps the artifact in the thread log with eve's session state, so a later process resumes the same sandbox. Pass the artifact your eve build produced as `artifact` when your provider needs authored files or a template image.

```ts
const sandbox = fromEveSandbox(VercelSandbox.environment({}), { artifact: built.artifact })
```

Some providers take their own open options. Pass them as `openOptions`, for example the directory the provider runs in.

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

The session starts the sandbox on the first tool call and writes the provider's state into the thread log. A new process on the same store resumes that sandbox instead of creating another. With `fileStore` or a SQL runtime, the state survives a restart.

`agent.stop()` and `agent.close()` call the provider's `stop`. A running command holds the idle timer: the five minutes start when the command or file call ends, so the sandbox cannot stop mid-tool. Pass `sandboxIdleTimeoutMs: false` to keep it running. `close()` is final; a session that was closed refuses to open again. `unprivileged` holds a uid-dropped worker for its file calls; the worker does not keep the process alive once its work ends, and `close()` also ends it.

A sandbox that is still starting when you close waits for the start, then stops what it opened. No sandbox is left running after `close()` resolves.

The state event is a plugin row. A new agent over the same thread sees it in `history()` as `sandbox-state`.

## Write a provider

A provider implements three methods and returns the two ports. It is the SDK-sized part of the sandbox provider Atlas Cloud uses.

```ts
import { SandboxProvider } from '@byatlas/agent-sdk/sandbox'
import type { SandboxRuntime, SandboxState } from '@byatlas/agent-sdk/sandbox'

class MySandbox extends SandboxProvider {
  readonly name = 'my-sandbox'

  async start(args: { sessionId: string; workspaceRoot: string }): Promise<{
    runtime: SandboxRuntime
    state: SandboxState
  }> {
    const box = await createMyBox(args.sessionId)
    return {
      runtime: {
        sessionId: args.sessionId,
        workspaceRoot: box.root,
        files: box.files,
        processes: box.processes,
      },
      state: { name: box.name },
    }
  }

  async resume(args: { sessionId: string; workspaceRoot: string; state: SandboxState }) {
    const box = await connectMyBox(String(args.state.name))
    return {
      sessionId: args.sessionId,
      workspaceRoot: box.root,
      files: box.files,
      processes: box.processes,
    }
  }

  async stop(args: { sessionId: string }): Promise<void> {
    await stopMyBox(args.sessionId)
  }
}
```

Throw `SandboxGoneError` from `resume` when the sandbox no longer exists; the session then calls `start`. Override `idle` and `delete` to stop and delete without starting the sandbox.

The tool classes themselves live in `@dltech/atlas-tools`, the same package Atlas Cloud imports. A bug fixed there is fixed here. A custom tool reads the box from its tool context: `run({ sandbox })` gives `files`, `processes` and `workspaceRoot`.

## What the SDK cannot do

- Background shells and live stdin need Atlas Cloud. The SDK refuses them with a reason and runs commands in the foreground.
- `bash` and `fileTools` share their model-facing tools with Atlas Cloud, so `read` uses a one-based `offset` and tools take absolute paths. A relative path still resolves against the workspace root.

## See a working example

[`examples/sandbox.ts`](../examples/sandbox.ts) builds the `local`, `unprivileged`, Vercel and eve providers and runs the same agent.
