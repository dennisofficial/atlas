import { describe, expect, it } from 'bun:test'

import type { Assembled, AssembledMessage } from '../../assembled'
import { toEventId } from '../../../events/ids'
import type { ImagePart } from '../../../message/parts'
import { contextFor, log } from '../../__tests__/log-fixture'
import {
  IMAGE_DROP_BATCH,
  MAX_IMAGE_BLOCKS,
  corruptImagesDropped,
  imagesInContext,
} from '../images'

const png = ({ width, height }: { width: number; height: number }): string => {
  const bytes = new Uint8Array(24)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  bytes.set([width >>> 24, (width >>> 16) & 0xff, (width >>> 8) & 0xff, width & 0xff], 16)
  bytes.set([height >>> 24, (height >>> 16) & 0xff, (height >>> 8) & 0xff, height & 0xff], 20)

  return btoa(String.fromCharCode(...bytes))
}

const shot = (index: number): ImagePart => ({
  type: 'image',
  bytes: { kind: 'inline', data: png({ width: 1024 + index, height: 768 }) },
  mediaType: 'image/png',
})

const origin = (seq: number): AssembledMessage['origin'] => ({
  eventId: toEventId(`event-${seq}`),
  seq,
})

const shownByUser = (index: number): AssembledMessage => ({
  message: { role: 'user', content: [{ type: 'text', text: `look ${index}` }, shot(index)] },
  origin: origin(index + 1),
})

const readByTool = (index: number): AssembledMessage => ({
  message: {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolCallId: `call-${index}`,
        toolName: 'read',
        output: { type: 'content', value: [{ type: 'text', text: 'shot.png' }, shot(index)] },
      },
    ],
  },
  origin: origin(index + 1),
})

const assembledOf = (messages: readonly AssembledMessage[]): Assembled => ({
  system: [],
  messages,
})

const ctx = contextFor({ events: log([]) })

const partsOf = (assembled: Assembled): readonly string[] =>
  assembled.messages.flatMap((entry) =>
    entry.message.content.flatMap((part) => {
      if (part.type === 'image') return ['image']
      if (part.type === 'media') return ['media']
      if (part.type === 'text') return [part.text]
      if (part.type === 'tool-result' && part.output.type === 'content') {
        return part.output.value.map((inner) => {
          if (inner.type === 'image') return 'image'
          if (inner.type === 'file') return 'file'
          if (inner.type === 'media') return 'media'
          return inner.text
        })
      }
      return []
    }),
  )

const textAt = ({ assembled, index }: { assembled: Assembled; index: number }): string => {
  const part = assembled.messages[index]?.message.content[1]
  return part !== undefined && part.type === 'text' ? part.text : ''
}

