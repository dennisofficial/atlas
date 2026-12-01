import { type EditBody, EEditBody } from '@dltech/atlas-client/transcript'
import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
  type ITextProps,
} from '@dltech/atlas-ui-native'
import { EDiffLine, type DiffHunk } from '@dltech/atlas-core'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { changeRowsOf, DIFF_ROW_CAP } from './change-rows'

const BODY_MAX_HEIGHT = 240

const DiffBody = ({ hunks }: { hunks: readonly DiffHunk[] }) => {
  const theme = useTheme()
  const [all, setAll] = useState(false)
  const { rows, total, hidden } = useMemo(
    () => changeRowsOf(all ? { hunks } : { hunks, cap: DIFF_ROW_CAP }),
    [hunks, all],
  )
  const handleToggle = () => setAll(!all)

  const styleOf = (kind: EDiffLine): ITextProps => {
    if (kind === EDiffLine.Added) {
      return { color: theme.diffAddForeground, style: { backgroundColor: theme.diffAdd } }
    }
    if (kind === EDiffLine.Removed) {
      return { color: theme.diffRemoveForeground, style: { backgroundColor: theme.diffRemove } }
    }
    if (kind === EDiffLine.Elision) return { tone: ETextTone.Muted }
    return {}
  }

  return (
    <View style={[styles.body, { backgroundColor: theme.muted }]}>
      <ScrollView
        scrollsToTop={false}
        nestedScrollEnabled
        style={styles.viewport}
        contentContainerStyle={styles.content}
      >
        <ScrollView scrollsToTop={false} horizontal showsHorizontalScrollIndicator={false}>
          <Text size={ETextRole.Xs} family={EFontFamily.Mono} leading={1.625} selectable>
            {rows.map((row, index) => (
              <Text
                key={index}
                size={ETextRole.Xs}
                family={EFontFamily.Mono}
                leading={1.625}
                {...styleOf(row.kind)}
              >
                {index === rows.length - 1 ? row.text : `${row.text}\n`}
              </Text>
            ))}
          </Text>
        </ScrollView>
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
    <View style={[styles.body, { backgroundColor: theme.muted }]}>
      {body.total > shown ? (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {`Lines ${body.firstLine}–${last} of ${body.total}`}
        </Text>
      ) : null}
      <ScrollView
        scrollsToTop={false}
        nestedScrollEnabled
        style={styles.viewport}
        contentContainerStyle={styles.content}
      >
        <ScrollView scrollsToTop={false} horizontal showsHorizontalScrollIndicator={false}>
          <Text size={ETextRole.Xs} family={EFontFamily.Mono} leading={1.625} selectable>
            {body.text}
          </Text>
        </ScrollView>
      </ScrollView>
    </View>
  )
}

export const ChangeBody = ({ body }: { body: EditBody }) =>
  body.kind === EEditBody.Diff ? <DiffBody hunks={body.hunks} /> : <DictatedBody body={body} />

const styles = StyleSheet.create({
  body: {
    borderRadius: radius(0.8),
    gap: space(1),
    paddingHorizontal: space(2),
    paddingVertical: space(2),
  },
  viewport: {
    flexGrow: 0,
    maxHeight: BODY_MAX_HEIGHT,
  },
  content: {
    flexGrow: 0,
  },
})
