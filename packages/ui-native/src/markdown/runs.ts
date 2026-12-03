import { EMdBlock, EMdSpan, type MdBlock, type MdSpan } from './parse'

export type ProseBlock = Extract<MdBlock, { type: EMdBlock.Paragraph | EMdBlock.Heading }>

export enum EMdPiece {
  Prose = 'prose',
  Block = 'block',
  Image = 'image',
}

export type MdPiece =
  | { kind: EMdPiece.Prose; blocks: ProseBlock[] }
  | { kind: EMdPiece.Block; block: MdBlock }
  | { kind: EMdPiece.Image; source: string; alt: string }

const isProse = (block: MdBlock): block is ProseBlock =>
  block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading

const withSpans = ({ block, spans }: { block: ProseBlock; spans: MdSpan[] }): ProseBlock =>
  block.type === EMdBlock.Heading
    ? { type: EMdBlock.Heading, level: block.level, spans }
    : { type: EMdBlock.Paragraph, spans }

type ProseSegment = { kind: EMdPiece.Prose; blocks: ProseBlock[] }
type Segment = ProseSegment | { kind: EMdPiece.Image; source: string; alt: string }

const segmentsOf = (block: ProseBlock): Segment[] => {
  const segments: Segment[] = []
  let run: MdSpan[] = []
  const flush = () => {
    if (run.length === 0) return
    segments.push({ kind: EMdPiece.Prose, blocks: [withSpans({ block, spans: run })] })
    run = []
  }
  for (const span of block.spans) {
    if (span.type !== EMdSpan.Image) {
      run.push(span)
      continue
    }
    flush()
    segments.push({ kind: EMdPiece.Image, source: span.source, alt: span.alt })
  }
  flush()
  return segments
}

export const piecesOf = ({
  blocks,
  joinProse,
}: {
  blocks: readonly MdBlock[]
  joinProse: boolean
}): MdPiece[] => {
  const pieces: MdPiece[] = []
  for (const block of blocks) {
    if (!isProse(block)) {
      pieces.push({ kind: EMdPiece.Block, block })
      continue
    }
    for (const segment of segmentsOf(block)) {
      if (segment.kind === EMdPiece.Image) {
        pieces.push(segment)
        continue
      }
      const last = pieces.at(-1)
      if (joinProse && last?.kind === EMdPiece.Prose) {
        last.blocks.push(...segment.blocks)
        continue
      }
      const [first] = segment.blocks
      if (first === undefined) continue
      pieces.push(joinProse ? segment : { kind: EMdPiece.Block, block: first })
    }
  }
  return pieces
}
