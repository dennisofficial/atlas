import {
  addUsage,
  type AssembledMessage,
  compactionDue,
  compactionWatermark,
  costOf,
  DEFAULT_COMPACTION,
  estimateCostUsd,
  type BilledUsage,
  type CompactionSettings,
  ECompactionAnchor,
  EModelPurpose,
  EReliefDecision,
  EReliefTrigger,
  NOTHING_BILLED,
  tokenSpendOf,
  transcriptOfRange,
  type Event,
  type EventRef,
  type IdPort,
  type ModelPort,
  type ModelUsage,
  type ReliefChoice,
  type StepReading,
  type ThreadId,
} from '@dltech/atlas-core'
import { EReliefOutcome, type ContextRelief, type AgentRecordPort } from '@dltech/atlas-agent'

import { COMPACTION_PROMPT } from './prompt'

export type CompactionOptions = Partial<CompactionSettings>

export type DefaultCompactionArgs = {
  model: Pick<ModelPort, 'step' | 'identity' | 'traits'>
  record: Pick<AgentRecordPort, 'append' | 'composedEvents'>
  ids: Pick<IdPort, 'nextRunId'>
  settings?: CompactionOptions | undefined
}

const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }

const CHARS_PER_TOKEN = 4

const settingsOf = (options: CompactionOptions | undefined): CompactionSettings => ({
  ...DEFAULT_COMPACTION,
  ...options,
})

const chunkCharsOf = (window: number): number =>
  Math.max(8_000, Math.floor(window * CHARS_PER_TOKEN * 0.5))

const chunksOf = ({ text, limit }: { text: string; limit: number }): readonly string[] => {
  if (text.length <= limit) return [text]
  const chunks: string[] = []
  let current = ''
  const flush = (): void => {
    if (current === '') return
    chunks.push(current)
    current = ''
  }
  for (const raw of text.split('\n')) {
    const lines =
      raw.length <= limit ? [raw] : (raw.match(new RegExp(`.{1,${limit}}`, 'gs')) ?? [raw])
    for (const line of lines) {
      if (current !== '' && current.length + line.length + 1 > limit) flush()
      current = current === '' ? line : `${current}\n${line}`
    }
  }
  flush()
  return chunks
}

const coveredTranscript = (args: {
  events: readonly Event[]
  prior: ReturnType<typeof compactionWatermark>
  throughSeq: number
  toolResultChars: number
}): string => {
  const fromSeq = args.prior === undefined ? 0 : args.prior.throughSeq + 1
  const rows = args.events.filter(
    (event) => event.seq >= fromSeq && event.seq <= args.throughSeq && event.id !== args.prior?.id,
  )
  return transcriptOfRange({
    events: rows,
    throughSeq: args.throughSeq,
    payloadLimit: args.toolResultChars,
    fullProse: true,
  })
}

const chunkMessagesOf = (args: {
  running: string
  chunk: string
  origin: EventRef
}): AssembledMessage[] => [
  ...(args.running === ''
    ? []
    : [
        {
          message: {
            role: 'assistant' as const,
            content: [{ type: 'text' as const, text: args.running }],
          },
          origin: args.origin,
        },
      ]),
  {
    message: { role: 'user' as const, content: [{ type: 'text' as const, text: args.chunk }] },
    origin: args.origin,
  },
]

