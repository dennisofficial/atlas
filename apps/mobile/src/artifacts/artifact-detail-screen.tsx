import { artifactStatusLabelOf, dataSizeLabel } from '@dltech/atlas-client/artifacts'
import { relativeTime } from '@dltech/atlas-client/settings'
import * as Clipboard from 'expo-clipboard'
import { router, Stack } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useCallback, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { EResourceState } from '../settings/api-resource-state'
import { confirmAction } from '../settings/confirm-action'
import { FormMessage } from '../settings/form-message'
import { NoteRow } from '../settings/note-row'
import {
  ActionRow,
  EActionTone,
  NavRow,
  Row,
  Section,
  StatusRows,
} from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { ARTIFACTS_HREF, artifactDataRouteOf } from './artifact-routes'
import { ArtifactsScroll } from './artifacts-scroll'
import { useArtifactDataResource, useArtifactResource } from './use-artifacts'

export const ArtifactDetailScreen = ({ subdomain }: { subdomain: string }) => {
  const barWidth = useContentWidth()
  const { api } = useAuth()
  const { artifact, state, reload, remove } = useArtifactResource({ api, subdomain })
  const data = useArtifactDataResource({ api, subdomain })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const now = Date.now()

  const handleReload = useCallback(() => {
    reload()
    data.reload()
  }, [reload, data.reload])

  useReloadOnFocus(handleReload)

  const handleWork = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setFailure(null)
    try {
      await work()
    } catch {
      setFailure('The artifact could not be changed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpen = () => {
    if (artifact === null) return
    void WebBrowser.openBrowserAsync(artifact.url)
  }
  const handleCopy = async () => {
    if (artifact === null) return
    try {
      await Clipboard.setStringAsync(artifact.url)
      setNotice('URL copied.')
    } catch {
      setFailure('The URL could not be copied.')
    }
  }
  const handleDelete = () => {
    if (artifact === null) return
    confirmAction({
      title: `Delete ${artifact.name}?`,
      message: 'The link stops working and its data is removed. This cannot be undone.',
      confirmLabel: 'Delete artifact',
      destructive: true,
      onConfirm: () =>
        void handleWork(async () => {
          await remove()
          router.replace(ARTIFACTS_HREF)
        }),
    })
  }

  return (
    <ArtifactsScroll>
      <Stack.Screen
        options={pushedHeaderOptionsOf({ title: artifact?.name ?? subdomain, barWidth })}
      />
      <StatusRows state={state} onRetry={reload} failure="This artifact could not be loaded." />
      {artifact === null ? null : (
        <>
          <Section title="Artifact">
            <Row label="URL" value={artifact.url} mono />
            <Row label="Status" value={artifactStatusLabelOf(artifact.status)} />
            <Row label="Updated" value={relativeTime({ from: artifact.updatedAt, now })} />
          </Section>
          <Section title="Actions">
            <ActionRow label="Open in browser" onPress={handleOpen} />
            <ActionRow label="Copy URL" onPress={handleCopy} />
          </Section>
          <Section title="Data" description="One shared store for every visitor. Last write wins.">
            <StatusRows
              state={data.state}
              onRetry={data.reload}
              failure="The data keys could not be loaded."
            />
            {data.state === EResourceState.Ready && data.entries.length === 0 ? (
              <NoteRow text="No data keys yet." />
            ) : null}
            {data.entries.map((entry) => (
              <NavRow
                key={entry.key}
                label={entry.key}
                detail={`Updated ${relativeTime({ from: entry.updatedAt, now })}`}
                value={dataSizeLabel(entry.size)}
                onPress={() => router.push(artifactDataRouteOf({ subdomain, key: entry.key }))}
              />
            ))}
            <ActionRow
              label="Add key"
              loading={busy}
              onPress={() => router.push(artifactDataRouteOf({ subdomain }))}
            />
          </Section>
          <Section title="Danger zone">
            <ActionRow
              label="Delete artifact"
              tone={EActionTone.Destructive}
              loading={busy}
              onPress={handleDelete}
            />
          </Section>
        </>
      )}
      {notice === null ? null : <FormMessage text={notice} />}
      {failure === null ? null : <FormMessage error text={failure} />}
    </ArtifactsScroll>
  )
}
