import type {
  Assembled,
  ChunkFilter,
  ModelCallTag,
  ModelPort,
  ModelStepResult,
  ToolDeclaration,
} from '@dltech/atlas-core'

import type { ModelAdmissionBlockedError } from '../model/admission-blocked'
import { ModelStreamError } from '../model/errors'

export type SteppedTurn =
  | {
      ok: true
      result: ModelStepResult
      assembled?: Assembled | undefined
      handoffAborted?: true
    }
  | { ok: false; message: string; cause: unknown; blocked?: ModelAdmissionBlockedError }

export async function takeModelStep(args: {
  model: ModelPort
  call?: ModelCallTag | undefined
  tools: readonly ToolDeclaration[]
  onChunk: ChunkFilter | undefined
  assembled: Assembled
  signal: AbortSignal
}): Promise<SteppedTurn> {
  try {
    const result = await args.model.step({
      assembled: args.assembled,
      tools: args.tools,
      signal: args.signal,
      ...(args.call === undefined ? {} : { call: args.call }),
      ...(args.onChunk === undefined ? {} : { onChunk: args.onChunk }),
    })
    return { ok: true, result }
  } catch (error) {
    if (error instanceof ModelStreamError) {
      return { ok: false, message: error.message, cause: error.cause }
    }
    throw error
  }
}
