import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import type { TerminalEndedReason } from '../../terminal-rows'
import { endTerminalIn, readTerminalIn } from '../postgres-terminals'

const SESSION = 'ses_terminals'
const AT = new Date('2026-12-01T10:00:00.000Z')

const seedSession = async (): Promise<void> => {
  await db.orm.public.Session.create({
    id: SESSION,
    userId: 'usr_terminals',
    mainThreadId: `thr_main_${SESSION}`,
    nextInboxId: 1,
    createdAt: AT,
    modelRef: 'anthropic/claude-haiku-4-5',
    modelEffort: 'medium',
    modelFast: false,
  })
}

const seedTerminal = async (): Promise<void> => {
  await db.orm.public.Terminal.create({
    sessionId: SESSION,
    terminalId: 't1',
    ordinal: 1,
    name: 'Terminal 1',
    state: 'open',
    createdAt: AT,
  })
}

const endTerminal = async (args: {
  reason: TerminalEndedReason
  exitCode?: number | null
}): Promise<{ endedAt: string | null } | undefined> =>
  await db.transaction((tx) => endTerminalIn({ tx, sessionId: SESSION, terminalId: 't1', ...args }))

const rowOf = async () =>
  await db.transaction((tx) => readTerminalIn({ tx, sessionId: SESSION, terminalId: 't1' }))

describe('endTerminalIn', () => {
  useTestDatabase()

  it('keeps the first exit when the daemon reports the same exit again', async () => {
    await seedSession()
    await seedTerminal()

    const first = await endTerminal({ reason: 'exited', exitCode: 0 })
    expect(first?.endedAt).not.toBeNull()

    expect(await endTerminal({ reason: 'lost' })).toBeUndefined()

    const row = await rowOf()
    expect(row?.state).toBe('ended')
    expect(row?.endedReason).toBe('exited')
    expect(row?.exitCode).toBe(0)
    expect(row?.endedAt).toBe(first?.endedAt)
  })
})
