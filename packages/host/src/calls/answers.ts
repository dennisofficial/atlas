import type { EDaemonAnswer } from '@dltech/atlas-core'

import type { DaemonAnswer } from './errors'
import type { DaemonLink } from './link'

type Asked = { promise: Promise<DaemonAnswer>; resolve(answer: DaemonAnswer): void }

export class Answers {
  private readonly asking = new Map<string, Asked>()
  private readonly link: DaemonLink
  private readonly epoch: () => number

  constructor(args: { link: DaemonLink; epoch(): number }) {
    this.link = args.link
    this.epoch = args.epoch
  }

  ask(key: string): Promise<DaemonAnswer> {
    if (!this.link.ready) return Promise.resolve('unavailable')
    const already = this.asking.get(key)
    if (already !== undefined) return already.promise
    const asked = Promise.withResolvers<DaemonAnswer>()
    this.asking.set(key, asked)
    this.link.send({ kind: 'answer', key, epoch: this.epoch() })
    return asked.promise
  }

  askOnce(args: { key: string; ready: Promise<unknown> }): Promise<DaemonAnswer> {
    return args.ready.then(
      () => this.ask(args.key),
      () => 'unavailable',
    )
  }

  settle(args: { key: string; state: DaemonAnswer | EDaemonAnswer }): void {
    const asked = this.asking.get(args.key)
    if (asked === undefined) return
    this.asking.delete(args.key)
    asked.resolve(args.state as DaemonAnswer)
  }

  refuseAll(): void {
    for (const key of [...this.asking.keys()]) this.settle({ key, state: 'unavailable' })
  }
}
