import { describe, expect, it } from 'bun:test'

import {
  composeCommands,
  type Command,
  type CommandHandler,
  type ControlCommandHandler,
} from '@dltech/atlas-commands'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  initialLoopState,
  type EventDraft,
  type EventOfType,
  type InboxEntry,
  type LoopState,
  type PluginEventBody,
  type RecordBody,
  toThreadId,
} from '@dltech/atlas-core'
import { nativeCommands, rename } from '@dltech/atlas-native-commands'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { noUnansweredCallOf, planAtStepBoundary } from '../boundary-command'
import { CommandIntake } from '../command-intake'
import {
  boundaryOpenOf,
  runCommand,
  runLoggedCommands,
  type CommandGlue,
} from '../command-intake-glue'
import { drainEntries } from '../intake-entries'
import { EIntakeScope } from '../intake-scope'
import type { SessionRecord } from '../record/record-adapter'

const commandNamed = (name: string): Command => {
  const found = nativeCommands.find((candidate) => candidate.spec.name === name)
  if (found === undefined) throw new Error(`no native command /${name}`)
  return found
}

const rotate = commandNamed('rotate')
const summarise = commandNamed('summarise')
const resume = commandNamed('resume')

const POSTED = '2026-12-02T00:00:00.000Z'
const THREAD = toThreadId('thread-1')

type IntakeDraft = EventDraft | RecordBody | PluginEventBody

const entryOf = ({
  kind,
  payload = '{}',
  inboxId = 1,
}: {
  kind: string
  payload?: string
  inboxId?: number
}): InboxEntry => ({
  sessionId: 'session',
  inboxId,
  kind,
  payload,
  postedAt: POSTED,
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const messageEntryOf = (text: string, inboxId = 5): InboxEntry =>
  entryOf({ kind: INBOX_KIND_MESSAGE, payload: JSON.stringify({ text }), inboxId })

const intakeFixture = () => {
  const appends: IntakeDraft[][] = []
  const ran: string[] = []
  const podHandler =
    (name: string): CommandHandler<unknown> =>
    async () => {
      ran.push(name)
      return { kind: 'done' }
    }
  const renameHandler: ControlCommandHandler<ControlPlane, unknown> = async () => {
    ran.push('rename')
  }
  const intake = new CommandIntake({
    plane: {} as unknown as ControlPlane,
    commands: composeCommands(nativeCommands),
    handlers: new Map([
      [summarise.inboxKind, podHandler('summarise')],
      [rotate.inboxKind, podHandler('rotate')],
    ]),
    controlHandlers: new Map([[rename.spec.name, renameHandler]]),
    sessionId: 'session',
    visibleEvents: () => [],
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    isLogged: () => false,
    append: async (drafts) => {
      appends.push([...drafts])
    },
  })
  return {
    intake,
    ran,
    draftTypes: () => appends.flat().map((draft) => draft.type),
  }
}

const glueOf = (args: {
  intake: CommandIntake
  turnOpen: boolean
  boundaryOpen: boolean
}): CommandGlue => ({
  commandIntake: args.intake,
  appendDrafts: async () => {},
  turnOpen: async () => args.turnOpen,
  boundaryOpen: async () => args.boundaryOpen,
  now: () => Date.parse(POSTED),
})

const drainArgsOf = (glue: CommandGlue, entry: InboxEntry) => ({
  entries: [entry],
  events: [],
  scope: EIntakeScope.Main,
  resolved: new Set<number>(),
  superseded: new Set<number>(),
  glue,
  appendDrafts: async () => {},
  release: (input: EventDraft) => input,
})

const loggedArgsOf = (glue: CommandGlue, entry: InboxEntry) => ({
  ...glue,
  pending: {
    pending: [
      {
        inboxId: entry.inboxId,
        seq: 1,
        at: POSTED,
        kind: entry.kind,
        message: { text: (JSON.parse(entry.payload) as { text: string }).text },
      },
    ],
  },
  readEntry: async (inboxId: number) => (inboxId === entry.inboxId ? entry : undefined),
})

describe('a command entry and the step boundary', () => {
  it('runs a boundary command mid-turn when no call is unanswered', async () => {
    const fixture = intakeFixture()
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true })

    await runCommand({ ...glue, entry: entryOf({ kind: rotate.inboxKind }) })

    expect(fixture.ran).toEqual(['rotate'])
  })

  it('leaves a boundary command mid-turn while a call is unanswered', async () => {
    const fixture = intakeFixture()
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: false })
    await runCommand({ ...glue, entry: entryOf({ kind: rotate.inboxKind }) })

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual([])
  })

  it('leaves a command without the flag mid-turn, even with no call unanswered', async () => {
    const fixture = intakeFixture()
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true })
    await runCommand({ ...glue, entry: entryOf({ kind: resume.inboxKind }) })

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual([])
  })

  it('runs a boundary command entry once the turn has ended', async () => {
    const fixture = intakeFixture()
    const glue = glueOf({ intake: fixture.intake, turnOpen: false, boundaryOpen: false })

    await runCommand({ ...glue, entry: entryOf({ kind: rotate.inboxKind }) })

    expect(fixture.ran).toEqual(['rotate'])
    expect(fixture.draftTypes()).toEqual(['input-posted', 'input-consumed'])
  })
})

