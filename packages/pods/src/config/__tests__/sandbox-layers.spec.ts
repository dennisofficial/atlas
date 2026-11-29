import { describe, expect, it } from 'bun:test'

import { resolveSandboxValues, type SandboxLayerValues } from '../sandbox-layers'

const layer = (values: Partial<SandboxLayerValues>): SandboxLayerValues => ({
  vcpus: undefined,
  memoryGb: undefined,
  diskGb: undefined,
  ...values,
})

describe('resolveSandboxValues', () => {
  it('takes a group-only size and disk', () => {
    expect(
      resolveSandboxValues([layer({}), layer({ vcpus: 8, memoryGb: 16, diskGb: 100 }), layer({})]),
    ).toEqual({ vcpus: 8, memoryGb: 16, diskGb: 100 })
  })

  it('lets the project win over the group and the group over personal', () => {
    const project = layer({ vcpus: 2, memoryGb: 4, diskGb: 20 })
    const group = layer({ vcpus: 8, memoryGb: 16, diskGb: 100 })
    const personal = layer({ vcpus: 4, memoryGb: 8, diskGb: 50 })
    expect(resolveSandboxValues([project, group, personal])).toEqual({
      vcpus: 2,
      memoryGb: 4,
      diskGb: 20,
    })
    expect(resolveSandboxValues([layer({}), group, personal])).toEqual({
      vcpus: 8,
      memoryGb: 16,
      diskGb: 100,
    })
  })

  it('keeps memory with the layer that supplied the vcpus', () => {
    const group = layer({ vcpus: 8 })
    const personal = layer({ vcpus: 4, memoryGb: 8 })
    expect(resolveSandboxValues([layer({}), group, personal])).toEqual({
      vcpus: 8,
      memoryGb: undefined,
      diskGb: undefined,
    })
  })

  it('falls through to a lower memory when no layer sets vcpus', () => {
    expect(resolveSandboxValues([layer({}), layer({}), layer({ memoryGb: 32 })])).toEqual({
      vcpus: undefined,
      memoryGb: 32,
      diskGb: undefined,
    })
  })

  it('resolves disk independently of size', () => {
    const group = layer({ vcpus: 8, memoryGb: 16 })
    const personal = layer({ vcpus: 4, memoryGb: 8, diskGb: 50 })
    expect(resolveSandboxValues([layer({}), group, personal])).toEqual({
      vcpus: 8,
      memoryGb: 16,
      diskGb: 50,
    })
  })
})
