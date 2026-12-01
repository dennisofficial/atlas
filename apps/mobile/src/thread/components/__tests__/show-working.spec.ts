import { describe, expect, it } from 'bun:test'

import { EMessageAuthor, ERowKind, type ThreadRow } from '../../rows'
import { showWorkingOf } from '../show-working'

const userRow: ThreadRow = {
  kind: ERowKind.Message,
  id: 'u1',
  author: EMessageAuthor.You,
  at: undefined,
  text: 'hello',
  streaming: false,
  steer: false,
  attachments: [],
}

const streamingRow: ThreadRow = {
  ...userRow,
  id: 'a1',
  author: EMessageAuthor.Atlas,
  streaming: true,
}

describe('showWorkingOf', () => {
  it('shows the footer while a turn runs with nothing else running', () => {
    expect(showWorkingOf({ rows: [userRow], working: true, waking: false })).toBe(true)
  })

  it('hides the footer while the sandbox wakes', () => {
    expect(showWorkingOf({ rows: [userRow], working: true, waking: true })).toBe(false)
  })

  it('hides the footer while a reply streams or nothing is working', () => {
    expect(showWorkingOf({ rows: [streamingRow], working: true, waking: false })).toBe(false)
    expect(showWorkingOf({ rows: [userRow], working: false, waking: false })).toBe(false)
  })
})
