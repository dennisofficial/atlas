import { EBootStepState } from '@dltech/atlas-core'
import type { BootView } from '@dltech/atlas-client/session'
import { EBootStepState as EUiBootState } from '@dltech/atlas-ui/ai/sandbox-boot'

const UI_STATE: Record<EBootStepState, EUiBootState> = {
  [EBootStepState.Pending]: EUiBootState.Pending,
  [EBootStepState.Running]: EUiBootState.Running,
  [EBootStepState.Done]: EUiBootState.Done,
  [EBootStepState.Error]: EUiBootState.Error,
  [EBootStepState.Interrupted]: EUiBootState.Interrupted,
}

export function sandboxBootPropsOf(view: BootView) {
  return {
    state: UI_STATE[view.state],
    ...(view.title === undefined ? {} : { title: view.title }),
    steps: view.steps.map((step) => ({
      id: step.id,
      label: step.label,
      state: UI_STATE[step.state],
      ...(step.detail === undefined ? {} : { detail: step.detail }),
      ...(step.command === undefined ? {} : { command: step.command }),
      ...(step.output === undefined ? {} : { output: step.output }),
      ...(step.children === undefined
        ? {}
        : {
            children: step.children.map((child) => ({
              id: child.id,
              label: child.label,
              state: UI_STATE[child.state],
              ...(child.detail === undefined ? {} : { detail: child.detail }),
            })),
          }),
    })),
    ...(view.elapsedMs === undefined ? {} : { elapsedMs: view.elapsedMs }),
    ...(view.error === undefined ? {} : { error: view.error }),
  }
}

export const isBootStarting = (view: BootView | null): boolean =>
  view !== null && (view.state === EBootStepState.Running || view.state === EBootStepState.Pending)
