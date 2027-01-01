import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

import type { RoutineRun } from '../../config/agent-host-config'

export class RoutineKpisFragment extends PromptFragment {
  readonly id = 'environment.routine-kpis'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return 'This routine has KPIs: before you finish, record each value with `routine_kpi` (action `list` names them), and leave out a value you could not measure.'
  }
}

export const routineKpiPromptsOf = (run: RoutineRun | undefined): PromptFragment[] =>
  run?.hasKpis === true ? [new RoutineKpisFragment()] : []
