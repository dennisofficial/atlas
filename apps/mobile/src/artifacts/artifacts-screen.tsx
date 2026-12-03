import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { Section, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { artifactDetailRouteOf } from './artifact-routes'
import { ArtifactRow } from './artifact-row'
import { ArtifactsScroll } from './artifacts-scroll'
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
    <ArtifactsScroll refreshing={refreshing} onRefresh={handleRefresh}>
      <StatusRows state={state} onRetry={reload} failure="Artifacts could not be loaded." />
      {state === EResourceState.Ready && artifacts.length === 0 ? (
        <Section title="Artifacts">
          <NoteRow text="No artifacts yet. An agent creates one with artifact_create, and its link is live at once." />
        </Section>
      ) : null}
      {artifacts.length > 0 ? (
        <Section title="Artifacts">
          {artifacts.map((artifact) => (
            <ArtifactRow
              key={artifact.subdomain}
              artifact={artifact}
              now={now}
              onOpen={() => router.push(artifactDetailRouteOf({ subdomain: artifact.subdomain }))}
            />
          ))}
        </Section>
      ) : null}
    </ArtifactsScroll>
  )
}
