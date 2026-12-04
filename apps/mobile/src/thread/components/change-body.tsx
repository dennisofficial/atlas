import { type EditBody, EEditBody } from '@dltech/atlas-client/transcript'
import type { ICodeToken } from '@dltech/atlas-ui/lib/highlight-tokens'
import { diffSides, placeHighlighted } from '@dltech/atlas-ui/lib/diff-sides'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'
import { radius, space, type SemanticTheme } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  ETextRole,
  ETextTone,
  RELAXED_LEADING,
  shouldHighlight,
  Text,
  useCodeHighlight,
  useIsDark,
  useTheme,
} from '@dltech/atlas-ui-native'
import { EDiffLine } from '@dltech/atlas-core'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import {
  changeRowsOf,
  DIFF_ROW_CAP,
  GUTTER_INSET,
  gutterWidthOf,
  MINUS,
  sideLinesOf,
  type ChangeRow,
} from './change-rows'

type DiffBodyProps = Extract<EditBody, { kind: EEditBody.Diff }>

const backgroundOf = (kind: EDiffLine, theme: SemanticTheme): string | undefined => {
  if (kind === EDiffLine.Added) return theme.diffAdd
  if (kind === EDiffLine.Removed) return theme.diffRemove
  if (kind === EDiffLine.Elision) return theme.diffBand
  return undefined
}

const signColourOf = (kind: EDiffLine, theme: SemanticTheme): string => {
  if (kind === EDiffLine.Added) return theme.diffAddForeground
  if (kind === EDiffLine.Removed) return theme.diffRemoveForeground
  return theme.diffGutter
}

const useDiffTokens = ({
  rows,
  path,
  dark,
}: {
  rows: readonly ChangeRow[]
  path: string
  dark: boolean
}): (readonly ICodeToken[] | null)[] | null => {
  const sides = useMemo(() => diffSides(sideLinesOf(rows)), [rows])
  const olderText = sides.older.texts.join('\n')
  const newerText = sides.newer.texts.join('\n')
  const language = languageOfPath(path) ?? undefined
  const highlightable =
    language !== undefined &&
    shouldHighlight({ closed: true, value: olderText }) &&
    shouldHighlight({ closed: true, value: newerText })
  const older = useCodeHighlight({ code: olderText, language, dark, highlightable })
  const newer = useCodeHighlight({ code: newerText, language, dark, highlightable })

  if (older === null || newer === null) return null
  return placeHighlighted({
    lineCount: rows.length,
    sides: [
      { side: sides.older, highlighted: older },
      { side: sides.newer, highlighted: newer },
    ],
  })
}

const CodeLine = ({
  text,
  tokens,
  color,
  italic,
}: {
  text: string
  tokens: readonly ICodeToken[] | null
  color: string
  italic?: boolean
}) => (
  <Text
    size={ETextRole.Xs}
    family={EFontFamily.Mono}
    leading={RELAXED_LEADING}
    color={color}
    selectable
    style={[styles.code, italic === true ? styles.italic : undefined]}
  >
    {tokens === null
      ? text
      : tokens.map((token, index) => (
          <Text
            key={index}
            size={ETextRole.Xs}
            family={EFontFamily.Mono}
            leading={RELAXED_LEADING}
            color={token.color ?? color}
            selectable
          >
            {token.text}
          </Text>
        ))}
  </Text>
)

const DiffRow = ({
  row,
  tokens,
  gutterWidth,
}: {
  row: ChangeRow
  tokens: readonly ICodeToken[] | null
  gutterWidth: number
}) => {
  const theme = useTheme()
  const gap = row.kind === EDiffLine.Elision

  return (
    <View style={[styles.row, { backgroundColor: backgroundOf(row.kind, theme) }]}>
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        leading={RELAXED_LEADING}
        color={theme.diffGutter}
        selectable
        numberOfLines={1}
        style={[styles.number, { width: gutterWidth }]}
      >
        {row.number}
      </Text>
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        leading={RELAXED_LEADING}
        color={signColourOf(row.kind, theme)}
        selectable
        style={styles.sign}
      >
        {row.sign}
      </Text>
      <CodeLine
        text={row.text}
        tokens={tokens}
        color={gap ? theme.mutedForeground : theme.foreground}
        italic={gap}
      />
    </View>
  )
}

