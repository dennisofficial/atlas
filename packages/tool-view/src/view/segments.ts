import type { ToolCallInput } from '../tool-runs'
import { segmentsOf } from '../tools/aggregate'
import type { ToolSegment, ToolView } from './types'
import { toolViewOf } from './tool-view'

export type ToolSegmentsArgs = {
  calls: readonly ToolCallInput[]
  cwd?: string
  openTaskCallIds?: ReadonlySet<string> | undefined
}

const viewOfRead = (read: { call: ToolCallInput; view?: ToolView | undefined }): ToolView =>
  read.view ?? toolViewOf({ call: read.call })

export function toolSegmentsOf(args: ToolSegmentsArgs): readonly ToolSegment[] {
  return segmentsOf({
    calls: args.calls,
    cwd: args.cwd ?? '',
    openTaskCallIds: args.openTaskCallIds,
  }).map((segment): ToolSegment => {
    if (segment.kind === 'alone') {
      return {
        kind: 'alone',
        key: segment.key,
        view: viewOfRead(segment.read),
        repeats: segment.repeats,
      }
    }
    const views = segment.reads.map((read) => viewOfRead(read))
    return segment.kind === 'merged'
      ? { kind: 'merged', key: segment.key, views }
      : { kind: 'sentence', key: segment.key, views }
  })
}
