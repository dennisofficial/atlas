import { EBacklogRefusal } from '@dltech/atlas-core'
import type { BacklogItemSummary, BacklogOutcome } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  BACKLOG_MOVE_FAILED,
  createBacklogMoveQueue,
  type TSaveBacklogMove,
} from '../reorder/backlog-moves'
import { itemOf } from './backlog-fixtures'

const items = [itemOf({ number: 1 }), itemOf({ number: 2 }), itemOf({ number: 3 })]

const accepted: BacklogOutcome = { ok: true, item: itemOf() }

const refused: BacklogOutcome = {
  ok: false,
  refusal: EBacklogRefusal.Closed,
  message: 'The item is closed.',
  holder: null,
  item: itemOf(),
}

const setup = () => {
  const alerts: string[] = []
  const queue = createBacklogMoveQueue({ onUnwatchedFailure: (message) => alerts.push(message) })
  const open = () => {
    const orders: number[][] = []
    const failures: (string | null)[] = []
    const settled: number[] = []
    const view = queue.open({
      projectId: 'p1',
      onOrder: (next: readonly BacklogItemSummary[]) =>
        orders.push(next.map((item) => item.number)),
      onFailure: (message) => failures.push(message),
      onSettled: () => settled.push(1),
    })
    return { view, orders, failures, settled }
  }
  return { alerts, open }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const heldSave = () => {
  const sent: unknown[] = []
  const replies: ((outcome: BacklogOutcome) => void)[] = []
  const save: TSaveBacklogMove = (move) => {
    sent.push(move)
    return new Promise((resolve) => replies.push(resolve))
  }
  const reply = async (outcome: BacklogOutcome) => {
    await settle()
    replies.shift()?.(outcome)
    await settle()
  }
  return { sent, save, reply }
}

describe('reordering the backlog', () => {
  it('shows the new order at once and saves the place', async () => {
    const saved: unknown[] = []
    const { view, orders, settled } = setup().open()
    view.load(items)
    await view.move({
      number: 3,
      to: 0,
      save: async (move) => {
        saved.push(move)
        return accepted
      },
    })
    expect(orders.at(-1)).toEqual([3, 1, 2])
    expect(saved).toEqual([{ number: 3, place: { before: 1 } }])
    expect(settled).toEqual([1])
  })

  it('sends a second move only after the first one is answered', async () => {
    const { view, orders, settled } = setup().open()
    const { sent, save, reply } = heldSave()
    view.load(items)
    void view.move({ number: 3, to: 0, save })
    void view.move({ number: 2, to: 0, save })
    await settle()
    expect(sent).toHaveLength(1)
    await reply(accepted)
    expect(sent).toEqual([
      { number: 3, place: { before: 1 } },
      { number: 2, place: { before: 3 } },
    ])
    expect(orders.at(-1)).toEqual([2, 3, 1])
    expect(settled).toEqual([])
    await reply(accepted)
    expect(settled).toEqual([1])
  })

  it('keeps the shown order when a refresh arrives while a move is pending', async () => {
    const { view, orders } = setup().open()
    const { save, reply } = heldSave()
    view.load(items)
    void view.move({ number: 3, to: 0, save })
    view.load(items)
    expect(orders.at(-1)).toEqual([3, 1, 2])
    await reply(accepted)
    view.load([items[2]!, items[0]!, items[1]!])
    expect(orders.at(-1)).toEqual([3, 1, 2])
  })

  it('shows a pending move on a screen that opens again', async () => {
    const { open } = setup()
    const first = open()
    const { sent, save, reply } = heldSave()
    first.view.load(items)
    void first.view.move({ number: 3, to: 0, save })
    first.view.close()
    const second = open()
    second.view.load(items)
    expect(second.orders.at(-1)).toEqual([3, 1, 2])
    void second.view.move({ number: 2, to: 0, save })
    await settle()
    expect(sent).toHaveLength(1)
    await reply(accepted)
    await reply(accepted)
    expect(sent).toHaveLength(2)
    expect(second.settled).toEqual([1])
    expect(first.settled).toEqual([])
  })

  it('puts the order back with the words of the server when it refuses', async () => {
    const { view, orders, failures } = setup().open()
    view.load(items)
    await view.move({ number: 1, to: 2, save: async () => refused })
    expect(orders.at(-1)).toEqual([1, 2, 3])
    expect(failures.at(-1)).toBe('The item is closed.')
  })

  it('keeps the moves the server took when a later one fails', async () => {
    const { view, orders, failures, settled } = setup().open()
    const { save, reply } = heldSave()
    view.load(items)
    void view.move({ number: 3, to: 0, save })
    void view.move({ number: 2, to: 0, save })
    await reply(accepted)
    await reply(refused)
    expect(orders.at(-1)).toEqual([3, 1, 2])
    expect(failures.at(-1)).toBe('The item is closed.')
    expect(settled).toEqual([1])
  })

  it('tells of a failed save after the screen is gone', async () => {
    const { open, alerts } = setup()
    const { view } = open()
    view.load(items)
    const moving = view.move({
      number: 2,
      to: 0,
      save: async () => {
        throw new Error('offline')
      },
    })
    view.close()
    await moving
    expect(alerts).toEqual([BACKLOG_MOVE_FAILED])
  })

  it('saves nothing when the item stays where it was', async () => {
    const saved: unknown[] = []
    const { view, orders } = setup().open()
    view.load(items)
    await view.move({
      number: 2,
      to: 1,
      save: async (move) => {
        saved.push(move)
        return accepted
      },
    })
    expect(saved).toEqual([])
    expect(orders).toEqual([[1, 2, 3]])
  })
})
