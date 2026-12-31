import { ESessionFileLinkKind, type SessionFileLinkTarget } from '@dltech/atlas-core'
import {
  CodeBlock,
  ETextRole,
  ETextTone,
  EFontFamily,
  Markdown,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as WebBrowser from 'expo-web-browser'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { copyCode } from '../../clipboard/copy-code'
import { ContentBoundary } from '../../thread/components/content-boundary'
import { ImageNotAvailable, MarkdownImage } from '../../thread/components/markdown-image'
import { SaveAction } from '../../thread/files/save-action'
import { sessionFileSaveSourceOf } from '../../thread/files/save-sources'
import { useSessionFileLinkPress } from '../../thread/links/use-session-file-link-press'
import { DetailsAction } from '../primitives/details-action'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsLoading } from '../primitives/details-loading'
import {
  type ContextFileView,
  contextFileViewOf,
  EContextFileView,
  fileNameOf,
} from './context-model'
import { useContextRefreshKey } from './use-context-refresh-key'
import { useContextFile } from './use-context-file'

const fileLinkBaseOf = (args: {
  path: string
  checkoutId: string | undefined
}): SessionFileLinkTarget =>
  args.checkoutId === undefined
    ? { kind: ESessionFileLinkKind.Context, path: args.path }
    : { kind: ESessionFileLinkKind.Workspace, checkoutId: args.checkoutId, path: args.path }

const TruncatedLine = ({ truncated }: { truncated: boolean }) =>
  truncated ? <DetailsEmpty text="Truncated" /> : null

const OpenLine = ({ url, description }: { url: string; description: string }) => {
  const handleOpen = () => void WebBrowser.openBrowserAsync(url)
  return (
    <View style={styles.reference}>
      <Text size={ETextRole.Sm}>No preview for this file</Text>
      <DetailsEmpty text={description} />
      <View style={styles.actions}>
        <DetailsAction label="Open" onPress={handleOpen} />
      </View>
    </View>
  )
}

export const FileBody = ({
  name,
  view,
  reason,
  onRefresh,
  onLinkPress,
}: {
  name: string
  view: ContextFileView
  reason: string | undefined
  onRefresh: () => void
  onLinkPress: ((href: string) => boolean) | undefined
}) => {
  if (view.type === EContextFileView.Loading) return <DetailsLoading text="Reading file" />
  if (view.type === EContextFileView.Failed) {
    return (
      <View style={styles.reference}>
        <DetailsEmpty text="File unavailable" />
        {reason === undefined ? null : <DetailsEmpty text={reason} />}
        <View style={styles.actions}>
          <DetailsAction label="Try again" onPress={onRefresh} />
        </View>
      </View>
    )
  }
  if (view.type === EContextFileView.Pending) {
    return (
      <View style={styles.reference}>
        <DetailsEmpty text="Not mirrored yet" />
        <View style={styles.actions}>
          <DetailsAction label="Refresh" onPress={onRefresh} />
        </View>
      </View>
    )
  }
  if (view.type === EContextFileView.Markdown) {
    return (
      <>
        <Markdown value={view.content} onCopyCode={copyCode} onLinkPress={onLinkPress} />
        <TruncatedLine truncated={view.truncated} />
      </>
    )
  }
  if (view.type === EContextFileView.Code) {
    return (
      <>
        <CodeBlock block={{ language: view.language, value: view.content }} onCopy={copyCode} />
        <TruncatedLine truncated={view.truncated} />
      </>
    )
  }
  if (view.type === EContextFileView.Image) {
    return (
      <>
        <ContentBoundary fallback={<ImageNotAvailable />}>
          <MarkdownImage source={view.url} alt={name} galleryId={view.url} />
        </ContentBoundary>
        <DetailsEmpty text={view.size} />
      </>
    )
  }
  return <OpenLine url={view.url} description={view.description} />
}

export const ContextFilePage = ({
  sessionId,
  path,
  checkoutId,
}: {
  sessionId: string
  path: string
  checkoutId?: string | undefined
}) => {
  const { api } = useAuth()
  const refreshKey = useContextRefreshKey(sessionId)
  const { file, failed, reason, refresh } = useContextFile({
    sessionId,
    path,
    checkoutId,
    refreshKey,
  })
  const base = useMemo(() => fileLinkBaseOf({ path, checkoutId }), [path, checkoutId])
  const onLinkPress = useSessionFileLinkPress({ sessionId, base })
  const saveable = checkoutId !== undefined || (file !== undefined && file.type !== 'pending')
  return (
    <View style={styles.page}>
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        tone={ETextTone.Muted}
        selectable
        style={styles.path}
      >
        {path}
      </Text>
      {api === undefined || !saveable ? null : (
        <View style={styles.actions}>
          <SaveAction
            key={path}
            resolve={() => sessionFileSaveSourceOf({ api, sessionId, path, checkoutId })}
          />
        </View>
      )}
      <FileBody
        name={fileNameOf(path)}
        view={contextFileViewOf({ file, failed })}
        reason={reason}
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
  reference: {
    gap: space(1),
  },
  actions: {
    alignItems: 'flex-start',
    flexDirection: 'row',
  },
})
