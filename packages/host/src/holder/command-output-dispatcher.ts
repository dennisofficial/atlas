import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'
import { POD_BASH_TOOL, type EventDraft } from '@dltech/atlas-core'

import type { CommandOutputPort } from './command-output-relay'

export class CommandOutputDispatcher extends ToolDispatcher {
  constructor(
    private readonly args: {
      inner: ToolDispatcher
      sessionId: string
      epoch: number
      output: CommandOutputPort
    },
  ) {
    super()
  }

  async dispatch(args: DispatchArgs): Promise<readonly EventDraft[]> {
    if (args.call.name !== POD_BASH_TOOL) return this.args.inner.dispatch(args)
    const tail = this.args.output.open({
      sessionId: this.args.sessionId,
      callId: args.call.callId,
      epoch: this.args.epoch,
    })
    try {
      return await this.args.inner.dispatch({
        ...args,
        onOutput: (chunk) => tail.push(chunk.text),
      })
    } finally {
      tail.close()
    }
  }
}

export const withCommandOutput = (args: {
  inner: ToolDispatcher
  sessionId: string
  epoch: number
  output: CommandOutputPort | undefined
}): ToolDispatcher =>
  args.output === undefined
    ? args.inner
    : new CommandOutputDispatcher({ ...args, output: args.output })
