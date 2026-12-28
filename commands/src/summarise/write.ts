import { EModelPurpose, type EventRef, type ModelPort, type ThreadId } from '@dltech/atlas-core'

import { SUMMARY_INSTRUCTION } from './prompt'

export const SUMMARY_TIMEOUT_MS = 600_000

export const CARRIED_REQUEST_HEADING = 'The latest messages from this range, kept word for word:'

export const CARRIED_REQUEST_PREFACE =
  'The latest messages from this range, shown word for word because the summary must not lose them. Do not repeat them in the summary; they stay in the context after it:'

export const summaryRequestCharsOf = (args: {
  transcript: string
  carried: readonly string[]
}): number => SUMMARY_INSTRUCTION.length + contentOf(args).length

const contentOf = (args: { transcript: string; carried: readonly string[] }): string =>
  args.carried.length === 0
    ? args.transcript
    : [CARRIED_REQUEST_PREFACE, ...args.carried, '', args.transcript].join('\n')

export function withCarriedRequest(args: { summary: string; carried: readonly string[] }): string {
  if (args.carried.length === 0) return args.summary
  return [args.summary, CARRIED_REQUEST_HEADING, ...args.carried].join('\n\n')
}

export async function writeSummary(args: {
  model: ModelPort
  origin: EventRef
  threadId: ThreadId
  transcript: string
  carried?: readonly string[]
  timeoutMs?: number | undefined
  signal?: AbortSignal | undefined
}): Promise<string> {
  const timeout = AbortSignal.timeout(args.timeoutMs ?? SUMMARY_TIMEOUT_MS)
  const signal = args.signal === undefined ? timeout : AbortSignal.any([args.signal, timeout])
  const result = await args.model.step({
    assembled: {
      system: [{ text: SUMMARY_INSTRUCTION }],
      messages: [
        {
          message: {
            role: 'user',
            content: [
              {
                type: 'text',
                text: contentOf({ transcript: args.transcript, carried: args.carried ?? [] }),
              },
            ],
          },
          origin: args.origin,
        },
      ],
    },
    tools: [],
    signal,
    call: { purpose: EModelPurpose.Summary, threadId: args.threadId },
  })
  return result.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
    .trim()
}
