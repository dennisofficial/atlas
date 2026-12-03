import type { PromptMark } from '@dltech/atlas-core'

import type { FollowPlane } from './follow-types'

type Held = { threadId: string; throughSeq: number; marks: readonly PromptMark[] }

export type PromptMarksReader = {
  of(args: {
    sessionId: string
    threadId: string
    throughSeq: number
  }): Promise<readonly PromptMark[]>
  forget(sessionId: string): void
}

export const createPromptMarksReader = (args: {
  plane: Pick<FollowPlane, 'readPrompts'>
  onError?: (args: { sessionId: string; error: unknown }) => void
}): PromptMarksReader => {
  const held = new Map<string, Held>()

  const read = async (input: {
    sessionId: string
    threadId: string
    throughSeq: number
  }): Promise<readonly PromptMark[]> => {
    const known = held.get(input.sessionId)
    const state = known !== undefined && known.threadId === input.threadId ? known : undefined
    if (state !== undefined && state.throughSeq >= input.throughSeq) return state.marks
    const next = await args.plane
      .readPrompts({
        sessionId: input.sessionId,
        threadId: input.threadId,
        afterSeq: state?.throughSeq ?? 0,
        ...(state === undefined ? {} : { held: state.marks }),
      })
      .catch((error: unknown) => {
        args.onError?.({ sessionId: input.sessionId, error })
        return { marks: state?.marks ?? [], throughSeq: input.throughSeq }
      })
    held.set(input.sessionId, {
      threadId: input.threadId,
      throughSeq: next.throughSeq,
      marks: next.marks,
    })
    return next.marks
  }

  return {
    of: read,
    forget: (sessionId) => {
      held.delete(sessionId)
    },
  }
}
