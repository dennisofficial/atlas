'use client'

import { useMemo } from 'react'

import { skillsDescriptionOf } from '@dltech/atlas-client/settings'

import { useSkillLayers } from '@/features/settings/data/shared/use-layers'
import {
  InheritedLayers,
  InheritedRow,
} from '@/features/settings/parts/layers/inherited-layer-section'
import { SourceLabel } from '@/features/settings/parts/layers/source-label'
import {
  sectionHrefOf,
  skillTargetOf,
  useSettingsScope,
  type SettingsScope,
} from '@/features/settings/scope/settings-scope'
import { SkillsListPage } from '@/features/settings/parts/skills-list-view'
import { EQueryState } from '@/lib/use-cloud-query'

function InheritedSkills({ scope }: { scope: SettingsScope }) {
  const target = useMemo(() => skillTargetOf(scope), [scope])
  const layers = useSkillLayers(target)
  if (layers.state !== EQueryState.Ready) return null
  return (
    <InheritedLayers
      layers={layers.data}
      scope={scope}
      page="skills"
      keyOf={(skill) => skill.name}
      renderRow={({ item, source }) => (
        <InheritedRow key={item.name} shadow={item.overriddenBy}>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-mono text-sm font-medium">{item.name}</span>
            {item.description === '' ? null : (
              <span className="truncate text-xs text-muted-foreground">{item.description}</span>
            )}
          </div>
          <SourceLabel source={source} />
        </InheritedRow>
      )}
    />
  )
}

export function ProjectSkillsPage() {
  const scope = useSettingsScope()
  const target = useMemo(() => skillTargetOf(scope), [scope])
  return (
    <>
      <SkillsListPage
        target={target}
        title="Skills"
        description={skillsDescriptionOf(target)}
        detailHref={(name) =>
          `${sectionHrefOf({ scope, section: 'skills' })}/${encodeURIComponent(name)}`
        }
      />
      <InheritedSkills scope={scope} />
    </>
  )
}
