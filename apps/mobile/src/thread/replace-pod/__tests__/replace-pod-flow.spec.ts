import { describe, expect, it, mock } from 'bun:test'

import { REPLACE_POD_FAILED, runReplacePod } from '../replace-pod-flow'

const confirmWith = (accept: boolean) => (onConfirm: () => void) => {
  if (accept) onConfirm()
}

describe('runReplacePod', () => {
  it('sends the replace once the operator confirms', () => {
    const send = mock(() => Promise.resolve())
    runReplacePod({ confirm: confirmWith(true), send, onStart: () => {}, onError: () => {} })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('sends nothing when the operator keeps the pod', () => {
    const send = mock(() => Promise.resolve())
    runReplacePod({ confirm: confirmWith(false), send, onStart: () => {}, onError: () => {} })
    expect(send).not.toHaveBeenCalled()
  })

  it('shows the failure when the send fails', async () => {
    const errors: string[] = []
    runReplacePod({
      confirm: confirmWith(true),
      send: () => Promise.reject(new Error('pod is busy')),
      onStart: () => {},
      onError: (message) => errors.push(message),
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(errors).toEqual([`${REPLACE_POD_FAILED} pod is busy`])
  })
})
