import { describe, expect, it } from 'bun:test'

import { AGENT37_POD_SHAPES, podShapeKey, podShapeLabel, samePodShape } from '../pod-shapes'

describe('agent37 pod shapes', () => {
  it('lists the five shapes the provider sells, identified by both values', () => {
    expect(AGENT37_POD_SHAPES).toEqual([
      { vcpus: 2, memoryGb: 4 },
      { vcpus: 4, memoryGb: 8 },
      { vcpus: 4, memoryGb: 16 },
      { vcpus: 4, memoryGb: 32 },
      { vcpus: 8, memoryGb: 64 },
    ])
    expect(new Set(AGENT37_POD_SHAPES.map(podShapeKey)).size).toBe(AGENT37_POD_SHAPES.length)
  })
})

describe('pod shape labels', () => {
  it('names both values, since several sizes share a vCPU count', () => {
    expect(podShapeLabel({ vcpus: 4, memoryGb: 16 })).toBe('4 vCPU, 16 GB')
    expect(podShapeLabel({ vcpus: 4, memoryGb: 8 })).toBe('4 vCPU, 8 GB')
  })

  it('tells two shapes with the same vCPU count apart', () => {
    expect(podShapeKey({ vcpus: 4, memoryGb: 8 })).not.toBe(podShapeKey({ vcpus: 4, memoryGb: 16 }))
    expect(samePodShape({ a: { vcpus: 4, memoryGb: 8 }, b: { vcpus: 4, memoryGb: 8 } })).toBe(true)
    expect(samePodShape({ a: { vcpus: 4, memoryGb: 8 }, b: { vcpus: 4, memoryGb: 16 } })).toBe(
      false,
    )
  })
})
