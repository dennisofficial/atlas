import { EOperatorRequestKind } from '@dltech/atlas-core'

export const deliveredTextOf = (args: {
  kind: EOperatorRequestKind
  path?: string | undefined
  shellId?: string | undefined
  bytes: number
}): string =>
  args.kind === EOperatorRequestKind.Shell
    ? `the operator's value was typed into the stdin of shell ${args.shellId ?? ''} (${args.bytes} bytes). Read the shell's output to see what the CLI did with it.`
    : `the operator's value was written to ${args.path ?? ''} (${args.bytes} bytes, mode 0600). Read it from there and never paste it into a message.`

export const refusalTextOf = (reason: string): string =>
  `the operator did not deliver a value: ${reason}. No value arrived, so nothing was written or typed; ask again with a fresh request if the value is still needed.`
