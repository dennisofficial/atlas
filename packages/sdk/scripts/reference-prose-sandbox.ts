import type { ReferenceGroupProse } from './reference-prose-types'

export const sandboxGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Sandbox providers',
    intro:
      'A sandbox runs the `bash` and file tools, and workspace reads, in one place that outlives a process. Pass a provider in `createAgent({ sandbox })`; the SDK starts it on the first tool call and stores its state in the thread log so the next process can resume it.',
    entries: [
      {
        name: 'SandboxOpenOptions',
        summary: 'What the SDK passes a provider when it starts or resumes a sandbox.',
        members: {
          sessionId: 'The session id the provider derives its native sandbox name from.',
          workspaceRoot: 'The absolute workspace root the session runs in.',
          storagePath: 'A host directory the provider may use for local state.',
          threadId: 'The thread the session belongs to, when known.',
        },
      },
      {
        name: 'SandboxState',
        summary: 'The JSON a provider keeps so a new process can resume the same sandbox.',
      },
      {
        name: 'SandboxRuntime',
        summary: 'One live sandbox: the workspace files and the processes that run in it.',
        members: {
          sessionId: 'The session id the provider was opened with.',
          workspaceRoot: 'The absolute workspace root. Relative tool paths resolve from it.',
          files: 'The filesystem port the file tools and workspace reads use.',
          processes: 'The process port the `bash` tool uses.',
        },
      },
      {
        name: 'SandboxProvider',
        summary:
          'The lifecycle the SDK needs from a sandbox. Subclass it, or use `local`, `unprivileged`, `vercelSandbox` or `fromEveSandbox`.',
        members: {
          name: 'The provider name, recorded with its state.',
          stateProtocolVersion:
            'Bump when the state shape changes incompatibly. Recorded state from another version starts fresh.',
          start: 'Starts a runtime and returns the state to keep.',
          resume: 'Reconnects to a sandbox the state names.',
          stop: 'Releases compute for the session. Idempotent when nothing runs.',
          idle: 'Stops an idle session and keeps its files.',
          delete: 'Permanently deletes the session.',
        },
      },
      {
        name: 'SandboxGoneError',
        summary:
          'Throw this from `resume` when the sandbox no longer exists. The session starts a new one instead of failing.',
      },
      {
        name: 'SandboxStateStore',
        summary:
          'Where a session keeps its provider state. The SDK passes a store backed by the thread log.',
        members: {
          load: 'Reads the saved state, or `undefined` when there is none.',
          save: 'Writes the state for the next process.',
          clear: 'Removes the state after the sandbox is deleted.',
        },
      },
      {
        name: 'CreateSandboxSessionOptions',
        summary: 'What `createSandboxSession` needs to open one sandbox lazily.',
        members: {
          provider: 'The provider to start and resume.',
          sessionId: 'The session id. Defaults to the thread id.',
          threadId: 'The thread the session belongs to.',
          workspaceDirectory: 'The absolute workspace root. Defaults to `process.cwd()`.',
          storagePath: 'A host directory the provider may use for local state.',
          stateStore: 'Where the provider state is persisted. Defaults to memory.',
          idleTimeoutMs: 'Stops an idle session after this long. `false` never stops it.',
        },
      },
      {
        name: 'SandboxSession',
        summary:
          'One sandbox session, opened on first use. The agent creates one for a provider, and `sandboxTools`, `sandboxFiles` and the tool context share it.',
        members: {
          providerName: 'The provider name.',
          runtime: 'Opens the sandbox if needed and returns its runtime.',
          files: 'The filesystem port, after the sandbox is open.',
          processes: 'The process port, after the sandbox is open.',
          root: 'The absolute workspace root. Relative tool paths resolve from it.',
          touch:
            'Marks the sandbox in use. The idle timer restarts once every running operation ends.',
          end: 'Ends the session and calls the provider’s `stop`.',
          close: 'Ends the session for good and releases the local connection.',
        },
      },
      {
        name: 'SandboxSessionEndReason',
        summary: 'Why a session ended: `completed`, `expired`, `failed` or `deleted`.',
      },
      {
        name: 'SandboxSessionState',
        summary: 'What the thread log keeps so a new process can resume the sandbox.',
        members: {
          provider: 'The provider name that wrote the state.',
          protocol: 'The provider’s state protocol version at write time.',
          state: 'The provider’s own JSON state.',
        },
      },
      {
        name: 'createSandboxSession',
        summary:
          'Opens one session: start on first use, resume from the state the store kept, and start fresh when the sandbox is gone.',
        members: {
          options: 'The provider, the workspace and where the state lives.',
        },
      },
      {
        name: 'memorySandboxStateStore',
        summary: 'A state store that keeps one state in memory. This is the session default.',
      },
      {
        name: 'local',
        summary:
          'A sandbox that runs in the SDK’s process and filesystem. It is the default when a sandbox is configured without a provider.',
        members: {
          options: 'The workspace root and extra environment variables.',
        },
      },
      {
        name: 'LocalSandboxOptions',
        summary: 'What `local` accepts.',
        members: {
          workspaceRoot: 'The directory the workspace root resolves from.',
          readRoots:
            'Extra roots the agent may read, never write. Each keeps the symlink escape check.',
          env: 'Extra environment variables every command sees.',
        },
      },
      {
        name: 'unprivileged',
        summary:
          'A sandbox that runs every command and every file call as a separate uid with `setpriv`, and passes no parent environment.',
        members: {
          options: 'The uid, gid, workspace and environment to use.',
        },
      },
      {
        name: 'UnprivilegedSandboxOptions',
        summary: 'What `unprivileged` accepts.',
        members: {
          uid: 'The user id every command and file call runs as.',
          gid: 'The group id every command and file call runs as.',
          workspaceRoot: 'The directory the workspace root resolves from.',
          readRoots:
            'Extra roots the agent may read, never write. Each keeps the symlink escape check.',
          env: 'Exactly the environment every command sees, on top of `PATH` and `HOME`.',
          setpriv: 'The privilege-dropping binary. Defaults to `setpriv`.',
          isolate:
            'Runs every command and file call through `setpriv`. Defaults to true, and throws when the process is not root.',
        },
      },
      {
        name: 'sandboxTools',
        summary:
          'The prebuilt `bash`, `read`, `grep`, `glob`, `write`, `edit` and `multi_edit` tools, all through one sandbox.',
        members: {
          options: 'The sandbox session and its command settings.',
          sandbox: 'A provider or an open session. A provider is opened lazily.',
          timeoutMs: 'Kills a command group after this long.',
          env: 'Extra environment variables for shell commands.',
        },
      },
      {
        name: 'sandboxFiles',
        summary:
          'A `WorkspaceFiles` view that reads through a sandbox and maps the host project directory to its workspace root.',
        members: {
          args: 'The sandbox and the host directory to translate.',
          sandbox: 'A provider or an open session.',
          projectDirectory:
            'The host directory to map to the sandbox root. Defaults to `process.cwd()`. A path already inside the sandbox root passes through unchanged.',
          stat: 'Reads one path as a file or directory, or `undefined` when it does not exist.',
          list: 'Lists the names in one directory.',
          readText: 'Reads one file as text.',
        },
      },
    ],
  },
]
