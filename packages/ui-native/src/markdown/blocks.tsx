import { StyleSheet, View } from 'react-native'

import { Text } from '../text'
import { EFontWeight, ETextRole, ETextTone, RELAXED_LEADING } from '../text-style'
import { useTheme } from '../use-theme'
import { Inline } from './spans'
import { listItemIndent, listTextLayout } from './layout'
import { EMdBlock, type MdBlock } from './parse'
import { type IMarkdownSources } from './sources'
import type { IMarkdownSpeech, ISpeechIndex } from './speech'
import { type IInlineStyle, styles } from './styles'

const List = ({
  block,
  selectable,
  style,
  sources,
  speech,
  speechIndex,
}: {
  block: Extract<MdBlock, { type: EMdBlock.List }>
  selectable: boolean
  style: IInlineStyle
  sources?: IMarkdownSources | undefined
  speech?: IMarkdownSpeech | undefined
  speechIndex?: ISpeechIndex | undefined
}) => (
  <View style={styles.list}>
    {block.items.map((item, index) => (
      <View
        key={`${item.depth}-${index}`}
        style={[styles.listRow, { paddingLeft: listItemIndent({ depth: item.depth }) }]}
      >
        <Text
          size={style.size}
          tone={ETextTone.Muted}
          leading={style.leading ?? RELAXED_LEADING}
          style={styles.marker}
        >
          {item.marker}
        </Text>
        <View style={[styles.listText, listTextLayout]}>
          <Inline
            spans={item.spans}
            selectable={selectable}
            style={style}
            sources={sources}
            speech={speech}
            sentences={speechIndex?.sentences.get(item)}
          />
        </View>
      </View>
    ))}
  </View>
)

const Table = ({
  block,
  selectable,
  style,
  sources,
}: {
  block: Extract<MdBlock, { type: EMdBlock.Table }>
  selectable: boolean
  style: IInlineStyle
  sources?: IMarkdownSources | undefined
}) => {
  const theme = useTheme()
  const header: IInlineStyle = { ...style, size: ETextRole.Xs, weight: EFontWeight.Semibold }
  const body: IInlineStyle = { ...style, size: ETextRole.Xs }
  const rows = [
    { cells: block.header, style: header },
    ...block.rows.map((cells) => ({ cells, style: body })),
  ]
  return (
    <View style={[styles.table, { borderColor: theme.border }]}>
      {rows.map((row, rowIndex) => (
        <View
          key={`row-${rowIndex}`}
          style={[
            styles.tableRow,
            {
              backgroundColor: rowIndex === 0 ? theme.muted : 'transparent',
              borderTopColor: theme.border,
              borderTopWidth: rowIndex === 0 ? 0 : StyleSheet.hairlineWidth,
            },
          ]}
        >
          {row.cells.map((cell, cellIndex) => (
            <View key={`cell-${cellIndex}`} style={styles.fill}>
              <Inline spans={cell} selectable={selectable} style={row.style} sources={sources} />
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

export { List, Table }
