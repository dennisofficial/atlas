import type { IProjectGroup, ISessionEntry } from './session-groups'

export const SELECTED_CARD_ALPHA = 0.4

const HEX = /^#([0-9a-f]{6})$/i

const channelsOf = (color: string): number[] | null => {
  const digits = HEX.exec(color)?.[1]
  if (digits === undefined) return null
  return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16))
}

export const cardSurfaceOf = ({
  accent,
  base,
  alpha = SELECTED_CARD_ALPHA,
}: {
  accent: string
  base: string
  alpha?: number
}): string => {
  const over = channelsOf(accent)
  const under = channelsOf(base)
  if (over === null || under === null) return base
  const blended = under.map((channel, index) =>
    Math.round((over[index] ?? channel) * alpha + channel * (1 - alpha)),
  )
  return `#${blended.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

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
