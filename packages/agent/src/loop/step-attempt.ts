import type { Assembled, ModelStepResult } from '@dltech/atlas-core'

import { blockedErrorOf, type ModelAdmissionBlockedError } from '../model/admission-blocked'
import { causeChainOf } from '../model/cause-chain'
import { takeModelStep } from './model-step'

type StepAttempt =
  | { ok: true; result: ModelStepResult; assembled: Assembled }
  | {
      ok: false
      message: string
      cause: unknown
      thrown: boolean
      blocked?: ModelAdmissionBlockedError | undefined
    }

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export async function attemptModelStep(
  args: Parameters<typeof takeModelStep>[0],
): Promise<StepAttempt> {
  try {
    const stepped = await takeModelStep(args)
    if (stepped.ok) return { ok: true, result: stepped.result, assembled: args.assembled }
    return {
      ok: false,
      message: stepped.message,
      cause: stepped.cause,
      thrown: false,
      blocked: blockedErrorOf(causeChainOf(stepped.cause)),
    }
  } catch (error) {
    return {
      ok: false,
      message: messageOf(error),
      cause: error,
      thrown: true,
      blocked: blockedErrorOf(causeChainOf(error)),
    }
  }
}
