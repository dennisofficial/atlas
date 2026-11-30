import { describe, expect, it } from 'bun:test'
import { BadRequestException } from '@nestjs/common'
import { podSizingOf } from '@dltech/atlas-core'

import { assertWithinShapeLimit } from './pod-vcpu-limit'

describe('assertWithinShapeLimit', () => {
  const agent37 = podSizingOf()

  it('accepts the 4 vCPU, 32 GB shape an Agent37 pod can grow into', () => {
    expect(() =>
      assertWithinShapeLimit({ shape: { vcpus: 4, memoryGb: 32 }, sizing: agent37 }),
    ).not.toThrow()
  })

  it('refuses 4 vCPU with 12 GB on an Agent37 pod, naming the memory it runs at', () => {
    expect(() =>
      assertWithinShapeLimit({ shape: { vcpus: 4, memoryGb: 12 }, sizing: agent37 }),
    ).toThrow(/runs at 8 GB or 16 GB or 32 GB/)
  })

  it('refuses 8 vCPU with 16 GB on an Agent37 pod rather than infer 2 GB a vCPU', () => {
    expect(() =>
      assertWithinShapeLimit({ shape: { vcpus: 8, memoryGb: 16 }, sizing: agent37 }),
    ).toThrow(/64 GB/)
  })

  it('refuses 3 vCPU on an Agent37 pod', () => {
    expect(() =>
      assertWithinShapeLimit({ shape: { vcpus: 3, memoryGb: 6 }, sizing: agent37 }),
    ).toThrow(/not a size this sandbox runs at/)
  })

  it('refuses 16 vCPU on an Agent37 pod with the cap', () => {
    expect(() =>
      assertWithinShapeLimit({ shape: { vcpus: 16, memoryGb: 32 }, sizing: agent37 }),
    ).toThrow(BadRequestException)
  })
})
