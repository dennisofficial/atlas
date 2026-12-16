import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

import { ATLAS_CONTEXT_DIR_ENV } from '../session-paths'

export class ContextFolderFragment extends PromptFragment {
  readonly id = 'environment.context-folder'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.ContextFolder)
  }

  text(): string {
    return `Use $${ATLAS_CONTEXT_DIR_ENV} to share files with sub-agents or preserve information across compaction. A sub-agent edits only the files its brief allows.`
  }
}
