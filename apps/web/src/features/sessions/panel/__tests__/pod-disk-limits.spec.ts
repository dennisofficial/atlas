import { describe, expect, it } from 'bun:test'

import {
  podDiskBasisGbOf,
  podDiskUnavailableReasonOf,
  podShapesBelowDiskOf,
  podUnavailableShapesOf,
} from '../details/pod-disk-limits'
import { podSectionViewOf } from '../details/pod-section'

const SMALL = { vcpus: 2, memoryGb: 4 }
const MEDIUM = { vcpus: 4, memoryGb: 8 }
const LARGE = { vcpus: 8, memoryGb: 64 }

describe('podSectionViewOf after a failed resize', () => {
  const failedPod = {
    phase: 'failed' as const,
    error: 'Disk for the 2 vCPU / 4 GB shape must be a whole number between 2 and 60 GB.',
    shape: { vcpus: 2, memoryGb: 4 as number | null },
    desiredShape: SMALL,
    diskGb: 80,
    sizing: { cap: 8, offered: [SMALL, MEDIUM], unavailable: [] },
  }

  it('keeps the error and leaves nothing pending so the form stays usable', () => {
    const view = podSectionViewOf({ pod: failedPod, live: true })
    expect(view.resizeError).toBe(failedPod.error)
    expect(view.pendingShape).toBeUndefined()
    expect(view.pendingDiskGb).toBeUndefined()
  })

  it('names the shape the failed resize asked for so Retry can send it again', () => {
    expect(podSectionViewOf({ pod: failedPod, live: true }).retryShape).toEqual(SMALL)
  })

  it('still marks a resize in flight as pending', () => {
    const view = podSectionViewOf({
      pod: { ...failedPod, phase: 'resizing', error: undefined },
      live: true,
    })
    expect(view.pendingShape).toEqual(SMALL)
    expect(view.pendingDiskGb).toBe(80)
    expect(view.retryShape).toBeUndefined()
  })
})

describe('shapes below the disk', () => {
  it('lists each offered shape that holds less than the disk, with the reason', () => {
    expect(podShapesBelowDiskOf({ offered: [SMALL, MEDIUM, LARGE], diskGb: 80 })).toEqual([
      {
        shape: SMALL,
        reason: 'Holds at most 60 GB of disk. This pod has 80 GB.',
      },
    ])
  })

  it('lists nothing while the disk is unknown or fits every shape', () => {
    expect(podShapesBelowDiskOf({ offered: [SMALL, MEDIUM], diskGb: undefined })).toEqual([])
    expect(podShapesBelowDiskOf({ offered: [SMALL, MEDIUM], diskGb: 60 })).toEqual([])
  })

  it('keeps the reason the server gave for a shape', () => {
    const reported = [{ shape: SMALL, reason: 'Needs a bigger plan' }]
    expect(podUnavailableShapesOf({ reported, offered: [SMALL, MEDIUM], diskGb: 80 })).toEqual(
      reported,
    )
  })
})

describe('disk sizes above the shape', () => {
  it('names the smallest shape that holds the size', () => {
    expect(podDiskUnavailableReasonOf({ shape: SMALL, diskGb: 80 })).toBe(
      'Needs 4 vCPU, 8 GB or larger. 2 vCPU, 4 GB holds at most 60 GB.',
    )
  })

  it('offers every size up to the maximum of the shape', () => {
    expect(podDiskUnavailableReasonOf({ shape: SMALL, diskGb: 60 })).toBeUndefined()
    expect(podDiskUnavailableReasonOf({ shape: MEDIUM, diskGb: 100 })).toBeUndefined()
  })
})

describe('the disk a shape has to hold', () => {
  it('takes the larger of the pushed disk and the measured limit', () => {
    expect(podDiskBasisGbOf({ diskGb: 80, sampleLimitGb: 39.9, failed: false })).toBe(80)
    expect(podDiskBasisGbOf({ diskGb: undefined, sampleLimitGb: 39.9, failed: false })).toBe(40)
  })

  it('ignores the disk a failed resize asked for', () => {
    expect(podDiskBasisGbOf({ diskGb: 80, sampleLimitGb: 40, failed: true })).toBe(40)
    expect(podDiskBasisGbOf({ diskGb: 80, sampleLimitGb: undefined, failed: true })).toBeUndefined()
  })
})
