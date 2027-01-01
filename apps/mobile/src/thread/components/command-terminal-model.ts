import { ECommandPhase, type CommandView } from '@dltech/atlas-client/transcript'

export const TERMINAL_MAX_CHARACTERS = 32_000

export const TERMINAL_CLIPPED = 'Earlier output not shown'

export enum ETerminalNote {
  Waiting = 'Waiting to run',
  NoOutputYet = 'No output yet',
  NoOutput = 'No output',
}

export type TerminalBody = {
  output: string
  clipped: boolean
  note: string | undefined
  exit: string | undefined
}

const newestOf = (text: string): string => {
  const tail = text.slice(-TERMINAL_MAX_CHARACTERS)
  const lineEnd = tail.indexOf('\n')
  return lineEnd === -1 ? tail : tail.slice(lineEnd + 1)
}

const noteOf = (phase: ECommandPhase): ETerminalNote => {
  if (phase === ECommandPhase.Waiting) return ETerminalNote.Waiting
  if (phase === ECommandPhase.Running) return ETerminalNote.NoOutputYet
  return ETerminalNote.NoOutput
}

export const terminalBodyOf = ({
  view,
  live,
}: {
  view: CommandView
  live: string
}): TerminalBody => {
  const ended = view.phase === ECommandPhase.Ended
  const printed = ended && view.output.length > 0 ? view.output : live
  const clipped = printed.length > TERMINAL_MAX_CHARACTERS
  const failedExit = ended && view.exitCode !== null && view.exitCode !== 0
  return {
    output: clipped ? newestOf(printed) : printed,
    clipped,
    note: view.continuation ?? (printed.length === 0 ? noteOf(view.phase) : undefined),
    exit: failedExit ? `Exit code ${view.exitCode}` : undefined,
  }
}
