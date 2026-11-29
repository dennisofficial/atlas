import { memo, type ReactNode, useMemo } from 'react'
import { View } from 'react-native'

import { ETextTone } from '../text-style'
import { useTheme } from '../use-theme'
import { CodeBlock, List, Table } from './blocks'
import { EMdBlock, type MdBlock, isMermaidBlock, parseMarkdown } from './parse'
import { ProseRun, proseStyleOf } from './prose-run'
import { EMdPiece, piecesOf } from './runs'
import { Inline } from './spans'
import { BODY, type IInlineStyle, styles } from './styles'

export interface IRenderDiagramArgs {
  source: string
  closed: boolean
}

export interface IMarkdownProps {
  value: string
  selectable?: boolean
  breaks?: boolean
  tone?: ETextTone
  renderDiagram?: (args: IRenderDiagramArgs) => ReactNode
}

type RenderDiagram = ((args: IRenderDiagramArgs) => ReactNode) | undefined

const Block = ({
  block,
  selectable,
  tone,
  renderDiagram,
}: {
  block: MdBlock
  selectable: boolean
  tone: ETextTone
  renderDiagram: RenderDiagram
}) => {
  const theme = useTheme()
  const style: IInlineStyle = { ...BODY, tone }
  if (block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading) {
    return (
      <Inline spans={block.spans} selectable={selectable} style={proseStyleOf({ block, tone })} />
    )
  }
  if (block.type === EMdBlock.List) {
    return <List block={block} selectable={selectable} style={style} />
  }
  if (block.type === EMdBlock.Code) {
    if (renderDiagram !== undefined && isMermaidBlock(block)) {
      return <>{renderDiagram({ source: block.value, closed: block.closed })}</>
    }
    return <CodeBlock block={block} />
  }
  if (block.type === EMdBlock.Table) {
    return <Table block={block} selectable={selectable} style={style} />
  }
  if (block.type === EMdBlock.Rule) {
    return <View style={[styles.rule, { backgroundColor: theme.border }]} />
  }
  return (
    <View style={[styles.quote, { borderLeftColor: theme.border }]}>
      <Pieces
        blocks={block.blocks}
        selectable={selectable}
        tone={ETextTone.Muted}
        renderDiagram={renderDiagram}
      />
    </View>
  )
}

const Pieces = ({
  blocks,
  selectable,
  tone,
  renderDiagram,
}: {
  blocks: readonly MdBlock[]
  selectable: boolean
  tone: ETextTone
  renderDiagram: RenderDiagram
}) =>
  piecesOf({ blocks, joinProse: selectable }).map((piece, index) =>
    piece.kind === EMdPiece.Prose ? (
      <ProseRun key={`prose-${index}`} blocks={piece.blocks} tone={tone} selectable={selectable} />
    ) : (
      <Block
        key={`${piece.block.type}-${index}`}
        block={piece.block}
        selectable={selectable}
        tone={tone}
        renderDiagram={renderDiagram}
      />
    ),
  )

const MarkdownContent = ({
  value,
  selectable = false,
  breaks = false,
  tone = ETextTone.Foreground,
  renderDiagram,
}: IMarkdownProps) => {
  const blocks = useMemo(() => parseMarkdown(value, { breaks }), [value, breaks])
  return (
    <View style={styles.root}>
      <Pieces blocks={blocks} selectable={selectable} tone={tone} renderDiagram={renderDiagram} />
    </View>
  )
}

export const Markdown = memo(MarkdownContent)
