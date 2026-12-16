import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

import { CREW_AGENT_TYPES } from '../core'

const types = CREW_AGENT_TYPES.map((type) => `  - ${type.name}: ${type.whenToUse}`).join('\n')

export class CrewFragment extends PromptFragment {
  readonly id = 'crew.subagents'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      '- Sub-agents: Use `agent_spawn` for a bounded task. Only the brief carries your context. The result arrives automatically. See `references/agents.md`.',
      '  Sub-agents started in one response wake you as a group when the last finishes. Failure or operator stop wakes you immediately. Teammates never join a group.',
      types,
      '- Worktrees: Isolate changes in a separate checkout only when requested or required. See `references/worktrees.md`.',
    ].join('\n')
  }
}
