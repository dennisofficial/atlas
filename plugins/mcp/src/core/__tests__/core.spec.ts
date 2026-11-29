import { EDefinitionOrigin } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { EMcpRejection, mergeMcpSources, parseMcpRows } from '..'
import type { McpSourceRead } from '..'

const USER = EDefinitionOrigin.User

const PROJECT = EDefinitionOrigin.Project

const stdio = { kind: 'stdio' as const, command: 'bun', args: ['run', 'server'] }

const source = (args: {
  entries: readonly { name: string; disabled?: boolean }[]
  origin?: EDefinitionOrigin
}): McpSourceRead => ({
  entries: args.entries.map((entry) => ({
    name: entry.name,
    transport: stdio,
    ...(entry.disabled === true ? { disabled: true, transport: undefined } : {}),
    origin: args.origin ?? PROJECT,
    source: 'cloud' as const,
    definedIn: 'the cloud',
  })),
  rejections: [],
})

describe('entry schema', () => {
  it('accepts a disabled stub with no transport and refuses an enabled entry without one', () => {
    const read = parseMcpRows({
      rows: [
        { source: 'user', spec: { name: 'off', disabled: true } },
        { source: 'user', spec: { name: 'on' } },
      ],
      definedIn: 'the cloud',
    })
    expect(read.entries.map((entry) => entry.name)).toEqual(['off'])
    expect(read.rejections[0]?.rejection).toBe(EMcpRejection.BadEntry)
  })

  it('refuses a name the model cannot read in a tool name', () => {
    const read = parseMcpRows({
      rows: [{ source: 'user', spec: { name: 'bad name', transport: stdio } }],
      definedIn: 'the cloud',
    })
    expect(read.entries).toHaveLength(0)
    expect(read.rejections[0]?.rejection).toBe(EMcpRejection.BadEntry)
  })

  it('tags a cloud group row with its own origin, above the user layer', () => {
    const read = parseMcpRows({
      rows: [
        { source: 'user', spec: { name: 'user-one', transport: stdio } },
        { source: 'group', spec: { name: 'group-one', transport: stdio } },
        { source: 'project', spec: { name: 'project-one', transport: stdio } },
      ],
      definedIn: 'the cloud',
    })
    expect(read.entries.map((entry) => entry.origin)).toEqual([
      EDefinitionOrigin.User,
      EDefinitionOrigin.Group,
      EDefinitionOrigin.Project,
    ])
  })

  it('reads cloud rows, keeping a valid row beside a broken one', () => {
    const read = parseMcpRows({
      rows: [
        { source: 'user', spec: { name: 'docs', transport: stdio } },
        { source: 'project', spec: { name: 'broken' } },
      ],
      definedIn: 'the cloud',
    })
    expect(read.entries.map((entry) => entry.name)).toEqual(['docs'])
    expect(read.entries[0]?.origin).toBe(EDefinitionOrigin.User)
    expect(read.rejections).toHaveLength(1)
  })
})

describe('precedence', () => {
  it('ranks a later source over an earlier one of the same name', () => {
    const merged = mergeMcpSources({
      sources: [
        source({ entries: [{ name: 'docs' }], origin: USER }),
        source({ entries: [{ name: 'docs' }], origin: PROJECT }),
      ],
    })
    expect(merged.servers).toHaveLength(1)
    expect(merged.servers[0]?.origin).toBe(PROJECT)
    expect(merged.shadowed).toHaveLength(1)
  })

  it('hides the name a disabled stub repeats', () => {
    const merged = mergeMcpSources({
      sources: [
        source({ entries: [{ name: 'docs' }], origin: USER }),
        source({ entries: [{ name: 'docs', disabled: true }], origin: PROJECT }),
      ],
    })
    expect(merged.servers).toEqual([])
  })

  it('sorts the merged list by name', () => {
    const merged = mergeMcpSources({
      sources: [source({ entries: [{ name: 'zeta' }, { name: 'alpha' }] })],
    })
    expect(merged.servers.map((entry) => entry.name)).toEqual(['alpha', 'zeta'])
  })
})

describe('the proxy field', () => {
  it('accepts a proxied server and keeps the switch through a cloud row', () => {
    const read = parseMcpRows({
      rows: [
        {
          source: 'user',
          spec: { name: 'paper', transport: { kind: 'stdio', command: 'paper' }, proxy: true },
        },
      ],
      definedIn: 'cloud',
    })
    expect(read.entries.map((entry) => entry.proxy)).toEqual([true])
    expect(read.rejections).toEqual([])
  })

  it('still refuses an unknown key beside it', () => {
    const read = parseMcpRows({
      rows: [
        {
          source: 'user',
          spec: { name: 'paper', transport: stdio, proxy: true, proxied: true },
        },
      ],
      definedIn: 'cloud',
    })
    expect(read.entries).toEqual([])
    expect(read.rejections[0]?.rejection).toBe(EMcpRejection.BadEntry)
  })
})
