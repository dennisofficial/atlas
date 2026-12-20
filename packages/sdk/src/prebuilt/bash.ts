import { BashTool } from '@dltech/atlas-tools/bash'
import {
  ShellLauncher,
  type ShellLaunchArgs,
  type ShellLaunchOutcome,
} from '@dltech/atlas-tools/shell-launcher'
import type { AgentFileSystemPort, ProcessPort } from '@dltech/atlas-core'
import type { BashOutput } from '@dltech/atlas-tools/bash-tool-output'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { AgentFileSystemAdapter } from '../sandbox/ports/agent-files'
import { LocalFileSystemPort } from '../sandbox/ports/local-files'
import { LocalProcessPort } from '../sandbox/ports/local-process'
import { readRootsOf } from '../sandbox/ports/roots'
import type { SandboxSession } from '../sandbox/types'
import { invokeTool, modelOutputOf } from './invoke'

const localProcesses = new LocalProcessPort()

export const bashInputSchema = z.object({
  command: z.string().min(1).describe('The command line to run.'),
  description: z.string().min(1).optional().describe('What the command does, in a few words.'),
  workdir: z.string().min(1).optional().describe('The directory to run in. Defaults to the root.'),
  timeoutMs: z.number().int().positive().optional().describe('Kill the command after this long.'),
})

class ForegroundOnlyLauncher extends ShellLauncher {
  launch(_args: ShellLaunchArgs): Promise<ShellLaunchOutcome> {
    return Promise.resolve({
      ok: false,
      reason:
        'this SDK runs commands in the foreground only. Run the command in the foreground instead.',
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
    foregroundOnly: true,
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
    inputSchema: bashInputSchema,
    toModelOutput: ({ output }) => modelOutputOf(output),
    execute: async (input, { abortSignal }): Promise<BashOutput> => {
      const sandbox = options.sandbox
      sandbox?.touch()
      try {
        if (sandbox === undefined) {
          const root = options.cwd ?? process.cwd()
          return await invokeTool<BashOutput>({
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
        return await invokeTool<BashOutput>({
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
