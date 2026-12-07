import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'

import { sideColumnInsetOf } from '../../../layout/posture'
import { galleryCounterOf } from '../../../thread/photos/gallery'
import { publishGalleryClose } from '../../../thread/photos/gallery-close'
import { photoHeaderOptionsOf } from '../../../thread/photos/photo-header-options'
import { PhotoPager } from '../../../thread/photos/photo-pager'
import {
  galleryOfId,
  galleryPositionOf,
  type Photo,
  subscribeGalleries,
} from '../../../thread/photos/photo-store'
import { chromeVisibleAfter, EPhotoChromeEvent } from '../../../thread/photos/photo-zoom'
import { sharePhoto } from '../../../thread/photos/share-photo'
import { useGalleryUri } from '../../../thread/photos/use-gallery-uri'

const PhotoViewer = () => {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const readGallery = useCallback(() => galleryOfId(id), [id])
  const gallery = useSyncExternalStore(subscribeGalleries, readGallery)
  const [viewed, setViewed] = useState(() => ({
    photoId: gallery?.photos[gallery.index]?.id,
    index: gallery?.index ?? 0,
  }))
  const index = galleryPositionOf({
    photos: gallery?.photos ?? [],
    photoId: viewed.photoId,
    fallback: viewed.index,
  })
  const current = gallery?.photos[index]
  const handleIndexChange = useCallback(
    (next: number) => setViewed({ photoId: gallery?.photos[next]?.id, index: next }),
    [gallery],
  )
  const uri = useGalleryUri({ gallery, photo: current })
  const photo: Photo | undefined =
    current === undefined ? undefined : { ...current, uri: uri ?? '' }

  const closedOn = useRef<string | undefined>(undefined)
  const currentId = useRef(current?.id)
  currentId.current = current?.id

  const owner = gallery?.owner
  const handlePublishClose = useCallback(() => {
    const photoId = currentId.current
    if (owner === undefined || photoId === undefined || closedOn.current !== undefined) return
    closedOn.current = photoId
    publishGalleryClose({ owner, photoId })
  }, [owner])

  useEffect(() => handlePublishClose, [handlePublishClose])

  const handleClose = useCallback(() => {
    handlePublishClose()
    router.back()
  }, [handlePublishClose])
  const [chromeVisible, setChromeVisible] = useState(true)
  const handleChrome = useCallback(
    (event: EPhotoChromeEvent) =>
      setChromeVisible((visible) => chromeVisibleAfter({ visible, event })),
    [],
  )
  const handleTap = useCallback(() => handleChrome(EPhotoChromeEvent.Tap), [handleChrome])
  const handleZoomIn = useCallback(() => handleChrome(EPhotoChromeEvent.ZoomedIn), [handleChrome])
  const handleShare = useCallback(async () => {
    if (photo === undefined || photo.uri === '') return
    try {
      await sharePhoto(photo)
    } catch (error) {
      Alert.alert('Could not share the photo', error instanceof Error ? error.message : undefined)
    }
  }, [photo])

  return (
    <View style={[styles.root, { backgroundColor: theme.sidebar }]}>
      <Stack.Screen
        options={photoHeaderOptionsOf({
          photo,
          counter: galleryCounterOf({ index, count: gallery?.photos.length ?? 0 }),
          visible: chromeVisible,
          windowWidth: width,
          tint: theme.foreground,
          onClose: handleClose,
          onShare: handleShare,
        })}
      />
      <View
        style={[
          styles.content,
          { backgroundColor: theme.background, paddingRight: sideColumnInsetOf(insets) },
        ]}
      >
        {gallery === undefined || current === undefined ? (
          <View style={styles.center}>
            <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
              This photo is no longer available.
            </Text>
          </View>
        ) : (
          <PhotoPager
            gallery={gallery}
            index={index}
            onIndexChange={handleIndexChange}
            onDismiss={handleClose}
            onTap={handleTap}
            onZoomIn={handleZoomIn}
          />
        )}
      </View>
    </View>
  )
}

export default function PhotoScreen() {
  return (
    <SafeAreaProvider>
      <PhotoViewer />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: space(6),
  },
})
