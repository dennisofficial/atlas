import {
  EContentAccess,
  EPathForm,
  EPathPresence,
  AgentFileSystemPort,
  EToolEffect,
  SchemaTool,
  type DeclaredPathField,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { writeFileAtomically } from './atomic-write'
import { probeFileEntry } from './file-probe'
import { FileWriteGuardPort, SerializedWrites } from './write-guard'
import { filePathSchema, resolveToolPath } from './file-text'
import type { PathEnvironment } from './paths'

export const writeInputSchema = z.strictObject({
  path: filePathSchema,
  content: z.string(),
})

export type WriteOutput = { path: string; created: boolean; bytes: number }

const description = [
  'Write a text file. If the file already exists, this replaces it entirely. A relative path resolves against the project directory, and missing parent directories are created.',
  'Content is written byte for byte, so send the line endings you want the file to have.',
  'Prefer the edit tool to change part of an existing file.',
].join(' ')

export class WriteTool extends SchemaTool<typeof writeInputSchema> {
  readonly name = 'write'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = writeInputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'path',
      presence: EPathPresence.Required,
      form: EPathForm.Absolute,
      content: EContentAccess.Overwrites,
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
  }: ToolRun<typeof writeInputSchema>): Promise<ToolOutcome> {
    const resolved = resolveToolPath({ projectDirectory, path: input.path, env: this.pathEnv })
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    const path = resolved.path
    const { content } = input

    const guarded = await this.guard.underLock({
      threadId,
      path,
      write: async (): Promise<ToolOutcome> => {
        const probe = await probeFileEntry({ path, files: this.files, threadId })
        const { stats } = probe
        if (stats !== null && !stats.isFile()) {
          return { ok: false, reason: `${path} already exists and is not a regular file.` }
        }

        const bytes = await writeFileAtomically({
          path,
          content,
          mode: stats?.mode,
          files: this.files,
          threadId,
          parentExists: stats !== null,
          firstLinkTarget: probe.linkTarget,
        })
        const created = stats === null

        return {
          ok: true,
          output: { path, created, bytes } satisfies WriteOutput,
          modelText: created
            ? `File created successfully at: ${path}`
            : `The file ${path} has been updated successfully.`,
        }
      },
    })

    return guarded.ok ? guarded.value : { ok: false, reason: guarded.reason }
  }
}
