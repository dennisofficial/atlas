import type { SummariseReach } from '@dltech/atlas-core'

export type TranscriptSummarise = {
  points: ReadonlyMap<string, SummariseReach>
  onSummarise: (eventId: string) => void
}

const plural = (args: { count: number; noun: string }): string =>
  `${args.count} ${args.noun}${args.count === 1 ? '' : 's'}`

export type SummariseCopy = { title: string; description: string }

export function summariseCopyOf(pick: SummariseReach): SummariseCopy {
  return {
    title: 'Summarize everything before this message?',
    description: `The ${plural({ count: pick.messages, noun: 'earlier message' })} and every reply become one summary. They stay in the transcript, but the agent reads only the summary. Rewinding to before the summary brings them back for the agent. Files are left as they are.`,
  }
}
