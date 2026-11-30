import { describe, expect, it } from 'bun:test'
import { BadRequestException } from '@nestjs/common'

import { assertDiskWithinShapeLimit } from './pod-disk-limit'

const SMALL = { vcpus: 2, memoryGb: 4 }
const LARGE = { vcpus: 4, memoryGb: 8 }

describe('assertDiskWithinShapeLimit', () => {
  it('accepts 60 GB on 2 vCPU / 4 GB and 100 GB on a larger shape', () => {
    expect(() =>
      assertDiskWithinShapeLimit({ shape: SMALL, requestedDiskGb: 60, podDiskGb: 40 }),
    ).not.toThrow()
    expect(() =>
      assertDiskWithinShapeLimit({ shape: LARGE, requestedDiskGb: 100, podDiskGb: 80 }),
    ).not.toThrow()
  })

  it('accepts a request that names no disk on a pod with no recorded disk', () => {
    expect(() =>
      assertDiskWithinShapeLimit({
        shape: SMALL,
        requestedDiskGb: undefined,
        podDiskGb: undefined,
      }),
    ).not.toThrow()
  })

  it('refuses a requested disk above what the shape holds', () => {
    const attempt = () =>
      assertDiskWithinShapeLimit({ shape: SMALL, requestedDiskGb: 80, podDiskGb: 40 })
    expect(attempt).toThrow(BadRequestException)
    expect(attempt).toThrow('2 vCPU / 4 GB allows at most 60 GB of disk; 80 GB was requested')
  })

  it('refuses a small shape for a pod whose disk already passed its limit', () => {
    const attempt = () =>
      assertDiskWithinShapeLimit({ shape: SMALL, requestedDiskGb: undefined, podDiskGb: 80 })
    expect(attempt).toThrow(BadRequestException)
    expect(attempt).toThrow('2 vCPU / 4 GB allows at most 60 GB of disk; the pod has 80 GB')
  })
})
