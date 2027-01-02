import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Keeper } from './client'
import { answeredWithin, KEEPER_DEADLINE_MS, KeeperSilentError } from './deadline'
import { killKeeper } from './identity'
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

type Attached = { keeper: Keeper; protocol: Promise<number | null>; closed: Promise<void> }

export type ConnectedKeeper = { keeper: Keeper; closed: Promise<void>; adopted: boolean }

type ConnectArgs = {
  home: string
  entry: string
  env: Record<string, string | undefined>
  deadlineMs?: number | undefined
}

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
  return { keeper, closed, protocol: Promise.race([greeted, closed.then(() => null)]) }
}

const logTailOf = (path: string): string => {
  try {
    return readFileSync(path, 'utf8').slice(-2_000)
  } catch {
    return ''
  }
}

const startKeeper = async (args: ConnectArgs): Promise<void> => {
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

const killingTheSilent = async <T>(args: {
  attached: Attached
  home: string
  deadlineMs: number
  work: () => Promise<T>
}): Promise<T> => {
  const { attached, home, deadlineMs } = args
  try {
    return await args.work()
  } catch (error) {
    if (error instanceof KeeperSilentError && killKeeper(home)) {
      await answeredWithin({ answered: attached.closed, deadlineMs })
    } else {
      attached.keeper.close()
    }
    throw error
  }
}

const usableKeeper = async (args: ConnectArgs & { deadlineMs: number }): Promise<Attached> => {
  const path = keeperSocketPathOf(args.home)
  const { home, deadlineMs } = args
  const held = await attach(path)
  if (held !== null) {
    const protocol = await killingTheSilent({
      attached: held,
      home,
      deadlineMs,
      work: () => answeredWithin({ answered: held.protocol, deadlineMs }),
    })
    if (protocol === KEEPER_PROTOCOL) return held
    if (protocol !== null) {
      await killingTheSilent({
        attached: held,
        home,
        deadlineMs,
        work: () => held.keeper.shutdown({ deadlineMs }),
      })
    }
  }
  await startKeeper(args)
  const started = await attach(path)
  if (started === null) throw new Error('the keeper did not accept a connection')
  const greeting = await killingTheSilent({
    attached: started,
    home,
    deadlineMs,
    work: () => answeredWithin({ answered: started.protocol, deadlineMs }),
  })
  if (greeting === null) throw new Error('the keeper did not accept a connection')
  return started
}

const claimKeeper = async (
  args: ConnectArgs & { deadlineMs: number },
): Promise<ConnectedKeeper> => {
  const { home, deadlineMs } = args
  const attached = await usableKeeper(args)
  const { keeper, closed } = attached
  const adopted = await killingTheSilent({
    attached,
    home,
    deadlineMs,
    work: () => keeper.load({ deadlineMs }),
  })
  return { keeper, closed, adopted }
}

export const connectKeeper = async (args: ConnectArgs): Promise<ConnectedKeeper> => {
  const bounded = { ...args, deadlineMs: args.deadlineMs ?? KEEPER_DEADLINE_MS }
  try {
    return await claimKeeper(bounded)
  } catch (error) {
    if (!(error instanceof KeeperSilentError)) throw error
    return await claimKeeper(bounded)
  }
}

export const shutdownKeeper = async (home: string): Promise<void> => {
  const attached = await attach(keeperSocketPathOf(home))
  if (attached === null) return
  const deadlineMs = KEEPER_DEADLINE_MS
  await killingTheSilent({
    attached,
    home,
    deadlineMs,
    work: async () => {
      if ((await answeredWithin({ answered: attached.protocol, deadlineMs })) === null) return
      await attached.keeper.shutdown()
    },
  })
}
