import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import type { TerminalRow } from '@dltech/atlas-protocol'

import { ETerminalTabState, type TerminalTab } from '../terminal-model'
import { TerminalStrip } from '../terminal-strip'

const row = (overrides: Partial<TerminalRow> = {}): TerminalRow => ({
  terminalId: 't1',
  ordinal: 1,
  name: 'Terminal 1',
  state: 'open',
  exitCode: null,
  signal: null,
  endedReason: null,
  createdAt: 1,
  endedAt: null,
  ...overrides,
})

const tab = (overrides: Partial<TerminalTab> = {}): TerminalTab => ({
  row: row(),
  state: ETerminalTabState.Open,
  cwd: undefined,
  ...overrides,
})

const render = (tabs: TerminalTab[], activeId = tabs[0]?.row.terminalId) =>
  renderToStaticMarkup(
    <TerminalStrip
      tabs={tabs}
      activeId={activeId}
      canCreate
      onSelect={() => undefined}
      onClose={() => undefined}
      onRename={() => undefined}
      onNew={() => undefined}
    />,
  )

describe('TerminalStrip', () => {
  it('draws line tabs with no boxed chip chrome', () => {
    const html = render([tab(), tab({ row: row({ terminalId: 't2', ordinal: 2, name: 'build' }) })])
    expect(html).not.toMatch(/\bborder-r\b/)
    expect(html).not.toContain('bg-muted/30')
    expect(html).not.toContain('h-px')
    expect(html).toContain('bg-foreground')
  })

  it('keeps the state dot, close control and new terminal control', () => {
    const html = render([tab()])
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('Close Terminal 1')
    expect(html).toContain('New terminal')
    expect(html).toContain('rounded-full')
  })
})
