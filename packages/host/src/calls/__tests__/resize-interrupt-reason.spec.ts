import { describe, expect, it } from 'bun:test'

import { resizeInterruptedMessage, resizeInterruptReason } from '../errors'

describe('resizeInterruptReason', () => {
  it('names the new shape for a shape resize', () => {
    expect(resizeInterruptReason({ vcpus: 8, memoryGb: 32 })).toBe(
      'the pod is being resized to 8 vCPU / 32 GB',
    )
  })

  it('says disk resize when the resize carries a disk', () => {
    const reason = resizeInterruptReason({ vcpus: 8, memoryGb: 32, diskGb: 100 })

    expect(reason).toBe('the pod is restarting for a disk resize to 100 GB')
    expect(resizeInterruptedMessage({ reason })).toContain('disk resize')
  })
})
