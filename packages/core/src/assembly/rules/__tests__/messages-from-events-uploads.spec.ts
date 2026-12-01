import { describe, expect, it } from 'bun:test'

import { EMessageOrigin } from '../../../events/body'
import { EUploadState } from '../../../uploads/placement'
import type { Assembled } from '../../assembled'
import { agentSaidAs, contextFor, log, operatorSaidAs } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

const PDF = {
  uploadId: 'u1',
  pathname: 'composer-uploads/user/u1/spec.pdf',
  name: 'spec.pdf',
  size: 12595,
  mediaType: 'application/pdf',
}

const textsOf = ({
  uploads,
  via,
  sender,
  placements,
}: {
  uploads?: (typeof PDF)[]
  via?: EMessageOrigin
  sender?: { session: string }
  placements?: Map<
    string,
    { state: EUploadState.Ready; path: string } | { state: EUploadState.Missing }
  >
}): string[] => {
  const base = contextFor({
    events: log([
      {
        type: 'user-said',
        text: 'read it',
        ...(uploads ? { uploads } : {}),
        ...(via === undefined ? {} : { via }),
        ...(sender === undefined ? {} : { sender }),
      },
    ]),
  })
  const ctx = placements === undefined ? base : { ...base, uploads: placements }
  const content = messagesFromEvents()(empty, ctx).messages[0]?.message.content
  return (content ?? []).flatMap((part) => (part.type === 'text' ? [part.text] : []))
}

describe('a message with uploads', () => {
  it('lists the absolute path, size and type after the words', () => {
    const texts = textsOf({
      uploads: [PDF],
      placements: new Map([['u1', { state: EUploadState.Ready, path: '/s/uploads/u1/spec.pdf' }]]),
    })

    expect(texts[0]).toEqual(operatorSaidAs('read it'))
    expect(texts[1]).toContain('source="uploads"')
    expect(texts[1]).toContain(
      'The operator attached these files:\n- /s/uploads/u1/spec.pdf (12.3 KB, application/pdf)',
    )
  })

  it('says a missing file is no longer available', () => {
    const texts = textsOf({
      uploads: [PDF],
      placements: new Map([['u1', { state: EUploadState.Missing }]]),
    })

    expect(texts[1]).toContain('- spec.pdf: no longer available')
  })

  it('falls back to the relative path without a placement', () => {
    expect(textsOf({ uploads: [PDF] })[1]).toContain('- uploads/u1/spec.pdf (12.3 KB')
  })

  it('adds no block without uploads', () => {
    expect(textsOf({})).toHaveLength(1)
  })
})

describe('a message carrying a stored picture', () => {
  const HASH = 'c'.repeat(64)

  const media = {
    media: { hash: HASH, mediaType: 'image/png' as const, size: 9, width: 4, height: 3 },
    source: 'shot.png',
  }

  const textsOf = (
    placements?: Map<
      string,
      { state: EUploadState.Ready; path: string } | { state: EUploadState.Missing }
    >,
  ) => {
    const base = contextFor({ events: log([{ type: 'user-said', text: 'look', media: [media] }]) })
    const ctx = placements === undefined ? base : { ...base, uploads: placements }
    const content = messagesFromEvents()(empty, ctx).messages[0]?.message.content
    return (content ?? []).flatMap((part) => (part.type === 'text' ? [part.text] : []))
  }

  it('names the file the sandbox holds it at, beside the picture the model is shown', () => {
    const texts = textsOf(
      new Map([[HASH, { state: EUploadState.Ready, path: `/s/uploads/${HASH}/shot.png` }]]),
    )

    expect(texts[1]).toContain('The operator attached these files:')
    expect(texts[1]).toContain(`- /s/uploads/${HASH}/shot.png (9 B, image/png)`)
  })

  it('says a picture it could not place is no longer available', () => {
    expect(textsOf(new Map([[HASH, { state: EUploadState.Missing }]]))[1]).toContain(
      '- shot.png: no longer available',
    )
  })
})

describe('files attached by an agent rather than the operator', () => {
  const placements = new Map([
    ['u1', { state: EUploadState.Ready, path: '/s/uploads/u1/spec.pdf' }],
  ])

  it('names the parent agent as the sender of the files', () => {
    const texts = textsOf({ uploads: [PDF], via: EMessageOrigin.ParentAgent, placements })

    expect(texts[0]).toEqual(agentSaidAs({ from: 'the parent agent', text: 'read it' }))
    expect(texts[1]).toContain('The sender attached these files:')
    expect(texts[1]).not.toContain('The operator attached these files:')
  })

  it('names a peer session as the sender of the files', () => {
    const texts = textsOf({
      uploads: [PDF],
      sender: { session: 'ses_2' },
      placements,
    })

    expect(texts[0]).toContain('<agent-said from="session ses_2">')
    expect(texts[1]).toContain('The sender attached these files:')
    expect(texts[1]).not.toContain('The operator attached these files:')
  })
})
