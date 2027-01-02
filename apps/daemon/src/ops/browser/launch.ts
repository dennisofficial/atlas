import { workloadCommand } from '@dltech/atlas-sandbox'

import { debuggerUrlOf } from './endpoint'
import { EListener, listenerOf } from './listener'
import { tailOf, type OutputTail } from './output-tail'
import { withoutDebuggerUrls } from './scrub'

const POLL_MS = 20
const SCREEN = '1920x1080x24'
const DISK_CACHE_BYTES = 100 * 1024 * 1024
const NO_SANDBOX = 'No usable sandbox'

type Environment = Record<string, string>
type Launched = { pid: number; exit: () => string | undefined; out: OutputTail; errors: OutputTail }

export class PortTakenError extends Error {
  constructor(port: number) {
    super(`the debugging port ${port} is taken by another process`)
  }
}

const spawnDetached = (args: { cmd: readonly string[]; env: Environment }): Launched => {
  const child = Bun.spawn({
    cmd: workloadCommand({ cmd: args.cmd, env: args.env }).cmd,
    env: args.env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    detached: true,
  })
  child.unref()
  return {
    pid: child.pid,
    exit: () => {
      if (child.signalCode !== null) return `was killed by ${child.signalCode}`
      return child.exitCode === null ? undefined : `exited with code ${child.exitCode}`
    },
    out: tailOf(child.stdout),
    errors: tailOf(child.stderr),
  }
}

const discard = async (child: Launched): Promise<void> => {
  await Promise.all([child.out.discard(), child.errors.discard()])
}

const failureOf = async (args: {
  name: string
  reason: string
  child: Launched
}): Promise<Error> => {
  await Promise.all([args.child.out.settled(), args.child.errors.settled()])
  const output = `${args.child.out.text()}${args.child.errors.text()}`.slice(-2_000)
  await discard(args.child)
  const reason = output.includes(NO_SANDBOX)
    ? 'did not start: the Chromium sandbox cannot start in this pod'
    : args.reason
  return new Error(withoutDebuggerUrls(`${args.name} ${reason}\n${output}`.trim()))
}

const waitFor = async <T>(args: {
  name: string
  what: string
  child: Launched
  timeoutMs: number
  read: () => Promise<T | undefined>
}): Promise<T> => {
  const deadline = Date.now() + args.timeoutMs
  const fail = (reason: string) => failureOf({ name: args.name, reason, child: args.child })
  for (;;) {
    const value = await args.read()
    if (value !== undefined) {
      await discard(args.child)
      return value
    }
    const exit = args.child.exit()
    if (exit !== undefined) throw await fail(exit)
    if (Date.now() >= deadline) throw await fail(`did not ${args.what} within ${args.timeoutMs}ms`)
    await Bun.sleep(POLL_MS)
  }
}

export const startDisplay = async (args: {
  xvfb: string
  authFile: string
  env: Environment
  timeoutMs: number
  confine: (cmd: readonly string[]) => string[]
}): Promise<string> => {
  const child = spawnDetached({
    cmd: args.confine([
      args.xvfb,
      '-displayfd',
      '1',
      '-screen',
      '0',
      SCREEN,
      '-nolisten',
      'tcp',
      '-auth',
      args.authFile,
    ]),
    env: args.env,
  })
  const number = await waitFor({
    name: 'Xvfb',
    what: 'report a display',
    child,
    timeoutMs: args.timeoutMs,
    read: async () => /^(\d+)\n/u.exec(child.out.text())?.[1],
  })
  return `:${number}`
}

export const startChrome = async (args: {
  binary: string
  profile: string
  port: number
  env: Environment
  timeoutMs: number
  probeTimeoutMs: number
  confine: (cmd: readonly string[]) => string[]
}): Promise<string> => {
  const { port } = args
  const child = spawnDetached({
    cmd: args.confine([
      args.binary,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${args.profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--password-store=basic',
      '--hide-crash-restore-bubble',
      '--window-size=1440,960',
      `--disk-cache-size=${DISK_CACHE_BYTES}`,
    ]),
    env: args.env,
  })
  return waitFor({
    name: 'Chrome',
    what: 'open its debugging port',
    child,
    timeoutMs: args.timeoutMs,
    read: async () => {
      const listener = await listenerOf({ port, pid: child.pid })
      if (listener === EListener.Stranger) {
        await discard(child)
        throw new PortTakenError(port)
      }
      if (listener === EListener.None) return undefined
      return debuggerUrlOf({ port, timeoutMs: args.probeTimeoutMs })
    },
  })
}
