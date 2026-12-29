import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'

import {
  agentMembersOf,
  cardMemberFailed,
  cardMemberRunning,
  cardSummaryOf,
  ECardMemberKind,
  EShellTone,
  shellCardsOf,
  shellMembersOf,
  type ShellCardItem,
} from '../shell-cards'
import type { SpawnItem } from '../spawns'

const HASH = '0'.repeat(64)

const at = (seconds: number): string => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`

const shellStarted = (args: { seq: number; seconds: number; shellId: string }): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: at(args.seconds),
    epoch: 0,
    prevHash: HASH,
    type: 'background-shell-started',
    shellId: args.shellId,
    command: `bun run ${args.shellId}`,
  }) as RecordEvent

const shellEnded = (args: {
  seq: number
  seconds: number
  shellId: string
  exitCode?: number
}): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: at(args.seconds),
    epoch: 0,
    prevHash: HASH,
    type: 'background-shell-ended',
    shellId: args.shellId,
    command: `bun run ${args.shellId}`,
    status: 'exited',
    ...(args.exitCode === undefined ? {} : { exitCode: args.exitCode }),
    output: '',
    droppedCharacters: 0,
    remainingCharacters: 0,
  }) as RecordEvent

const spawnOf = (args: {
  agentId: string
  status: EAgentStatus
  seconds?: number
  endedSeconds?: number
  intent?: string
}): SpawnItem => ({
  id: `evt_${args.agentId}`,
  agentId: args.agentId,
  agentType: 'explore',
  intent: args.intent ?? 'vault audit',
  status: args.status,
  at: at(args.seconds ?? 0),
  ...(args.endedSeconds === undefined ? {} : { endedAt: at(args.endedSeconds) }),
})

const shellOf = (args: {
  command: string
  tone: EShellTone
  seconds?: number
  endedSeconds?: number
}): ShellCardItem => ({
  id: args.command,
  command: args.command,
  tone: args.tone,
  at: at(args.seconds ?? 0),
  ...(args.endedSeconds === undefined ? {} : { endedAt: at(args.endedSeconds) }),
})

describe('shellCardsOf', () => {
  it('docks a shell that has not ended and leaves a shell that finished cleanly to the work summary', () => {
    const cards = shellCardsOf({
      events: [
        shellStarted({ seq: 1, seconds: 1, shellId: 'sh_a' }),
        shellStarted({ seq: 2, seconds: 2, shellId: 'sh_b' }),
        shellEnded({ seq: 3, seconds: 3, shellId: 'sh_a', exitCode: 0 }),
      ],
    })

    expect(cards.docked.map((item) => item.command)).toEqual(['bun run sh_b'])
    expect(cards.docked[0]?.tone).toBe(EShellTone.Running)
    expect(cards.landed.size).toBe(0)
  })

  it('lands two shells that finished cleanly nowhere, so neither is counted', () => {
    const cards = shellCardsOf({
      events: [
        shellStarted({ seq: 1, seconds: 1, shellId: 'sh_a' }),
        shellStarted({ seq: 2, seconds: 2, shellId: 'sh_b' }),
        shellEnded({ seq: 3, seconds: 3, shellId: 'sh_a', exitCode: 0 }),
        shellEnded({ seq: 4, seconds: 4, shellId: 'sh_b', exitCode: 0 }),
      ],
    })

    expect(cards.landed.size).toBe(0)
    expect(cards.docked).toEqual([])
  })

  it('reads a non-zero exit as a failed shell', () => {
    const cards = shellCardsOf({
      events: [
        shellStarted({ seq: 1, seconds: 1, shellId: 'sh_a' }),
        shellEnded({ seq: 2, seconds: 2, shellId: 'sh_a', exitCode: 2 }),
      ],
    })

    expect(cards.landed.get('evt_2')?.tone).toBe(EShellTone.Failed)
  })

  it('lands only the failed shell of a turn that also finished one cleanly', () => {
    const cards = shellCardsOf({
      events: [
        shellStarted({ seq: 1, seconds: 1, shellId: 'sh_ok' }),
        shellStarted({ seq: 2, seconds: 2, shellId: 'sh_bad' }),
        shellEnded({ seq: 3, seconds: 3, shellId: 'sh_ok', exitCode: 0 }),
        shellEnded({ seq: 4, seconds: 4, shellId: 'sh_bad', exitCode: 1 }),
      ],
    })

    expect([...cards.landed.entries()].map(([id, item]) => [id, item.command])).toEqual([
      ['evt_4', 'bun run sh_bad'],
    ])
  })

  it('docks a shell that started and never ended, so it keeps ticking', () => {
    const cards = shellCardsOf({
      events: [shellStarted({ seq: 1, seconds: 1, shellId: 'sh_a' })],
    })

    expect(cards.docked.map((item) => item.command)).toEqual(['bun run sh_a'])
    expect(cards.landed.size).toBe(0)
  })
})

describe('cardSummaryOf', () => {
  const now = Date.parse(at(30))

  it('titles a lone member by its intent or command', () => {
    const agent = cardSummaryOf({
      members: agentMembersOf([spawnOf({ agentId: 'a', status: EAgentStatus.Running })]),
      now,
    })
    const shell = cardSummaryOf({
      members: shellMembersOf([shellOf({ command: 'bun run watch', tone: EShellTone.Done })]),
      now,
    })

    expect(agent.title).toBe('vault audit')
    expect(shell.title).toBe('bun run watch')
  })

  it('names the kinds in the title and counts every member by state', () => {
    const summary = cardSummaryOf({
      members: [
        ...agentMembersOf([
          spawnOf({ agentId: 'a', status: EAgentStatus.Finished, endedSeconds: 9 }),
          spawnOf({ agentId: 'b', status: EAgentStatus.Finished, endedSeconds: 9 }),
        ]),
        ...shellMembersOf([shellOf({ command: 'bun run watch', tone: EShellTone.Running })]),
      ],
      now,
    })

    expect(summary.title).toBe('2 sub-agents, 1 shell')
    expect(summary.counts).toBe('1 running, 2 done')
    expect(summary.running).toBe(true)
    expect(summary.failed).toBe(false)
  })

  it('counts a lone shell by state', () => {
    const summary = cardSummaryOf({
      members: shellMembersOf([shellOf({ command: 'a', tone: EShellTone.Done })]),
      now,
    })

    expect(summary.counts).toBe('1 done')
  })

  it('marks the card failed when something failed and nothing runs', () => {
    const members = agentMembersOf([
      spawnOf({ agentId: 'a', status: EAgentStatus.Failed, endedSeconds: 9 }),
      spawnOf({ agentId: 'b', status: EAgentStatus.Finished, endedSeconds: 9 }),
    ])
    const summary = cardSummaryOf({ members, now })

    expect(summary).toMatchObject({ counts: '1 done, 1 failed', running: false, failed: true })
  })

  it('marks the card stopped only when every member was stopped', () => {
    const stoppedOf = (statuses: EAgentStatus[]) =>
      cardSummaryOf({
        members: agentMembersOf(
          statuses.map((status, index) =>
            spawnOf({ agentId: `a${index}`, status, endedSeconds: 9 }),
          ),
        ),
        now,
      }).stopped

    expect(stoppedOf([EAgentStatus.Stopped, EAgentStatus.Stopped])).toBe(true)
    expect(stoppedOf([EAgentStatus.Stopped, EAgentStatus.Finished])).toBe(false)
    expect(stoppedOf([EAgentStatus.Stopped, EAgentStatus.Failed])).toBe(false)
    expect(stoppedOf([EAgentStatus.Stopped, EAgentStatus.Running])).toBe(false)
  })

  it('reads a member state for capping and marks', () => {
    const running = {
      kind: ECardMemberKind.Agent,
      item: spawnOf({ agentId: 'a', status: EAgentStatus.Running }),
    } as const
    const failedShell = {
      kind: ECardMemberKind.Shell,
      item: shellOf({ command: 'a', tone: EShellTone.Failed }),
    } as const

    expect(cardMemberRunning(running)).toBe(true)
    expect(cardMemberFailed(failedShell)).toBe(true)
  })
})
