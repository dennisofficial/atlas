import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { StatusRows } from '../settings-parts'
import { SettingsStack } from '../settings-stack'
import { useApiResource } from '../use-api-resource'
import { ClassifierFeaturesSection } from './classifier-features-section'
import { ClassifierModelSection } from './classifier-model-section'

const DESCRIPTION =
  'One model answers the yes or no questions behind skill suggestion and the Jev code review. It is never your chat model.'

export const ClassifierStack = () => {
  const { api } = useAuth()
  const resource = useApiResource({
    load: () => {
      if (api === undefined) throw new Error('Sign in first')
      return api.accounts.list.query()
    },
    deps: [api],
  })
  const { reload } = resource
  useFocusEffect(useCallback(() => reload(), [reload]))

  return (
    <SettingsStack title="Classifier" description={DESCRIPTION}>
      {resource.data !== null ? (
        <>
          <ClassifierModelSection accounts={resource.data} />
          <ClassifierFeaturesSection accounts={resource.data} />
        </>
      ) : (
        <StatusRows state={resource.state} onRetry={reload} />
      )}
    </SettingsStack>
  )
}
