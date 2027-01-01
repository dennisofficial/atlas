export enum EBacklogEnd {
  Top = 'top',
  Bottom = 'bottom',
}

export type BacklogPlace = EBacklogEnd | { before: number } | { after: number }

export type BacklogSeat = { number: number; position: number }

export type BacklogPlacement = {
  position: number
  respaced: readonly BacklogSeat[]
}

export const BACKLOG_POSITION_STEP = 1024

const SMALLEST_GAP = 1e-6

const byPosition = (left: BacklogSeat, right: BacklogSeat): number =>
  left.position - right.position || left.number - right.number

const indexOfPlace = (args: {
  seats: readonly BacklogSeat[]
  place: BacklogPlace
}): number | undefined => {
  const { seats, place } = args
  if (place === EBacklogEnd.Top) return 0
  if (place === EBacklogEnd.Bottom) return seats.length
  const neighbour = 'before' in place ? place.before : place.after
  const at = seats.findIndex((seat) => seat.number === neighbour)
  if (at < 0) return undefined
  return 'before' in place ? at : at + 1
}

const between = (args: {
  left: BacklogSeat | undefined
  right: BacklogSeat | undefined
}): number | undefined => {
  const { left, right } = args
  if (left === undefined && right === undefined) return BACKLOG_POSITION_STEP
  if (left === undefined) return (right?.position ?? 0) - BACKLOG_POSITION_STEP
  if (right === undefined) return left.position + BACKLOG_POSITION_STEP
  if (right.position - left.position < SMALLEST_GAP) return undefined
  return (left.position + right.position) / 2
}

export const placeInBacklog = (args: {
  seats: readonly BacklogSeat[]
  number: number
  place: BacklogPlace
}): BacklogPlacement | undefined => {
  const seats = args.seats.filter((seat) => seat.number !== args.number).sort(byPosition)
  const index = indexOfPlace({ seats, place: args.place })
  if (index === undefined) return undefined
  const position = between({ left: seats[index - 1], right: seats[index] })
  if (position !== undefined) return { position, respaced: [] }
  const spread = (at: number): number => (at + 1) * BACKLOG_POSITION_STEP
  return {
    position: spread(index),
    respaced: seats.map((seat, at) => ({
      number: seat.number,
      position: spread(at < index ? at : at + 1),
    })),
  }
}
