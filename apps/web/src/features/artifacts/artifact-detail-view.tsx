'use client'

import { useState } from 'react'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@dltech/atlas-ui/components/tabs'
import type { ArtifactGetOutput } from '@dltech/atlas-wire/web'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { useRouteParam } from '@/lib/route-param'
import { useCloudQuery } from '@/lib/use-cloud-query'

import { useArtifactActions } from './artifact-actions'
import { ArtifactData } from './artifact-data-view'
import { ArtifactHeader } from './artifact-header'
import { ArtifactBuildLog } from './artifact-logs'
import { ArtifactPreview, EPreviewMode } from './artifact-preview'
import { ArtifactDetailSkeleton } from './artifact-skeletons'
import { artifactKeyOf, fetchArtifact } from './artifacts-api'

enum EArtifactDetailTab {
  Preview = 'preview',
  Data = 'data',
}

const isDetailTab = (value: unknown): value is EArtifactDetailTab =>
  value === EArtifactDetailTab.Preview || value === EArtifactDetailTab.Data

function ArtifactTabs({ data }: { data: ArtifactGetOutput }) {
  const { artifact, build } = data
  const [tab, setTab] = useState(EArtifactDetailTab.Preview)

  const handleTabChange = (value: unknown) => {
    if (isDetailTab(value)) setTab(value)
  }

  return (
    <Tabs value={tab} onValueChange={handleTabChange}>
      <div className="flex flex-col gap-4">
        <div className="flex items-end border-b border-border">
          <TabsList variant="line">
            <TabsTrigger value={EArtifactDetailTab.Preview}>Preview</TabsTrigger>
            <TabsTrigger value={EArtifactDetailTab.Data}>Data</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value={EArtifactDetailTab.Preview}>
          <div className="flex flex-col gap-6">
            <ArtifactPreview
              url={artifact.url}
              name={artifact.name}
              mode={EPreviewMode.Live}
              className="aspect-[16/10] w-full"
            />
            <ArtifactBuildLog build={build} />
          </div>
        </TabsContent>
        <TabsContent value={EArtifactDetailTab.Data}>
          <ArtifactData ref={artifact.subdomain} />
        </TabsContent>
      </div>
    </Tabs>
  )
}

export function ArtifactDetail({ data }: { data: ArtifactGetOutput }) {
  const { artifact } = data
  const actions = useArtifactActions({ ref: artifact.subdomain })

  return (
    <div className="flex flex-col gap-6">
      <ArtifactHeader
        artifact={artifact}
        busy={actions.busy}
        onDelete={() => void actions.handleDelete()}
      />
      <ArtifactTabs data={data} />
    </div>
  )
}

export function ArtifactDetailView() {
  const subdomain = useRouteParam('subdomain')
  const query = useCloudQuery({
    key: artifactKeyOf(subdomain),
    load: () => fetchArtifact(subdomain),
  })

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-10">
        <QueryGate query={query} label="this artifact" skeleton={<ArtifactDetailSkeleton />}>
          {(data) => <ArtifactDetail data={data} />}
        </QueryGate>
      </div>
    </div>
  )
}
