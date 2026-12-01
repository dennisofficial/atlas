import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronLeft } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import Animated, {
  FadeIn,
  SlideInLeft,
  SlideInRight,
  useReducedMotion,
} from 'react-native-reanimated'

import {
  DetailsNavigationProvider,
  EDetailsDirection,
  useDetailsNavigation,
} from './details-navigation'

export const PAGE_HEADER_HEIGHT = 44
const PAGE_SLIDE_MS = 200

const enteringOf = ({ direction, reduced }: { direction: EDetailsDirection; reduced: boolean }) => {
  if (direction === EDetailsDirection.None) return undefined
  if (reduced) return FadeIn.duration(PAGE_SLIDE_MS)
  if (direction === EDetailsDirection.Forward) return SlideInRight.duration(PAGE_SLIDE_MS)
  return SlideInLeft.duration(PAGE_SLIDE_MS)
}

const PageHeader = ({ title }: { title: string }) => {
  const { back } = useDetailsNavigation()
  return (
    <View style={styles.header}>
      <Button
        label="Back"
        icon={ChevronLeft}
        variant={EButtonVariant.Ghost}
        size={EButtonSize.IconSm}
        onPress={back}
      />
      <Text
        size={ETextRole.Sm}
        weight={EFontWeight.Semibold}
        numberOfLines={1}
        accessibilityRole="header"
        style={styles.headerTitle}
      >
        {title}
      </Text>
    </View>
  )
}

export const DetailsPages = ({ root, maxHeight }: { root: ReactNode; maxHeight: number }) => {
  const reduced = useReducedMotion()
  return (
    <DetailsNavigationProvider>
      {({ page, depth, direction }) => (
        <View style={styles.pages}>
          <View style={page === undefined ? styles.pages : styles.hidden}>
            <ScrollView
              scrollsToTop={false}
              showsVerticalScrollIndicator={false}
              style={{ maxHeight }}
              contentContainerStyle={styles.content}
            >
              {root}
            </ScrollView>
          </View>
          {page === undefined ? null : (
            <>
              <PageHeader title={page.title} />
              <Animated.View
                key={depth}
                entering={enteringOf({ direction, reduced })}
                style={styles.scrollHost}
              >
                <ScrollView
                  scrollsToTop={false}
                  showsVerticalScrollIndicator={false}
                  style={{ maxHeight: Math.max(0, maxHeight - PAGE_HEADER_HEIGHT) }}
                  contentContainerStyle={styles.content}
                >
                  {page.render()}
                </ScrollView>
              </Animated.View>
            </>
          )}
        </View>
      )}
    </DetailsNavigationProvider>
  )
}

const styles = StyleSheet.create({
  pages: {
    flexShrink: 1,
  },
  hidden: {
    display: 'none',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1),
    height: PAGE_HEADER_HEIGHT,
    paddingHorizontal: space(2),
  },
  headerTitle: {
    flex: 1,
  },
  scrollHost: {
    flexShrink: 1,
  },
  content: {
    gap: space(5),
    padding: space(4),
  },
})
