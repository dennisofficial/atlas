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
import { probeFileContent, requireFileContent } from './file-probe'
import { FileWriteGuardPort, SerializedWrites } from './write-guard'
import { filePathSchema, resolveToolPath, toLf } from './file-text'
import type { PathEnvironment } from './paths'
import { replaceInContent } from './replace-text'
import { renderUnifiedDiff } from './unified-diff'

export const multiEditInputSchema = z.strictObject({
  path: filePathSchema,
  edits: z
    .array(
      z.strictObject({
        oldString: z.string(),
        newString: z.string(),
        replaceAll: z.boolean().optional(),
      }),
    )
    .min(1),
})

export type MultiEditOutput = { path: string; diff: string }

const description = [
  'Apply several edits to one file in a single call.',
  'A relative path resolves against the project directory.',
  "Each edit follows the edit tool's rules: oldString must match the file exactly, including indentation, and be unique unless that edit's replaceAll is true.",
  'Edits apply in array order, each against the result of the edits before it. The file is written once: if any edit fails, nothing is written.',
  'Prefer it over consecutive edit calls when you change several places in one file. To create a file, use write.',
].join(' ')

export class MultiEditTool extends SchemaTool<typeof multiEditInputSchema> {
  readonly name = 'multi_edit'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = multiEditInputSchema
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
  }: ToolRun<typeof multiEditInputSchema>): Promise<ToolOutcome> {
    const resolved = resolveToolPath({ projectDirectory, path: input.path, env: this.pathEnv })
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    const path = resolved.path

    const guarded = await this.guard.underLock({
      threadId,
      path,
      write: async (): Promise<ToolOutcome> => {
        const empty = input.edits.findIndex((edit) => edit.oldString === '')
        if (empty !== -1) {
          return {
            ok: false,
            reason: `Edit ${empty + 1} of ${input.edits.length} has an empty oldString. multi_edit changes an existing file. To create a file, use the write tool.`,
          }
        }

        const probe = await probeFileContent({ path, files: this.files, threadId })
        const { stats } = probe
        if (stats === null) return { ok: false, reason: `File does not exist: ${path}` }
        if (!stats.isFile()) return { ok: false, reason: `${path} is not a regular file.` }

        const raw = requireFileContent(probe)

        let content = raw
        for (const [index, edit] of input.edits.entries()) {
          const replaced = replaceInContent({
            content,
            oldString: edit.oldString,
            newString: edit.newString,
            replaceAll: edit.replaceAll ?? false,
          })
          if (!replaced.ok) {
            return {
              ok: false,
              reason: `Edit ${index + 1} of ${input.edits.length}: ${replaced.reason}`,
            }
          }
          content = replaced.content
        }

        await writeFileAtomically({
          path,
          content,
          mode: stats.mode,
          files: this.files,
          threadId,
          parentExists: true,
          firstLinkTarget: probe.linkTarget,
        })

        return {
          ok: true,
          output: {
            path,
            diff: renderUnifiedDiff({ path, oldContent: toLf(raw), newContent: toLf(content) }),
          } satisfies MultiEditOutput,
          modelText: `The file ${path} has been updated successfully.`,
        }
      },
    })

    return guarded.ok ? guarded.value : { ok: false, reason: guarded.reason }
  }
}
