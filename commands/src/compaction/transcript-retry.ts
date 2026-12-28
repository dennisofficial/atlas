import {
  classifyProviderFailure,
  EProviderFailureKind,
  measuredWindowTokensOf,
  nextCharsPerToken,
  transcriptForWindow,
  TRANSCRIPT_CHARS_PER_TOKEN,
  type Event,
} from '@dltech/atlas-core'

export class TranscriptOverflowError extends Error {
  readonly attempts: number
  readonly charsPerToken: number
  readonly transcriptChars: readonly number[]

  constructor(args: {
    message: string
    charsPerToken: number
    transcriptChars: readonly number[]
  }) {
    super(args.message)
    this.name = 'TranscriptOverflowError'
    this.attempts = args.transcriptChars.length
    this.charsPerToken = args.charsPerToken
    this.transcriptChars = args.transcriptChars
  }
}

export type FittingTranscriptWrite<T> = {
  result: T
  attempts: number
  transcriptChars: readonly number[]
}

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const overflowsContext = (message: string): boolean =>
  classifyProviderFailure({ evidence: { message, providerMessage: message } }).kind ===
  EProviderFailureKind.ContextOverflow

export async function writeWithFittingTranscript<T>(args: {
  events: readonly Event[]
  fromSeq: number
  throughSeq: number
  windowTokens: number | null | undefined
  carriedChars?: number | undefined
  requestCharsOf: (transcript: string) => number
  timeoutMs: number
  signal?: AbortSignal | undefined
  write: (request: { transcript: string; signal: AbortSignal }) => Promise<T>
}): Promise<FittingTranscriptWrite<T>> {
  const deadline = AbortSignal.timeout(args.timeoutMs)
  const signal = args.signal === undefined ? deadline : AbortSignal.any([args.signal, deadline])
  const transcriptChars: number[] = []
  let charsPerToken = TRANSCRIPT_CHARS_PER_TOKEN
  let windowTokens = args.windowTokens
  let budgetChars: number | undefined

  for (let attempt = 1; ; attempt += 1) {
    const transcript = transcriptForWindow({
      events: args.events,
      fromSeq: args.fromSeq,
      throughSeq: args.throughSeq,
      windowTokens,
      carriedChars: args.carriedChars,
      charsPerToken,
      budgetChars,
    })
    transcriptChars.push(transcript.length)
    try {
      const result = await args.write({ transcript, signal })
      return { result, attempts: attempt, transcriptChars }
    } catch (failure) {
      if (signal.aborted) throw failure
      const message = messageOf(failure)
      if (!overflowsContext(message)) throw failure
      const next = nextCharsPerToken({
        attempt,
        charsPerToken,
        requestChars: args.requestCharsOf(transcript),
        message,
      })
      if (next === undefined) {
        throw new TranscriptOverflowError({ message, charsPerToken, transcriptChars })
      }
      const measuredWindow = measuredWindowTokensOf(message)
      windowTokens = windowTokens ?? measuredWindow
      if (windowTokens === null || windowTokens === undefined) {
        budgetChars = Math.floor(transcript.length / 2)
        continue
      }
      budgetChars = undefined
      charsPerToken = next
    }
  }
}
