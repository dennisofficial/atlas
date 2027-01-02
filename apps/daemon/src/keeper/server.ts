import { randomUUID } from 'node:crypto'
import { chmodSync, rmSync } from 'node:fs'

import { recordKeeperIdentity } from './identity'
import { LineReader, LineWriter, parsedJson } from './lines'
import { acquireKeeperLock } from './lock'
import { Ownership, type Connection } from './ownership'
import {
  EKeeperMessage,
  EKeeperRequest,
  KEEPER_PROTOCOL,
  ORPHAN_MS_ENV,
  keeperRequestSchema,
  keeperSocketPathOf,
} from './protocol'
import { reapOrphans, recordRoster } from './roster'
import { ProcessTable } from './table'

const IDLE_EXIT_MS = 60_000

export const serveKeeper = async (args: {
  home: string
  env: Record<string, string | undefined>
}): Promise<boolean> => {
  const lock = acquireKeeperLock(args.home)
  if (lock === null) return false
  const path = keeperSocketPathOf(args.home)
  rmSync(path, { force: true })
  recordKeeperIdentity(args.home)
  reapOrphans(args.home)

  const generation = randomUUID()
  const orphanMs = Number(args.env[ORPHAN_MS_ENV] ?? 0)
  let abandoned: ReturnType<typeof setTimeout> | undefined

  const ownership = new Ownership({
    table: () => table,
    changed: () => watchForAbandonment(),
  })
  const table = new ProcessTable({
    emit: (message) => ownership.send(message),
    changed: () => {
      recordRoster({ home: args.home, running: table.runningWork() })
      watchForAbandonment()
    },
  })

  const leave = async (): Promise<never> => {
    await table.stop()
    rmSync(path, { force: true })
    lock.release()
    process.exit(0)
  }

  const watchForAbandonment = (): void => {
    clearTimeout(abandoned)
    if (ownership.held) return
    const idle = table.runningWork().length === 0
    const limit = idle ? IDLE_EXIT_MS : orphanMs
    if (limit <= 0) return
    abandoned = setTimeout(() => void leave(), limit)
  }

  const receive = async (connection: Connection, line: string): Promise<void> => {
    const request = keeperRequestSchema.safeParse(parsedJson(line))
    if (!request.success) {
      console.error(`keeper dropped an unreadable request: ${request.error.message}`)
      return
    }
    if (request.data.type === EKeeperRequest.Shutdown) {
      await table.stop()
      connection.writer.send({ type: EKeeperMessage.Reply, req: request.data.req })
      await leave()
      return
    }
    if (request.data.type === EKeeperRequest.Claim) {
      ownership.claim({ connection, req: request.data.req })
      return
    }
    if (!ownership.isOwner(connection)) {
      console.error(`keeper ignored ${request.data.type} from a daemon that does not own it`)
      return
    }
    const reply = table.handle(request.data)
    if (reply !== null) connection.writer.send(reply)
  }

  Bun.listen<Connection>({
    unix: path,
    socket: {
      open(socket) {
        const writer = new LineWriter(socket)
        const connection: Connection = {
          writer,
          reader: new LineReader((line) => void receive(connection, line)),
        }
        socket.data = connection
        writer.send({ type: EKeeperMessage.Greeting, protocol: KEEPER_PROTOCOL, generation })
      },
      data(socket, bytes) {
        socket.data.reader.push(bytes)
      },
      drain(socket) {
        socket.data.writer.flush()
      },
      close(socket) {
        ownership.drop(socket.data)
      },
    },
  })
  chmodSync(path, 0o600)
  process.on('SIGTERM', () => void leave())
  process.on('SIGINT', () => void leave())
  watchForAbandonment()
  return true
}
