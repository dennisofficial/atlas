import { describe, expect, it } from 'bun:test'

import { toThreadId } from '@dltech/atlas-core'
import { EChangeScope, EPendingEdit } from '@dltech/atlas-wire/web'

import { EClientRequest } from '../channel-wire'
import {
  openTerminal,
  readGitChanges,
  removePendingEntry,
  updatePendingEntry,
} from '../session-tools'

import { fakeRequestChannel } from './fake-request-channel'

const THREAD = toThreadId('brn_cloud')

describe('the session-tool helpers', () => {
  it('readGitChanges sends the scope and parses the reply', async () => {
    const fake = fakeRequestChannel()
    const pending = readGitChanges({ channel: fake.channel, scope: EChangeScope.Uncommitted })
    expect(fake.last().op).toBe(EClientRequest.ReadGitChanges)
    expect(fake.last().params).toEqual({ scope: 'uncommitted' })

    fake.last().answer({ scope: 'uncommitted', base: null, files: [], truncated: false })
    expect((await pending).files).toEqual([])
  })

  it('update and remove send the id and parse the outcome', async () => {
    const fake = fakeRequestChannel()
    const updated = updatePendingEntry({
      channel: fake.channel,
      threadId: THREAD,
      id: 'pending-1',
      text: 'edited',
    })
    expect(fake.last()).toMatchObject({
      op: EClientRequest.UpdatePending,
      params: { threadId: THREAD, id: 'pending-1', text: 'edited' },
    })
    fake.last().answer({ outcome: 'reserved' })
    expect((await updated).outcome).toBe(EPendingEdit.Reserved)

    const removed = removePendingEntry({ channel: fake.channel, threadId: THREAD, id: 'pending-1' })
    expect(fake.last().op).toBe(EClientRequest.RemovePending)
    fake.last().answer({ outcome: 'done' })
    expect((await removed).outcome).toBe(EPendingEdit.Done)
  })

  it('openTerminal scopes output and exit frames to its terminal id', async () => {
    const fake = fakeRequestChannel()
    const opening = openTerminal({ channel: fake.channel, cols: 80, rows: 24 })
    expect(fake.last()).toMatchObject({
      op: EClientRequest.TerminalOpen,
      params: { cols: 80, rows: 24 },
    })
    fake.last().answer({ terminalId: 'term_1' })
    const session = await opening

    const output: string[] = []
    const exits: (number | null)[] = []
    session.onOutput((data) => void output.push(data))
    session.onExit((exit) => void exits.push(exit.exitCode))
    fake.emitOutput({ terminalId: 'term_2', data: 'other' })
    fake.emitOutput({ terminalId: 'term_1', data: 'mine' })
    fake.emitExit({ terminalId: 'term_1', exitCode: 0, signal: null })
    expect(output).toEqual(['mine'])
    expect(exits).toEqual([0])

    const written = session.write('ls\n')
    expect(fake.last()).toMatchObject({
      op: EClientRequest.TerminalWrite,
      params: { terminalId: 'term_1', data: 'ls\n' },
    })
    fake.last().answer({ done: true })
    expect(await written).toBe(true)

    void session.resize({ cols: 100, rows: 30 })
    expect(fake.last().params).toEqual({ terminalId: 'term_1', cols: 100, rows: 30 })
    void session.close()
    expect(fake.last().op).toBe(EClientRequest.TerminalClose)
  })
})
