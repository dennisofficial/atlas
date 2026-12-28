import { Text } from '../text'
import { RELAXED_LEADING } from '../text-style'
import { EMdBlock } from './parse'
import type { ProseBlock } from './runs'
import type { IMarkdownSources } from './sources'
import type { IMarkdownSpeech, ISpeechIndex } from './speech'
import { Inline } from './spans'
import { BODY, FALLBACK_HEADING, HEADINGS, type IInlineStyle, styles } from './styles'

export const proseStyleOf = ({
  block,
  body,
}: {
  block: ProseBlock
  body: IInlineStyle
}): IInlineStyle => {
  if (block.type === EMdBlock.Paragraph) return body
  const heading = HEADINGS[block.level - 1] ?? FALLBACK_HEADING
  const size = body.size === BODY.size ? heading.size : body.size
  return { ...heading, size, uppercase: block.level === 6 }
}

const ProseLine = ({
  block,
  body,
  selectable,
  last,
  sources,
  speech,
  speechIndex,
}: {
  block: ProseBlock
  body: IInlineStyle
  selectable: boolean
  last: boolean
  sources?: IMarkdownSources | undefined
  speech?: IMarkdownSpeech | undefined
  speechIndex?: ISpeechIndex | undefined
}) => {
  const style = proseStyleOf({ block, body })
  return (
    <>
      <Text
        size={style.size}
        tone={style.tone}
        weight={style.weight}
        leading={style.leading ?? RELAXED_LEADING}
        selectable={selectable}
        style={style.uppercase === true ? styles.uppercase : undefined}
      >
        <Inline
          spans={block.spans}
          style={style}
          selectable={selectable}
          sources={sources}
          speech={speech}
          sentences={speechIndex?.sentences.get(block)}
        />
        {last ? null : '\n'}
      </Text>
      {last ? null : (
        <Text selectable={selectable} style={styles.blockGap}>
          {'\n'}
        </Text>
      )}
    </>
  )
}

export const ProseRun = ({
  blocks,
  body,
  selectable,
  sources,
  speech,
  speechIndex,
}: {
  blocks: readonly ProseBlock[]
  body: IInlineStyle
  selectable: boolean
  sources?: IMarkdownSources | undefined
  speech?: IMarkdownSpeech | undefined
  speechIndex?: ISpeechIndex | undefined
}) => (
  <Text
    size={body.size}
    tone={body.tone}
    weight={body.weight}
    leading={body.leading ?? RELAXED_LEADING}
    selectable={selectable}
  >
    {blocks.map((block, index) => (
      <ProseLine
        key={`${block.type}-${index}`}
        block={block}
        body={body}
        selectable={selectable}
        last={index === blocks.length - 1}
        sources={sources}
        speech={speech}
        speechIndex={speechIndex}
      />
    ))}
  </Text>
)
