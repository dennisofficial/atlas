import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

import { ATLAS_CONTEXT_DIR_ENV } from '../session-paths'

export class ContextFolderFragment extends PromptFragment {
  readonly id = 'environment.context-folder'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.ContextFolder)
  }

  text(): string {
    return [
      `${ATLAS_CONTEXT_DIR_ENV} is the context folder inside this session's pod home.`,
      'It is the shared source of truth for the session and its sub-agents: they share that pod and',
      'that folder. A teammate has its own context folder: it has its own pod and clone, so',
      'it does not see this one. The folder survives compaction. Write understanding to disk the',
      'moment it settles, because what you hold only in your head is the first thing lost when the',
      'context window fills.',
      '',
      'The layout:',
      '  plan.md: the index. The goal in one line, the intent, the constraints, what is out of scope,',
      '    the architecture of the parts involved and the ordered slices. Each slice links its section',
      '    file.',
      '  sections/NN-<slug>.md: one per delegated slice. Its goal, the context a new sub-agent needs',
      '    with exact path:line anchors, the approach at plan depth, and the validation that proves it.',
      '  decisions.md: the settled choices, one line each, with the reason.',
      '  artifacts/: what the operator reads, such as previews, mockups and reports.',
      '  evidence/: proof from a live run, such as verification logs, screenshots and results.',
      '',
      'Write these files when the work is split across sub-agents or teammates, or when the work will',
      'outlive your context window. Work you do alone in one sitting needs none. A sub-agent writes',
      'only the files its brief names.',
      '',
      'Write as you go, never in one burst at the end: when the shape of a slice settles, write its',
      'section file and grow plan.md, before you scope the next slice.',
      '',
      'Plan depth means a new sub-agent can build the slice without asking you anything. For every',
      'file it will touch, give an exact path:line that you read. For each non-trivial edit, give the',
      'concrete change, the new signature, the important lines and the ordering constraints, plus the',
      'commands that prove the work. A spec that only you could execute is a failed spec.',
      '',
      'A sub-agent brief and a teammate spawn point at these files instead of deriving them again.',
      'Before you call delegated work done, check it against the spec it was built from.',
    ].join('\n')
  }
}
