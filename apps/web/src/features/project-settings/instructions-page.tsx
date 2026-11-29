'use client'

import { PROJECT_INSTRUCTION_CHAR_LIMIT } from '@dltech/atlas-wire/web'
import {
  ESettingsScopeKind,
  PROJECT_INHERITED_INSTRUCTIONS_DESCRIPTION,
  inheritedInstructionsOf,
} from '@dltech/atlas-client/settings'

import { fetchGroupInstructions } from '@/features/groups/data/group-instructions-api'
import { fetchGroups, GROUPS_KEY } from '@/features/groups/data/groups-api'
import { fetchInstructions } from '@/features/settings/data/personal/instructions-api'
import { QueryPage } from '@/features/settings/data/personal/query-boundary'
import { InheritedInstructionsSection } from '@/features/settings/parts/inherited-instructions-section'
import { ScopedInstructionsEditor } from '@/features/settings/parts/scoped-instructions-editor'
import {
  InstructionsActionsSkeleton,
  InstructionsSkeleton,
} from '@/features/settings/skeletons/library-skeletons'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { useProjectContext } from './data/project-context'
import { fetchProjectInstructions, saveProjectInstructions } from './data/project-instructions-api'

type InheritedGroup = { groupId: string; name: string; text: string } | null

async function fetchInheritedGroup(groupId: string | null): Promise<InheritedGroup> {
  if (groupId === null) return null
  const [groups, doc] = await Promise.all([fetchGroups(), fetchGroupInstructions(groupId)])
  const name = groups.find((group) => group.id === groupId)?.name
  return name === undefined ? null : { groupId, name, text: doc.content }
}

function InheritedLayers({ projectId, groupId }: { projectId: string; groupId: string | null }) {
  const personal = useCloudQuery({ key: 'personal-instructions', load: fetchInstructions })
  const group = useCloudQuery({
    key: `${GROUPS_KEY}:inherited-instructions:${groupId ?? 'none'}`,
    load: () => fetchInheritedGroup(groupId),
  })
  if (personal.state !== EQueryState.Ready || group.state !== EQueryState.Ready) return null
  return (
    <InheritedInstructionsSection
      description={PROJECT_INHERITED_INSTRUCTIONS_DESCRIPTION}
      layers={inheritedInstructionsOf({
        from: { scope: { kind: ESettingsScopeKind.Project, projectId }, page: 'instructions' },
        personal: personal.data.text,
        group: group.data,
      })}
    />
  )
}

export function ProjectInstructionsPage() {
  const { projectId, project } = useProjectContext()
  const query = useCloudQuery({
    key: `project-instructions:${projectId}`,
    load: () => fetchProjectInstructions(projectId),
  })
  return (
    <QueryPage
      query={query}
      title="Instructions"
      actions={<InstructionsActionsSkeleton />}
      skeleton={<InstructionsSkeleton />}
    >
      {(doc) => (
        <>
          <ScopedInstructionsEditor
            content={doc.content}
            limit={PROJECT_INSTRUCTION_CHAR_LIMIT}
            ariaLabel="Project ATLAS.md"
            save={(content) => saveProjectInstructions({ projectId, content })}
            onSaved={query.reload}
          />
          <InheritedLayers projectId={projectId} groupId={project.groupId} />
        </>
      )}
    </QueryPage>
  )
}
