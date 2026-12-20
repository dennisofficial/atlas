import type { UIMessageChunk } from 'ai'

import { withSseCursor } from './sse'

type CursorUnit = { resume: number; last: number; transient: boolean }

/**
 * The resume point of the message in flight, and the last row fully delivered. A message or a
 * standalone part is one unit: every frame it produces carries the `delivered` cursor from before
 * its first row, so a reconnect replays exactly that unit and nothing earlier.
 */
export type LiveCursors = {
  delivered: number
  unit: CursorUnit | undefined
}

export const liveCursorsOf = (start: number | undefined): LiveCursors => ({
  delivered: start ?? 0,
  unit: undefined,
})

const closeUnit = (cursors: LiveCursors): void => {
  const unit = cursors.unit
  if (unit === undefined) return
  cursors.delivered = Math.max(cursors.delivered, unit.last)
  cursors.unit = undefined
}

const openUnit = (cursors: LiveCursors, transient: boolean): void => {
  cursors.unit = { resume: cursors.delivered, last: cursors.delivered, transient }
}

/**
 * Tag one row's chunks. `deferred` means the row kept a part back for a later message, so its own
 * cursor cannot be acknowledged yet and the chunks it emits belong to the previous message.
 */
export const taggedChunks = (args: {
  cursors: LiveCursors
  chunks: readonly UIMessageChunk[]
  cursor: number | undefined
  deferred: boolean
}): UIMessageChunk[] => {
  const { cursors, cursor } = args
  const out: UIMessageChunk[] = []
  if (args.chunks.length === 0) {
    if (!args.deferred && cursor !== undefined)
      cursors.delivered = Math.max(cursors.delivered, cursor)
    return out
  }
  let belongs = args.chunks.some((chunk) => chunk.type === 'start') ? false : !args.deferred
  for (const chunk of args.chunks) {
    if (chunk.type === 'start') {
      closeUnit(cursors)
      openUnit(cursors, false)
      belongs = true
    } else if (cursors.unit === undefined) openUnit(cursors, true)
    const unit = cursors.unit
    if (unit === undefined) continue
    out.push(withSseCursor(chunk, cursor === undefined ? undefined : unit.resume))
    if (cursor !== undefined && belongs) unit.last = cursor
    if (chunk.type === 'finish') closeUnit(cursors)
  }
  if (cursors.unit?.transient === true) closeUnit(cursors)
  return out
}
