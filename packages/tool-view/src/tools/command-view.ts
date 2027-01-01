import { POD_BASH_TOOL } from '@dltech/atlas-core'

import { inputOf, num, outputOf, str } from './reading'
import { ECallState, type ToolCall } from '../tool-runs'

export enum ECommandPhase {
  Waiting = 'waiting',
  Running = 'running',
  Ended = 'ended',
}

export type CommandView = {
  command: string
  phase: ECommandPhase
  output: string
  exitCode: number | null
  continuation: string | undefined
}

const ESCAPE_SEQUENCE =
  /\x1B(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1B]*(?:\x07|\x1B\\)|[()][0-2]?|[@-Z\\-_])/g

const lastRewriteOf = (line: string): string =>
  line.includes('\r')
    ? (line
        .split('\r')
        .filter((part) => part !== '')
        .at(-1) ?? '')
    : line

export const terminalTextOf = (raw: string): string =>
  raw.replace(ESCAPE_SEQUENCE, '').split('\n').map(lastRewriteOf).join('\n').replace(/\n+$/, '')

const phaseOf = (call: ToolCall): ECommandPhase => {
  if (call.state === ECallState.AwaitingApproval) return ECommandPhase.Waiting
  if (call.state !== ECallState.Pending) return ECommandPhase.Ended
  return call.waiting === true ? ECommandPhase.Waiting : ECommandPhase.Running
}

const printedBy = (call: ToolCall): string => {
  const { stdout, stderr } = outputOf(call)
  const streams = [stdout, stderr].filter(
    (text): text is string => typeof text === 'string' && text.length > 0,
  )
  if (streams.length > 0) return streams.join('\n')
  return typeof stdout === 'string' ? '' : (call.note ?? call.modelText)
}

const continuationOf = (output: Record<string, unknown>): string | undefined => {
  const shellId = str(output.shellId)
  if (shellId === undefined) return undefined
  return output.lostContact === true
    ? `The sandbox stopped answering. Tracked as ${shellId}`
    : `Continues in the background as ${shellId}`
}

export const commandViewOf = (call: ToolCall): CommandView | undefined => {
  if (call.name !== POD_BASH_TOOL) return undefined
  const output = outputOf(call)
  const command = str(inputOf(call).command) ?? str(output.command)
  if (command === undefined) return undefined
  const phase = phaseOf(call)
  return {
    command: command.replace(/\n+$/, ''),
    phase,
    output: phase === ECommandPhase.Ended ? terminalTextOf(printedBy(call)) : '',
    exitCode: num(output.exitCode) ?? null,
    continuation: continuationOf(output),
  }
}
