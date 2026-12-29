import { describe, expect, it } from 'bun:test'

import { EAuthor, EEntryKind, type TranscriptEntry } from '@dltech/atlas-client/transcript'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { ETranscriptKind, type SessionNameOf } from '../transcript-items'
import { entryRowsOf } from './transcript-entry-rows.fixture'

const file: Attachment = {
  id: 'up_1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
}

const operatorSaid = (
  extra: Partial<Extract<TranscriptEntry, { kind: EEntryKind.OperatorSaid }>>,
): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key: 'evt_1',
  text: 'hi',
  said: ['hi'],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
  ...extra,
})

const modelSaid = (
  extra: Partial<Extract<TranscriptEntry, { kind: EEntryKind.ModelSaid }>>,
): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key: 'evt_2#0',
  text: 'done',
  streaming: false,
  interrupted: false,
  muted: false,
  ...extra,
})

const agentSaid = (
  extra: Partial<Extract<TranscriptEntry, { kind: EEntryKind.AgentSaid }>>,
): TranscriptEntry => ({
  kind: EEntryKind.AgentSaid,
  author: EAuthor.Model,
  key: 'evt_3',
  text: 'the log',
  sender: 'a routine',
  senderSessionId: null,
  attachments: [],
  ...extra,
})

const thought = (
  extra: Partial<Extract<TranscriptEntry, { kind: EEntryKind.ModelThought }>>,
): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key: 'evt_4#0',
  text: 'weighing options',
  streaming: true,
  heldOpen: false,
  interrupted: false,
  ...extra,
})

describe('the row of an operator message', () => {
  it('carries only the text when the message has nothing else', () => {
    expect(entryRowsOf({ entries: [operatorSaid({})] })).toStrictEqual([
      { kind: ETranscriptKind.User, id: 'evt_1', text: 'hi' },
    ])
  })

  it('carries the steer mark, the files, the command and the client id', () => {
    const command = { name: 'commit', argumentText: '', text: '/commit' }
    const said = operatorSaid({ steer: true, attachments: [file], command, clientId: 'cli_1' })
    expect(entryRowsOf({ entries: [said] })).toStrictEqual([
      {
        kind: ETranscriptKind.User,
        id: 'evt_1',
        text: 'hi',
        steer: true,
        attachments: [file],
        command,
        clientId: 'cli_1',
      },
    ])
  })

  it('has no row when the message is blank and has no file', () => {
    const blank = { text: ' \n' }
    expect(entryRowsOf({ entries: [operatorSaid(blank)] })).toEqual([])
    expect(
      entryRowsOf({ entries: [operatorSaid({ ...blank, attachments: [file] })] }),
    ).toHaveLength(1)
  })
})

describe('the row of a model message', () => {
  it('carries only the text when the message has nothing else', () => {
    expect(entryRowsOf({ entries: [modelSaid({})] })).toStrictEqual([
      { kind: ETranscriptKind.Agent, id: 'evt_2#0', text: 'done', streaming: false },
    ])
  })

  it('carries the stream, fast and stopped marks and the files', () => {
    const said = modelSaid({ streaming: true, stopped: true, attachments: [file] })
    expect(entryRowsOf({ entries: [said], fast: new Set(['evt_2']) })).toStrictEqual([
      {
        kind: ETranscriptKind.Agent,
        id: 'evt_2#0',
        text: 'done',
        streaming: true,
        fast: true,
        stopped: true,
        attachments: [file],
      },
    ])
  })

  it('has no row when it is muted, or blank with no file', () => {
    expect(entryRowsOf({ entries: [modelSaid({ muted: true, attachments: [file] })] })).toEqual([])
    expect(entryRowsOf({ entries: [modelSaid({ text: ' ' })] })).toEqual([])
    expect(entryRowsOf({ entries: [modelSaid({ text: ' ', attachments: [file] })] })).toHaveLength(
      1,
    )
  })
})

describe('the row of a thought', () => {
  const row = {
    kind: ETranscriptKind.Thought,
    id: 'evt_4#0',
    text: 'weighing options',
    streaming: true,
    heldOpen: false,
  } as const

  it('carries the stream and hold marks, and the stopped mark only when set', () => {
    expect(entryRowsOf({ entries: [thought({})] })).toStrictEqual([row])
    expect(entryRowsOf({ entries: [thought({ stopped: true })] })).toStrictEqual([
      { ...row, stopped: true },
    ])
  })

  it('has no row when it is blank', () => {
    expect(entryRowsOf({ entries: [thought({ text: ' \n' })] })).toEqual([])
  })
})

describe('the row of a message from another agent', () => {
  const senderOf = (args: { sessionId: string; sessionNameOf?: SessionNameOf }) => {
    const [row] = entryRowsOf({
      entries: [agentSaid({ senderSessionId: args.sessionId })],
      ...(args.sessionNameOf === undefined ? {} : { sessionNameOf: args.sessionNameOf }),
    })
    return row?.kind === ETranscriptKind.Agent ? row.sender : undefined
  }

  it('names the lane when no session sent it', () => {
    expect(entryRowsOf({ entries: [agentSaid({})] })).toStrictEqual([
      {
        kind: ETranscriptKind.Agent,
        id: 'evt_3',
        text: 'the log',
        streaming: false,
        sender: 'From a routine',
      },
    ])
  })

  it('carries the files it was sent with', () => {
    expect(entryRowsOf({ entries: [agentSaid({ attachments: [file] })] })).toMatchObject([
      { attachments: [file] },
    ])
  })

  it('names the sending session, or says another session when its name is unknown', () => {
    const names: Record<string, string> = { ses_2: ' Lexer Rewrite ', ses_3: '  ' }
    const sessionNameOf: SessionNameOf = (sessionId) => names[sessionId]
    expect(senderOf({ sessionId: 'ses_2', sessionNameOf })).toBe('From Lexer Rewrite')
    expect(senderOf({ sessionId: 'ses_3', sessionNameOf })).toBe('From another session')
    expect(senderOf({ sessionId: 'ses_4', sessionNameOf })).toBe('From another session')
    expect(senderOf({ sessionId: 'ses_2' })).toBe('From another session')
  })
})
