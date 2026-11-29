'use client'

import Link from 'next/link'
import { FolderXIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'

import { SettingsShell } from '@/features/settings/settings-shell'
import { LoadFailed, LoadingRegion } from '@/features/settings/data/shared/query-gate'
import { SettingsScopeProvider } from '@/features/settings/scope/settings-scope'
import { EQueryState } from '@/lib/use-cloud-query'

import { ProjectProvider } from './data/project-context'
import { useProject } from './data/use-project'
import { ProjectOverviewSkeleton } from './project-skeletons'

const NOT_FOUND = 404

function ProjectNotFound() {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FolderXIcon />
        </EmptyMedia>
        <EmptyTitle>Project not found</EmptyTitle>
        <EmptyDescription>
          It may have been deleted, or it belongs to another account.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/threads" />}>
          Back to Atlas
        </Button>
      </EmptyContent>
    </Empty>
  )
}

export function ProjectSettingsLayout({
  projectId,
  children,
}: {
  projectId: string
  children: ReactNode
}) {
  const { query, save } = useProject(projectId)
  const scope = { kind: ESettingsScopeKind.Project, projectId } as const

  if (query.state === EQueryState.Ready) {
    return (
      <SettingsShell scope={scope}>
        <SettingsScopeProvider scope={{ kind: 'project', projectId }}>
          <ProjectProvider
            projectId={projectId}
            project={query.data}
            save={save}
            reload={query.reload}
          >
            {children}
          </ProjectProvider>
        </SettingsScopeProvider>
      </SettingsShell>
    )
  }
  if (query.state === EQueryState.Failed) {
    return (
      <SettingsShell scope={scope} bare>
        {query.error.status === NOT_FOUND ? (
          <ProjectNotFound />
        ) : (
          <LoadFailed label="this project" message={query.error.message} onRetry={query.reload} />
        )}
      </SettingsShell>
    )
  }
  return (
    <SettingsShell scope={scope} bare>
      <LoadingRegion label="project settings" className="flex flex-col gap-10">
        <ProjectOverviewSkeleton />
      </LoadingRegion>
    </SettingsShell>
  )
}
