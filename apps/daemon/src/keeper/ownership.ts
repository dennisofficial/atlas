import type { LineReader, LineWriter } from './lines'
import { EKeeperMessage, EKeeperRequest, type KeeperMessage } from './protocol'
import type { ProcessTable } from './table'

export type Connection = { reader: LineReader; writer: LineWriter }

type Claim = { connection: Connection; req: number }

export class Ownership {
  private owner: Connection | null = null
  private waiting: Claim[] = []
  private adopted = false

  constructor(private readonly args: { table(): ProcessTable; changed(): void }) {}

  get held(): boolean {
    return this.owner !== null
  }

  isOwner(connection: Connection): boolean {
    return this.owner === connection
  }

  send(message: KeeperMessage): void {
    const replaces = message.type === EKeeperMessage.Grew ? `grew:${message.id}` : undefined
    this.owner?.writer.send(message, replaces)
  }

  claim(claim: Claim): void {
    if (this.owner !== null && this.owner !== claim.connection) {
      this.waiting.push(claim)
      claim.connection.writer.send({ type: EKeeperMessage.Owned })
      return
    }
    this.grant(claim)
  }

  drop(connection: Connection): void {
    this.waiting = this.waiting.filter((claim) => claim.connection !== connection)
    if (this.owner !== connection) return
    this.owner = null
    const next = this.waiting.shift()
    if (next === undefined) this.args.changed()
    else this.grant(next)
  }

  private grant(claim: Claim): void {
    const reply = this.args.table().handle({ type: EKeeperRequest.Claim, req: claim.req })
    if (reply === null) return
    this.owner = claim.connection
    claim.connection.writer.send({ ...reply, adopted: this.adopted })
    this.adopted = true
    this.args.changed()
  }
}
