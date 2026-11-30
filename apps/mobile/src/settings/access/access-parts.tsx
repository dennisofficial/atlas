import {
  createAccessMemberApi,
  scopeKeyOf,
  type AccessScope,
  type AccessRouteParams,
  accessParamsOfScope,
} from '@dltech/atlas-client/settings'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef } from 'react'
import { StyleSheet } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { useApiResource } from '../use-api-resource'

export const useAccess = (scope: AccessScope) => {
  const { api } = useAuth()
  const resource = useApiResource({
    load: async () => {
      if (api === undefined) throw new Error('Sign in to manage access.')
      return (await api.accessGrants.list.query({ scope })).grants
    },
    deps: [api, scopeKeyOf(scope)],
  })
  const focused = useRef(false)
  useFocusEffect(
    useCallback(() => {
      if (focused.current) resource.reload()
      focused.current = true
    }, [resource.reload]),
  )
  return {
    ...resource,
    api,
    members: api === undefined ? undefined : createAccessMemberApi({ api, scope }),
  }
}

export const openAccessForm = ({
  scope,
  ...params
}: Omit<AccessRouteParams, 'scope'> & { scope: AccessScope }) =>
  router.push({
    pathname: '/settings/access-form',
    params: { ...accessParamsOfScope(scope), ...params },
  })

export const AccessNote = ({
  children,
  text,
  error = false,
}: {
  children?: string
  text?: string
  error?: boolean
}) => (
  <Text
    size={ETextRole.Sm}
    tone={error ? ETextTone.Destructive : ETextTone.Muted}
    style={accessStyles.note}
  >
    {text ?? children}
  </Text>
)

export const accessStyles = StyleSheet.create({
  note: { paddingHorizontal: space(4), paddingVertical: space(2) },
  field: { padding: space(4), gap: space(2) },
})
