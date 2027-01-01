import { closeSync, openSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

import { workloadCommand } from '@dltech/atlas-sandbox'

import { debuggerUrlOf, freePort } from './endpoint'

const POLL_MS = 20
const LOG_TAIL_CHARS = 2_000
const SCREEN = '1920x1080x24'
const DISK_CACHE_BYTES = 100 * 1024 * 1024

type Environment = Record<string, string | undefined>
type Launched = Pick<Bun.Subprocess, 'exitCode' | 'signalCode'>

const spawnDetached = (args: {
  cmd: readonly string[]
  env: Environment
  stdout: string
  stderr: string
}): Launched => {
  const stdout = openSync(args.stdout, 'w', 0o600)
  const stderr = args.stderr === args.stdout ? stdout : openSync(args.stderr, 'w', 0o600)
  try {
    const child = Bun.spawn({
      cmd: workloadCommand({ cmd: args.cmd, env: args.env }).cmd,
      env: args.env,
      stdin: 'ignore',
      stdout,
      stderr,
      detached: true,
    })
    child.unref()
    return child
  } finally {
    closeSync(stdout)
    if (stderr !== stdout) closeSync(stderr)
  }
}

const waitFor = async <T>(args: {
  name: string
  what: string
  child: Launched
  log: string
  timeoutMs: number
  read: () => Promise<T | undefined>
}): Promise<T> => {
  const deadline = Date.now() + args.timeoutMs
  const failure = async (reason: string): Promise<Error> => {
    const log = await readFile(args.log, 'utf8').catch(() => '')
    return new Error(`${args.name} ${reason}\n${log.slice(-LOG_TAIL_CHARS)}`.trim())
  }
  for (;;) {
    const value = await args.read()
    if (value !== undefined) return value
    const { exitCode, signalCode } = args.child
    if (signalCode !== null) throw await failure(`was killed by ${signalCode}`)
    if (exitCode !== null) throw await failure(`exited with code ${exitCode}`)
    if (Date.now() >= deadline) {
      throw await failure(`did not ${args.what} within ${args.timeoutMs}ms`)
    }
    await Bun.sleep(POLL_MS)
  }
}

export const startDisplay = async (args: {
  xvfb: string
  authFile: string
  numberFile: string
  log: string
  env: Environment
  timeoutMs: number
}): Promise<string> => {
  const child = spawnDetached({
    cmd: [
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
    ],
    env: args.env,
    stdout: args.numberFile,
    stderr: args.log,
  })
  return waitFor({
    name: 'Xvfb',
    what: 'report a display',
    child,
    log: args.log,
    timeoutMs: args.timeoutMs,
    read: async () => /^(\d+)\n/u.exec(await readFile(args.numberFile, 'utf8'))?.[1],
  }).then((number) => `:${number}`)
}

export const startChrome = async (args: {
  binary: string
  profile: string
  display: string
  log: string
  env: Environment
  timeoutMs: number
  probeTimeoutMs: number
}): Promise<string> => {
  const port = await freePort()
  const child = spawnDetached({
    cmd: [
      args.binary,
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${args.profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--password-store=basic',
      '--hide-crash-restore-bubble',
      '--window-size=1440,960',
      `--disk-cache-size=${DISK_CACHE_BYTES}`,
    ],
    env: { ...args.env, DISPLAY: args.display },
    stdout: args.log,
    stderr: args.log,
  })
  return waitFor({
    name: 'Chrome',
    what: 'open its debugging port',
    child,
    log: args.log,
    timeoutMs: args.timeoutMs,
    read: () => debuggerUrlOf({ port, timeoutMs: args.probeTimeoutMs }),
  })
}
