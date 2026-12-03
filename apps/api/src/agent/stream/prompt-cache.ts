import { visiblePromptMarks, type PromptMark, type PromptMarkFold } from '@dltech/atlas-core'

import type { FollowPlane } from './follow-types'

type Held = { threadId: string; throughSeq: number; fold: PromptMarkFold }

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
}): PromptMarksReader => {
  const held = new Map<string, Held>()

  const read = async (input: {
    sessionId: string
    threadId: string
    throughSeq: number
  }): Promise<readonly PromptMark[]> => {
    const known = held.get(input.sessionId)
    const state = known !== undefined && known.threadId === input.threadId ? known : undefined
    if (state !== undefined && state.throughSeq >= input.throughSeq)
      return visiblePromptMarks(state.fold)
    const next = await args.plane.readPrompts({
      sessionId: input.sessionId,
      threadId: input.threadId,
      afterSeq: state?.throughSeq ?? 0,
      ...(state === undefined ? {} : { held: state.fold }),
    })
    held.set(input.sessionId, {
      threadId: input.threadId,
      throughSeq: next.throughSeq,
      fold: next.fold,
    })
    return visiblePromptMarks(next.fold)
  }

  return {
    of: read,
    forget: (sessionId) => {
      held.delete(sessionId)
    },
  }
}
