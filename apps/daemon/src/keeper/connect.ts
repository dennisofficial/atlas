import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Keeper } from './client'
import { KEEPER_DEADLINE_MS } from './deadline'
import { LineReader, LineWriter, parsedJson } from './lines'
import {
  EKeeperMessage,
  KEEPER_FLAG,
  KEEPER_PROTOCOL,
  KEEPER_READY,
  keeperDirOf,
  keeperMessageSchema,
  keeperSocketPathOf,
} from './protocol'

const START_TIMEOUT_MS = 10_000

type Attached = { keeper: Keeper; protocol: number; closed: Promise<void> }

export type ConnectedKeeper = { keeper: Keeper; closed: Promise<void>; adopted: boolean }

const attach = async (path: string): Promise<Attached | null> => {
  let writer: LineWriter | null = null
  let greet: (protocol: number) => void = () => undefined
  let close: () => void = () => undefined
  const greeted = new Promise<number>((resolve) => {
    greet = resolve
  })
  const closed = new Promise<void>((resolve) => {
    close = resolve
  })
  let end: () => void = () => undefined
  const keeper = new Keeper({
    send: (request) => writer?.send(request),
    close: () => end(),
    closed,
    durable: true,
  })
  const reader = new LineReader((line) => {
    const message = keeperMessageSchema.safeParse(parsedJson(line))
    if (!message.success) {
      console.error(`atlas-daemon dropped an unreadable keeper message: ${message.error.message}`)
      return
    }
    keeper.receive(message.data)
    if (message.data.type === EKeeperMessage.Greeting) greet(message.data.protocol)
  })
  try {
    const socket = await Bun.connect({
      unix: path,
      socket: {
        data: (_, bytes) => reader.push(bytes),
        drain: () => writer?.flush(),
        close: () => {
          keeper.fail(new Error('the keeper closed the connection'))
          close()
        },
      },
    })
    writer = new LineWriter(socket)
    end = () => void socket.end()
  } catch {
    return null
  }
  const protocol = await Promise.race([greeted, closed.then(() => null)])
  return protocol === null ? null : { keeper, protocol, closed }
}

const logTailOf = (path: string): string => {
  try {
    return readFileSync(path, 'utf8').slice(-2_000)
  } catch {
    return ''
  }
}

const startKeeper = async (args: {
  home: string
  entry: string
  env: Record<string, string | undefined>
}): Promise<void> => {
  mkdirSync(keeperDirOf(args.home), { recursive: true, mode: 0o700 })
  const logPath = join(keeperDirOf(args.home), 'log')
  const log = openSync(logPath, 'a')
  const child = Bun.spawn({
    cmd: [process.execPath, args.entry, KEEPER_FLAG, args.home],
    env: args.env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: log,
    detached: true,
  })
  closeSync(log)
  child.unref()
  const reader = child.stdout.getReader()
  const expiry = setTimeout(() => void reader.cancel(), START_TIMEOUT_MS)
  let seen = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      seen += Buffer.from(value).toString('utf8')
      if (seen.includes(KEEPER_READY)) return
    }
  } finally {
    clearTimeout(expiry)
    reader.releaseLock()
  }
  child.kill('SIGKILL')
  throw new Error(`the keeper did not start: ${logTailOf(logPath)}`)
}

export const connectKeeper = async (args: {
  home: string
  entry: string
  env: Record<string, string | undefined>
  deadlineMs?: number | undefined
}): Promise<ConnectedKeeper> => {
  const path = keeperSocketPathOf(args.home)
  let attached = await attach(path)
  if (attached !== null && attached.protocol !== KEEPER_PROTOCOL) {
    await attached.keeper.shutdown()
    attached = null
  }
  if (attached === null) {
    await startKeeper(args)
    attached = await attach(path)
  }
  if (attached === null) throw new Error('the keeper did not accept a connection')
  const { keeper, closed } = attached
  const adopted = await keeper
    .load({ deadlineMs: args.deadlineMs ?? KEEPER_DEADLINE_MS })
    .catch((error: unknown) => {
      keeper.close()
      throw error
    })
  return { keeper, closed, adopted }
}

export const shutdownKeeper = async (home: string): Promise<void> => {
  const attached = await attach(keeperSocketPathOf(home))
  if (attached !== null) await attached.keeper.shutdown()
}
