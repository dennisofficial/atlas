import { memo, type ReactNode, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { ETextRole, ETextTone } from '../text-style'
import { Text } from '../text'
import { useTheme } from '../use-theme'
import { List, Table } from './blocks'
import { CodeBlock } from './code-block'
import { KpiFenceOr, KpiStreamingContext } from './kpi-fence'
import { EMdBlock, type MdBlock, isMermaidBlock, parseMarkdown } from './parse'
import { MdLinkPressContext } from './link-context'
import { ProseRun, proseStyleOf } from './prose-run'
import { EMdPiece, piecesOf } from './runs'
import type { IMarkdownSources } from './sources'
import { type IMarkdownSpeech, type ISpeechIndex, speechIndexOf } from './speech'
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
  compact?: boolean
  tone?: ETextTone
  renderDiagram?: (args: IRenderDiagramArgs) => ReactNode
  sources?: IMarkdownSources
  onCopyCode?: (value: string) => void | Promise<void>
  onLinkPress?: (href: string) => boolean
  speech?: IMarkdownSpeech
  streaming?: boolean
}

type RenderDiagram = ((args: IRenderDiagramArgs) => ReactNode) | undefined

type CopyCode = ((value: string) => void | Promise<void>) | undefined

const Skipped = ({ active, children }: { active: boolean; children: ReactNode }) => {
  const theme = useTheme()
  if (!active) return <>{children}</>
  return (
    <View style={[styles.skipped, { borderColor: theme.primary, backgroundColor: theme.muted }]}>
      {children}
      <Text size={ETextRole.Xs} tone={ETextTone.Primary} style={skippedStyles.badge}>
        Skipped
      </Text>
    </View>
  )
}

const Block = ({
  block,
  selectable,
  body,
  renderDiagram,
  sources,
  onCopyCode,
  speech,
  speechIndex,
}: {
  block: MdBlock
  selectable: boolean
  body: IInlineStyle
  renderDiagram: RenderDiagram
  sources: IMarkdownSources | undefined
  onCopyCode: CopyCode
  speech: IMarkdownSpeech | undefined
  speechIndex: ISpeechIndex | undefined
}) => {
  const theme = useTheme()
  if (block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading) {
    return (
      <Inline
        spans={block.spans}
        selectable={selectable}
        style={proseStyleOf({ block, body })}
        sources={sources}
        speech={speech}
        sentences={speechIndex?.sentences.get(block)}
      />
    )
  }
  if (block.type === EMdBlock.Math) {
    const rendered = sources?.math?.({ source: block.value, display: true })
    if (rendered !== undefined) return <>{rendered}</>
    return (
      <Text size={body.size} tone={body.tone} selectable={selectable}>
        {`$$${block.value}$$`}
      </Text>
    )
  }
  if (block.type === EMdBlock.List) {
    return (
      <List
        block={block}
        selectable={selectable}
        style={body}
        sources={sources}
        speech={speech}
        speechIndex={speechIndex}
      />
    )
  }
  const skipped = speech !== undefined && speechIndex?.blocks.get(block) === speech.activeKey
  if (block.type === EMdBlock.Code) {
    if (renderDiagram !== undefined && isMermaidBlock(block)) {
      return (
        <Skipped active={skipped}>
          {renderDiagram({ source: block.value, closed: block.closed })}
        </Skipped>
      )
    }
    return (
      <Skipped active={skipped}>
        <KpiFenceOr block={block}>
          <CodeBlock block={block} onCopy={onCopyCode} />
        </KpiFenceOr>
      </Skipped>
    )
  }
  if (block.type === EMdBlock.Table) {
    return (
      <Skipped active={skipped}>
        <Table block={block} selectable={selectable} style={body} sources={sources} />
      </Skipped>
    )
  }
  if (block.type === EMdBlock.Rule) {
    return <View style={[styles.rule, { backgroundColor: theme.border }]} />
  }
  return (
    <View style={[styles.quote, { borderLeftColor: theme.border }]}>
      <Pieces
        blocks={block.blocks}
        selectable={selectable}
        body={{ ...body, tone: ETextTone.Muted }}
        renderDiagram={renderDiagram}
        sources={sources}
        onCopyCode={onCopyCode}
        speech={speech}
        speechIndex={speechIndex}
      />
    </View>
  )
}

const Pieces = ({
  blocks,
  selectable,
  body,
  renderDiagram,
  sources,
  onCopyCode,
  speech,
  speechIndex,
}: {
  blocks: readonly MdBlock[]
  selectable: boolean
  body: IInlineStyle
  renderDiagram: RenderDiagram
  sources: IMarkdownSources | undefined
  onCopyCode: CopyCode
  speech: IMarkdownSpeech | undefined
  speechIndex: ISpeechIndex | undefined
}) =>
  piecesOf({ blocks, joinProse: selectable }).map((piece, index) => {
    if (piece.kind === EMdPiece.Image) {
      const args = { source: piece.source, alt: piece.alt }
      const picture = sources?.picture?.(args)
      if (picture !== undefined) return <View key={`image-${index}`}>{picture}</View>
      const rendered = sources?.image?.(args)
      return (
        <Text key={`image-${index}`} size={body.size} tone={body.tone} selectable={selectable}>
          {rendered ?? piece.alt}
        </Text>
      )
    }
    return piece.kind === EMdPiece.Prose ? (
      <ProseRun
        key={`prose-${index}`}
        blocks={piece.blocks}
        body={body}
        selectable={selectable}
        sources={sources}
        speech={speech}
        speechIndex={speechIndex}
      />
    ) : (
      <Block
        key={`${piece.block.type}-${index}`}
        block={piece.block}
        selectable={selectable}
        body={body}
        renderDiagram={renderDiagram}
        sources={sources}
        onCopyCode={onCopyCode}
        speech={speech}
        speechIndex={speechIndex}
      />
    )
  })

const MarkdownContent = ({
  value,
  selectable = false,
  breaks = false,
  compact = false,
  tone = ETextTone.Foreground,
  renderDiagram,
  sources,
  onCopyCode,
  onLinkPress,
  speech,
  streaming = false,
}: IMarkdownProps) => {
  const blocks = useMemo(
    () => parseMarkdown(value, { breaks, isCaptured: sources?.isCaptured }),
    [value, breaks, sources?.isCaptured],
  )
  const split = speech?.split
  const createKeyer = speech?.createKeyer
  const speechIndex = useMemo(
    () =>
      split === undefined || createKeyer === undefined
        ? undefined
        : speechIndexOf(blocks, {
            activeKey: null,
            isDone: () => false,
            onPressKey: () => undefined,
            split,
            createKeyer,
          }),
    [blocks, split, createKeyer],
  )
  return (
    <MdLinkPressContext.Provider value={onLinkPress}>
      <KpiStreamingContext.Provider value={streaming}>
        <View style={styles.root}>
          <Pieces
            blocks={blocks}
            selectable={selectable}
            body={{ ...BODY, tone, size: compact ? ETextRole.Sm : BODY.size }}
            renderDiagram={renderDiagram}
            sources={sources}
            onCopyCode={onCopyCode}
            speech={speech}
            speechIndex={speechIndex}
          />
        </View>
      </KpiStreamingContext.Provider>
    </MdLinkPressContext.Provider>
  )
}

const skippedStyles = StyleSheet.create({
  badge: { paddingHorizontal: 2 },
})

export const Markdown = memo(MarkdownContent)
