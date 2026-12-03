import { describe, expect, test } from 'bun:test'

import { EMdBlock, EMdSpan, parseMarkdown } from '../markdown/parse'
import { EMdPiece, piecesOf } from '../markdown/runs'

const SOURCE = [
  '# Title',
  '',
  'First paragraph.',
  '',
  'Second paragraph.',
  '',
  '- item',
  '',
  'After the list.',
  '',
  '```ts',
  'const a = 1',
  '```',
  '',
  '## Next',
  '',
  'Closing words.',
].join('\n')

const shapeOf = (joinProse: boolean) =>
  piecesOf({ blocks: parseMarkdown(SOURCE), joinProse }).map((piece) =>
    piece.kind === EMdPiece.Prose
      ? piece.blocks.map((block) => block.type)
      : piece.kind === EMdPiece.Image
        ? EMdPiece.Image
        : piece.block.type,
  )

describe('piecesOf', () => {
  test('joins consecutive paragraphs and headings into one selectable run', () => {
    expect(shapeOf(true)).toEqual([
      [EMdBlock.Heading, EMdBlock.Paragraph, EMdBlock.Paragraph],
      EMdBlock.List,
      [EMdBlock.Paragraph],
      EMdBlock.Code,
      [EMdBlock.Heading, EMdBlock.Paragraph],
    ])
  })

  test('keeps one piece per block when prose is not joined', () => {
    expect(shapeOf(false)).toEqual([
      EMdBlock.Heading,
      EMdBlock.Paragraph,
      EMdBlock.Paragraph,
      EMdBlock.List,
      EMdBlock.Paragraph,
      EMdBlock.Code,
      EMdBlock.Heading,
      EMdBlock.Paragraph,
    ])
  })

  test('turns a message of plain paragraphs into a single run', () => {
    const pieces = piecesOf({ blocks: parseMarkdown('a\n\nb\n\nc'), joinProse: true })
    expect(pieces).toHaveLength(1)
    expect(pieces[0]?.kind).toBe(EMdPiece.Prose)
  })
})

describe('images leave the prose run', () => {
  test('an image splits the paragraph around it', () => {
    expect(piecesOf({ blocks: parseMarkdown('see ![chart](u) here'), joinProse: true })).toEqual([
      {
        kind: EMdPiece.Prose,
        blocks: [{ type: EMdBlock.Paragraph, spans: [{ type: EMdSpan.Text, value: 'see ' }] }],
      },
      { kind: EMdPiece.Image, source: 'u', alt: 'chart' },
      {
        kind: EMdPiece.Prose,
        blocks: [{ type: EMdBlock.Paragraph, spans: [{ type: EMdSpan.Text, value: ' here' }] }],
      },
    ])
  })

  test('a paragraph of only an image is one image piece', () => {
    expect(piecesOf({ blocks: parseMarkdown('![chart](u)'), joinProse: true })).toEqual([
      { kind: EMdPiece.Image, source: 'u', alt: 'chart' },
    ])
  })

  test('prose does not join across an image', () => {
    const pieces = piecesOf({
      blocks: parseMarkdown('before\n\n![chart](u)\n\nafter'),
      joinProse: true,
    })
    expect(pieces.map((piece) => piece.kind)).toEqual([
      EMdPiece.Prose,
      EMdPiece.Image,
      EMdPiece.Prose,
    ])
  })

  test('an image keeps its own piece when prose is not joined', () => {
    const pieces = piecesOf({ blocks: parseMarkdown('see ![chart](u)'), joinProse: false })
    expect(pieces.map((piece) => piece.kind)).toEqual([EMdPiece.Block, EMdPiece.Image])
  })
})
