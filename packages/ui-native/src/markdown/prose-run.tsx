import { Text } from '../text'
import { ETextTone, RELAXED_LEADING } from '../text-style'
import { EMdBlock } from './parse'
import type { ProseBlock } from './runs'
import type { IMarkdownSources } from './sources'
import { Spans } from './spans'
import { BODY, FALLBACK_HEADING, HEADINGS, type IInlineStyle, styles } from './styles'

export const proseStyleOf = ({
  block,
  tone,
}: {
  block: ProseBlock
  tone: ETextTone
}): IInlineStyle => {
  if (block.type === EMdBlock.Paragraph) return { ...BODY, tone }
  const heading = HEADINGS[block.level - 1] ?? FALLBACK_HEADING
  return { ...heading, uppercase: block.level === 6 }
}

const ProseLine = ({
  block,
  tone,
  selectable,
  last,
  sources,
}: {
  block: ProseBlock
  tone: ETextTone
  selectable: boolean
  last: boolean
  sources?: IMarkdownSources | undefined
}) => {
  const style = proseStyleOf({ block, tone })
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
        <Spans spans={block.spans} style={style} selectable={selectable} sources={sources} />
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
  tone = ETextTone.Foreground,
  selectable,
  sources,
}: {
  blocks: readonly ProseBlock[]
  tone?: ETextTone
  selectable: boolean
  sources?: IMarkdownSources | undefined
}) => (
  <Text
    size={BODY.size}
    tone={tone}
    weight={BODY.weight}
    leading={BODY.leading ?? RELAXED_LEADING}
    selectable={selectable}
  >
    {blocks.map((block, index) => (
      <ProseLine
        key={`${block.type}-${index}`}
        block={block}
        tone={tone}
        selectable={selectable}
        last={index === blocks.length - 1}
        sources={sources}
      />
    ))}
  </Text>
)
