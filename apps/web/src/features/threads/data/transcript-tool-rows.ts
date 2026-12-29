import { browserSegmentsOf, type ToolCall } from '@dltech/atlas-client/transcript'

import { claimSpawn, type SpawnItem } from './transcript-agents'
import type { TranscriptRow } from './transcript-item-types'
import { ETranscriptKind } from './transcript-kind'
import { toolCallItemsOf } from './transcript-tools'

type Segment = { calls: ToolCall[] } | { spawn: SpawnItem }

function segmentsOf(args: { calls: readonly ToolCall[]; pool: Map<string, SpawnItem> }): Segment[] {
  const segments: Segment[] = []
  for (const call of args.calls) {
    const spawn = claimSpawn({ call, pool: args.pool })
    const last = segments.at(-1)
    if (spawn !== undefined) segments.push({ spawn })
    else if (last !== undefined && 'calls' in last) last.calls.push(call)
    else segments.push({ calls: [call] })
  }
  return segments
}

export function rowsOfTools(args: {
  key: string
  calls: readonly ToolCall[]
  pool: Map<string, SpawnItem>
  active: boolean
  openTaskCallIds: ReadonlySet<string> | undefined
}): TranscriptRow[] {
  const rows: TranscriptRow[] = []
  let position = 0
  browserSegmentsOf(args.calls, { active: args.active }).forEach((segment) => {
    if (segment.kind === 'browser') {
      const first = args.calls.find((call) => call.callId === segment.group.key)
      rows.push({
        kind: ETranscriptKind.Browser,
        id: segment.group.key,
        group: segment.group,
        ...(first?.at === undefined || first.at === null ? {} : { at: first.at }),
      })
      position += 1
      return
    }
    segmentsOf({ calls: segment.calls, pool: args.pool }).forEach((found) => {
      if ('spawn' in found) {
        rows.push(found.spawn)
        position += 1
        return
      }
      rows.push({
        kind: ETranscriptKind.Tools,
        id: position === 0 ? args.key : `${args.key}#${position}`,
        calls: toolCallItemsOf({ calls: found.calls, openTaskCallIds: args.openTaskCallIds }),
      })
      position += 1
    })
  })
  return rows
}
