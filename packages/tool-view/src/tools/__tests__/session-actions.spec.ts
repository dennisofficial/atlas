import { describe, expect, it } from 'bun:test'

import { ECallState, type ToolCall } from '../../tool-runs'
import { classify } from '../classify'
import { EDetail, EToolClass } from '../kinds'
import { aCall, CWD } from './fixture'

const reading = (call: ToolCall) => classify({ call, cwd: CWD })

const SESSION_ID = 'afe6915b-23f4-48ae-ae48-f871ff10c97a'

const cases: readonly { title: string; call: ToolCall; line: string; note: string }[] = [
  {
    title: 'quotes the name an archive carried',
    call: aCall({
      name: 'archive_session',
      input: { sessionId: SESSION_ID },
      output: { sessionId: SESSION_ID, name: 'Lexer rewrite', already: false },
    }),
    line: 'Archived "Lexer rewrite"',
    note: 'done',
  },
  {
    title: 'says a repeat archive stayed archived and still quotes the name',
    call: aCall({
      name: 'archive_session',
      input: { sessionId: SESSION_ID },
      output: { sessionId: SESSION_ID, name: 'Lexer rewrite', already: true },
    }),
    line: 'Archived "Lexer rewrite"',
    note: 'already archived',
  },
  {
    title: 'names an archive with no known title instead of its id',
    call: aCall({
      name: 'archive_session',
      input: { sessionId: SESSION_ID },
      output: { sessionId: SESSION_ID, already: false },
    }),
    line: 'Archived an unnamed session',
    note: 'done',
  },
  {
    title: 'ignores a whitespace-only name on an archive',
    call: aCall({
      name: 'archive_session',
      input: { sessionId: SESSION_ID },
      output: { sessionId: SESSION_ID, name: '   ', already: false },
    }),
    line: 'Archived an unnamed session',
    note: 'done',
  },
  {
    title: 'quotes the new name of this session',
    call: aCall({
      name: 'rename_session',
      input: { title: 'Lexer rewrite' },
      output: { name: 'Lexer rewrite' },
    }),
    line: 'Renamed this session to "Lexer rewrite"',
    note: 'done',
  },
  {
    title: 'quotes the receiver of a message and ignores the id it was sent to',
    call: aCall({
      name: 'send_message',
      input: { to: SESSION_ID, text: 'go on' },
      output: { to: SESSION_ID, name: 'Lexer rewrite', queued: false },
    }),
    line: 'Messaged "Lexer rewrite"',
    note: 'running',
  },
  {
    title: 'calls a message to the parent the parent',
    call: aCall({
      name: 'send_message',
      input: { to: 'parent', text: 'done' },
      output: { to: 'parent', queued: false },
    }),
    line: 'Messaged the parent',
    note: 'running',
  },
  {
    title: 'says a message has an unnamed recipient when it can be an agent or a session',
    call: aCall({
      name: 'send_message',
      input: { to: SESSION_ID, text: 'go on' },
      output: { to: SESSION_ID, queued: true },
    }),
    line: 'Messaged an unnamed agent or session',
    note: 'queued',
  },
  {
    title: 'quotes the title a session spawn was given',
    call: aCall({
      name: 'spawn_session',
      input: { title: 'Parser port', brief: 'go' },
      output: { sessionId: SESSION_ID, mainThreadId: 'thread-2' },
    }),
    line: 'Started "Parser port"',
    note: 'running',
  },
  {
    title: 'prefers the name the spawn reported over its input title',
    call: aCall({
      name: 'spawn_session',
      input: { title: 'Parser port' },
      output: { sessionId: SESSION_ID, name: 'Parser port and tests' },
    }),
    line: 'Started "Parser port and tests"',
    note: 'running',
  },
  {
    title: 'falls back to the spawn input title when the reported name is only whitespace',
    call: aCall({
      name: 'spawn_session',
      input: { title: 'Parser port' },
      output: { sessionId: SESSION_ID, name: '  ' },
    }),
    line: 'Started "Parser port"',
    note: 'running',
  },
  {
    title: 'starts an unnamed session when a session spawn was given no title',
    call: aCall({
      name: 'spawn_session',
      input: { brief: 'go' },
      output: { sessionId: SESSION_ID, mainThreadId: 'thread-2' },
    }),
    line: 'Started an unnamed session',
    note: 'running',
  },
  {
    title: 'quotes the title a teammate spawn was given',
    call: aCall({
      name: 'spawn_teammate',
      input: { title: 'Parser port' },
      output: { sessionId: SESSION_ID, mainThreadId: 'thread-2' },
    }),
    line: 'Started teammate "Parser port"',
    note: 'running',
  },
  {
    title: 'starts an unnamed teammate when its spawn input title is only whitespace',
    call: aCall({
      name: 'spawn_teammate',
      input: { title: '\t ' },
      output: { sessionId: SESSION_ID, mainThreadId: 'thread-2' },
    }),
    line: 'Started an unnamed teammate',
    note: 'running',
  },
  {
    title: 'starts an unnamed teammate when a teammate spawn was given no title',
    call: aCall({
      name: 'spawn_teammate',
      input: { brief: 'go' },
      output: { sessionId: SESSION_ID, mainThreadId: 'thread-2' },
    }),
    line: 'Started an unnamed teammate',
    note: 'running',
  },
]

describe('session action rows name the session, never its id', () => {
  for (const item of cases) {
    it(item.title, () => {
      const row = reading(item.call)

      expect(row.line).toBe(item.line)
      expect(row.line).not.toContain(SESSION_ID)
      expect(row.note).toBe(item.note)
      expect(row.klass).toBe(EToolClass.External)
    })
  }

  it('keeps a failed archive as the action it was, without an id and still failed', () => {
    const row = reading(
      aCall({
        name: 'archive_session',
        input: { sessionId: SESSION_ID },
        output: { sessionId: SESSION_ID, already: false },
        state: ECallState.Failed,
        note: 'session was not spawned by this session',
      }),
    )

    expect(row.line).toBe('Archived an unnamed session')
    expect(row.line).not.toContain(SESSION_ID)
    expect(row.note).toBe('failed')
    expect(row.detail).toBe(EDetail.Reason)
  })

  it('keeps a failed spawn labelled by its title and marks it failed', () => {
    const row = reading(
      aCall({
        name: 'spawn_teammate',
        input: { title: 'Parser port' },
        state: ECallState.Failed,
        note: 'the project is not yours',
      }),
    )

    expect(row.line).toBe('Started teammate "Parser port"')
    expect(row.note).toBe('failed')
  })
})
