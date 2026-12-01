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
import { Image, StyleSheet, View } from 'react-native'

import { copyCode } from '../../clipboard/copy-code'
import { DetailsAction } from '../primitives/details-action'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsLoading } from '../primitives/details-loading'
import { type ContextFileView, contextFileViewOf, EContextFileView } from './context-model'
import { useContextRefreshKey } from './use-context-refresh-key'
import { useContextFile } from './use-context-file'

const IMAGE_HEIGHT = 240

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

const FileBody = ({ view, onRefresh }: { view: ContextFileView; onRefresh: () => void }) => {
  if (view.type === EContextFileView.Loading) return <DetailsLoading text="Reading file" />
  if (view.type === EContextFileView.Failed) {
    return (
      <View style={styles.reference}>
        <DetailsEmpty text="File unavailable" />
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
        <Markdown value={view.content} onCopyCode={copyCode} />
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
        <Image source={{ uri: view.url }} resizeMode="contain" style={styles.image} />
        <DetailsEmpty text={view.size} />
      </>
    )
  }
  return <OpenLine url={view.url} description={view.description} />
}

export const ContextFilePage = ({ sessionId, path }: { sessionId: string; path: string }) => {
  const refreshKey = useContextRefreshKey(sessionId)
  const { file, failed, refresh } = useContextFile({ sessionId, path, refreshKey })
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
      <FileBody view={contextFileViewOf({ file, failed })} onRefresh={refresh} />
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
  image: {
    alignSelf: 'stretch',
    height: IMAGE_HEIGHT,
  },
})
