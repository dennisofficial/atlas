import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import { EStage, type BeforeTurn } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { AccessSource } from '../config/access-rows'
import { ACCESS_KEY, ACCESS_SLOT, accessNoticeOf } from './access-notice'
import type { ProjectFileOutcome } from './project-files'

type AccessHookArgs = {
  source: AccessSource
  userId: string
  projectId: string | null
  mounted?: (() => readonly ProjectFileOutcome[]) | undefined
  log?: LogPort | undefined
}

const outcomeAfter =
  (args: AccessHookArgs, read: ReturnType<AccessSource['read']>): BeforeTurn =>
  async () => {
    try {
      const rows = await read
      return {
        drafts: [
          {
            type: 'context-loaded',
            slot: ACCESS_SLOT,
            key: ACCESS_KEY,
            content: accessNoticeOf({ rows, mounted: args.mounted?.() }),
          },
        ],
      }
    } catch (error) {
      args.log?.error({
        source: 'runtime.access',
        message:
          'reading cloud access grants and secrets failed; the session keeps its previous access notice',
        ...logFieldsOf({ error }),
      })
      return {}
    }
  }

const startRead = (args: AccessHookArgs) =>
  args.source.read({ userId: args.userId, projectId: args.projectId })

export const accessHook = (args: AccessHookArgs): RegisteredBeforeTurn => ({
  name: 'access',
  order: { stage: EStage.Observe, nudge: 0 },
  awaited: true,
  run: (turn) => outcomeAfter(args, startRead(args))(turn),
  prepare: () => {
    const read = startRead(args)
    read.catch(() => undefined)
    return outcomeAfter(args, read)
  },
})
