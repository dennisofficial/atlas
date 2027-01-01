import type { BacklogListOutput, BacklogReadOutput } from '@dltech/atlas-protocol'

import type { SessionBacklogApi } from '../session-backlog-api'

export type FakeBacklog = SessionBacklogApi & {
  calls: { list: number; read: number[] }
  set: (next: { list?: BacklogListOutput; items?: readonly BacklogReadOutput[] }) => void
  refuse: (message: string | null) => void
}

export const fakeBacklog = (): FakeBacklog => {
  let list: BacklogListOutput = { items: [], total: 0 }
  let items: readonly BacklogReadOutput[] = []
  let refusal: string | null = null
  const calls: FakeBacklog['calls'] = { list: 0, read: [] }

  return {
    calls,
    backlogList: async () => {
      calls.list += 1
      if (refusal !== null) throw new Error(refusal)
      return list
    },
    backlogRead: async (input) => {
      calls.read.push(input.number)
      const found = items.find((held) => held.item.number === input.number)
      if (refusal !== null || found === undefined) throw new Error(refusal ?? 'no such item')
      return found
    },
    set: (next) => {
      list = next.list ?? list
      items = next.items ?? items
    },
    refuse: (message) => {
      refusal = message
    },
  }
}
