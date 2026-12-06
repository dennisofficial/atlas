import type { IProjectGroup, ISessionEntry } from './session-groups'

export interface ICardEdges {
  top: boolean
  bottom: boolean
}

const holds = ({ entry, id }: { entry: ISessionEntry; id: string }): boolean =>
  entry.id === id || entry.children.some((child) => holds({ entry: child, id }))

export const selectedGroupKeyOf = ({
  groups,
  activeId,
}: {
  groups: readonly IProjectGroup[]
  activeId: string | null
}): string | null => {
  if (activeId === null) return null
  const holder = groups.find((group) =>
    group.sessions.some((entry) => holds({ entry, id: activeId })),
  )
  return holder?.key ?? null
}

export const headerCardEdgesOf = ({ rows }: { rows: number }): ICardEdges => ({
  top: true,
  bottom: rows === 0,
})

export const rowCardEdgesOf = ({ index, rows }: { index: number; rows: number }): ICardEdges => ({
  top: false,
  bottom: index === rows - 1,
})
