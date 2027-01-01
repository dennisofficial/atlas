import type { Href } from 'expo-router'

export const backlogRouteOf = ({
  projectId,
  projectName,
}: {
  projectId: string
  projectName?: string | undefined
}): Href => ({
  pathname: '/backlog/[projectId]',
  params: { projectId, ...(projectName === undefined ? {} : { projectName }) },
})

export const backlogItemRouteOf = ({
  projectId,
  number,
}: {
  projectId: string
  number: number
}): Href => ({
  pathname: '/backlog/[projectId]/[number]',
  params: { projectId, number: String(number) },
})

export const newBacklogItemRouteOf = ({
  projectId,
  routineId,
}: {
  projectId: string
  routineId?: string | null | undefined
}): Href => ({
  pathname: '/backlog-form',
  params: { projectId, ...(typeof routineId === 'string' ? { routineId } : {}) },
})

export const editBacklogItemRouteOf = ({
  projectId,
  number,
}: {
  projectId: string
  number: number
}): Href => ({
  pathname: '/backlog-form',
  params: { projectId, number: String(number) },
})

export const backlogReorderRouteOf = ({
  projectId,
  routine,
}: {
  projectId: string
  routine: string
}): Href => ({
  pathname: '/backlog-reorder',
  params: { projectId, routine },
})

export const DECISIONS_ROUTE: Href = '/decisions'

export const itemNumberOf = (param: string | undefined): number | undefined => {
  const number = Number(param)
  return Number.isInteger(number) && number > 0 ? number : undefined
}