describe('imagesInContext', () => {
  const manyShownByUser = (count: number): readonly AssembledMessage[] =>
    Array.from({ length: count }, (_, index) => shownByUser(index))

  it('honours every image of a ten-image message, because that is what attaching them asked for', () => {
    const input = assembledOf([
      {
        message: {
          role: 'user',
          content: [
            { type: 'text', text: 'review these ten' },
            ...Array.from({ length: 10 }, (_, index) => shot(index)),
          ],
        },
        origin: origin(1),
      },
    ])

    const parts = partsOf(imagesInContext()(input, ctx))

    expect(parts.filter((part) => part === 'image').length).toBe(10)
    expect(parts.filter((part) => part.startsWith('[image dropped'))).toEqual([])
  })

  it('leaves a thread alone all the way up to the block limit', () => {
    const input = assembledOf(manyShownByUser(MAX_IMAGE_BLOCKS))

    expect(imagesInContext()(input, ctx)).toBe(input)
  })

  const keptAndDropped = (count: number) => {
    const parts = partsOf(imagesInContext()(assembledOf(manyShownByUser(count)), ctx))
    return {
      kept: parts.filter((part) => part === 'image').length,
      dropped: parts.filter((part) => part.startsWith('[image dropped')).length,
    }
  }

  it('retires a whole batch of the oldest once the block limit is passed', () => {
    const input = assembledOf(manyShownByUser(MAX_IMAGE_BLOCKS + 1))

    const parts = partsOf(imagesInContext()(input, ctx))

    expect(keptAndDropped(MAX_IMAGE_BLOCKS + 1)).toEqual({ kept: 11, dropped: IMAGE_DROP_BATCH })
    expect(parts.slice(0, 2 * IMAGE_DROP_BATCH).filter((part) => part === 'image')).toEqual([])
    expect(parts.slice(2 * IMAGE_DROP_BATCH).filter((part) => part.startsWith('[image'))).toEqual(
      [],
    )
  })

  it('retires the next batch only once the kept images pass the limit again', () => {
    expect(keptAndDropped(MAX_IMAGE_BLOCKS + IMAGE_DROP_BATCH)).toEqual({
      kept: MAX_IMAGE_BLOCKS,
      dropped: IMAGE_DROP_BATCH,
    })
    expect(keptAndDropped(MAX_IMAGE_BLOCKS + IMAGE_DROP_BATCH + 1)).toEqual({
      kept: 11,
      dropped: 2 * IMAGE_DROP_BATCH,
    })
  })

  it('keeps the earlier messages byte-identical while new images arrive inside one batch', () => {
    for (let count = MAX_IMAGE_BLOCKS + 1; count < MAX_IMAGE_BLOCKS + IMAGE_DROP_BATCH; count++) {
      const before = imagesInContext()(assembledOf(manyShownByUser(count)), ctx)
      const after = imagesInContext()(assembledOf(manyShownByUser(count + 1)), ctx)

      expect(after.messages.slice(0, count)).toEqual([...before.messages])
    }
  })

  it('keeps exactly the newest image under a limit of one, since a batch never exceeds the limit', () => {
    const input = assembledOf(manyShownByUser(MAX_IMAGE_BLOCKS + 5))

    const parts = partsOf(imagesInContext({ limit: 1 })(input, ctx))

    expect(parts.filter((part) => part === 'image').length).toBe(1)
    expect(parts.at(-1)).toBe('image')
  })

  it('retires every image under a limit of zero', () => {
    const input = assembledOf(manyShownByUser(3))

    const parts = partsOf(imagesInContext({ limit: 0 })(input, ctx))

    expect(parts.filter((part) => part === 'image')).toEqual([])
    expect(parts.filter((part) => part.startsWith('[image dropped')).length).toBe(3)
  })

  it('drops the oldest and never the newest, whatever order the log put them in', () => {
    const input = assembledOf([0, 1, 2].map(shownByUser))

    const output = imagesInContext({ limit: 1 })(input, ctx)

    expect(partsOf(output)).toEqual([
      'look 0',
      '[image dropped from context: image/png 1024×768]',
      'look 1',
      '[image dropped from context: image/png 1025×768]',
      'look 2',
      'image',
    ])
  })

  it('names the media type and the dimensions, so the model knows what it can read again', () => {
    const input = assembledOf([shownByUser(0), shownByUser(1)])

    const output = imagesInContext({ limit: 1 })(input, ctx)

    expect(textAt({ assembled: output, index: 0 })).toBe(
      '[image dropped from context: image/png 1024×768]',
    )
  })

  it('names the file it came from, so the description is something the model can act on', () => {
    const fromDisk: AssembledMessage = {
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'look' },
          { ...shot(0), source: 'docs/login.png' },
        ],
      },
      origin: origin(1),
    }

    const output = imagesInContext({ limit: 0 })(assembledOf([fromDisk]), ctx)

    expect(textAt({ assembled: output, index: 0 })).toBe(
      '[image dropped from context: docs/login.png · image/png 1024×768]',
    )
  })

  it('counts an image a tool returned toward the same limit as one the user pasted', () => {
    const input = assembledOf([readByTool(0), readByTool(1), shownByUser(2)])

    const output = imagesInContext({ limit: 1 })(input, ctx)

    expect(partsOf(output)).toEqual([
      'shot.png',
      '[image dropped from context: image/png 1024×768]',
      'shot.png',
      '[image dropped from context: image/png 1025×768]',
      'look 2',
      'image',
    ])
  })

  it('is a no-op on a thread that never carried an image', () => {
    const input = assembledOf([
      { message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, origin: origin(1) },
    ])

    expect(imagesInContext({ limit: 0 })(input, ctx)).toBe(input)
  })

  it('stops sending the pixels of what it retired', () => {
    const input = assembledOf(manyShownByUser(MAX_IMAGE_BLOCKS + 20))
    const imagesIn = (assembled: Assembled): number =>
      partsOf(assembled).filter((part) => part === 'image').length

    expect(imagesIn(imagesInContext()(input, ctx))).toBeLessThan(imagesIn(input))
  })

  it('keeps the description when the bytes carry no readable header', () => {
    const unreadable: AssembledMessage = {
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'look' },
          {
            type: 'image',
            bytes: { kind: 'inline', data: 'bm90IGFuIGltYWdl' },
            mediaType: 'image/png',
          },
        ],
      },
      origin: origin(1),
    }

    const output = imagesInContext({ limit: 0 })(assembledOf([unreadable]), ctx)

    expect(textAt({ assembled: output, index: 0 })).toBe('[image dropped from context: image/png]')
  })
})

describe('corruptImagesDropped', () => {
  const corruptJpeg = (): string => {
    const bytes = new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xdb,
      0x00,
      0x83,
      ...Array.from({ length: 129 }, () => 0x06),
      0xff,
      0xc0,
      0x00,
      0x11,
      0x08,
      0x00,
      0x50,
      0x00,
      0x78,
      0x03,
    ])
    return btoa(String.fromCharCode(...bytes))
  }

  const readCorrupt = (): AssembledMessage => ({
    message: {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 'call-corrupt',
          toolName: 'read',
          output: {
            type: 'content',
            value: [
              { type: 'text', text: 'shot.jpg' },
              {
                type: 'image',
                bytes: { kind: 'inline', data: corruptJpeg() },
                mediaType: 'image/jpeg',
                source: 'shot.jpg',
              },
            ],
          },
        },
      ],
    },
    origin: origin(1),
  })

  it('replaces a corrupt image part with a description, so the next turn stops re-sending it', () => {
    const output = corruptImagesDropped()(assembledOf([readCorrupt()]), ctx)

    const parts = partsOf(output)
    expect(parts.filter((part) => part === 'image')).toEqual([])
    expect(parts.some((part) => part.startsWith('[image dropped from context: shot.jpg'))).toBe(
      true,
    )
  })

  it('leaves a valid image part alone', () => {
    const input = assembledOf([shownByUser(0)])

    const output = corruptImagesDropped()(input, ctx)

    expect(output).toBe(input)
  })

  it('leaves a thread without images untouched', () => {
    const input = assembledOf([
      { message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, origin: origin(1) },
    ])

    expect(corruptImagesDropped()(input, ctx)).toBe(input)
  })
})
