import { describe, expect, it } from 'bun:test'

import { podSizeMenuOf } from '../pod-size-menu-model'
import type { TPodSizeOptions } from '../pod-size-options'

const shape = (vcpus: number, memoryGb: number) => ({ vcpus, memoryGb })

const options: TPodSizeOptions = {
  shapes: [
    { key: '2x4', label: '2 vCPU, 4 GB', shape: shape(2, 4), disabled: false },
    {
      key: '4x8',
      label: '4 vCPU, 8 GB',
      shape: shape(4, 8),
      disabled: true,
      reason: 'Needs a larger disk',
    },
  ],
  currentShapeKey: '2x4',
  disks: [
    { diskGb: 20, current: true, reason: undefined },
    { diskGb: 40, current: false, reason: undefined },
    { diskGb: 80, current: false, reason: 'Not for this size' },
  ],
}

describe('podSizeMenuOf', () => {
  it('checks the current shape and disables a shape with a reason', () => {
    const { shapes } = podSizeMenuOf(options)
    expect(shapes.map((item) => [item.label, item.checked, item.disabled])).toEqual([
      ['2 vCPU, 4 GB', true, false],
      ['4 vCPU, 8 GB (Needs a larger disk)', false, true],
    ])
  })

  it('lists disk sizes with the same disabled reasons as the page', () => {
    const { disks } = podSizeMenuOf(options)
    expect(disks.map((item) => [item.label, item.checked, item.disabled, item.diskGb])).toEqual([
      ['20 GB', true, false, 20],
      ['40 GB', false, false, 40],
      ['80 GB (Not for this size)', false, true, 80],
    ])
  })

  it('hands back the shape to resize to', () => {
    expect(podSizeMenuOf(options).shapes[1]?.shape).toEqual(shape(4, 8))
  })

  it('has no disk section when there is nothing to grow', () => {
    expect(podSizeMenuOf({ ...options, disks: [] }).disks).toEqual([])
  })
})
