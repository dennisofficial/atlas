import { describe, expect, it } from 'bun:test'

import type { TerminalSocketServerFrame } from '@dltech/atlas-protocol'

import { createTerminalOutbound } from '../ops/terminal/hub'

describe('terminal outbound', () => {
  it('caps the queued bytes and announces the gap it dropped', () => {
    const sent: TerminalSocketServerFrame[] = []
    const outbound = createTerminalOutbound({ send: (frame) => sent.push(frame), capacity: 4 })
    outbound.push({ t: 'output', terminalId: 'term-1', offset: 0, data: 'ab' })
    outbound.push({ t: 'output', terminalId: 'term-1', offset: 2, data: 'cd' })
    outbound.push({ t: 'output', terminalId: 'term-1', offset: 4, data: 'efgh' })
    outbound.push({ t: 'output', terminalId: 'term-1', offset: 8, data: 'ij' })
    outbound.flush()
    expect(sent).toEqual([
      { t: 'output', terminalId: 'term-1', offset: 0, data: 'ab' },
      { t: 'output', terminalId: 'term-1', offset: 2, data: 'cd' },
      { t: 'gap', terminalId: 'term-1', offset: 4 },
    ])
  })
})
