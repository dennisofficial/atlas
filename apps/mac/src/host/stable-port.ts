import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const HOST_PORT_FILE = 'host-port'
export const HOST_TLS_PORT_FILE = 'host-tls-port'
export const PORT_RELEASE_WAIT_MS = 10_000

const MAX_PORT = 65_535
const RETRY_INTERVAL_MS = 100

export function readPort({ home, file }: { home: string; file: string }): number | undefined {
  try {
    const port = Number(readFileSync(join(home, file), 'utf8').trim())
    return Number.isInteger(port) && port > 0 && port <= MAX_PORT ? port : undefined
  } catch {
    return undefined
  }
}

export function readHostPort(home: string): number | undefined {
  return readPort({ home, file: HOST_PORT_FILE })
}

function writePort({ home, file, port }: { home: string; file: string; port: number }): void {
  try {
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, file), String(port))
  } catch {}
}

export async function startOnStablePort<T extends { port: number }>(args: {
  home: string
  file: string
  start: (port: number) => T | Promise<T>
  releaseWaitMs?: number
}): Promise<T> {
  const remembered = readPort({ home: args.home, file: args.file })
  const started =
    remembered === undefined
      ? await args.start(0)
      : await startOnRememberedPort({
          remembered,
          start: args.start,
          deadline: Date.now() + (args.releaseWaitMs ?? PORT_RELEASE_WAIT_MS),
        })
  if (started.port !== remembered)
    writePort({ home: args.home, file: args.file, port: started.port })
  return started
}

async function startOnRememberedPort<T>(args: {
  remembered: number
  start: (port: number) => T | Promise<T>
  deadline: number
}): Promise<T> {
  for (;;) {
    try {
      return await args.start(args.remembered)
    } catch (error) {
      if (!isAddressInUse(error) || Date.now() >= args.deadline) return args.start(0)
      await Bun.sleep(RETRY_INTERVAL_MS)
    }
  }
}

function isAddressInUse(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'EADDRINUSE'
  )
}
