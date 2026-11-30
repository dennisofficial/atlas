import { describe, expect, it } from 'bun:test'

import {
  AGENT37_POD_SHAPES,
  podShapeAllowed,
  podShapeEquals,
  podShapeOfVcpus,
  podShapeLabel,
  podSizingOf,
} from '../pod-shapes'

const agent37 = podSizingOf()

describe('podShapeLabel', () => {
  it('separates the CPU and memory with plain punctuation', () => {
    const label = podShapeLabel({ vcpus: 4, memoryGb: 16 })
    expect(label).toBe('4 vCPU, 16 GB')
    expect(label).not.toContain('\u00b7')
  })
})

describe('podSizingOf', () => {
  it('offers an Agent37 pod the five vm shapes, including three at 4 vCPU', () => {
    expect(agent37.offered).toEqual([...AGENT37_POD_SHAPES])
    expect(agent37.offered.filter((shape) => shape.vcpus === 4)).toEqual([
      { vcpus: 4, memoryGb: 8 },
      { vcpus: 4, memoryGb: 16 },
      { vcpus: 4, memoryGb: 32 },
    ])
    expect(agent37.unavailable).toEqual([])
  })

  it('never offers an Agent37 pod 64 GB of memory on more than 8 vCPU', () => {
    expect(agent37.offered.map((shape) => shape.memoryGb)).toEqual([4, 8, 16, 32, 64])
  })

  it('caps an Agent37 pod at 8 vCPU', () => {
    expect(agent37.cap).toBe(8)
  })
})

describe('podShapeAllowed', () => {
  it('accepts the shape of a 4 vCPU, 32 GB Agent37 pod', () => {
    expect(podShapeAllowed({ shape: { vcpus: 4, memoryGb: 32 }, sizing: agent37 })).toBe(true)
  })

  it('refuses a 4 vCPU, 12 GB Agent37 pod, which is no vm shape', () => {
    expect(podShapeAllowed({ shape: { vcpus: 4, memoryGb: 12 }, sizing: agent37 })).toBe(false)
  })

  it('refuses 2 GB a vCPU, which is no Agent37 vm shape at 8 vCPU', () => {
    expect(podShapeAllowed({ shape: { vcpus: 8, memoryGb: 16 }, sizing: agent37 })).toBe(false)
  })
})

describe('podShapeOfVcpus', () => {
  it('reads the one Agent37 shape at 8 vCPU and the first of three at 4', () => {
    expect(podShapeOfVcpus({ vcpus: 8, sizing: agent37 })).toEqual({ vcpus: 8, memoryGb: 64 })
    expect(podShapeOfVcpus({ vcpus: 4, sizing: agent37 })).toEqual({ vcpus: 4, memoryGb: 8 })
  })

  it('finds no shape at a vCPU count the provider does not run', () => {
    expect(podShapeOfVcpus({ vcpus: 3, sizing: agent37 })).toBeUndefined()
  })
})

describe('podShapeEquals', () => {
  it('compares both halves of the shape', () => {
    expect(
      podShapeEquals({ left: { vcpus: 4, memoryGb: 8 }, right: { vcpus: 4, memoryGb: 8 } }),
    ).toBe(true)
    expect(
      podShapeEquals({ left: { vcpus: 4, memoryGb: 8 }, right: { vcpus: 4, memoryGb: 16 } }),
    ).toBe(false)
  })
})
