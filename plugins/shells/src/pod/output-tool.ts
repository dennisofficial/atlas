import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { readDelta } from './cursors'
import { looksLikePrompt } from './prompt-sniff'
import { renderOutput } from './render'
import type { ShellPodState } from './state'
import { outcomeOf, startedOf } from './status'
import { EShellStatus } from '@dltech/atlas-core'

const inputSchema = z.strictObject({ shellId: z.string().min(1) })

export const awaitingInputKeyOf = (args: { shellId: string; offset: number }): string =>
  `background-shell-awaiting-input:${args.shellId}:${args.offset}`

const description = [
  'Read what a background shell has printed since the last read. Each call consumes what it returns, so two calls never hand back the same output twice.',
  'stdout and stderr are interleaved in arrival order, and the read does not disturb the shell. A shell that has ended already handed you its ending and its output, so there is nothing to read unless that notice said characters were still waiting.',
  'Use it only when you need what a still-running shell has printed: the startup log of a dev server, the first failures of a watch.',
  'Never call it to find out whether a shell has finished or is stuck on a prompt. Both come to you on their own, so the call is wasted.',
].join(' ')

export class ShellOutputTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'shell_output'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    private readonly ctx: PluginPodContext,
    private readonly state: ShellPodState,
  ) {
    super()
  }

  protected override async run({
    input,
    signal,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const { shellId } = input
    const offset = this.state.cursors.get(shellId)
    const read = await readDelta({
      ctx: this.ctx,
      cursors: this.state.cursors,
      shellId,
      signal,
    })
    if (!read.ok) return { ok: false, reason: read.reason }
    const delta = read.value
    const running = outcomeOf(delta.info).status === EShellStatus.Running
    if (running && !this.state.awaiting.has(shellId) && looksLikePrompt(delta.text)) {
      this.state.awaiting.add(shellId)
      const started = startedOf({ events: await this.ctx.history(), shellId })
      await this.ctx.notify(
        {
          type: 'background-shell-awaiting-input',
          shellId,
          command: started?.command ?? delta.info.command,
          ...(started?.description === undefined ? {} : { description: started.description }),
          output: delta.text,
          droppedCharacters: delta.droppedCharacters,
          remainingCharacters: delta.remainingCharacters,
          inputSupported: this.state.inputs.has(shellId),
        },
        { key: awaitingInputKeyOf({ shellId, offset }) },
      )
    }
    return {
      ok: true,
      output: {
        shellId,
        command: delta.info.command,
        status: delta.info.status,
        exitCode: delta.info.exitCode,
        awaitingInput: this.state.awaiting.has(shellId),
        text: delta.text,
        droppedCharacters: delta.droppedCharacters,
        remainingCharacters: delta.remainingCharacters,
      },
      modelText: renderOutput({
        shellId,
        delta,
        awaiting: running && this.state.awaiting.has(shellId),
      }),
    }
  }
}
