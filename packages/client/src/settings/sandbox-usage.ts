import type { SandboxUsage } from '@dltech/atlas-wire/web'

import { diskLabelOf, SANDBOX_PAGE, sizeLabelOf } from './sandbox-sources'
import { ESettingsScopeKind, settingsPageHref, type TSettingsScopeRef } from './scope-navigation'

export enum ESandboxUsageSubject {
  Size = 'Size',
  Disk = 'Disk',
}

export type ISandboxUsageRow = {
  id: string
  scopeName: string
  subject: ESandboxUsageSubject
  detail: string
  href: string
}

export type ISandboxUsage = { rows: ISandboxUsageRow[]; footer: string | null }

type UsageProject = SandboxUsage['projects'][number]
type UsageGroup = SandboxUsage['groups'][number]

const MAX_NAMED_PROJECTS = 3

const overridesSize = (entry: UsageGroup | UsageProject): boolean => entry.vcpus !== null
const overridesDisk = (entry: UsageGroup | UsageProject): boolean => entry.diskGb !== null

const namesOf = (names: readonly string[]): string => {
  if (names.length > MAX_NAMED_PROJECTS) return `${names.length} projects`
  if (names.length === 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
}

const countLabelOf = (count: number): string => (count === 1 ? '1 project' : `${count} projects`)

const rowsOf = ({
  id,
  scopeName,
  scope,
  entry,
  appliesToCount,
}: {
  id: string
  scopeName: string
  scope: TSettingsScopeRef
  entry: UsageGroup | UsageProject
  appliesToCount: number | null
}): ISandboxUsageRow[] => {
  const href = settingsPageHref({ scope, page: SANDBOX_PAGE })
  const rows: ISandboxUsageRow[] = []
  if (overridesSize(entry) && entry.vcpus !== null) {
    const size = sizeLabelOf({ vcpus: entry.vcpus, memoryGb: entry.memoryGb })
    rows.push({
      id: `${id}:size`,
      scopeName,
      subject: ESandboxUsageSubject.Size,
      detail:
        appliesToCount === null || appliesToCount === 0
          ? size
          : `${size}, applies to ${countLabelOf(appliesToCount)}`,
      href,
    })
  }
  if (overridesDisk(entry) && entry.diskGb !== null) {
    rows.push({
      id: `${id}:disk`,
      scopeName,
      subject: ESandboxUsageSubject.Disk,
      detail: diskLabelOf(entry.diskGb),
      href,
    })
  }
  return rows
}

const groupRowsOf = ({ usage, projects }: { usage: SandboxUsage; projects: UsageProject[] }) =>
  usage.groups.flatMap((group) => {
    const members = projects.filter((project) => project.groupId === group.id)
    return rowsOf({
      id: group.id,
      scopeName: group.name,
      scope: { kind: ESettingsScopeKind.Group, groupId: group.id },
      entry: group,
      appliesToCount: members.filter((member) => !overridesSize(member)).length,
    })
  })

const projectRowsOf = (projects: UsageProject[]) =>
  projects.flatMap((project) =>
    rowsOf({
      id: project.id,
      scopeName: project.name,
      scope: { kind: ESettingsScopeKind.Project, projectId: project.id },
      entry: project,
      appliesToCount: null,
    }),
  )

const footerOf = (inheriting: readonly UsageProject[]): string | null => {
  if (inheriting.length === 0) return null
  const verb = inheriting.length === 1 ? 'uses' : 'use'
  return `${namesOf(inheriting.map((project) => project.name))} ${verb} the values above.`
}

export const sandboxUsageOf = ({
  usage,
  viewer,
}: {
  usage: SandboxUsage
  viewer: TSettingsScopeRef
}): ISandboxUsage => {
  const groupOverrides = new Set(
    usage.groups.filter((group) => overridesSize(group) || overridesDisk(group)).map((g) => g.id),
  )
  const isPlain = (project: UsageProject): boolean =>
    !overridesSize(project) && !overridesDisk(project)
  if (viewer.kind === ESettingsScopeKind.Group) {
    const members = usage.projects.filter((project) => project.groupId === viewer.groupId)
    return { rows: projectRowsOf(members), footer: footerOf(members.filter(isPlain)) }
  }
  const inheriting = usage.projects.filter(
    (project) =>
      isPlain(project) && (project.groupId === null || !groupOverrides.has(project.groupId)),
  )
  return {
    rows: [...groupRowsOf({ usage, projects: usage.projects }), ...projectRowsOf(usage.projects)],
    footer: footerOf(inheriting),
  }
}
