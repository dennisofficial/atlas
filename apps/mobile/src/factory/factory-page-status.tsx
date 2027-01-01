import { useTheme, Spinner, Text, ETextRole, ETextTone } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { CircleAlert, CircleArrowUp } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { BacklogEmptyState } from '../backlog/backlog-empty-state'
import { EFactoryPage } from './factory-page-state'

export const UNSUPPORTED_TITLE = 'Factory isn’t on your server yet'
export const UNSUPPORTED_BODY =
  'The Atlas API is older than this app. The factory shows here once the API is updated.'

export const FactoryPageStatus = ({
  page,
  onRetry,
}: {
  page: EFactoryPage
  onRetry: () => void
}) => {
  const theme = useTheme()
  if (page === EFactoryPage.Loading) {
    return (
      <View style={styles.loading} accessible accessibilityLabel="Loading">
        <Spinner color={theme.primary} size={20} />
      </View>
    )
  }
  if (page === EFactoryPage.Unsupported) {
    return (
      <BacklogEmptyState
        icon={CircleArrowUp}
        title={UNSUPPORTED_TITLE}
        body={UNSUPPORTED_BODY}
        action="Try again"
        onAction={onRetry}
      />
    )
  }
  return (
    <BacklogEmptyState
      icon={CircleAlert}
      title="We couldn’t load the factory"
      body="Check your connection and try again."
      action="Try again"
      onAction={onRetry}
    />
  )
}

export const StaleNotice = ({ stale, onRetry }: { stale: boolean; onRetry: () => void }) =>
  stale ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Could not refresh. Try again"
      onPress={onRetry}
      hitSlop={space(3)}
    >
      <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
        This page could not be refreshed. Tap to try again.
      </Text>
    </Pressable>
  ) : null

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    paddingVertical: space(8),
  },
})
