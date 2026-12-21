import { EDiffLine } from '@dltech/atlas-core'
import {
  ECallKind,
  ECallState,
  EDetail,
  EGather,
  ETone,
  EToolClass,
  ETargetKind,
  EPathAction,
  EMeasureKind,
  type ToolView,
} from '@dltech/atlas-tool-view'

const base = (overrides: Partial<ToolView>): ToolView => ({
  callId: 'call_1',
  threadId: undefined,
  name: 'bash',
  kind: ECallKind.Shell,
  class: EToolClass.External,
  gather: null,
  state: ECallState.Ok,
  tone: ETone.Ok,
  target: { kind: ETargetKind.Shell, value: 'bun test' },
  label: 'bun test',
  path: undefined,
  measure: { kind: EMeasureKind.None },
  failed: false,
  metric: null,
  detail: { kind: EDetail.None, lines: [] },
  mcp: undefined,
  approval: undefined,
  elapsedMs: 1200,
  live: false,
  ...overrides,
})

export const aShellView = (overrides: Partial<ToolView> = {}): ToolView => base(overrides)

export const aReadView = (overrides: Partial<ToolView> = {}): ToolView =>
  base({
    name: 'read',
    kind: ECallKind.Read,
    gather: EGather.Read,
    class: EToolClass.Gathered,
    target: { kind: ETargetKind.Path, value: 'src/a.ts', action: EPathAction.Read },
    label: 'src/a.ts',
    path: 'src/a.ts',
    ...overrides,
  })

export const aDiffView = (): ToolView =>
  base({
    name: 'edit',
    kind: ECallKind.Edit,
    class: EToolClass.Change,
    target: { kind: ETargetKind.Path, value: 'src/a.ts', action: EPathAction.Edit },
    label: 'src/a.ts',
    path: 'src/a.ts',
    detail: {
      kind: EDetail.Diff,
      lines: [],
      path: 'src/a.ts',
      added: 1,
      removed: 1,
      diff: {
        path: 'src/a.ts',
        previousPath: null,
        added: 1,
        removed: 1,
        created: false,
        deleted: false,
        hunks: [
          {
            heading: '@@ -1,1 +1,1 @@',
            oldStart: 1,
            newStart: 1,
            lines: [
              { kind: EDiffLine.Removed, oldNumber: 1, newNumber: null, text: 'old line' },
              { kind: EDiffLine.Added, oldNumber: null, newNumber: 1, text: 'new line' },
            ],
          },
        ],
      },
    },
  })

export const anApprovalView = (): ToolView =>
  base({
    state: ECallState.AwaitingApproval,
    tone: ETone.Running,
    target: { kind: ETargetKind.Shell, value: 'rm -rf build' },
    label: 'rm -rf build',
    approval: { approvalId: 'appr_1', callId: 'call_1', input: { command: 'rm -rf build' } },
  })
