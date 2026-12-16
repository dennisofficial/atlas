import { join } from 'node:path'

export const WORKER = join(import.meta.dir, 'lifecycle-worker.ts')
export const CWD = join(import.meta.dir, '..', '..')
export const LEASE_MS = 3_000
export const STEP_TIMEOUT_MS = 25_000

export type WorkerArgs = {
  dir: string
  db: string
  thread: string
  mode: 'run' | 'status'
  script: 'gate' | 'tool-then-text' | 'text'
}

export type Lines = {
  seen: readonly string[]
  waitFor: (predicate: (line: string) => boolean) => Promise<string>
}

const argsOf = (args: WorkerArgs): string[] => [
  '--mode',
  args.mode,
  '--dir',
  args.dir,
  '--db',
  args.db,
  '--thread',
  args.thread,
  '--script',
  args.script,
  '--leaseMs',
  String(LEASE_MS),
]

export const spawnWorker = (args: WorkerArgs) =>
  Bun.spawn({
    cmd: [process.execPath, WORKER, ...argsOf(args)],
    cwd: CWD,
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env },
  })

export type Child = ReturnType<typeof spawnWorker>

export const send = async (child: Child, command: string): Promise<void> => {
  child.stdin.write(`${command}\n`)
  await child.stdin.flush()
}

export const killAndWait = async (child: Child): Promise<void> => {
  child.kill('SIGKILL')
  await child.exited
}

export const payloadOf = (line: string): string => line.slice(line.indexOf(' ') + 1)

export const parsedOf = <T>(line: string): T => JSON.parse(payloadOf(line)) as T

export const lineOf = (stdout: string, prefix: string): string | undefined =>
  stdout.split('\n').find((line) => line.startsWith(prefix))

export const collect = async (
  child: Child,
): Promise<{ code: number; stdout: string; stderr: string }> => {
  const code = await child.exited
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  return { code, stdout, stderr }
}

export const afterLease = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, LEASE_MS + 250))

export const linesOf = (child: Child): Lines => {
  const seen: string[] = []
  const unconsumed: string[] = []
  type Waiter = {
    predicate: (line: string) => boolean
    resolve: (line: string) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
  const waiters: Waiter[] = []
  const deliver = (line: string): void => {
    seen.push(line)
    const at = waiters.findIndex((waiter) => waiter.predicate(line))
    const waiter = at === -1 ? undefined : waiters.splice(at, 1)[0]
    if (waiter === undefined) {
      unconsumed.push(line)
      return
    }
    clearTimeout(waiter.timer)
    waiter.resolve(line)
  }
  const pump = async (): Promise<void> => {
    const reader = child.stdout.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        deliver(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
      }
    }
  }
  pump().catch(() => {})
  const waitFor = (predicate: (line: string) => boolean): Promise<string> => {
    const at = unconsumed.findIndex(predicate)
    if (at !== -1) return Promise.resolve(unconsumed.splice(at, 1)[0] ?? '')
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = waiters.indexOf(waiter)
          if (index !== -1) waiters.splice(index, 1)
          reject(new Error(`no matching line within ${STEP_TIMEOUT_MS}ms: ${JSON.stringify(seen)}`))
        }, STEP_TIMEOUT_MS),
      }
      waiters.push(waiter)
    })
  }
  return { seen, waitFor }
}
