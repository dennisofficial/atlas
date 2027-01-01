import { type BacklogPlace, EBacklogEnd } from '@dltech/atlas-core'

export type BacklogMove = { number: number; place: BacklogPlace }

export const backlogMoveOf = (args: {
  numbers: readonly number[]
  number: number
  to: number
}): BacklogMove | undefined => {
  const { numbers, number, to } = args
  const from = numbers.indexOf(number)
  if (from === -1 || from === to || to < 0 || to >= numbers.length) return undefined
  const others = numbers.filter((other) => other !== number)
  const next = others[to]
  if (next !== undefined) return { number, place: { before: next } }
  const last = others.at(-1)
  return { number, place: last === undefined ? EBacklogEnd.Bottom : { after: last } }
}

export const movedItems = <T extends { number: number }>(args: {
  items: readonly T[]
  move: BacklogMove
}): readonly T[] => {
  const { items, move } = args
  const moved = items.find((item) => item.number === move.number)
  if (moved === undefined) return items
  const others = items.filter((item) => item !== moved)
  if (move.place === EBacklogEnd.Top) return [moved, ...others]
  if (move.place === EBacklogEnd.Bottom) return [...others, moved]
  const place = move.place
  const isBefore = 'before' in place
  const neighbour = others.findIndex(
    (item) => item.number === (isBefore ? place.before : place.after),
  )
  if (neighbour === -1) return items
  const at = isBefore ? neighbour : neighbour + 1
  return [...others.slice(0, at), moved, ...others.slice(at)]
}
