import type { ReferenceGroupProse } from './reference-prose-types'

export const eveGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'eve sandbox',
    intro:
      '`fromEveSandbox` wraps a provider made with eve’s `defineSandboxProvider` so the SDK runs it on its own filesystem and process ports. eve stays an optional peer dependency.',
    entries: [
      {
        name: 'fromEveSandbox',
        summary:
          'Wrap an eve `defineSandboxProvider` provider so the SDK runs it on its own ports.',
        members: {
          provider: 'The eve provider to wrap.',
        },
      },
      {
        name: 'EveSandboxProvider',
        summary: 'The shape `defineSandboxProvider` returns in eve.',
        members: {
          name: 'The provider name.',
          stateProtocolVersion: 'The state protocol version, when eve sets one.',
          environment: 'Returns an environment that opens a session.',
        },
      },
      {
        name: 'EveEnvironment',
        summary: 'An eve environment that opens one session.',
        members: {
          open: 'Opens and returns a session.',
        },
      },
      {
        name: 'EveSession',
        summary: 'The eve session calls the SDK maps onto its filesystem and process ports.',
        members: {
          run: 'Runs a command and resolves with its output and exit code.',
          spawn: 'Starts a command and returns a process handle.',
          readFile: 'Reads a file as a stream, or `null` when it does not exist.',
          readBinaryFile: 'Reads a file as bytes, or `null` when it does not exist.',
          writeFiles: 'Writes bytes to files.',
          readTextFile: 'Reads a file as text, or `null` when it does not exist.',
          writeTextFile: 'Writes text to a file.',
          removePath: 'Removes a file or directory.',
          resolvePath: 'Resolves a path inside the session.',
          stop: 'Stops the session.',
          delete: 'Deletes the session, when the provider supports it.',
        },
      },
      {
        name: 'EveProcess',
        summary: 'A process started by an eve session.',
        members: {
          stdout: 'The process standard output.',
          stderr: 'The process standard error.',
          wait: 'Resolves with the exit code.',
          kill: 'Kills the process.',
        },
      },
    ],
  },
]
