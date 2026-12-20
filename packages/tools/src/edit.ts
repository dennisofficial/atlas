import {
  EContentAccess,
  EPathForm,
  EPathPresence,
  AgentFileSystemPort,
  EToolEffect,
  SchemaTool,
  type ThreadId,
  type DeclaredPathField,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { writeFileAtomically } from './atomic-write'
import { probeFileContent, requireFileContent, type ContentProbe } from './file-probe'
import { FileWriteGuardPort, SerializedWrites } from './write-guard'
import { filePathSchema, resolveToolPath, toLf } from './file-text'
import type { PathEnvironment } from './paths'
import { replaceInContent } from './replace-text'
import { renderUnifiedDiff } from './unified-diff'

export const editInputSchema = z.strictObject({
  path: filePathSchema,
  oldString: z.string(),
  newString: z.string(),
  replaceAll: z.boolean().optional(),
})

export type EditOutput = { path: string; diff: string }

const description = [
  'Replace an exact string in a text file. A relative path resolves against the project directory.',
  'oldString must match the file exactly, including indentation, and be unique unless replaceAll is true. An empty oldString creates the file with newString as its whole content.',
  'Lines the edit does not touch keep their exact bytes, line endings included.',
].join(' ')

const updated = (path: string): string => `The file ${path} has been updated successfully.`

const created = (path: string): string => `File created successfully at: ${path}`

async function createFile(args: {
  path: string
  newString: string
  probe: ContentProbe
  files: AgentFileSystemPort
  threadId: ThreadId
}): Promise<ToolOutcome> {
  if (args.newString === '') {
    return {
      ok: false,
      reason:
        'An empty oldString with an empty newString names nothing to replace and nothing to write. Use the write tool with empty content to create a file or empty a file.',
    }
  }

  const existing = args.probe.stats === null ? null : requireFileContent(args.probe)

  if (existing !== null && existing.trim() !== '') {
    return { ok: false, reason: 'Cannot create new file: the file already exists.' }
  }

  await writeFileAtomically({
    path: args.path,
    content: args.newString,
    mode: args.probe.stats?.mode,
    files: args.files,
    threadId: args.threadId,
    parentExists: args.probe.stats !== null,
    firstLinkTarget: args.probe.linkTarget,
  })

  return {
    ok: true,
    output: {
      path: args.path,
      diff: renderUnifiedDiff({
        path: args.path,
        oldContent: existing,
        newContent: args.newString,
      }),
    } satisfies EditOutput,
    modelText: existing === null ? created(args.path) : updated(args.path),
  }
}

async function replaceInFile(args: {
  path: string
  raw: string
  oldString: string
  newString: string
  replaceAll: boolean
  mode: number
  files: AgentFileSystemPort
  threadId: ThreadId
  firstLinkTarget: string | null
}): Promise<ToolOutcome> {
  const replaced = replaceInContent({
    content: args.raw,
    oldString: args.oldString,
    newString: args.newString,
    replaceAll: args.replaceAll,
  })
  if (!replaced.ok) return { ok: false, reason: replaced.reason }

  await writeFileAtomically({
    path: args.path,
    content: replaced.content,
    mode: args.mode,
    files: args.files,
    threadId: args.threadId,
    parentExists: true,
    firstLinkTarget: args.firstLinkTarget,
  })

  return {
    ok: true,
    output: {
      path: args.path,
      diff: renderUnifiedDiff({
        path: args.path,
        oldContent: toLf(args.raw),
        newContent: toLf(replaced.content),
      }),
    } satisfies EditOutput,
    modelText: updated(args.path),
  }
}

export class EditTool extends SchemaTool<typeof editInputSchema> {
  readonly name = 'edit'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = editInputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'path',
      presence: EPathPresence.Required,
      form: EPathForm.Absolute,
      content: EContentAccess.Amends,
    },
  ]

  constructor(
    private readonly guard: FileWriteGuardPort = new SerializedWrites(),
    private readonly files: AgentFileSystemPort,
    private readonly pathEnv: PathEnvironment | undefined = undefined,
  ) {
    super()
  }

  protected override async run({
    input,
    threadId,
    projectDirectory,
  }: ToolRun<typeof editInputSchema>): Promise<ToolOutcome> {
    const resolved = resolveToolPath({ projectDirectory, path: input.path, env: this.pathEnv })
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    const path = resolved.path
    const { oldString, newString, replaceAll } = input

    const guarded = await this.guard.underLock({
      threadId,
      path,
      write: async (): Promise<ToolOutcome> => {
        const probe = await probeFileContent({ path, files: this.files, threadId })
        const { stats } = probe
        if (stats !== null && !stats.isFile()) {
          return { ok: false, reason: `${path} is not a regular file.` }
        }

        if (oldString === '') {
          return await createFile({
            path,
            newString,
            probe,
            files: this.files,
            threadId,
          })
        }

        if (stats === null) return { ok: false, reason: `File does not exist: ${path}` }

        return await replaceInFile({
          path,
          raw: requireFileContent(probe),
          oldString,
          newString,
          replaceAll: replaceAll ?? false,
          mode: stats.mode,
          files: this.files,
          threadId,
          firstLinkTarget: probe.linkTarget,
        })
      },
    })

    return guarded.ok ? guarded.value : { ok: false, reason: guarded.reason }
  }
}
