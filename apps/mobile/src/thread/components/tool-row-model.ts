import {
  cloudElapsedOf,
  cloudTextOf,
  commandViewOf,
  toolViewOf,
  type CommandView,
  type EditBody,
  type ToolCall,
  type ToolView,
} from '@dltech/atlas-client/transcript'

import type { ToolPictureView } from '../tool-pictures'

const NOTE_GAP = '   '
const WAITING = 'Waiting'

export type ToolRowModel = {
  view: ToolView
  title: string
  description: string
  output: string
  command: CommandView | undefined
  canOpen: boolean
  startsOpen: boolean
}

export const toolRowModelOf = ({
  call,
  change,
  picture,
  openTaskCallIds,
}: {
  call: ToolCall
  change: EditBody | undefined
  picture?: ToolPictureView | undefined
  openTaskCallIds?: ReadonlySet<string> | undefined
}): ToolRowModel => {
  const view = toolViewOf({
    call,
    cwd: call.cwd ?? '',
    ...(openTaskCallIds === undefined ? {} : { openTaskCallIds }),
  })
  const text = cloudTextOf(view)
  const elapsed = cloudElapsedOf(view) ?? ''
  const output = change === undefined ? (call.liveOutput ?? call.modelText) : ''
  const command = commandViewOf(call)
  const hasOutput = output.length > 0
  const hasBody = hasOutput || command !== undefined
  const editNote = [text.note, elapsed].filter((part) => part.length > 0).join(NOTE_GAP)
  const settledNote = change === undefined ? elapsed || text.note : editNote

  return {
    view,
    title: text.line,
    description: view.waiting === true ? WAITING : settledNote,
    output,
    command,
    canOpen: hasBody || change !== undefined || picture !== undefined,
    startsOpen: view.failed && hasBody,
  }
}
