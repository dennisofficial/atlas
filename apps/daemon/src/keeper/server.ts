import { randomUUID } from 'node:crypto'
import { chmodSync, rmSync } from 'node:fs'

import { LineReader, LineWriter, parsedJson } from './lines'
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

type Connection = { reader: LineReader; writer: LineWriter }

const answers = async (path: string): Promise<boolean> => {
  try {
    const socket = await Bun.connect({ unix: path, socket: { data: () => undefined } })
    socket.end()
    return true
  } catch {
    return false
  }
}

export const serveKeeper = async (args: {
  home: string
  env: Record<string, string | undefined>
}): Promise<boolean> => {
  const path = keeperSocketPathOf(args.home)
  if (await answers(path)) return false
  rmSync(path, { force: true })
  reapOrphans(args.home)

  const generation = randomUUID()
  const orphanMs = Number(args.env[ORPHAN_MS_ENV] ?? 0)
  let client: Connection | null = null
  let abandoned: ReturnType<typeof setTimeout> | undefined

  const table = new ProcessTable({
    emit: (message) => client?.writer.send(message),
    changed: () => {
      recordRoster({ home: args.home, pids: table.runningPids() })
      watchForAbandonment()
    },
  })

  const leave = async (): Promise<never> => {
    await table.stop()
    rmSync(path, { force: true })
    process.exit(0)
  }

  const watchForAbandonment = (): void => {
    clearTimeout(abandoned)
    if (client !== null) return
    const idle = table.runningPids().length === 0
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
        client = connection
        clearTimeout(abandoned)
        writer.send({ type: EKeeperMessage.Greeting, protocol: KEEPER_PROTOCOL, generation })
      },
      data(socket, bytes) {
        socket.data.reader.push(bytes)
      },
      drain(socket) {
        socket.data.writer.flush()
      },
      close(socket) {
        if (client !== socket.data) return
        client = null
        watchForAbandonment()
      },
    },
  })
  chmodSync(path, 0o600)
  process.on('SIGTERM', () => void leave())
  process.on('SIGINT', () => void leave())
  watchForAbandonment()
  return true
}
