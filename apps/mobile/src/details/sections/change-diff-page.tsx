import { EChangeDiffLine } from '@dltech/atlas-session-details'
import type { ChangedFile } from '@dltech/atlas-protocol'
import {
  EFontFamily,
  ETextRole,
  ETextTone,
  type ITextProps,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Image } from 'expo-image'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { DetailsAction } from '../primitives/details-action'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsLoading } from '../primitives/details-loading'
import { DetailsRowsToggle } from '../primitives/details-rows-toggle'
import {
  DIFF_ROW_CAP,
  EChangePageKind,
  type TChangeDiffRow,
  changeBinaryTextOf,
  changeDiffRowsOf,
  changePageKindOf,
  changeRowsToggleLabelOf,
  renameNoteOf,
} from './change-diff-model'
import { EChangeDiffLoad, useChangeDiff, useChangeMediaUrl } from './use-change-diff'
import { useLiveChangedFile } from './use-session-changes'

const FILE_GONE_NOTE = 'This file is no longer changed.'
const NO_DIFF_NOTE = 'No diff to show for this file.'
const IMAGE_HEIGHT = 240

export const ChangeDiffPage = ({
  sessionId,
  checkoutId,
  path,
}: {
  sessionId: string
  checkoutId: string
  path: string
}) => {
  const file = useLiveChangedFile({ sessionId, checkoutId, path })
  if (file === undefined) return <DetailsEmpty text={FILE_GONE_NOTE} />
  const kind = changePageKindOf(file)
  const rename = renameNoteOf(file)
  return (
    <View style={styles.page}>
      {rename === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rename}
        </Text>
      )}
      {kind === EChangePageKind.Diff ? (
        <TextDiff sessionId={sessionId} checkoutId={checkoutId} file={file} />
      ) : null}
      {kind === EChangePageKind.Image ? (
        <ImageBody sessionId={sessionId} checkoutId={checkoutId} file={file} />
      ) : null}
      {kind === EChangePageKind.Binary ? (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {changeBinaryTextOf(file)}
        </Text>
      ) : null}
      {kind === EChangePageKind.Empty ? <DetailsEmpty text={NO_DIFF_NOTE} /> : null}
    </View>
  )
}

const ImageBody = ({
  sessionId,
  checkoutId,
  file,
}: {
  sessionId: string
  checkoutId: string
  file: ChangedFile
}) => {
  const { state, retry, fail } = useChangeMediaUrl({ sessionId, checkoutId, file })
  if (state.status === EChangeDiffLoad.Loading) {
    return <DetailsLoading text="Loading the preview" />
  }
  if (state.status === EChangeDiffLoad.Failed) {
    return (
      <View style={styles.failure}>
        <DetailsEmpty text={state.message} />
        <DetailsAction label="Retry" onPress={retry} />
      </View>
    )
  }
  return (
    <Image
      source={{ uri: state.url }}
      style={styles.image}
      contentFit="contain"
      accessibilityLabel={file.path}
      onError={fail}
    />
  )
}

const DiffLines = ({ rows }: { rows: readonly TChangeDiffRow[] }) => {
  const theme = useTheme()
  const styleOf = (kind: EChangeDiffLine): ITextProps => {
    if (kind === EChangeDiffLine.Add) {
      return { color: theme.diffAddForeground, style: { backgroundColor: theme.diffAdd } }
    }
    if (kind === EChangeDiffLine.Remove) {
      return { color: theme.diffRemoveForeground, style: { backgroundColor: theme.diffRemove } }
    }
    if (kind === EChangeDiffLine.Gap) return { tone: ETextTone.Muted }
    return {}
  }
  return (
    <View style={[styles.diffBox, { backgroundColor: theme.muted }]}>
      <ScrollView scrollsToTop={false} horizontal showsHorizontalScrollIndicator={false}>
        <Text size={ETextRole.Xs} family={EFontFamily.Mono} leading={1.625} selectable>
          {rows.map((row, index) => (
            <Text
              key={row.key}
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
    </View>
  )
}

const TextDiff = ({
  sessionId,
  checkoutId,
  file,
}: {
  sessionId: string
  checkoutId: string
  file: ChangedFile
}) => {
  const { state, retry } = useChangeDiff({ sessionId, checkoutId, file })
  const [expanded, setExpanded] = useState(false)
  const handleToggle = () => setExpanded((held) => !held)
  if (state.status === EChangeDiffLoad.Loading) return <DetailsLoading text="Reading the diff" />
  if (state.status === EChangeDiffLoad.Failed) {
    return (
      <View style={styles.failure}>
        <DetailsEmpty text={state.message} />
        <DetailsAction label="Retry" onPress={retry} />
      </View>
    )
  }
  const { rows, total } = changeDiffRowsOf({
    lines: state.lines,
    cap: expanded ? state.lines.length : DIFF_ROW_CAP,
  })
  return (
    <View style={styles.diff}>
      <DiffLines rows={rows} />
      {total <= DIFF_ROW_CAP ? null : (
        <DetailsRowsToggle
          label={changeRowsToggleLabelOf({ expanded, total })}
          expanded={expanded}
          onPress={handleToggle}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    gap: space(3),
  },
  diff: {
    gap: space(1),
  },
  diffBox: {
    borderRadius: radius(0.8),
    paddingHorizontal: space(2),
    paddingVertical: space(2),
  },
  failure: {
    alignItems: 'flex-start',
    gap: space(1),
  },
  image: {
    borderRadius: radius(0.8),
    height: IMAGE_HEIGHT,
    width: '100%',
  },
})
