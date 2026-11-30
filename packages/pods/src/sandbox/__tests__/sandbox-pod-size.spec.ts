import { describe, expect, it } from 'bun:test'

import { sandboxPodSizeOf } from '../sandbox-runs'

describe('sandboxPodSizeOf', () => {
  it('bills a pod at the shape the stored memory names', () => {
    expect(sandboxPodSizeOf({ vcpus: 4, memoryGb: 16, diskGb: 40 })).toEqual({
      vcpus: 4,
      memoryGb: 16,
      diskGb: 40,
    })
  })

  it('falls back to the smallest shape at that vcpus when no memory is stored', () => {
    expect(sandboxPodSizeOf({ vcpus: 4 })).toEqual({ vcpus: 4, memoryGb: 8, diskGb: 0 })
  })
})
