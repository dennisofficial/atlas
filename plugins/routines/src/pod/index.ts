import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'
import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { FactoryTool } from './factory/tool'
import { RoutineKpiTool } from './kpi/tool'
import { RoutineTool } from './tool'

export const ROUTINE_TOOLS = ['routine', 'routine_kpi', 'factory'] as const

class RoutinesFragment extends PromptFragment {
  readonly id = 'routines.schedule'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return '- Routines: Schedule a new session in this project with `routine`: one time with `once: true`, or repeating. See `references/routines.md`.'
  }
}

export const routinesPod: PodSlot = {
  ...EMPTY_POD,
  childDeny: ROUTINE_TOOLS,
  prompts: [new RoutinesFragment()],
  tools: (ctx) => [new RoutineTool(ctx), new RoutineKpiTool(ctx), new FactoryTool(ctx)],
}
