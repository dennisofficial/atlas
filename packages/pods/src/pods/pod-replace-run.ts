import { EPodReplaceOutcome } from '@dltech/atlas-jobs/pod-replace'

export const POD_REPLACE_REVOKE_TRIES = 3

export type PodReplaceDeps = {
  retire(args: { podSessionId: string; instanceId: string }): Promise<void>
  unlink(args: { podSessionId: string; instanceId: string }): Promise<boolean>
  placed(args: { podSessionId: string }): Promise<readonly string[]>
  lease(args: { sessionId: string }): Promise<{ epoch: number }>
  wake(args: { sessionId: string; epoch: number }): Promise<{ revoked: boolean }>
  log?: ((line: string) => void) | undefined
}

const wakeAtCurrentEpoch = async (args: {
  deps: PodReplaceDeps
  sessionId: string
}): Promise<void> => {
  for (let attempt = 1; attempt <= POD_REPLACE_REVOKE_TRIES; attempt++) {
    const { epoch } = await args.deps.lease({ sessionId: args.sessionId })
    const { revoked } = await args.deps.wake({ sessionId: args.sessionId, epoch })
    if (revoked) return
    args.deps.log?.(`pod-replace: the lease of ${args.sessionId} moved past epoch ${epoch}`)
  }
  args.deps.log?.(
    `pod-replace: ${args.sessionId} kept changing holders, so the newest holder resolves the new pod`,
  )
}

export const runPodReplace = async (args: {
  deps: PodReplaceDeps
  podSessionId: string
  instanceId: string
}): Promise<{ outcome: EPodReplaceOutcome }> => {
  const { deps, podSessionId, instanceId } = args
  await deps.retire({ podSessionId, instanceId })
  const unlinked = await deps.unlink({ podSessionId, instanceId })
  deps.log?.(
    unlinked
      ? `pod-replace: ${podSessionId} no longer links ${instanceId}`
      : `pod-replace: ${podSessionId} already moved off ${instanceId}`,
  )
  const placed = await deps.placed({ podSessionId })
  for (const sessionId of new Set([podSessionId, ...placed])) {
    await wakeAtCurrentEpoch({ deps, sessionId })
  }
  return {
    outcome: unlinked ? EPodReplaceOutcome.Replaced : EPodReplaceOutcome.AlreadyUnlinked,
  }
}
