import {
  projectDirectoryOfState,
  withoutRepeatedContext,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'
import { ESpan, spanWith } from '@dltech/atlas-observability'

import type { TrackedTurnDeps } from './tracked-turn-deps'

export async function openTrackedTurn(args: {
  deps: TrackedTurnDeps
  threadId: ThreadId
  runId: RunId
}): Promise<{ turnStartSeq: number; projectDirectory: string }> {
  const { deps, threadId, runId } = args
  const record = deps.record
  const opened = await record.loopState({ threadId })
  const projectDirectory = projectDirectoryOfState({
    state: opened,
    launchDirectory: deps.launchDirectory,
  })
  const opening = await spanWith(deps.trace, {
    name: ESpan.TurnHooks,
    run: async () => (await deps.hooks?.beforeTurn({ threadId, projectDirectory })) ?? [],
  })
  if (opening.length > 0) {
    const drafts = withoutRepeatedContext({
      events: await record.composedEvents({ threadId }),
      drafts: opening,
    })
    if (drafts.length > 0) await record.append({ threadId, runId, drafts })
  }
  return { turnStartSeq: opened.lastSeq ?? 0, projectDirectory }
}
