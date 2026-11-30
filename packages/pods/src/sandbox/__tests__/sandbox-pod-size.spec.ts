import { describe, expect, it } from 'bun:test'

import { reopenDiskGbOf, sandboxPodSizeOf } from '../sandbox-runs'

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

describe('reopenDiskGbOf', () => {
  it('records the disk the pod last asked for, not the size the run closed at', () => {
    expect(reopenDiskGbOf({ latestDiskGb: 20, desiredDiskGb: 40, resizeError: null })).toBe(40)
  })

  it('keeps the closed run disk when the asked-for resize failed', () => {
    expect(reopenDiskGbOf({ latestDiskGb: 20, desiredDiskGb: 40, resizeError: 'quota' })).toBe(20)
  })

  it('keeps the closed run disk when the pod never asked for one', () => {
    expect(reopenDiskGbOf({ latestDiskGb: 20, desiredDiskGb: null, resizeError: null })).toBe(20)
    expect(reopenDiskGbOf({ latestDiskGb: 20, desiredDiskGb: undefined, resizeError: null })).toBe(
      20,
    )
  })
})
