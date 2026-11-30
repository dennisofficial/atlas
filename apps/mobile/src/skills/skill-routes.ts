import { groupSkillTarget, type SkillScopeTarget } from '@dltech/atlas-client/settings'
import type { Href } from 'expo-router'

export const skillsRouteOf = (target: SkillScopeTarget): Href => {
  if (target.projectId !== undefined) {
    return `/project-settings/${encodeURIComponent(target.projectId)}/skills`
  }
  if (target.groupId !== undefined) {
    return `/group-settings/${encodeURIComponent(target.groupId)}/skills`
  }
  return '/settings/skills'
}

export const skillDetailRouteOf = ({
  target,
  skill,
}: {
  target: SkillScopeTarget
  skill: string
}): Href => {
  const name = encodeURIComponent(skill)
  if (target.projectId !== undefined) {
    return `/project-settings/${encodeURIComponent(target.projectId)}/skills/${name}`
  }
  if (target.groupId !== undefined) {
    return `/group-settings/${encodeURIComponent(target.groupId)}/skills/${name}`
  }
  return `/settings/skills/${name}`
}

export const skillFileFormRouteOf = ({
  target,
  action,
  path = '',
  folder = false,
}: {
  target: SkillScopeTarget & { skill: string }
  action: string
  path?: string
  folder?: boolean
}): Href => ({
  pathname: '/settings/skill-file',
  params: {
    scope: target.scope,
    projectId: target.projectId,
    groupId: target.groupId,
    skillId: target.skill,
    action,
    path,
    folder: folder ? 'true' : 'false',
  },
})

export const groupSkillsRouteOf = ({ groupId }: { groupId: string }): Href =>
  skillsRouteOf(groupSkillTarget({ groupId }))

export const newSkillRouteOf = (target: SkillScopeTarget): Href => {
  if (target.projectId !== undefined) {
    return `/project-settings/${encodeURIComponent(target.projectId)}/skills-new`
  }
  if (target.groupId !== undefined) {
    return `/group-settings/${encodeURIComponent(target.groupId)}/skills-new`
  }
  return '/settings/skills-new'
}
