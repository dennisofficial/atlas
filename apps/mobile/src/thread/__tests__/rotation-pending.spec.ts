import { describe, expect, it } from 'bun:test'
import { EAuthor, EEntryKind } from '@dltech/atlas-client/transcript'

import { ENoticeTone, noticeFieldsOf } from '../notice-fields'

describe('the pending rotation on the phone', () => {
  it('renders the quiet line the client mapped', () => {
    const fields = noticeFieldsOf({
      entry: {
        kind: EEntryKind.RotationPending,
        author: EAuthor.Model,
        key: 'rotation-pending',
        text: 'context will rotate when 2 sub-agents finish',
      },
      now: 0,
    })

    expect(fields).toEqual({
      title: 'context will rotate when 2 sub-agents finish',
      body: '',
      tone: ENoticeTone.Quiet,
    })
  })
})
