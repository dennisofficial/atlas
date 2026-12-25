import { describe, expect, it, mock } from 'bun:test'

import { isMcpQueryKey } from '../../data/shared/use-mcp-move'
import { moveMenuEntriesOf } from '../move-menu-entries'

const personal = { name: 'Personal' }
const comp = { name: 'Comp AI' }

describe('moveMenuEntriesOf', () => {
  it('lists Personal directly and the other branches as submenus', () => {
    const onSelect = mock((_target: { name: string }) => {})
    const [entry] = moveMenuEntriesOf({
      branches: [
        { label: 'Personal', targets: [personal] },
        { label: 'Group', targets: [comp] },
      ],
      onSelect,
    })
    if (entry === undefined || !('items' in entry)) throw new Error('no Move to submenu')
    const [direct, group] = entry.items

    expect(entry.label).toBe('Move to')
    expect(group).toMatchObject({ label: 'Group', items: [{ label: 'Comp AI' }] })
    if (direct === undefined || !('onSelect' in direct)) throw new Error('no Personal action')
    direct.onSelect()
    expect(onSelect).toHaveBeenCalledWith(personal)
  })

  it('offers nothing when there is nowhere to move', () => {
    expect(moveMenuEntriesOf({ branches: [], onSelect: () => {} })).toEqual([])
  })
})

describe('isMcpQueryKey', () => {
  it('covers every cached MCP list and nothing else', () => {
    for (const key of [
      'personal-mcp',
      'mcp:project:a',
      'mcp-layers:mcp:group:b',
      'mcp-oauth:user:x',
    ])
      expect(isMcpQueryKey([key])).toBe(true)
    expect(isMcpQueryKey(['projects'])).toBe(false)
  })
})
