'use client'

import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { CircleAlertIcon, LoaderCircleIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Notice } from '@dltech/atlas-ui/ai/notice'
import { Button } from '@dltech/atlas-ui/components/button'
import { watchDesktopBridge } from '@/features/desktop/desktop-bridge'
import { fetchGroups, GROUPS_KEY } from '@/features/groups/data/groups-api'
import { fetchProjects } from '@/features/projects/data/projects-api'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { BrowserTab } from './browser-tab'
import { profileBridge, scopeOf, type ProfileBridge, type ProfileChange } from './profile-bridge'
import type { ProfileAction, ProfileSnapshot } from './profile-types'

type BrowserProps = Omit<ComponentProps<typeof BrowserTab>, 'controls'>
const subscribe = () => () => undefined

function LoadingProfile() {
  return (
    <div
      className="grid h-full place-items-center"
      role="status"
      aria-label="Loading browser profile"
    >
      <LoaderCircleIcon className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function ProfileFailure({ retry }: { retry: () => void }) {
  return (
    <Notice
      icon={<CircleAlertIcon />}
      title="Could not load the browser profile"
      description="Retry to open the tabs with the right sign-ins."
      action={
        <Button size="sm" variant="outline" onClick={retry}>
          Retry
        </Button>
      }
    />
  )
}

export function ScopedBrowser({
  bridge,
  scope,
  scopeName,
  browser,
}: {
  bridge: ProfileBridge
  scope: string
  scopeName: string
  browser: BrowserProps
}) {
  const [snapshot, setSnapshot] = useState<ProfileSnapshot>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const version = useRef(0)
  const active = useRef<string | undefined>(undefined)
  const request = useCallback(
    async (action?: ProfileAction) => {
      const seq = ++version.current
      const profileId = active.current
      try {
        const response = await bridge.browserProfile(
          action && profileId
            ? { ...action, scope, profileId, sessionId: browser.sessionId }
            : { kind: 'read', scope, sessionId: browser.sessionId },
        )
        if (!response) throw new Error('Could not connect to the browser.')
        if ('error' in response) throw new Error(response.error)
        if (seq === version.current) {
          active.current = response.profileId
          setSnapshot(response)
          setFailed(false)
        }
        return true
      } catch (error) {
        if (seq === version.current) {
          if (!profileId) setFailed(true)
          else
            toast.error(
              error instanceof Error ? error.message : 'Could not update the browser profile.',
            )
        }
        return false
      }
    },
    [bridge, scope, browser.sessionId],
  )

  useEffect(() => {
    const handleChange = (change: ProfileChange) => {
      if (change.profileId !== null && change.profileId !== active.current) return
      if (change.error) toast.error(change.error)
      void request()
    }
    const unwatch = watchDesktopBridge({
      bridge,
      event: 'onProfileChanged',
      onReport: (change) => handleChange(change as ProfileChange),
    })
    void request()
    return () => {
      version.current++
      unwatch()
    }
  }, [bridge, request])

  if (failed)
    return (
      <ProfileFailure
        retry={() => {
          setFailed(false)
          void request()
        }}
      />
    )
  if (!snapshot) return <LoadingProfile />
  const act = async (action: ProfileAction) => {
    setBusy(true)
    const ok = await request(action)
    setBusy(false)
    return ok
  }
  return (
    <BrowserTab
      key={snapshot.profileId}
      {...browser}
      controls={{ ...snapshot, scopeName, busy, act }}
    />
  )
}

function ProjectBrowser({
  projectId,
  bridge,
  browser,
}: {
  projectId: string | undefined
  bridge: ProfileBridge
  browser: BrowserProps
}) {
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const groups = useCloudQuery({ key: GROUPS_KEY, load: fetchGroups })
  const project = projects.data?.find((entry) => entry.id === projectId)
  if (projectId && !project) {
    if (projects.state === EQueryState.Loading) return <LoadingProfile />
    return <ProfileFailure retry={projects.reload} />
  }
  const binding = scopeOf({ sessionId: browser.sessionId, project, groups: groups.data ?? [] })
  return (
    <ScopedBrowser
      key={`${browser.sessionId}:${binding.scope}`}
      {...binding}
      bridge={bridge}
      browser={browser}
    />
  )
}

export function ProfileBrowser({
  projectId,
  ...browser
}: BrowserProps & { projectId: string | undefined }) {
  const bridge = useSyncExternalStore(subscribe, profileBridge, () => undefined)
  if (!bridge) return <BrowserTab {...browser} />
  return <ProjectBrowser projectId={projectId} bridge={bridge} browser={browser} />
}
