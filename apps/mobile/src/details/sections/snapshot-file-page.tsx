import { type FileSnapshot, snapshotHrefOf } from '@dltech/atlas-client/transcript'
import { EFontFamily, ETextRole, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { openStoredFile } from '../../thread/files/open-file'
import { useSessionFileLinkPress } from '../../thread/links/use-session-file-link-press'
import { useResolvedSessionSummary } from '../../thread/session/use-resolved-session-summary'
import { sessionFileRootHrefOf } from '../details-destination'
import { DetailsAction } from '../primitives/details-action'
import { DetailsEmpty } from '../primitives/details-empty'
import { FileBody } from './context-file-page'
import { contextFileViewOf } from './context-model'
import { useLatestFileTarget } from './use-latest-file-target'
import { useSnapshotPreview } from './use-snapshot-preview'

const SnapshotActions = ({
  snapshot,
  sessionId,
  pathname,
  target,
}: {
  snapshot: FileSnapshot
  sessionId: string
  pathname: string | undefined
  target: ReturnType<typeof useLatestFileTarget>
}) => {
  const { api } = useAuth()
  const [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleDownload = useCallback(() => {
    if (!api || !pathname) return
    setDownloading(true)
    void openStoredFile(async () => {
      const reply = await api.composerUploads.download.mutate({
        threadId: sessionId,
        pathname,
        forceDownload: true,
      })
      return reply.found ? reply.downloadUrl : undefined
    }).then((opened) => {
      setDownloading(false)
      if (!opened) Alert.alert('Download failed', 'Try again.')
    })
  }, [api, pathname, sessionId])

  const handleOpenLatest = useCallback(() => {
    if (target === undefined) return
    router.push(sessionFileRootHrefOf({ sessionId, target }))
  }, [sessionId, target])

  const handleCopyLink = useCallback(() => {
    void Clipboard.setStringAsync(snapshotHrefOf({ sessionId, snapshot }))
      .then(setCopied)
      .catch(() => Alert.alert('Could not copy link'))
  }, [sessionId, snapshot])

  return (
    <View style={styles.actions}>
      <DetailsAction
        label={downloading ? 'Downloading…' : 'Download'}
        disabled={!pathname || downloading}
        onPress={handleDownload}
      />
      {target === undefined ? null : (
        <DetailsAction label="Open latest" onPress={handleOpenLatest} />
      )}
      <DetailsAction label={copied ? 'Copied' : 'Copy link'} onPress={handleCopyLink} />
    </View>
  )
}

export const SnapshotFilePage = ({
  sessionId,
  snapshot,
}: {
  sessionId: string
  snapshot: FileSnapshot
}) => {
  const { api } = useAuth()
  const { summary } = useResolvedSessionSummary({
    api,
    sessionId,
    needed: snapshot.source !== undefined,
  })
  const source =
    summary?.sessionId === sessionId && summary.archivedAt === null ? snapshot.source : undefined
  const target = useLatestFileTarget({ source, sessionId })
  const onLinkPress = useSessionFileLinkPress({
    sessionId: target ? sessionId : undefined,
    base: target,
  })
  const { file, pathname, failed, refresh } = useSnapshotPreview({
    uploadId: snapshot.uploadId,
    name: snapshot.name,
  })
  return (
    <View style={styles.page}>
      <Text size={ETextRole.Xs} family={EFontFamily.Mono} selectable style={styles.path}>
        {snapshot.name}
      </Text>
      <DetailsEmpty text="Saved copy from this message" />
      <SnapshotActions
        snapshot={{ ...snapshot, source }}
        sessionId={sessionId}
        pathname={pathname}
        target={target}
      />
      <FileBody
        name={snapshot.name}
        view={contextFileViewOf({ file, failed })}
        reason={undefined}
        onRefresh={refresh}
        onLinkPress={onLinkPress}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    gap: space(3),
  },
  path: {
    flexShrink: 1,
  },
  actions: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(1),
  },
})
