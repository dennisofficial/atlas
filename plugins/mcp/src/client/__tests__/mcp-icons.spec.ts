import { describe, expect, it } from 'bun:test'

import { EDefinitionOrigin } from '@dltech/atlas-core'

import { EMcpViewStatus, type McpServerRow } from '../../core/row'
import { MCP_VIEW } from '../../core/roster'
import { mcpIconsOfView, sameMcpIcons } from '../mcp-icons'

const LINEAR = {
  light: 'https://atlas.test/v1/mcp-icons/aa.png',
  dark: 'https://atlas.test/v1/mcp-icons/bb.png',
}
const PAPER = { dark: 'https://atlas.test/v1/mcp-icons/cc.png' }

const row = (name: string, extra: Partial<McpServerRow> = {}): McpServerRow => ({
  name,
  transport: 'http',
  status: EMcpViewStatus.Connected,
  toolCount: 1,
  layer: EDefinitionOrigin.User,
  ...extra,
})

describe('mcpIconsOfView', () => {
  it('maps each server that has an icon to it by name', () => {
    const icons = mcpIconsOfView({
      [MCP_VIEW]: [row('linear', { icon: LINEAR }), row('paper', { icon: PAPER })],
    })

    expect(icons.get('linear')).toEqual(LINEAR)
    expect(icons.get('paper')).toEqual(PAPER)
    expect(icons.size).toBe(2)
  })

  it('leaves out servers with no icon', () => {
    const icons = mcpIconsOfView({ [MCP_VIEW]: [row('github'), row('linear', { icon: LINEAR })] })

    expect(icons.has('github')).toBe(false)
    expect(icons.size).toBe(1)
  })

  it('is empty when the session has no mcp view', () => {
    expect(mcpIconsOfView({}).size).toBe(0)
  })
})

describe('sameMcpIcons', () => {
  it('is true for equal icons and false for a changed, added or removed one', () => {
    const base = new Map([['linear', LINEAR]])

    expect(sameMcpIcons(base, new Map([['linear', { ...LINEAR }]]))).toBe(true)
    expect(sameMcpIcons(base, new Map([['linear', PAPER]]))).toBe(false)
    expect(sameMcpIcons(base, new Map([...base, ['paper', PAPER]]))).toBe(false)
    expect(sameMcpIcons(base, new Map())).toBe(false)
  })

  it('notices a changed edge flag', () => {
    const flagged = new Map([['linear', { ...LINEAR, darkEdge: true }]])

    expect(sameMcpIcons(new Map([['linear', LINEAR]]), flagged)).toBe(false)
    expect(sameMcpIcons(flagged, new Map([['linear', { ...LINEAR, darkEdge: true }]]))).toBe(true)
    expect(sameMcpIcons(flagged, new Map([['linear', { ...LINEAR, lightEdge: true }]]))).toBe(false)
  })
})
