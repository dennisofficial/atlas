import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { Section, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { ArtifactGrid } from './artifact-grid'
import { artifactDetailRouteOf } from './artifact-routes'
import { useArtifactsResource } from './use-artifacts'

export const ArtifactsScreen = () => {
  const { api } = useAuth()
  const { artifacts, state, reload } = useArtifactsResource({ api })
  const [refreshing, setRefreshing] = useState(false)
  const now = Date.now()

  useReloadOnFocus(reload)

  useEffect(() => {
    if (refreshing && state !== EResourceState.Loading) setRefreshing(false)
  }, [refreshing, state])

  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    reload()
  }, [reload])

  return (
    <ArtifactGrid
      artifacts={artifacts}
      now={now}
      refreshing={refreshing}
      onRefresh={handleRefresh}
      onOpen={(artifact) => router.push(artifactDetailRouteOf({ subdomain: artifact.subdomain }))}
      header={
        state === EResourceState.Ready ||
        refreshing ||
        (artifacts.length > 0 && state === EResourceState.Loading) ? undefined : (
          <StatusRows state={state} onRetry={reload} failure="Artifacts could not be loaded." />
        )
      }
      empty={
        state === EResourceState.Ready ? (
          <Section title="Artifacts">
            <NoteRow text="No artifacts yet. An agent creates one with artifact_create, and its link is live at once." />
          </Section>
        ) : undefined
      }
    />
  )
}
