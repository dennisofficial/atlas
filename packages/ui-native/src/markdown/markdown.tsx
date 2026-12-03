import { memo, type ReactNode, useMemo } from 'react'
import { View } from 'react-native'

import { ETextTone } from '../text-style'
import { Text } from '../text'
import { useTheme } from '../use-theme'
import { List, Table } from './blocks'
import { CodeBlock } from './code-block'
import { EMdBlock, type MdBlock, isMermaidBlock, parseMarkdown } from './parse'
import { MdLinkPressContext } from './link-context'
import { ProseRun, proseStyleOf } from './prose-run'
import { EMdPiece, piecesOf } from './runs'
import type { IMarkdownSources } from './sources'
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
  sources?: IMarkdownSources
  onCopyCode?: (value: string) => void | Promise<void>
  onLinkPress?: (href: string) => boolean
}

type RenderDiagram = ((args: IRenderDiagramArgs) => ReactNode) | undefined

type CopyCode = ((value: string) => void | Promise<void>) | undefined

const Block = ({
  block,
  selectable,
  tone,
  renderDiagram,
  sources,
  onCopyCode,
}: {
  block: MdBlock
  selectable: boolean
  tone: ETextTone
  renderDiagram: RenderDiagram
  sources: IMarkdownSources | undefined
  onCopyCode: CopyCode
}) => {
  const theme = useTheme()
  const style: IInlineStyle = { ...BODY, tone }
  if (block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading) {
    return (
      <Inline
        spans={block.spans}
        selectable={selectable}
        style={proseStyleOf({ block, tone })}
        sources={sources}
      />
    )
  }
  if (block.type === EMdBlock.Math) {
    const rendered = sources?.math?.({ source: block.value, display: true })
    if (rendered !== undefined) return <>{rendered}</>
    return (
      <Text size={BODY.size} tone={tone} selectable={selectable}>
        {`$$${block.value}$$`}
      </Text>
    )
  }
  if (block.type === EMdBlock.List) {
    return <List block={block} selectable={selectable} style={style} sources={sources} />
  }
  if (block.type === EMdBlock.Code) {
    if (renderDiagram !== undefined && isMermaidBlock(block)) {
      return <>{renderDiagram({ source: block.value, closed: block.closed })}</>
    }
    return <CodeBlock block={block} onCopy={onCopyCode} />
  }
  if (block.type === EMdBlock.Table) {
    return <Table block={block} selectable={selectable} style={style} sources={sources} />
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
        sources={sources}
        onCopyCode={onCopyCode}
      />
    </View>
  )
}

const Pieces = ({
  blocks,
  selectable,
  tone,
  renderDiagram,
  sources,
  onCopyCode,
}: {
  blocks: readonly MdBlock[]
  selectable: boolean
  tone: ETextTone
  renderDiagram: RenderDiagram
  sources: IMarkdownSources | undefined
  onCopyCode: CopyCode
}) =>
  piecesOf({ blocks, joinProse: selectable }).map((piece, index) => {
    if (piece.kind === EMdPiece.Image) {
      const rendered = sources?.image?.({ source: piece.source, alt: piece.alt })
      return (
        <Text key={`image-${index}`} size={BODY.size} tone={tone} selectable={selectable}>
          {rendered ?? piece.alt}
        </Text>
      )
    }
    return piece.kind === EMdPiece.Prose ? (
      <ProseRun
        key={`prose-${index}`}
        blocks={piece.blocks}
        tone={tone}
        selectable={selectable}
        sources={sources}
      />
    ) : (
      <Block
        key={`${piece.block.type}-${index}`}
        block={piece.block}
        selectable={selectable}
        tone={tone}
        renderDiagram={renderDiagram}
        sources={sources}
        onCopyCode={onCopyCode}
      />
    )
  })

const MarkdownContent = ({
  value,
  selectable = false,
  breaks = false,
  tone = ETextTone.Foreground,
  renderDiagram,
  sources,
  onCopyCode,
  onLinkPress,
}: IMarkdownProps) => {
  const blocks = useMemo(
    () => parseMarkdown(value, { breaks, isCaptured: sources?.isCaptured }),
    [value, breaks, sources?.isCaptured],
  )
  return (
    <MdLinkPressContext.Provider value={onLinkPress}>
      <View style={styles.root}>
        <Pieces
          blocks={blocks}
          selectable={selectable}
          tone={tone}
          renderDiagram={renderDiagram}
          sources={sources}
          onCopyCode={onCopyCode}
        />
      </View>
    </MdLinkPressContext.Provider>
  )
}

export const Markdown = memo(MarkdownContent)
