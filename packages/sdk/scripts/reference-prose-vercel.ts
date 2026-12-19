import type { ReferenceGroupProse } from './reference-prose-types'

export const vercelGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Vercel sandbox',
    intro:
      '`vercelSandbox` runs the agent’s tools in a Vercel Sandbox microVM through the optional `@vercel/sandbox` peer dependency. The sandbox keeps its filesystem between sessions by default, and the SDK resumes it by name after a restart.',
    entries: [
      {
        name: 'vercelSandbox',
        summary:
          'A Vercel Sandbox provider on `@vercel/sandbox` v5. The package is an optional peer dependency.',
        members: {
          options: 'The image, network policy, ports and client to use.',
        },
      },
      {
        name: 'VercelSandboxOptions',
        summary: 'What `vercelSandbox` accepts.',
        members: {
          image: 'The VCR image the sandbox starts from. Defaults to Vercel’s universal image.',
          networkPolicy: 'The egress policy passed to `Sandbox.create` unchanged.',
          env: 'Environment variables every command inherits.',
          ports: 'Ports to expose from the sandbox.',
          timeout: 'Milliseconds before the sandbox auto-terminates.',
          persistent: 'Keeps the filesystem between sessions. Defaults to true.',
          workspaceRoot:
            'The workspace directory inside the sandbox. Defaults to `/vercel/sandbox`.',
          client: 'A client to use instead of `@vercel/sandbox`; tests inject a fake.',
        },
      },
      {
        name: 'VercelSandboxCreateOptions',
        summary: 'The options this provider passes to `Sandbox.create`.',
        members: {
          name: 'A name to derive the sandbox from. Vercel generates one when omitted.',
          image: 'The VCR image.',
          networkPolicy: 'The egress policy.',
          env: 'Environment variables.',
          ports: 'Ports to expose.',
          timeout: 'Milliseconds before auto-termination.',
          persistent: 'Keep the filesystem between sessions.',
        },
      },
      {
        name: 'VercelNetworkPolicy',
        summary:
          'The `NetworkPolicy` from `@vercel/sandbox`, passed to `Sandbox.create` unchanged.',
      },
      {
        name: 'VercelSandboxClient',
        summary: 'The two calls the provider makes on `@vercel/sandbox`. Tests inject a fake.',
        members: {
          create: 'Creates a sandbox and returns its instance.',
          get: 'Reads an instance by name, or `null` when no sandbox has that name.',
        },
      },
      {
        name: 'VercelSandboxInstance',
        summary: 'The part of a Vercel sandbox instance this provider uses.',
        members: {
          name: 'The sandbox name, kept as the provider state.',
          runCommand: 'Runs one command and returns a handle for its output and exit code.',
          readFileToBuffer: 'Reads a file into bytes.',
          writeFiles: 'Writes bytes to files.',
          stop: 'Stops the sandbox.',
        },
      },
      {
        name: 'VercelCommand',
        summary: 'A running command in a Vercel sandbox.',
        members: {
          logs: 'Yields stdout and stderr lines as they arrive.',
          wait: 'Resolves with the exit code.',
          kill: 'Kills the command.',
          writeStdin: 'Writes to the command’s standard input.',
          closeStdin: 'Closes the command’s standard input.',
        },
      },
    ],
  },
]
