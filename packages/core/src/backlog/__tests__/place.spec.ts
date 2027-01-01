import { describe, expect, it } from 'bun:test'

import { type BacklogPlace, type BacklogSeat, EBacklogEnd, placeInBacklog } from '..'

const seats: BacklogSeat[] = [
  { number: 1, position: 1024 },
  { number: 2, position: 2048 },
  { number: 3, position: 3072 },
]

const orderAfter = (args: { seats: BacklogSeat[]; number: number; place: BacklogPlace }) => {
  const placed = placeInBacklog(args)
  if (placed === undefined) return undefined
  const moved = new Map(placed.respaced.map((seat) => [seat.number, seat.position]))
  const rest = args.seats
    .filter((seat) => seat.number !== args.number)
    .map((seat) => ({ ...seat, position: moved.get(seat.number) ?? seat.position }))
  return [...rest, { number: args.number, position: placed.position }]
    .sort((left, right) => left.position - right.position)
    .map((seat) => seat.number)
}

describe('placing an item', () => {
  it('goes to either end, before or after a neighbour', () => {
    const order = (number: number, place: BacklogPlace) => orderAfter({ seats, number, place })
    expect(order(4, EBacklogEnd.Bottom)).toEqual([1, 2, 3, 4])
    expect(order(4, EBacklogEnd.Top)).toEqual([4, 1, 2, 3])
    expect(order(3, { before: 1 })).toEqual([3, 1, 2])
    expect(order(1, { after: 2 })).toEqual([2, 1, 3])
  })

  it('starts an empty list and refuses an unknown neighbour or itself', () => {
    expect(orderAfter({ seats: [], number: 1, place: EBacklogEnd.Bottom })).toEqual([1])
    expect(orderAfter({ seats, number: 1, place: { before: 9 } })).toBeUndefined()
    expect(orderAfter({ seats, number: 1, place: { after: 1 } })).toBeUndefined()
  })

  it('spreads the list out when a gap is used up, and keeps the order', () => {
    let current = [...seats]
    for (let round = 0; round < 60; round += 1) {
      const number = round % 2 === 0 ? 3 : 2
      const placed = placeInBacklog({ seats: current, number, place: { after: 1 } })
      if (placed === undefined) throw new Error('no place')
      const moved = new Map(placed.respaced.map((seat) => [seat.number, seat.position]))
      current = current.map((seat) => ({
        number: seat.number,
        position:
          seat.number === number ? placed.position : (moved.get(seat.number) ?? seat.position),
      }))
      const order = [...current].sort((left, right) => left.position - right.position)
      expect(order.map((seat) => seat.number)).toEqual([1, number, number === 3 ? 2 : 3])
    }
  })
})
