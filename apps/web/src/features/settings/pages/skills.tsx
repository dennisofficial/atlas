'use client'

import { ESkillScope } from '@dltech/atlas-wire/web'

import { SkillsListPage } from '../parts/skills-list-view'

export function SkillsPage() {
  return (
    <SkillsListPage
      target={{ scope: ESkillScope.Personal }}
      title="Skills"
      detailHref={(name) => `/settings/skills/${encodeURIComponent(name)}`}
    />
  )
}
