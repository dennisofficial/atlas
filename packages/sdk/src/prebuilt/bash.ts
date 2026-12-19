import { BashTool } from '@dltech/atlas-tools/bash'
import {
  ShellLauncher,
  type ShellLaunchArgs,
  type ShellLaunchOutcome,
} from '@dltech/atlas-tools/shell-launcher'
import type { AgentFileSystemPort, ProcessPort } from '@dltech/atlas-core'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { AgentFileSystemAdapter } from '../sandbox/ports/agent-files'
import { LocalFileSystemPort } from '../sandbox/ports/local-files'
import { LocalProcessPort } from '../sandbox/ports/local-process'
import { readRootsOf } from '../sandbox/ports/roots'
import type { SandboxSession } from '../sandbox/types'
import { invokeTool } from './invoke'

const localProcesses = new LocalProcessPort()

const inputSchema = z.object({
  command: z.string().min(1).describe('The command line to run.'),
  description: z.string().min(1).optional().describe('What the command does, in a few words.'),
  workdir: z.string().min(1).optional().describe('The directory to run in. Defaults to the root.'),
  timeoutMs: z.number().int().positive().optional().describe('Kill the command after this long.'),
  background: z.boolean().optional().describe('Needs Atlas Cloud. The SDK runs foreground only.'),
  input: z.boolean().optional().describe('Needs Atlas Cloud. The SDK runs foreground only.'),
})

class ForegroundOnlyLauncher extends ShellLauncher {
  launch(_args: ShellLaunchArgs): Promise<ShellLaunchOutcome> {
    return Promise.resolve({
      ok: false,
      reason:
        'background shells and live input need Atlas Cloud. Run the command in the foreground instead.',
    })
  }
}

const launcher = new ForegroundOnlyLauncher()

const bashOf = (args: {
  readonly files: AgentFileSystemPort
  readonly processes: ProcessPort
  readonly env?: Record<string, string> | undefined
}) =>
  new BashTool({
    launcher,
    files: args.files,
    processes: args.processes,
    ...(args.env === undefined ? {} : { shellEnv: async () => args.env ?? {} }),
  })

const bashInputOf = (
  input: { command: string; description?: string | undefined; timeoutMs?: number | undefined },
  fallbackTimeoutMs: number | undefined,
) => ({
  ...input,
  description: input.description ?? input.command.slice(0, 80),
  ...(input.timeoutMs === undefined && fallbackTimeoutMs === undefined
    ? {}
    : { timeoutMs: input.timeoutMs ?? fallbackTimeoutMs }),
})

/**
 * Run shell commands with `bash -lc`, in `cwd` or through a sandbox session, honouring the AI SDK
 * abort signal. Background shells and live input are not available outside Atlas Cloud.
 */
export const bashTool = (options: {
  cwd?: string | undefined
  timeoutMs?: number | undefined
  env?: Record<string, string | undefined> | undefined
  sandbox?: SandboxSession | undefined
}): ToolSet => {
  const env = Object.fromEntries(
    Object.entries(options.env ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )
  const bash = tool({
    description:
      'Run a shell command and return its exit code and output. The sandbox shell is bash.',
    inputSchema,
    execute: async (input, { abortSignal }) => {
      const sandbox = options.sandbox
      sandbox?.touch()
      try {
        if (sandbox === undefined) {
          const root = options.cwd ?? process.cwd()
          return await invokeTool({
            definition: bashOf({
              files: new AgentFileSystemAdapter(new LocalFileSystemPort({ root }), root),
              processes: localProcesses,
              env,
            }),
            input: bashInputOf(input, options.timeoutMs),
            root,
            signal: abortSignal,
          })
        }
        const files = await sandbox.files()
        const root = await sandbox.root()
        return await invokeTool({
          definition: bashOf({
            files: new AgentFileSystemAdapter(files, root, readRootsOf(files)),
            processes: await sandbox.processes(),
            env,
          }),
          input: bashInputOf(input, options.timeoutMs),
          root,
          signal: abortSignal,
        })
      } finally {
        sandbox?.touch()
      }
    },
  })
  return { bash }
}
