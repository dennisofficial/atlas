import { EMdBlock, type MdBlock } from './parse'

export type ProseBlock = Extract<MdBlock, { type: EMdBlock.Paragraph | EMdBlock.Heading }>

export enum EMdPiece {
  Prose = 'prose',
  Block = 'block',
}

export type MdPiece =
  | { kind: EMdPiece.Prose; blocks: ProseBlock[] }
  | { kind: EMdPiece.Block; block: MdBlock }

const isProse = (block: MdBlock): block is ProseBlock =>
  block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading

export const piecesOf = ({
  blocks,
  joinProse,
}: {
  blocks: readonly MdBlock[]
  joinProse: boolean
}): MdPiece[] => {
  if (!joinProse) return blocks.map((block) => ({ kind: EMdPiece.Block, block }))
  const pieces: MdPiece[] = []
  for (const block of blocks) {
    const last = pieces.at(-1)
    if (!isProse(block)) {
      pieces.push({ kind: EMdPiece.Block, block })
      continue
    }
    if (last?.kind === EMdPiece.Prose) {
      last.blocks.push(block)
      continue
    }
    pieces.push({ kind: EMdPiece.Prose, blocks: [block] })
  }
  return pieces
}
