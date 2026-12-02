import type { RemoteCalls } from '../../calls/remote-calls'

export const instrumentRigCalls = (args: {
  calls: RemoteCalls
  onCheckpoint: (() => void) | undefined
}): string[] => {
  const { calls } = args
  const invoke = calls.invoke.bind(calls)
  calls.invoke = async (callArgs) => {
    const result = await invoke(callArgs)
    if (callArgs.op.op === 'git.checkpoint.create' && result.status === 'ok') {
      args.onCheckpoint?.()
    }
    return result
  }
  const ackedScopes: string[] = []
  const ackScope = calls.ackScope.bind(calls)
  calls.ackScope = async ({ scopeKey, count }) => {
    await ackScope({ scopeKey, count })
    ackedScopes.push(scopeKey)
  }
  return ackedScopes
}