const summaryOf = async (args: {
  model: DefaultCompactionArgs['model']
  events: readonly Event[]
  throughSeq: number
  threadId: ThreadId
  window: number
  toolResultChars: number
  signal: AbortSignal
  countSpend: ((usage: ModelUsage | undefined, billedUsd?: number | undefined) => void) | undefined
}): Promise<{ text: string; usage: StepReading | undefined }> => {
  const last = args.events.at(-1)
  if (last === undefined) return { text: '', usage: undefined }
  const prior = compactionWatermark(args.events)
  const transcript = coveredTranscript({
    events: args.events,
    prior,
    throughSeq: args.throughSeq,
    toolResultChars: args.toolResultChars,
  })
  const opening = [prior?.summary ?? '', transcript].filter((part) => part !== '').join('\n\n')
  if (opening === '') return { text: '', usage: undefined }

  let running = ''
  let usage: BilledUsage = NOTHING_BILLED
  let costUsd = 0
  let priced = false
  let billedUsd = 0
  let billed = false
  const origin = { eventId: last.id, seq: last.seq }
  for (const chunk of chunksOf({ text: opening, limit: chunkCharsOf(args.window) })) {
    const messages = chunkMessagesOf({ running, chunk, origin })
    const result = await args.model.step({
      assembled: { system: [{ text: COMPACTION_PROMPT }], messages },
      tools: [],
      signal: args.signal,
      call: { purpose: EModelPurpose.Summary, threadId: args.threadId },
    })
    running = result.parts
      .flatMap((part) => (part.type === 'text' ? [part.text] : []))
      .join('')
      .trim()
    if (result.usage === undefined) continue
    usage = addUsage({ billed: usage, step: result.usage })
    const cost = costOf(args.model)
    const estimate =
      cost === undefined ? undefined : estimateCostUsd({ spend: tokenSpendOf(result.usage), cost })
    const charged = result.billedUsd ?? estimate
    if (charged !== undefined) {
      costUsd += charged
      priced = true
    }
    if (result.billedUsd !== undefined) {
      billedUsd += result.billedUsd
      billed = true
    }
    args.countSpend?.(result.usage, result.billedUsd)
  }
  if (!priced) return { text: running, usage: undefined }
  return {
    text: running,
    usage: {
      ...usage,
      costUsd: billed ? billedUsd : costUsd,
      ...(args.model.identity === undefined
        ? {}
        : { providerId: args.model.identity.id, modelId: args.model.identity.modelId }),
    },
  }
}

/** The SDK's default compaction: summarize the older turns at the threshold, keep the recent ones. */
export class DefaultCompaction implements ContextRelief {
  private readonly settings: CompactionSettings

  constructor(private readonly args: DefaultCompactionArgs) {
    this.settings = settingsOf(args.settings)
  }

  decide(args: {
    events: readonly Event[]
    projected: number | null
    window: number
  }): ReliefChoice {
    if (args.events.at(-1)?.type === 'history-compacted') return HOLD
    const due = compactionDue({ ...args, settings: this.settings })
    if (due === undefined) return HOLD
    return { kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto }
  }

  async relieve(args: {
    threadId: ThreadId
    projected: number | null
    window: number
    signal: AbortSignal
    countSpend?:
      | ((usage: ModelUsage | undefined, billedUsd?: number | undefined) => void)
      | undefined
  }): Promise<EReliefOutcome> {
    const events = await this.args.record.composedEvents({ threadId: args.threadId })
    const due = compactionDue({
      events,
      projected: args.projected,
      window: args.window,
      settings: this.settings,
    })
    if (due === undefined) return EReliefOutcome.Held
    const summary = await summaryOf({
      model: this.args.model,
      events,
      throughSeq: due.throughSeq,
      threadId: args.threadId,
      window: args.window,
      toolResultChars: this.settings.toolResultChars,
      signal: args.signal,
      countSpend: args.countSpend,
    })
    if (summary.text === '') return EReliefOutcome.Held
    await this.args.record.append({
      threadId: args.threadId,
      runId: this.args.ids.nextRunId(),
      drafts: [
        {
          type: 'history-compacted',
          anchor: ECompactionAnchor.Prefix,
          fromSeq: due.fromSeq,
          throughSeq: due.throughSeq,
          summary: summary.text,
          replaced: due.replaced,
          ...(summary.usage === undefined ? {} : { usage: summary.usage }),
        },
      ],
    })
    return EReliefOutcome.Rotated
  }
}
