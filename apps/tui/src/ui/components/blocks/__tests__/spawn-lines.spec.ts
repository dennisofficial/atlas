import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import {
  agentMembersOf,
  EShellTone,
  type ShellCardItem,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import {
  shellRowHeadSpansOf,
  spawnGroupHeadSpansOf,
  spawnMarkOf,
  spawnRowHeadSpansOf,
  truncateSpansOf,
} from '../spawn-lines'

const itemOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_1',
  agentId: 'thr_child',
  agentType: 'builder',
  intent: 'Move ubuntu-latest to agent37',
  status: EAgentStatus.Running,
  at: '2026-10-22T10:00:00.000Z',
  ...extra,
})

const textOf = (spans: readonly { text: string }[]): string =>
  spans.map((span) => span.text).join('')

const at = (seconds: number): string => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`
const now = Date.parse(at(59))

describe('spawnRowHeadSpansOf', () => {
  it('reads title, model, agent type and elapsed on one line', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({
        model: { ref: 'anthropic/claude-opus-5-5', label: 'Claude Opus 5.5' },
        status: EAgentStatus.Finished,
        at: at(2),
        endedAt: at(20),
      }),
      now,
      cells: 100,
    })
    const text = textOf(line)
    expect(text).toContain('Move ubuntu-latest to agent37')
    expect(text).toContain('Opus 5.5')
    expect(text).toContain('builder')
    expect(text).toContain('18s')
  })

  it('shows files changed with diff inks when present and settled', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({
        status: EAgentStatus.Finished,
        at: at(2),
        endedAt: at(20),
        files: { count: 11, added: 58, removed: 60 },
      }),
      now,
      cells: 120,
    })
    const text = textOf(line)
    expect(text).toContain('11 files')
    expect(text).toContain('+58')
    expect(text).toMatch(/\u221260/)
  })

  it('shows files changed while the spawn is still running', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({ files: { count: 5, added: 22, removed: 9 } }),
      now,
      cells: 120,
    })
    const text = textOf(line)
    expect(text).toContain('5 files')
    expect(text).toContain('+22')
    expect(text).toMatch(/\u22129/)
  })

  it('shows no files for a running spawn that has not edited yet', () => {
    const { line } = spawnRowHeadSpansOf({ item: itemOf(), now, cells: 120 })
    expect(textOf(line)).not.toContain('file')
  })

  it('keeps the head within the cell budget', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({ intent: 'A'.repeat(400) }),
      now,
      cells: 40,
    })
    expect(textOf(line).length).toBeLessThanOrEqual(40)
  })

  it('reserves room for the model and agent type by truncating a long intent', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({
        intent: 'A'.repeat(400),
        model: { ref: 'anthropic/claude-opus-5-5', label: 'Claude Opus 5.5' },
        status: EAgentStatus.Finished,
        at: at(2),
        endedAt: at(20),
      }),
      now,
      cells: 60,
    })
    const text = textOf(line)
    expect(text).toContain('Opus 5.5')
    expect(text).toContain('builder')
    expect(text).toContain('…')
    expect([...text].length).toBeLessThanOrEqual(60)
  })

  it('drops the agent type before the model when the line cannot hold both', () => {
    const { line } = spawnRowHeadSpansOf({
      item: itemOf({
        intent: 'A'.repeat(400),
        model: { ref: 'anthropic/claude-opus-5-5', label: 'Claude Opus 5.5' },
        status: EAgentStatus.Finished,
        at: at(2),
        endedAt: at(20),
      }),
      now,
      cells: 20,
    })
    const text = textOf(line)
    expect(text).toContain('Opus 5.5')
    expect(text).not.toContain('builder')
    expect([...text].length).toBeLessThanOrEqual(20)
  })

  it('returns the failure reason as an error-toned detail line', () => {
    const { detail } = spawnRowHeadSpansOf({
      item: itemOf({
        status: EAgentStatus.Failed,
        errorText: 'Typecheck failed in apps/web after 3 attempts',
      }),
      now,
      cells: 100,
    })
    expect(detail?.text).toBe('Typecheck failed in apps/web after 3 attempts')
    expect(detail?.fg).toBe('#e5534b')
  })

  it('is null detail when the spawn has nothing to say', () => {
    const { detail } = spawnRowHeadSpansOf({ item: itemOf(), now, cells: 100 })
    expect(detail).toBeNull()
  })
})

describe('spawnGroupHeadSpansOf', () => {
  it('titles the group with a plural count and per-tone counts', () => {
    const items = [
      itemOf({ agentId: 'a', status: EAgentStatus.Running, at: at(1) }),
      itemOf({ agentId: 'b', status: EAgentStatus.Finished, at: at(1), endedAt: at(10) }),
      itemOf({ agentId: 'c', status: EAgentStatus.Finished, at: at(1), endedAt: at(10) }),
      itemOf({ agentId: 'd', status: EAgentStatus.Failed, at: at(1), endedAt: at(10) }),
    ]
    const text = textOf(
      spawnGroupHeadSpansOf({ members: agentMembersOf(items), now, cells: 100, expanded: true }),
    )
    expect(text).toContain('4 sub-agents')
    expect(text).toContain('1 running, 2 done, 1 failed')
  })

  it('draws the open toggle when expanded and the closed toggle when not', () => {
    const items = [itemOf({ agentId: 'a' }), itemOf({ agentId: 'b' })]
    expect(
      textOf(
        spawnGroupHeadSpansOf({ members: agentMembersOf(items), now, cells: 100, expanded: true }),
      ),
    ).toContain('▾')
    expect(
      textOf(
        spawnGroupHeadSpansOf({ members: agentMembersOf(items), now, cells: 100, expanded: false }),
      ),
    ).toContain('▸')
  })

  it('leads with the stopped mark only when every member was stopped', () => {
    const markOf = (statuses: EAgentStatus[]) =>
      spawnGroupHeadSpansOf({
        members: agentMembersOf(
          statuses.map((status, index) =>
            itemOf({ agentId: `a${index}`, status, endedAt: at(10) }),
          ),
        ),
        now,
        cells: 100,
        expanded: true,
      })[0]

    expect(markOf([EAgentStatus.Stopped, EAgentStatus.Stopped])).toEqual(
      spawnMarkOf(itemOf({ status: EAgentStatus.Stopped })),
    )
    expect(markOf([EAgentStatus.Stopped, EAgentStatus.Finished])).toEqual(
      spawnMarkOf(itemOf({ status: EAgentStatus.Finished })),
    )
  })

  it('titles a lone member by its intent', () => {
    const text = textOf(
      spawnGroupHeadSpansOf({
        members: agentMembersOf([itemOf()]),
        now,
        cells: 100,
        expanded: false,
      }),
    )
    expect(text).toContain('Move ubuntu-latest to agent37')
  })
})

describe('shellRowHeadSpansOf', () => {
  const shellOf = (extra: Partial<ShellCardItem> = {}): ShellCardItem => ({
    id: 'sh_1',
    command: 'bun run watch',
    tone: EShellTone.Running,
    at: at(10),
    ...extra,
  })

  it('leads with the state mark and reads the terminal after the command', () => {
    const text = textOf(shellRowHeadSpansOf({ shell: shellOf(), now, cells: 80 }))

    expect(text.indexOf('$')).toBeGreaterThan(text.indexOf('bun run watch'))
    expect(text.trimStart().startsWith('bun run watch')).toBe(false)
    expect(text).toContain('bun run watch')
  })

  it('shows a passing mark for a landed shell and puts the elapsed reading last', () => {
    const spans = shellRowHeadSpansOf({
      shell: shellOf({ tone: EShellTone.Done, endedAt: at(40) }),
      now,
      cells: 80,
    })
    const text = textOf(spans)

    expect(text.trimEnd().endsWith('30s')).toBe(true)
  })

  it('keeps the head within the cell budget', () => {
    const text = textOf(
      shellRowHeadSpansOf({ shell: shellOf({ command: 'b'.repeat(200) }), now, cells: 40 }),
    )

    expect([...text].length).toBeLessThanOrEqual(40)
  })
})

describe('truncateSpansOf', () => {
  it('keeps a string that already fits', () => {
    expect(truncateSpansOf({ spans: [{ text: 'short' }], cells: 10 })).toEqual([{ text: 'short' }])
  })

  it('cuts a long string to the budget with an ellipsis', () => {
    const kept = truncateSpansOf({ spans: [{ text: 'abcdefghij' }], cells: 5 })
    expect(textOf(kept)).toBe('abcd…')
  })

  it('clips across styled spans and stops at the budget', () => {
    const kept = truncateSpansOf({
      spans: [
        { text: 'abc', fg: '#111' },
        { text: 'defg', fg: '#222' },
      ],
      cells: 5,
    })
    expect(textOf(kept)).toBe('abcd…')
  })
})
