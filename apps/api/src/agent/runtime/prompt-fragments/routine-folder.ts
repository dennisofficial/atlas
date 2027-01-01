import {
  ATLAS_ROUTINE_DIR_ENV,
  EPromptGroup,
  PromptFragment,
  type PromptContext,
} from '@dltech/atlas-core'
import { FOLDER_NOTES_FILE } from '@dltech/atlas-protocol'

export class RoutineFolderFragment extends PromptFragment {
  readonly id = 'environment.routine-folder'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      `$${ATLAS_ROUTINE_DIR_ENV} is this routine's own folder. It lasts between runs: each run starts with the files that the earlier runs left, and Atlas saves your changes by itself. Use it like any directory, also with the file tools.`,
      `Keep what the next run must know in ${FOLDER_NOTES_FILE}, not in a memory. Atlas shows that file to each new run, so keep it short. Executables in its bin/ directory are on PATH.`,
      'The `routine` action `read_folder` reads the folder of another routine of this project. To leave that routine something, add a backlog item for it.',
      'Work that belongs in the repository still goes in a commit. Do not store secrets in the folder. .git, node_modules and symbolic links are not saved.',
    ].join('\n')
  }
}
