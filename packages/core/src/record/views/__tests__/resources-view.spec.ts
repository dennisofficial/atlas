import { describe, expect, it } from 'bun:test'

import {
  EMPTY_RESOURCES_VIEW,
  repeatsResourceIn,
  resourceScopeOf,
  type ResourcesViewState,
} from '../resources-view'

const stateWith = (args: { fingerprint: string; value: unknown }): ResourcesViewState => ({
  ...EMPTY_RESOURCES_VIEW,
  latest: {
    'mcp-tools': { id: 'thread-1:4', threadId: 'thread-1', ...args },
  },
})

const tools = { servers: [{ name: 'linear', tools: ['a', 'b'] }], directory: '/work' }

describe('resourceScopeOf', () => {
  it('drops the daemon instance and the watch sequence', () => {
    expect(resourceScopeOf('instance-1:7:v3:/work')).toBe('v3:/work')
    expect(resourceScopeOf('unknown:unarmed:v3:/work')).toBe('v3:/work')
  })
})

describe('repeatsResourceIn', () => {
  it('is a repeat when only the instance or watch sequence changed', () => {
    const state = stateWith({ fingerprint: 'instance-1:0:v3:/work', value: tools })

    expect(
      repeatsResourceIn({
        state,
        resource: 'mcp-tools',
        fingerprint: 'instance-2:5:v3:/work',
        value: structuredClone(tools),
      }),
    ).toBe(true)
  })

  it('ignores object key order', () => {
    const state = stateWith({ fingerprint: 'i:0:v3:/work', value: { a: 1, b: { c: 2, d: 3 } } })

    expect(
      repeatsResourceIn({
        state,
        resource: 'mcp-tools',
        fingerprint: 'i:1:v3:/work',
        value: { b: { d: 3, c: 2 }, a: 1 },
      }),
    ).toBe(true)
  })

  it('is not a repeat when the value, the cloud version or the directory changed', () => {
    const state = stateWith({ fingerprint: 'i:0:v3:/work', value: tools })
    const changed = { ...tools, servers: [] }

    expect(
      repeatsResourceIn({
        state,
        resource: 'mcp-tools',
        fingerprint: 'i:0:v3:/work',
        value: changed,
      }),
    ).toBe(false)
    expect(
      repeatsResourceIn({
        state,
        resource: 'mcp-tools',
        fingerprint: 'i:0:v4:/work',
        value: tools,
      }),
    ).toBe(false)
    expect(
      repeatsResourceIn({
        state,
        resource: 'mcp-tools',
        fingerprint: 'i:0:v3:/other',
        value: tools,
      }),
    ).toBe(false)
  })

  it('is not a repeat for a resource the thread never recorded', () => {
    expect(
      repeatsResourceIn({
        state: EMPTY_RESOURCES_VIEW,
        resource: 'mcp-tools',
        fingerprint: 'i:0:v3:/work',
        value: tools,
      }),
    ).toBe(false)
  })
})
