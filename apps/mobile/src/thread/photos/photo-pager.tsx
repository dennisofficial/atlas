import { Spinner, useTheme } from '@dltech/atlas-ui-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  FlatList,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from 'react-native'

import { type GalleryPhoto, pageIndexOf } from './gallery'
import type { Gallery } from './photo-store'
import { isPagerZoomed, type PagerZoom } from './photo-zoom'
import { useGalleryUri } from './use-gallery-uri'
import { ZoomablePhoto } from './zoomable-photo'

type TPageHandlers = {
  onDismiss: () => void
  onTap: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

const PhotoPage = ({
  gallery,
  photo,
  size,
  handlers,
}: {
  gallery: Gallery
  photo: GalleryPhoto
  size: { width: number; height: number }
  handlers: TPageHandlers
}) => {
  const theme = useTheme()
  const uri = useGalleryUri({ gallery, photo })
  return (
    <View style={size}>
      {uri === undefined ? (
        <View style={styles.center}>
          <Spinner color={theme.mutedForeground} size={20} />
        </View>
      ) : (
        <ZoomablePhoto uri={uri} name={photo.name} {...handlers} />
      )}
    </View>
  )
}

const keyOf = (photo: GalleryPhoto): string => photo.id

export const PhotoPager = ({
  gallery,
  index,
  onIndexChange,
  onDismiss,
  onTap,
  onZoomIn,
}: {
  gallery: Gallery
  index: number
  onIndexChange: (index: number) => void
  onDismiss: () => void
  onTap: () => void
  onZoomIn: () => void
}) => {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const width = size.width
  const [zoom, setZoom] = useState<PagerZoom | undefined>(undefined)
  const count = gallery.photos.length
  const photoId = gallery.photos[index]?.id
  const zoomed = isPagerZoomed({ zoom, width, photoId })
  const listRef = useRef<FlatList<GalleryPhoto>>(null)
  const shownIndex = useRef(index)

  useEffect(() => {
    if (width === 0 || shownIndex.current === index) return
    shownIndex.current = index
    listRef.current?.scrollToOffset({ offset: width * index, animated: false })
  }, [index, width])

  const handleLayout = (event: LayoutChangeEvent) => {
    const { layout } = event.nativeEvent
    shownIndex.current = index
    setSize({ width: Math.round(layout.width), height: Math.round(layout.height) })
  }

  const handleZoomIn = useCallback(() => {
    if (photoId !== undefined) setZoom({ width, photoId })
    onZoomIn()
  }, [onZoomIn, photoId, width])

  const handleZoomOut = useCallback(() => setZoom(undefined), [])

  const handleMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = pageIndexOf({ offset: event.nativeEvent.contentOffset.x, width, count })
    shownIndex.current = next
    if (next === index) return
    setZoom(undefined)
    onIndexChange(next)
  }

  const renderPage = useCallback<ListRenderItem<GalleryPhoto>>(
    ({ item }) => (
      <PhotoPage
        gallery={gallery}
        photo={item}
        size={size}
        handlers={{ onDismiss, onTap, onZoomIn: handleZoomIn, onZoomOut: handleZoomOut }}
      />
    ),
    [gallery, size, onDismiss, onTap, handleZoomIn, handleZoomOut],
  )

  return (
    <View style={styles.fill} onLayout={handleLayout}>
      {width === 0 ? null : (
        <FlatList
          ref={listRef}
          key={width}
          data={gallery.photos}
          keyExtractor={keyOf}
          renderItem={renderPage}
          horizontal
          pagingEnabled
          scrollsToTop={false}
          scrollEnabled={count > 1 && !zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, item) => ({ length: width, offset: width * item, index: item })}
          initialNumToRender={1}
          windowSize={3}
          onMomentumScrollEnd={handleMomentumScrollEnd}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
})
