import { CallFailureError, ECallFailure } from '@dltech/atlas-protocol'

export type ShellWriteTarget = { acceptsInput: boolean; inputEnded: boolean }

export const shellWriteRefusalOf = (args: {
  shellId: string
  running: ShellWriteTarget | undefined
}): CallFailureError | null => {
  if (args.running === undefined) {
    return new CallFailureError({
      code: ECallFailure.InvalidInput,
      message: `shell ${args.shellId} has ended`,
    })
  }
  if (!args.running.acceptsInput) {
    return new CallFailureError({
      code: ECallFailure.InvalidInput,
      message: `shell ${args.shellId} was not launched with input`,
    })
  }
  if (args.running.inputEnded) {
    return new CallFailureError({
      code: ECallFailure.InvalidInput,
      message: `shell ${args.shellId} input is already ended`,
    })
  }
  return null
}
