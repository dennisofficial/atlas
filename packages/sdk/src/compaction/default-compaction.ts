import {
  compactionDue,
  DEFAULT_COMPACTION,
  type CompactionSettings,
  ECompactionAnchor,
  EModelPurpose,
  EReliefDecision,
  EReliefTrigger,
  transcriptOfRange,
  type Event,
  type IdPort,
  type ModelPort,
  type ReliefChoice,
  type ThreadId,
} from '@dltech/atlas-core'
import { EReliefOutcome, type ContextRelief, type AgentRecordPort } from '@dltech/atlas-agent'

import { COMPACTION_PROMPT } from './prompt'

export type CompactionOptions = Partial<CompactionSettings>

export type DefaultCompactionArgs = {
  model: Pick<ModelPort, 'step'>
  record: Pick<AgentRecordPort, 'append' | 'composedEvents'>
  ids: Pick<IdPort, 'nextRunId'>
  settings?: CompactionOptions | undefined
}

const HOLD: ReliefChoice = { kind: EReliefDecision.Hold }

const settingsOf = (options: CompactionOptions | undefined): CompactionSettings => ({
  ...DEFAULT_COMPACTION,
  ...options,
})

const summaryOf = async (args: {
  model: Pick<ModelPort, 'step'>
  events: readonly Event[]
  throughSeq: number
  threadId: ThreadId
  toolResultChars: number
  signal: AbortSignal
}): Promise<string> => {
  const last = args.events.at(-1)
  if (last === undefined) return ''
  const transcript = transcriptOfRange({
    events: args.events,
    throughSeq: args.throughSeq,
    payloadLimit: args.toolResultChars,
  })
  const result = await args.model.step({
    assembled: {
      system: [{ text: COMPACTION_PROMPT }],
      messages: [
        {
          message: { role: 'user', content: [{ type: 'text', text: transcript }] },
          origin: { eventId: last.id, seq: last.seq },
        },
      ],
    },
    tools: [],
    signal: args.signal,
    call: { purpose: EModelPurpose.Summary, threadId: args.threadId },
  })
  return result.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
    .trim()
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
      toolResultChars: this.settings.toolResultChars,
      signal: args.signal,
    })
    if (summary === '') return EReliefOutcome.Held
    await this.args.record.append({
      threadId: args.threadId,
      runId: this.args.ids.nextRunId(),
      drafts: [
        {
          type: 'history-compacted',
          anchor: ECompactionAnchor.Prefix,
          fromSeq: due.fromSeq,
          throughSeq: due.throughSeq,
          summary,
          replaced: due.replaced,
        },
      ],
    })
    return EReliefOutcome.Rotated
  }
}
