import { tool, type ToolSet } from 'ai'

import type { ProcessPort, ToolDefinition } from '@dltech/atlas-core'
import { EToolEffect } from '@dltech/atlas-core'
import { EditTool } from '@dltech/atlas-tools/edit'
import { GlobTool } from '@dltech/atlas-tools/glob'
import { GrepTool } from '@dltech/atlas-tools/grep'
import { MultiEditTool } from '@dltech/atlas-tools/multi-edit'
import { ReadTool } from '@dltech/atlas-tools/read'
import { SerializedWrites, type FileWriteGuardPort } from '@dltech/atlas-tools/write-guard'
import { WriteTool, type WriteOutput } from '@dltech/atlas-tools/write'

import { AgentFileSystemAdapter } from '../sandbox/ports/agent-files'
import { LocalFileSystemPort } from '../sandbox/ports/local-files'
import { LocalProcessPort } from '../sandbox/ports/local-process'
import { readRootsOf } from '../sandbox/ports/roots'
import { sessionOf } from '../sandbox/files-adapter'
import type { SandboxProvider, SandboxSession } from '../sandbox/types'
import { invokeTool, modelOutputOf } from './invoke'
import { withWriteDiff } from './write-diff'

type Ports = {
  readonly files: AgentFileSystemAdapter
  readonly processes: ProcessPort
  readonly root: string
}

const localProcesses = new LocalProcessPort()
const guard: FileWriteGuardPort = new SerializedWrites()

const portsOf = async (options: {
  readonly root?: string | undefined
  readonly sandbox?: SandboxProvider | SandboxSession | undefined
}): Promise<Ports> => {
  if (options.sandbox !== undefined) {
    const sandbox = sessionOf(options.sandbox)
    sandbox.touch()
    const files = await sandbox.files()
    return {
      files: new AgentFileSystemAdapter(files, await sandbox.root(), readRootsOf(files)),
      processes: await sandbox.processes(),
      root: await sandbox.root(),
    }
  }
  if (options.root === undefined) throw new Error('fileTools needs a root or a sandbox')
  return {
    files: new AgentFileSystemAdapter(
      new LocalFileSystemPort({ root: options.root }),
      options.root,
    ),
    processes: localProcesses,
    root: options.root,
  }
}

type DefinitionFactory = (ports: Ports) => ToolDefinition

type Wrap = (args: {
  ports: Ports
  input: unknown
  run: () => Promise<WriteOutput>
}) => Promise<unknown>

const readOf = (ports: Ports) => new ReadTool({ files: ports.files })
const writeOf = (ports: Ports) => new WriteTool(guard, ports.files)
const editOf = (ports: Ports) => new EditTool(guard, ports.files)
const multiEditOf = (ports: Ports) => new MultiEditTool(guard, ports.files)
const globOf = (ports: Ports) => new GlobTool(ports.files)
const grepOf = (ports: Ports) =>
  new GrepTool(ports.processes, ports.files, undefined, { followSymlinks: false })

const toolOf = (args: {
  readonly options: Parameters<typeof portsOf>[0]
  readonly factory: DefinitionFactory
  readonly wrap?: Wrap | undefined
}) => {
  const example = args.factory({
    files: new AgentFileSystemAdapter(new LocalFileSystemPort(), '/'),
    processes: localProcesses,
    root: '/',
  })
  return tool({
    description: example.description,
    inputSchema: example.inputSchema,
    toModelOutput: ({ output }) => modelOutputOf(output),
    execute: async (input, { abortSignal }) => {
      const ports = await portsOf(args.options)
      try {
        const request = input as { path?: unknown }
        if (example.effect === EToolEffect.Write && typeof request.path === 'string') {
          ports.files.assertInside(request.path, 'write')
        }
        const run = async (): Promise<WriteOutput> =>
          (await invokeTool({
            definition: args.factory(ports),
            input,
            root: ports.root,
            signal: abortSignal,
          })) as WriteOutput
        return args.wrap === undefined ? await run() : await args.wrap({ ports, input, run })
      } finally {
        if (args.options.sandbox !== undefined) sessionOf(args.options.sandbox).touch()
      }
    },
  })
}

/**
 * Read, search and change files under one root, on the host filesystem or through a sandbox
 * session. Every path is resolved inside the root.
 */
export const fileTools = (options: {
  root?: string | undefined
  sandbox?: SandboxProvider | SandboxSession | undefined
}): ToolSet => ({
  read: toolOf({ options, factory: readOf }),
  grep: toolOf({ options, factory: grepOf }),
  glob: toolOf({ options, factory: globOf }),
  write: toolOf({
    options,
    factory: writeOf,
    wrap: async (args) =>
      await withWriteDiff({ files: args.ports.files, input: args.input, run: args.run }),
  }),
  edit: toolOf({ options, factory: editOf }),
  multi_edit: toolOf({ options, factory: multiEditOf }),
})
