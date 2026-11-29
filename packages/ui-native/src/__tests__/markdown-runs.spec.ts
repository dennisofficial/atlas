import { describe, expect, test } from 'bun:test'

import { EMdBlock, parseMarkdown } from '../markdown/parse'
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
    piece.kind === EMdPiece.Prose ? piece.blocks.map((block) => block.type) : piece.block.type,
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
