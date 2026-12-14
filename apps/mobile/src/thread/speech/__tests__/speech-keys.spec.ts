import { createSpeechKeyer, splitSentences } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { EMessageAction, messageActionsOf } from '../../message-actions'
import { EMessageAuthor } from '../../rows'

describe('messageActionsOf read aloud', () => {
  const row = {
    id: 'row-1',
    author: EMessageAuthor.Atlas,
    text: 'Read this.',
    streaming: false,
  } as never

  it('offers Read aloud after Copy when speech is available', () => {
    const actions = messageActionsOf({
      row,
      queued: false,
      readAloud: true,
      rewindPoints: undefined,
      summarisePoints: undefined,
    })
    expect(actions).toEqual([EMessageAction.Copy, EMessageAction.ReadAloud])
  })

  it('hides Read aloud while streaming', () => {
    const actions = messageActionsOf({
      row: { ...(row as object), streaming: true } as never,
      queued: false,
      readAloud: true,
      rewindPoints: undefined,
      summarisePoints: undefined,
    })
    expect(actions).toEqual([])
  })

  it('keeps the sentence keyer wired to the core splitter', () => {
    const key = createSpeechKeyer().prose(splitSentences('One. Two.')[1] as string)
    expect(key).toStartWith('s:two.#0')
  })
})