const DiffHeader = ({ path, added, removed }: { path: string; added: number; removed: number }) => {
  const theme = useTheme()

  return (
    <View
      style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.muted }]}
    >
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        tone={ETextTone.Muted}
        numberOfLines={1}
        selectable
        style={styles.path}
      >
        {path}
      </Text>
      {added > 0 ? (
        <Text
          size={ETextRole.Xs}
          family={EFontFamily.Mono}
          color={theme.diffAddForeground}
          selectable
          style={styles.count}
        >
          {`+${added}`}
        </Text>
      ) : null}
      {removed > 0 ? (
        <Text
          size={ETextRole.Xs}
          family={EFontFamily.Mono}
          color={theme.diffRemoveForeground}
          selectable
          style={styles.count}
        >
          {`${MINUS}${removed}`}
        </Text>
      ) : null}
    </View>
  )
}

const DiffBody = ({ body, path }: { body: DiffBodyProps; path: string }) => {
  const theme = useTheme()
  const dark = useIsDark()
  const [all, setAll] = useState(false)
  const { rows, total, hidden } = useMemo(
    () => changeRowsOf(all ? { hunks: body.hunks } : { hunks: body.hunks, cap: DIFF_ROW_CAP }),
    [body.hunks, all],
  )
  const tokens = useDiffTokens({ rows, path, dark })
  const gutterWidth = gutterWidthOf(rows)
  const handleToggle = () => setAll(!all)

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <DiffHeader path={path} added={body.added} removed={body.removed} />
      <ScrollView
        scrollsToTop={false}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.lines}
        contentContainerStyle={styles.linesContent}
      >
        {rows.map((row, index) => (
          <DiffRow
            key={index}
            row={row}
            tokens={tokens?.[index] ?? null}
            gutterWidth={gutterWidth}
          />
        ))}
      </ScrollView>
      {all || hidden > 0 ? (
        <Pressable accessibilityRole="button" onPress={handleToggle} hitSlop={space(2)}>
          <Text size={ETextRole.Xs} tone={ETextTone.Primary}>
            {all ? 'Show fewer lines' : `Show all ${total} lines`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const DictatedBody = ({ body }: { body: Extract<EditBody, { kind: EEditBody.Content }> }) => {
  const theme = useTheme()
  const shown = body.text.split('\n').length
  const last = body.firstLine + shown - 1

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.card }]}>
      {body.total > shown ? (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {`Lines ${body.firstLine}–${last} of ${body.total}`}
        </Text>
      ) : null}
      <ScrollView
        scrollsToTop={false}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.linesContent}
      >
        <Text
          size={ETextRole.Xs}
          family={EFontFamily.Mono}
          leading={RELAXED_LEADING}
          selectable
          style={styles.code}
        >
          {body.text}
        </Text>
      </ScrollView>
    </View>
  )
}

export const ChangeBody = ({ body, path }: { body: EditBody; path: string }) =>
  body.kind === EEditBody.Diff ? <DiffBody body={body} path={path} /> : <DictatedBody body={body} />

const styles = StyleSheet.create({
  card: {
    borderRadius: radius(0.8),
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: space(1.5),
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
  },
  path: {
    flex: 1,
  },
  count: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
  lines: {
    flexGrow: 0,
  },
  linesContent: {
    flexDirection: 'column',
    paddingVertical: space(1),
  },
  row: {
    flexDirection: 'row',
  },
  number: {
    paddingLeft: GUTTER_INSET,
    paddingRight: GUTTER_INSET,
    textAlign: 'right',
  },
  sign: {
    textAlign: 'center',
    width: 18,
  },
  code: {
    paddingRight: space(3),
  },
  italic: {
    fontStyle: 'italic',
  },
})
