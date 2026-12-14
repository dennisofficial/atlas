import type { KeyEvent } from '@opentui/core'
import { describe, expect, test } from 'bun:test'

import {
  EAuthor,
  EEntryKind,
  type ModelSaidEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { chordMatches } from '../../../ui/keys'
import { chatBindings, chatPressHandled, type ChatHandlers } from '../../chat-bindings'
import { latestFinishedReplyOf } from '../latest-reply'

const said = (args: { key: string; text: string; streaming?: boolean }): ModelSaidEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key: args.key,
  text: args.text,
  streaming: args.streaming ?? false,
  interrupted: false,
  muted: false,
})

type Press = KeyEvent & { prevented: boolean }

const press = (args: { name: string; ctrl?: boolean; shift?: boolean }): Press => {
  let prevented = false
  return {
    name: args.name,
    eventType: 'press',
    shift: args.shift ?? false,
    ctrl: args.ctrl ?? false,
    meta: false,
    preventDefault: () => {
      prevented = true
    },
    get prevented() {
      return prevented
    },
  } as unknown as Press
}

const handlers = (readAloud: () => void): ChatHandlers => ({
  draftIsEmpty: () => true,
  onSubmit: () => undefined,
  onTakeBackPending: () => false,
  onAttachImage: () => undefined,
  onEscape: () => undefined,
  onPreviousPrompt: () => undefined,
  onNextPrompt: () => undefined,
  onReadAloud: readAloud,
})

describe('latestFinishedReplyOf', () => {
  test('picks the last finished reply, skipping one still streaming', () => {
    const entries: TranscriptEntry[] = [
      said({ key: 'a', text: 'the first answer' }),
      said({ key: 'b', text: 'the second answer' }),
      said({ key: 'c', text: 'half a thi', streaming: true }),
    ]
    expect(latestFinishedReplyOf(entries)).toEqual({
      messageId: 'b',
      markdown: 'the second answer',
    })
  })

  test('skips an empty reply and reports nothing when only speech is left', () => {
    const entries: TranscriptEntry[] = [
      said({ key: 'a', text: '  ' }),
      said({ key: 'b', text: '', streaming: true }),
    ]
    expect(latestFinishedReplyOf(entries)).toBeNull()
  })
})

describe('the read-aloud chord', () => {
  test('ctrl+s reads the latest finished reply and is prevented', () => {
    const opened: string[] = []
    const key = press({ name: 's', ctrl: true })

    const handled = chatPressHandled({
      press: key,
      bindings: chatBindings(handlers(() => opened.push('read'))),
      match: chordMatches,
    })

    expect(handled).toBe(true)
    expect(key.prevented).toBe(true)
    expect(opened).toEqual(['read'])
  })

  test('a plain s stays with the composer', () => {
    const opened: string[] = []
    const key = press({ name: 's' })

    const handled = chatPressHandled({
      press: key,
      bindings: chatBindings(handlers(() => opened.push('read'))),
      match: chordMatches,
    })

    expect(handled).toBe(false)
    expect(opened).toEqual([])
  })
})
