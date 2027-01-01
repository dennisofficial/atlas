import {
  ATLAS_HOME_ENV,
  ATLAS_ROUTINE_DIR_ENV,
  SANDBOX_HOME_PATH,
  type ToolOutcome,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import {
  ECallStatus,
  FOLDER_NOTES_FILE,
  FOLDER_NOTES_MAX_BYTES,
  ROUTINE_COPIES_DIRECTORY,
  type FolderCopyResult,
} from '@dltech/atlas-protocol'

import { done, failed, routineRefusal } from './outcome'

const LISTED_FILES = 200

const OLD_DAEMON = 'cannot run folder.copy'

const fileLinesOf = (files: FolderCopyResult['files']): readonly string[] => {
  const shown = files.slice(0, LISTED_FILES).map((file) => `${file.path}  ${file.size} bytes`)
  const left = files.length - shown.length
  return left === 0 ? shown : [...shown, `and ${left} more: list them in the directory.`]
}

const notesLinesOf = (result: FolderCopyResult): readonly string[] => {
  if (result.notes === null) return [`It has no ${FOLDER_NOTES_FILE}.`]
  const size = result.files.find((file) => file.path === FOLDER_NOTES_FILE)?.size ?? 0
  const cut =
    size > FOLDER_NOTES_MAX_BYTES
      ? [`${FOLDER_NOTES_FILE} is cut here. Read the file for the rest.`]
      : []
  return [`${FOLDER_NOTES_FILE}:\n${result.notes}`, ...cut]
}

const problemLinesOf = (result: FolderCopyResult): readonly string[] =>
  result.problems.length === 0
    ? []
    : [
        'Not copied:',
        ...result.problems
          .slice(0, LISTED_FILES)
          .map((problem) => `${problem.path}: ${problem.reason}`),
      ]

const textOf = (args: { routineId: string; root: string; result: FolderCopyResult }): string => {
  const { routineId, root, result } = args
  if (result.files.length === 0 && result.problems.length === 0) {
    return `The folder of routine ${routineId} is empty: no run has left a file in it yet.`
  }
  const bytes = result.files.reduce((sum, file) => sum + file.size, 0)
  return [
    `Copied the folder of routine ${routineId} to ${root}`,
    'This is a read-only copy: a change to it is never uploaded, and reading the folder again replaces it.',
    `${result.files.length} files, ${bytes} bytes:`,
    ...fileLinesOf(result.files),
    ...problemLinesOf(result),
    ...notesLinesOf(result),
  ].join('\n')
}

const copyRefusal = (message: string): ToolOutcome =>
  failed(
    message.includes(OLD_DAEMON)
      ? 'This sandbox runs an older Atlas daemon that cannot copy a routine folder. The daemon is replaced when the sandbox next wakes, and a new session has it already.'
      : message,
  )

export const readRoutineFolder = async (args: {
  ctx: PluginPodContext
  routineId: string
  signal: AbortSignal
}): Promise<ToolOutcome> => {
  const { ctx, routineId, signal } = args
  try {
    const folder = await ctx.control.routines.folder({ routineId })
    if (folder.own) {
      return done({
        text: `Routine ${routineId} is the routine of this run. Its folder is $${ATLAS_ROUTINE_DIR_ENV}: read and write it there.`,
        output: { routineId, own: true },
      })
    }
    const home = (await ctx.env?.())?.[ATLAS_HOME_ENV] ?? SANDBOX_HOME_PATH
    const root = `${home}/${ROUTINE_COPIES_DIRECTORY}/${routineId}`
    const result = await ctx.call({ op: 'folder.copy', root, access: folder.access }, { signal })
    if (result.status !== ECallStatus.Ok) return copyRefusal(result.error.message)
    if (result.op !== 'folder.copy') return failed(`the daemon answered ${result.op}`)
    const { files, problems } = result.value
    return done({
      text: textOf({ routineId, root, result: result.value }),
      output: {
        routineId,
        path: root,
        fileCount: files.length,
        files: files.slice(0, LISTED_FILES),
        problems: problems.slice(0, LISTED_FILES),
      },
    })
  } catch (error) {
    if (signal.aborted) throw error
    return routineRefusal(error)
  }
}