describe('a typed command and the step boundary', () => {
  it('runs typed /rotate mid-turn when no call is unanswered', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rotate')
    await runLoggedCommands(
      loggedArgsOf(glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true }), entry),
    )

    expect(fixture.ran).toEqual(['rotate'])
  })

  it('leaves typed /rotate unrun mid-turn while a call is unanswered', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rotate')

    await runLoggedCommands(
      loggedArgsOf(glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: false }), entry),
    )

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual([])
  })

  it('leaves typed /rename unrun mid-turn', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rename bench')

    await runLoggedCommands(
      loggedArgsOf(glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true }), entry),
    )

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual([])
  })

  it('runs typed /rename once the turn has ended', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rename bench')

    await runLoggedCommands(
      loggedArgsOf(glueOf({ intake: fixture.intake, turnOpen: false, boundaryOpen: false }), entry),
    )

    expect(fixture.ran).toEqual(['rename'])
    expect(fixture.draftTypes()).toEqual(['input-posted', 'input-consumed'])
  })
})

describe('the inbox drain and the step boundary', () => {
  it('runs typed /rotate when the boundary is open', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rotate')
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true })

    const drained = await drainEntries(drainArgsOf(glue, entry))

    expect(fixture.ran).toEqual(['rotate'])
    expect(drained.drainable).toEqual([])
  })

  it('stages typed /rotate when a call is unanswered', async () => {
    const fixture = intakeFixture()
    const entry = messageEntryOf('/rotate')
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: false })

    await drainEntries(drainArgsOf(glue, entry))

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual(['input-posted'])
  })

  it('leaves a command entry without the flag while the boundary is open', async () => {
    const fixture = intakeFixture()
    const glue = glueOf({ intake: fixture.intake, turnOpen: true, boundaryOpen: true })

    await drainEntries(drainArgsOf(glue, entryOf({ kind: resume.inboxKind })))

    expect(fixture.ran).toEqual([])
    expect(fixture.draftTypes()).toEqual([])
  })
})

describe('the boundary predicate', () => {
  it('reads a typed command plan and a message plan apart', async () => {
    const fixture = intakeFixture()

    expect(planAtStepBoundary(await fixture.intake.planText('/rotate'))).toBe(true)
    expect(planAtStepBoundary(await fixture.intake.planText('/summarise'))).toBe(true)
    expect(planAtStepBoundary(await fixture.intake.planText('/rename bench'))).toBe(false)
    expect(planAtStepBoundary(await fixture.intake.planText('hello'))).toBe(false)
  })

  it('counts a pending call as unanswered and an empty log as answered', () => {
    const called = { type: 'tool-called' } as unknown as EventOfType<'tool-called'>

    expect(noUnansweredCallOf({ pending: [] })).toBe(true)
    expect(noUnansweredCallOf({ pending: [called] })).toBe(false)
  })
})

describe('boundaryOpenOf', () => {
  const stateOf = (state: LoopState): SessionRecord =>
    ({ loopState: async () => state }) as unknown as SessionRecord

  it('is true only for an open turn with no unanswered call', async () => {
    const open = { ...initialLoopState(), empty: false, lastTurnType: 'tool-called' as const }
    const closed = { ...open, lastTurnType: 'assistant-said' as const }
    const called = { type: 'tool-called' } as unknown as EventOfType<'tool-called'>

    expect(await boundaryOpenOf({ record: stateOf(open), threadId: THREAD })).toBe(true)
    expect(await boundaryOpenOf({ record: stateOf(closed), threadId: THREAD })).toBe(false)
    expect(
      await boundaryOpenOf({ record: stateOf({ ...open, pending: [called] }), threadId: THREAD }),
    ).toBe(false)
  })
})
