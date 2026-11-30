import {
  breadcrumbOf,
  ESettingsScopeKind,
  type IBreadcrumbCrumb,
  type ISettingsLocation,
  settingsPageDescriptionOf,
} from '@dltech/atlas-client/settings'
import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, usePathname } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { Fragment } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { mobileHrefAtScope, settingsLocationOfMobilePath } from './mobile-scope-routes'
import { useScopeDirectory } from './scope-directory-provider'

const CRUMB_HIT_SLOP = space(2)

const Crumb = ({
  crumb,
  location,
  current,
}: {
  crumb: IBreadcrumbCrumb
  location: ISettingsLocation
  current: boolean
}) => {
  const handlePress = () => router.replace(mobileHrefAtScope({ from: location, to: crumb.scope }))
  if (current) {
    return (
      <Text size={ETextRole.Sm} weight={EFontWeight.Medium} numberOfLines={1} style={styles.crumb}>
        {crumb.label}
      </Text>
    )
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={crumb.label}
      hitSlop={CRUMB_HIT_SLOP}
      onPress={handlePress}
    >
      <Text size={ETextRole.Sm} tone={ETextTone.Muted} numberOfLines={1}>
        {crumb.label}
      </Text>
    </Pressable>
  )
}

export const SettingsPageHeader = () => {
  const theme = useTheme()
  const pathname = usePathname()
  const { directory, projects, loaded } = useScopeDirectory()
  const location = settingsLocationOfMobilePath(pathname)
  if (location === null) return null
  const isPersonal = location.scope.kind === ESettingsScopeKind.Personal
  const allCrumbs =
    loaded || isPersonal ? breadcrumbOf({ directory, scope: location.scope, projects }) : []
  const crumbs = allCrumbs.length === 1 && location.page === null ? [] : allCrumbs
  const description =
    location.page === null
      ? null
      : settingsPageDescriptionOf({ kind: location.scope.kind, page: location.page })
  if (crumbs.length === 0 && description === null) return null
  return (
    <View style={styles.header}>
      {crumbs.length === 0 ? null : (
        <View style={styles.crumbs}>
          {crumbs.map((crumb, index) => (
            <Fragment key={`${crumb.label}-${index}`}>
              {index === 0 ? null : (
                <Icon icon={ChevronRight} color={theme.mutedForeground} size={12} />
              )}
              <Crumb crumb={crumb} location={location} current={index === crumbs.length - 1} />
            </Fragment>
          ))}
        </View>
      )}
      {description === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          {description}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    gap: space(2),
    paddingHorizontal: space(1),
  },
  crumbs: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(1.5),
  },
  crumb: {
    flexShrink: 1,
  },
})
