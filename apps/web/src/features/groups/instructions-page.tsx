'use client'

import { GROUP_INSTRUCTION_CHAR_LIMIT } from '@dltech/atlas-wire/web'
import {
  ESettingsScopeKind,
  INHERITED_INSTRUCTIONS_DESCRIPTION,
  inheritedInstructionsOf,
} from '@dltech/atlas-client/settings'

import { fetchInstructions } from '@/features/settings/data/personal/instructions-api'
import { QueryPage } from '@/features/settings/data/personal/query-boundary'
import { InheritedInstructionsSection } from '@/features/settings/parts/inherited-instructions-section'
import { ScopedInstructionsEditor } from '@/features/settings/parts/scoped-instructions-editor'
import {
  InstructionsActionsSkeleton,
  InstructionsSkeleton,
} from '@/features/settings/skeletons/library-skeletons'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'
import { useRouteParam } from '@/lib/route-param'

import { fetchGroupInstructions, saveGroupInstructions } from './data/group-instructions-api'

function InheritedPersonal({ groupId }: { groupId: string }) {
  const personal = useCloudQuery({ key: 'personal-instructions', load: fetchInstructions })
  if (personal.state !== EQueryState.Ready) return null
  return (
    <InheritedInstructionsSection
      description={INHERITED_INSTRUCTIONS_DESCRIPTION}
      layers={inheritedInstructionsOf({
        from: { scope: { kind: ESettingsScopeKind.Group, groupId }, page: 'instructions' },
        personal: personal.data.text,
        group: null,
      })}
    />
  )
}

export function GroupInstructionsPage() {
  const groupId = useRouteParam('groupId')
  const query = useCloudQuery({
    key: `group-instructions:${groupId}`,
    load: () => fetchGroupInstructions(groupId),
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
            limit={GROUP_INSTRUCTION_CHAR_LIMIT}
            ariaLabel="Group ATLAS.md"
            save={(content) => saveGroupInstructions({ groupId, content })}
            onSaved={query.reload}
          />
          <InheritedPersonal groupId={groupId} />
        </>
      )}
    </QueryPage>
  )
}
