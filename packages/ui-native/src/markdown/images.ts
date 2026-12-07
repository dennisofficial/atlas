import { EMdSpan, type MdSpan } from './inline'
import { EMdBlock, type MdBlock } from './md-block'
import { parseMarkdown } from './parse'

export type MarkdownImage = { source: string; alt: string }

const spanImagesOf = (spans: readonly MdSpan[]): MarkdownImage[] =>
  spans.flatMap((span): MarkdownImage[] => {
    if (span.type === EMdSpan.Image) return [{ source: span.source, alt: span.alt }]
    if ('children' in span) return spanImagesOf(span.children)
    return []
  })

const blockImagesOf = (block: MdBlock): MarkdownImage[] => {
  switch (block.type) {
    case EMdBlock.Paragraph:
    case EMdBlock.Heading:
      return spanImagesOf(block.spans)
    case EMdBlock.List:
      return block.items.flatMap((item) => spanImagesOf(item.spans))
    case EMdBlock.Quote:
      return block.blocks.flatMap(blockImagesOf)
    case EMdBlock.Table:
      return [...block.header, ...block.rows.flat()].flatMap(spanImagesOf)
    default:
      return []
  }
}

export const markdownImagesOf = (text: string): MarkdownImage[] =>
  parseMarkdown(text).flatMap(blockImagesOf)
