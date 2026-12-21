import {
  ECallState,
  EEditBody,
  editBodyOf as sharedEditBodyOf,
  type ToolCall,
} from '@dltech/atlas-client/transcript'
import { viewerLineOf } from '@dltech/atlas-tool-cards'
import type { DiffLine } from '@dltech/atlas-ui/ai/diff-viewer'
import { EToolState } from '@dltech/atlas-ui/ai/tool'

export { EEditBody }

export type EditBody =
  | { kind: EEditBody.Diff; added: number; removed: number; lines: DiffLine[] }
  | { kind: EEditBody.Content; text: string; firstLine: number; total: number }

const STATE_OF_TOOL: Record<EToolState, ECallState> = {
  [EToolState.Running]: ECallState.Pending,
  [EToolState.AwaitingApproval]: ECallState.AwaitingApproval,
  [EToolState.Done]: ECallState.Ok,
  [EToolState.Error]: ECallState.Failed,
  [EToolState.Denied]: ECallState.Denied,
}

export function editBodyOf(args: { call: ToolCall; state: EToolState }): EditBody | undefined {
  const shared = sharedEditBodyOf({ ...args.call, state: STATE_OF_TOOL[args.state] })
  if (shared === undefined) return undefined
  if (shared.kind === EEditBody.Content) return shared

  return {
    kind: EEditBody.Diff,
    added: shared.added,
    removed: shared.removed,
    lines: shared.hunks.flatMap((hunk) => hunk.lines.map(viewerLineOf)),
  }
}
