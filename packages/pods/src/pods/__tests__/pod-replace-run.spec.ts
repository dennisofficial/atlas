import { describe, expect, it } from 'bun:test'
import { EPodReplaceOutcome } from '@dltech/atlas-jobs/pod-replace'

import { POD_REPLACE_REVOKE_TRIES, runPodReplace, type PodReplaceDeps } from '../pod-replace-run'

const rigOf = (args: { linked: string | null; epochs?: number[]; placed?: string[] }) => {
  const calls: string[] = []
  const state = { linked: args.linked }
  const epochs = [...(args.epochs ?? [7])]
  let current = epochs[0] ?? 7
  const deps: PodReplaceDeps = {
    retire: async ({ instanceId }) => {
      calls.push(`retire ${instanceId}`)
    },
    unlink: async ({ instanceId }) => {
      calls.push(`unlink ${instanceId}`)
      if (state.linked !== instanceId) return false
      state.linked = null
      return true
    },
    placed: async () => args.placed ?? [],
    lease: async ({ sessionId }) => {
      current = epochs.shift() ?? current
      calls.push(`lease ${sessionId} ${current}`)
      return { epoch: current }
    },
    wake: async ({ sessionId, epoch }) => {
      calls.push(`wake ${sessionId} ${epoch}`)
      return { revoked: epochs.length === 0 }
    },
  }
  return { deps, calls, state }
}

describe('runPodReplace', () => {
  it('retires, then unlinks, then revokes at the current epoch', async () => {
    const { deps, calls, state } = rigOf({ linked: 'i-old' })

    const result = await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(result.outcome).toBe(EPodReplaceOutcome.Replaced)
    expect(state.linked).toBeNull()
    expect(calls).toEqual(['retire i-old', 'unlink i-old', 'lease p-1 7', 'wake p-1 7'])
  })

  it('succeeds again on a retried run whose instance is already unlinked', async () => {
    const { deps, calls } = rigOf({ linked: null })

    const result = await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(result.outcome).toBe(EPodReplaceOutcome.AlreadyUnlinked)
    expect(calls).toContain('wake p-1 7')
  })

  it('leaves a row that already links a newer instance', async () => {
    const { deps, state } = rigOf({ linked: 'i-new' })

    await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(state.linked).toBe('i-new')
  })

  it('re-reads the lease when the epoch moved, at most the bounded tries', async () => {
    const { deps, calls } = rigOf({ linked: 'i-old', epochs: [7, 8, 9, 10, 11] })

    await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(calls.filter((call) => call.startsWith('wake'))).toHaveLength(POD_REPLACE_REVOKE_TRIES)
  })

  it('stops retrying once a revoke lands', async () => {
    const { deps, calls } = rigOf({ linked: 'i-old', epochs: [7, 8] })

    await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(calls.filter((call) => call.startsWith('wake'))).toEqual(['wake p-1 7', 'wake p-1 8'])
  })

  it('revokes every live session placed on the pod', async () => {
    const { deps, calls } = rigOf({ linked: 'i-old', placed: ['p-1', 's-2'] })

    await runPodReplace({ deps, podSessionId: 'p-1', instanceId: 'i-old' })

    expect(calls.filter((call) => call.startsWith('wake'))).toEqual(['wake p-1 7', 'wake s-2 7'])
  })
})
