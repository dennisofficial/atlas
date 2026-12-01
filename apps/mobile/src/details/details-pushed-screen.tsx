import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Stack, useLocalSearchParams } from 'expo-router'
import { ScrollView, StyleSheet } from 'react-native'

import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { DetailsDestinationBody } from './details-destination-body'
import {
  detailsDestinationOf,
  type EDetailsDestination,
  type TDetailsRouteParams,
} from './details-destination'

export const DetailsPushedScreen = ({ kind }: { kind: EDetailsDestination }) => {
  const params = useLocalSearchParams<TDetailsRouteParams>()
  const barWidth = useContentWidth()
  const destination = detailsDestinationOf({ kind, params })
  return (
    <>
      <Stack.Screen
        options={pushedHeaderOptionsOf({ title: destination?.title ?? '', barWidth })}
      />
      <ScrollView
        scrollsToTop={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        {destination === undefined ? (
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            This page is not available.
          </Text>
        ) : (
          <DetailsDestinationBody destination={destination} />
        )}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    padding: space(4),
  },
})
