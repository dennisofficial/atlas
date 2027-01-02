import { randomUUID } from 'node:crypto'

import { Keeper } from './client'
import { EKeeperMessage, EKeeperRequest, KEEPER_PROTOCOL, type KeeperRequest } from './protocol'
import { ProcessTable } from './table'

export const localKeeper = (): Keeper => {
  const table = new ProcessTable({ emit: (message) => keeper.receive(message) })
  const answer = async (request: KeeperRequest): Promise<void> => {
    if (request.type === EKeeperRequest.Shutdown) {
      await table.stop()
      keeper.receive({ type: EKeeperMessage.Reply, req: request.req })
      return
    }
    const reply = table.handle(request)
    if (reply !== null) keeper.receive(reply)
  }
  const keeper: Keeper = new Keeper({
    send: (request) => void answer(request),
    close: () => undefined,
    closed: Promise.resolve(),
    durable: false,
  })
  keeper.receive({
    type: EKeeperMessage.Greeting,
    protocol: KEEPER_PROTOCOL,
    generation: randomUUID(),
  })
  return keeper
}
