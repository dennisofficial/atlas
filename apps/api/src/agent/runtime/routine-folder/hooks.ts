import { EStage, type HookOutcome, type HookRegistrations, type ThreadId } from '@dltech/atlas-core'
import { bootDraftOf, type BootNotice } from '@dltech/atlas-host'

import type { RoutineFolder } from './routine-folder'

const HOOK_NAME = 'routine-folder'

const outcomeOf = (notices: readonly BootNotice[]): HookOutcome => ({
  drafts: notices.map(bootDraftOf),
})

export const routineFolderHooksOf = (args: {
  folder: Pick<RoutineFolder, 'pullForTurn' | 'save'>
  mainThreadId: ThreadId
  podReady: () => boolean
}): HookRegistrations => {
  const { folder, podReady } = args
  const applies = (threadId: ThreadId): boolean => threadId === args.mainThreadId && podReady()
  const pulled = async (threadId: ThreadId): Promise<HookOutcome> =>
    applies(threadId) ? outcomeOf(await folder.pullForTurn()) : {}

  return {
    beforeTurn: [
      {
        name: HOOK_NAME,
        order: { stage: EStage.Observe, nudge: 0 },
        awaited: true,
        run: ({ threadId }) => pulled(threadId),
        prepare: ({ threadId }) => {
          const early = pulled(threadId)
          early.catch(() => undefined)
          return () => early
        },
      },
    ],
    afterTurn: [
      {
        name: HOOK_NAME,
        order: { stage: EStage.Observe, nudge: 0 },
        awaited: true,
        run: async ({ threadId }) => {
          if (applies(threadId)) await folder.save()
          return {}
        },
      },
    ],
  }
}
