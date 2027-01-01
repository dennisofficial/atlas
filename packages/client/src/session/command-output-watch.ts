import {
  COMMAND_OUTPUT_TAIL_CHARACTERS,
  commandOutputFrameSchema,
  type CommandOutputFrame,
  type CommandOutputInput,
} from '@dltech/atlas-protocol'

export const COMMAND_OUTPUT_RESUBSCRIBE_MS = 2_000

export type CommandOutputText = {
  epoch: number
  source: string | undefined
  end: number
  text: string
}

export const NO_COMMAND_OUTPUT: CommandOutputText = {
  epoch: 0,
  source: undefined,
  end: 0,
  text: '',
}

export const appendCommandOutput = (args: {
  output: CommandOutputText
  frame: CommandOutputFrame
}): CommandOutputText => {
  const { output, frame } = args
  if (frame.epoch < output.epoch) return output
  const end = frame.offset + frame.text.length
  const follows = frame.source === output.source && frame.offset <= output.end
  if (!follows) return { epoch: frame.epoch, source: frame.source, end, text: frame.text }
  if (end <= output.end) return output
  const text = output.text + frame.text.slice(output.end - frame.offset)
  return { ...output, end, text: text.slice(-COMMAND_OUTPUT_TAIL_CHARACTERS) }
}

export type CommandOutputSubscribe = (
  input: CommandOutputInput,
  handlers: { onData(value: unknown): void; onError(): void; onComplete(): void },
) => { unsubscribe(): void }

export const watchCommandOutput = (args: {
  call: CommandOutputInput
  subscribe: CommandOutputSubscribe
  onText(text: string): void
  resubscribeMs?: number | undefined
}): (() => void) => {
  let output = NO_COMMAND_OUTPUT
  let stopped = false
  let attempt = 0
  let active: { unsubscribe(): void } | undefined
  let retry: ReturnType<typeof setTimeout> | undefined

  const open = (): void => {
    attempt += 1
    const current = attempt
    const reopen = (): void => {
      if (stopped || current !== attempt) return
      attempt += 1
      active?.unsubscribe()
      active = undefined
      retry = setTimeout(open, args.resubscribeMs ?? COMMAND_OUTPUT_RESUBSCRIBE_MS)
    }
    const subscription = args.subscribe(args.call, {
      onData: (value) => {
        if (stopped || current !== attempt) return
        const frame = commandOutputFrameSchema.safeParse(value)
        if (!frame.success) return
        const next = appendCommandOutput({ output, frame: frame.data })
        if (next === output) return
        output = next
        args.onText(output.text)
      },
      onError: reopen,
      onComplete: reopen,
    })
    if (stopped || current !== attempt) subscription.unsubscribe()
    else active = subscription
  }

  open()
  return () => {
    stopped = true
    clearTimeout(retry)
    active?.unsubscribe()
    active = undefined
  }
}
