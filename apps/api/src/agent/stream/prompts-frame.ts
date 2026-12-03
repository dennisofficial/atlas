import type { PromptMark } from '@dltech/atlas-core'
import { STREAM_PROMPTS_VERSION } from '@dltech/atlas-protocol'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

type PromptsFrame = Extract<StreamServerMessage, { type: 'view'; name: 'prompts' }>

export const promptsFrameOf = (args: {
  id: string
  protocolVersion: number
  prompts: readonly PromptMark[]
}): PromptsFrame | undefined =>
  args.protocolVersion < STREAM_PROMPTS_VERSION
    ? undefined
    : {
        type: 'view',
        id: args.id,
        name: 'prompts',
        at: args.prompts.at(-1)?.seq ?? 0,
        value: { prompts: args.prompts },
      }
