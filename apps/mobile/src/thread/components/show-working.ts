import { ERowKind, EMessageAuthor, type ThreadRow } from '../rows'

const isStreamingMessage = (row: ThreadRow | undefined): boolean =>
  row?.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.streaming

const hasRunningWork = (rows: readonly ThreadRow[]): boolean =>
  rows.some((row) => row.kind === ERowKind.Work && row.running)

export const showWorkingOf = (args: {
  rows: readonly ThreadRow[]
  working: boolean
  waking: boolean
}): boolean =>
  args.working &&
  !args.waking &&
  !isStreamingMessage(args.rows.at(-1)) &&
  !hasRunningWork(args.rows)
