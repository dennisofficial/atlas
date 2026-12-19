import { createSettlePending } from './settle-pending'
import { threadRequestOf } from './thread-request'
import type { TrackedTurnDeps } from './tracked-turn-deps'
import type { TurnDeps } from './turn-deps'

export const trackedDepsOf = (deps: TurnDeps): TrackedTurnDeps => {
  const tools = deps.tools ?? (() => [])
  return {
    record: deps.record,
    modelContext: deps.modelContext,
    model: deps.model,
    ids: deps.ids,
    assembly: deps.assembly,
    tools,
    onChunk: deps.onChunk,
    streamOutput: deps.output,
    hooks: deps.hooks,
    uploads: deps.uploads,
    mediaUrls: deps.mediaUrls,
    intake: deps.intake,
    contextRelief: deps.contextRelief,
    settlePending:
      deps.dispatch === undefined
        ? undefined
        : createSettlePending({
            record: deps.record,
            dispatch: deps.dispatch,
            tools,
            threadRequest: threadRequestOf({
              deps: {
                record: deps.record,
                modelContext: deps.modelContext,
                assembly: deps.assembly,
                uploads: deps.uploads,
                mediaUrls: deps.mediaUrls,
                trace: deps.trace,
              },
              tools,
            }),
            launchDirectory: deps.launchDirectory,
            onceLedger: deps.onceLedger,
            detachTool: deps.detachTool,
            onToolOutput:
              deps.output === undefined
                ? undefined
                : (output) => deps.output?.emit({ type: 'tool-output', output }),
          }),
    onceLedger: deps.onceLedger,
    endsTurn: deps.endsTurn,
    applyLoopCut: deps.applyLoopCut,
    onLoopCut: deps.onLoopCut,
    watchLoop: deps.watchLoop,
    onLoopWatch: deps.onLoopWatch,
    onLoopWatchCut: deps.onLoopWatchCut,
    onLoopStop: deps.onLoopStop,
    launchDirectory: deps.launchDirectory,
    retry: deps.retry,
    waitState: deps.waitState,
    normalizeFailure: deps.normalizeFailure,
    trace: deps.trace,
    ...(deps.preferBilledUsd === undefined ? {} : { preferBilledUsd: deps.preferBilledUsd }),
  }
}
