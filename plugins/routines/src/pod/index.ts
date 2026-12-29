import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'
import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { RoutineTool } from './tool'

export const ROUTINE_TOOLS = ['routine'] as const

class RoutinesFragment extends PromptFragment {
  readonly id = 'routines.schedule'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return '- Routines: Schedule a saved prompt with `routine`, repeating or one time. Each run starts a new session in this project.'
  }
}

export const routinesPod: PodSlot = {
  ...EMPTY_POD,
  childDeny: ROUTINE_TOOLS,
  prompts: [new RoutinesFragment()],
  tools: (ctx) => [new RoutineTool(ctx)],
}
