import { describe, expect, it } from 'bun:test'

import { composeCommands, type Command, type CommandHandler } from '@dltech/atlas-commands'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  type EventDraft,
  type InboxEntry,
  type PluginEventBody,
  type RecordBody,
} from '@dltech/atlas-core'
import { nativeCommands } from '@dltech/atlas-native-commands'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { CommandIntake } from '../command-intake'
import { LeaseLostError } from '../record/lease-lost-error'

const POSTED = '2026-12-03T00:00:00.000Z'

const summarise = nativeCommands.find((candidate) => candidate.spec.name === 'summarise')
if (summarise === undefined) throw new Error('no native /summarise')

const entry: InboxEntry = {
  sessionId: 'session-1',
  inboxId: 7,
  kind: summarise.inboxKind,
  payload: '{}',
  postedAt: POSTED,
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
}

type IntakeDraft = EventDraft | RecordBody | PluginEventBody

class MessageLog extends LogPort {
  readonly messages: string[] = []

  record(record: LogEntry): void {
    this.messages.push(record.message)
  }
}

const accepting = async (): Promise<void> => undefined

const intakeOver = (args: {
  appends: IntakeDraft[][]
  append?: ((drafts: readonly IntakeDraft[]) => Promise<void>) | undefined
  log?: LogPort | undefined
}): CommandIntake =>
  new CommandIntake({
    plane: {} as unknown as ControlPlane,
    commands: composeCommands(nativeCommands),
    handlers: new Map(),
    controlHandlers: new Map(),
    sessionId: entry.sessionId,
    visibleEvents: () => [],
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    isLogged: () => false,
    append: async (drafts) => {
      args.appends.push([...drafts])
      await (args.append ?? accepting)(drafts)
    },
    ...(args.log === undefined ? {} : { log: args.log }),
  })

const throwing =
  (error: unknown): CommandHandler<unknown> =>
  async () => {
    throw error
  }

const run = (args: {
  intake: CommandIntake
  handler: CommandHandler<unknown>
  command?: Command
}): Promise<void> =>
  args.intake.run({ entry, command: args.command ?? summarise, handler: args.handler })

const typesOf = (appends: readonly IntakeDraft[][]): string[] =>
  appends.flat().map((draft) => draft.type)

const refusalsOf = (appends: readonly IntakeDraft[][]): IntakeDraft[] =>
  appends.flat().filter((draft) => draft.type === 'input-refused')

describe('a command handler that throws', () => {
  it('records a refusal for the consumed command', async () => {
    const appends: IntakeDraft[][] = []
    const intake = intakeOver({ appends })

    await run({ intake, handler: throwing(new Error('the summary call died')) })

    expect(typesOf(appends)).toEqual(['input-posted', 'input-consumed', 'input-refused'])
    expect(refusalsOf(appends)).toEqual([
      { type: 'input-refused', inboxId: entry.inboxId, reason: 'the summary call died' },
    ])
  })

  it('still records a refusal the handler returns', async () => {
    const appends: IntakeDraft[][] = []
    const intake = intakeOver({ appends })

    await run({ intake, handler: async () => ({ kind: 'refused', reason: 'no model' }) })

    expect(typesOf(appends)).toEqual(['input-posted', 'input-consumed', 'input-refused'])
  })

  it('reads a throw that is not an Error as the string it becomes', async () => {
    const appends: IntakeDraft[][] = []
    const intake = intakeOver({ appends })

    await run({ intake, handler: throwing({ message: 'nope' }) })

    expect(refusalsOf(appends)).toEqual([
      { type: 'input-refused', inboxId: entry.inboxId, reason: '[object Object]' },
    ])
  })

  it('logs the throw with its error', async () => {
    const log = new MessageLog()
    const intake = intakeOver({ appends: [], log })

    await run({ intake, handler: throwing(new Error('the summary call died')) })

    expect(log.messages).toContain('summarise failed: the summary call died')
  })
})

describe('a command handler that throws because this host lost the session', () => {
  it('leaves the command unfinished for the next holder when the lease is lost', async () => {
    const appends: IntakeDraft[][] = []
    const intake = intakeOver({ appends })
    const lost = new LeaseLostError('the lease was lost: stale', 'stale')

    await expect(run({ intake, handler: throwing(lost) })).rejects.toBeInstanceOf(LeaseLostError)

    expect(typesOf(appends)).toEqual(['input-posted', 'input-consumed'])
  })

  it('leaves the command unfinished for the next holder when the work was aborted', async () => {
    const appends: IntakeDraft[][] = []
    const intake = intakeOver({ appends })
    const aborted = Object.assign(new Error('the turn was interrupted'), { name: 'AbortError' })

    await expect(run({ intake, handler: throwing(aborted) })).rejects.toThrow(
      'the turn was interrupted',
    )

    expect(typesOf(appends)).toEqual(['input-posted', 'input-consumed'])
  })
})

describe('a refusal that a fenced record refuses to take', () => {
  it('logs the failed append and lets the lost lease surface', async () => {
    const appends: IntakeDraft[][] = []
    const log = new MessageLog()
    const intake = intakeOver({
      appends,
      log,
      append: async (drafts) => {
        if (drafts.some((draft) => draft.type === 'input-refused')) {
          throw new LeaseLostError('the holder self-fenced; no append is attempted', 'self-fenced')
        }
      },
    })

    await expect(
      run({ intake, handler: throwing(new Error('the summary call died')) }),
    ).rejects.toBeInstanceOf(LeaseLostError)

    expect(typesOf(appends)).toEqual(['input-posted', 'input-consumed', 'input-refused'])
    expect(log.messages).toContain('summarise could not record its refusal')
  })
})
