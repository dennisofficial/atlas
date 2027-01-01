import { describe, expect, it } from 'bun:test'

import { EEntryKind, type TranscriptEntry } from '@dltech/atlas-client/transcript'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { EMessageAuthor, ERowKind, rowsOf, senderLabelOf } from '../rows'
import { sampleEntryOf } from './entry-samples'
import { idsOf, message, stamp } from './fold-fixtures'

const shot: Attachment = {
  id: 'up_1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 3,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'uploads/up_1' },
}

const rowsAt = (...entries: TranscriptEntry[]) =>
  rowsOf({
    entries,
    working: false,
    atOf: (id) => (id.startsWith('unknown') ? undefined : stamp(4)),
  })

const thought = (key: string): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ModelThought],
  key,
})

const idsAround = (entry: TranscriptEntry) =>
  idsOf(rowsAt(thought('before'), entry, thought('after')))

describe('the message row of an entry', () => {
  it('builds the operator message with its steer mark and files', () => {
    const entry = {
      ...sampleEntryOf[EEntryKind.OperatorSaid],
      key: 'u1',
      steer: true,
      attachments: [shot],
    }
    expect(rowsAt(entry)).toStrictEqual([
      {
        kind: ERowKind.Message,
        id: 'u1',
        at: stamp(4),
        author: EMessageAuthor.You,
        text: 'hello',
        streaming: false,
        steer: true,
        attachments: [shot],
      },
    ])
  })

  it('keeps only the text and the name of a typed command', () => {
    const command = { name: 'rename', argumentText: 'bench', text: '/rename bench' }
    const [row] = rowsAt({ ...sampleEntryOf[EEntryKind.OperatorSaid], command })
    expect(row).toHaveProperty('command', { text: '/rename bench', name: 'rename' })
    expect(row).not.toHaveProperty('command.argumentText')
  })

  it('builds the message of another agent as a report with its sender', () => {
    const entry = {
      ...sampleEntryOf[EEntryKind.AgentSaid],
      key: 'a1',
      senderSessionId: 'ses_peer',
      attachments: [shot],
    }
    expect(rowsAt(entry)).toStrictEqual([
      {
        kind: ERowKind.Message,
        id: 'a1',
        at: stamp(4),
        author: EMessageAuthor.Atlas,
        text: 'from the parent',
        streaming: false,
        steer: false,
        attachments: [shot],
        report: true,
        sender: 'parent',
        senderSessionId: 'ses_peer',
      },
    ])
  })

  it('builds a streaming reply without a stopped mark', () => {
    const entry = { ...sampleEntryOf[EEntryKind.ModelSaid], key: 'm1', streaming: true }
    expect(rowsAt(entry)).toStrictEqual([
      {
        kind: ERowKind.Message,
        id: 'm1',
        at: stamp(4),
        author: EMessageAuthor.Atlas,
        text: 'done',
        streaming: true,
        steer: false,
        attachments: [],
      },
    ])
  })

  it('builds a teammate report with its caption and files', () => {
    const entry = {
      ...sampleEntryOf[EEntryKind.AgentReported],
      key: 'r1',
      agentType: 'teammate',
      attachments: [shot],
    }
    expect(rowsAt(entry)).toStrictEqual([
      {
        kind: ERowKind.Message,
        id: 'r1',
        at: stamp(4),
        author: EMessageAuthor.Atlas,
        text: 'halfway',
        streaming: false,
        steer: false,
        attachments: [shot],
        report: true,
        caption: 'From explore (map the parser)',
      },
    ])
  })

  it('keeps a teammate report that carries only files as a message', () => {
    const report = {
      ...sampleEntryOf[EEntryKind.AgentReported],
      agentType: 'teammate',
      report: ' ',
    }
    expect(rowsAt({ ...report, attachments: [shot] })[0]?.kind).toBe(ERowKind.Message)
    expect(rowsAt(report)[0]?.kind).toBe(ERowKind.Notice)
  })

  it('leaves the time of a message open when its own event has none', () => {
    const timed = { ...sampleEntryOf[EEntryKind.OperatorSaid], key: 'u1' }
    const untimed = (entry: TranscriptEntry) => rowsAt(timed, { ...entry, key: 'unknown' })[1]
    const teammate = { ...sampleEntryOf[EEntryKind.AgentReported], agentType: 'teammate' }

    expect(untimed(sampleEntryOf[EEntryKind.OperatorSaid])).toHaveProperty('at', undefined)
    expect(untimed(sampleEntryOf[EEntryKind.AgentSaid])).toHaveProperty('at', undefined)
    expect(untimed(sampleEntryOf[EEntryKind.ModelSaid])).toHaveProperty('at', undefined)
    expect(untimed(teammate)).toHaveProperty('at', undefined)
    expect(untimed(sampleEntryOf[EEntryKind.SignIn])).toHaveProperty('at', undefined)
    expect(untimed(sampleEntryOf[EEntryKind.Rotated])).toHaveProperty('at', undefined)
    expect(untimed(sampleEntryOf[EEntryKind.SandboxNotice])).toHaveProperty('at', stamp(4))
  })

  it('stamps a sign-in and a rotation with their own event time', () => {
    const rows = rowsAt(sampleEntryOf[EEntryKind.SignIn], sampleEntryOf[EEntryKind.Rotated])
    expect(rows).toMatchObject([
      { kind: ERowKind.SignIn, at: stamp(4) },
      { kind: ERowKind.Rotation, at: stamp(4) },
    ])
    expect(rows[1]).not.toHaveProperty('instructions')
  })
})

describe('a message that draws no row', () => {
  const split = ['work:before', 'work:after']

  it('still ends the work above a blank operator message', () => {
    expect(idsAround({ ...sampleEntryOf[EEntryKind.OperatorSaid], text: ' ' })).toEqual(split)
  })

  it('still ends the work above a blank agent message', () => {
    expect(idsAround({ ...sampleEntryOf[EEntryKind.AgentSaid], text: ' ' })).toEqual(split)
  })

  it('still ends the work above a muted reply', () => {
    expect(idsAround({ ...sampleEntryOf[EEntryKind.ModelSaid], muted: true })).toEqual(split)
  })
})

describe('the sender label of a message', () => {
  const labelOf = (overrides: Parameters<typeof message>[2], name?: string) =>
    senderLabelOf({ row: message('m1', 0, overrides), sessionNameOf: () => name })

  it('is absent on a message nobody else sent', () => {
    expect(labelOf({})).toBeUndefined()
  })

  it('names the sender that has no session of its own', () => {
    expect(labelOf({ sender: 'parent', senderSessionId: null })).toBe('From parent')
    expect(labelOf({ senderSessionId: null })).toBe('From another session')
  })

  it('names the session and trims its title', () => {
    expect(labelOf({ senderSessionId: 'ses_1' }, ' Laptop ')).toBe('From Laptop')
    expect(labelOf({ senderSessionId: 'ses_1' }, '  ')).toBe('From another session')
  })

  it('prefers the caption over the session', () => {
    expect(labelOf({ caption: 'From the lexer', senderSessionId: 'ses_1' }, 'Laptop')).toBe(
      'From the lexer',
    )
  })
})
