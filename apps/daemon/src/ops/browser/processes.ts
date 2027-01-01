import { readdir, readFile } from 'node:fs/promises'
import { basename } from 'node:path'

const POLL_MS = 25
const KILL_WAIT_MS = 5_000

export type PodProcess = { pid: number; group: number; argv: readonly string[] }

const argvOf = async (pid: number): Promise<string[]> => {
  try {
    return (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').filter((arg) => arg !== '')
  } catch {
    return []
  }
}

const groupOf = async (pid: number): Promise<number | undefined> => {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[2])
  } catch {
    return undefined
  }
}

const processOf = async (pid: number): Promise<PodProcess | undefined> => {
  const argv = await argvOf(pid)
  const group = await groupOf(pid)
  return argv.length === 0 || group === undefined ? undefined : { pid, group, argv }
}

export const listProcesses = async (): Promise<PodProcess[]> => {
  const names = await readdir('/proc').catch(() => [])
  const found = await Promise.all(
    names.filter((name) => /^\d+$/u.test(name)).map((name) => processOf(Number(name))),
  )
  return found.filter((entry) => entry !== undefined)
}

const runs = (args: { entry: PodProcess; binary: string }): boolean =>
  basename(args.entry.argv[0] ?? '') === args.binary

export const browsersOn = (args: {
  processes: readonly PodProcess[]
  profile: string
}): PodProcess[] =>
  args.processes.filter(
    (entry) =>
      runs({ entry, binary: 'chrome' }) && entry.argv.includes(`--user-data-dir=${args.profile}`),
  )

export const displaysOn = (args: {
  processes: readonly PodProcess[]
  authFile: string
}): PodProcess[] =>
  args.processes.filter(
    (entry) =>
      runs({ entry, binary: 'Xvfb' }) &&
      entry.argv[entry.argv.indexOf('-auth') + 1] === args.authFile,
  )

export const signal = (args: { target: number; signal: NodeJS.Signals }): void => {
  try {
    process.kill(args.target, args.signal)
  } catch {
    return
  }
}

const emptyWithin = async (args: {
  ms: number
  anyLeft: () => Promise<boolean>
}): Promise<void> => {
  const deadline = Date.now() + args.ms
  while ((await args.anyLeft()) && Date.now() < deadline) await Bun.sleep(POLL_MS)
}

export const terminate = async (args: {
  entry: PodProcess
  graceMs: number
  ask: () => Promise<void>
}): Promise<void> => {
  const { pid, group } = args.entry
  const leads = group === pid
  const anyLeft = async (): Promise<boolean> =>
    leads
      ? (await listProcesses()).some((entry) => entry.group === pid)
      : (await argvOf(pid)).length > 0
  await args.ask()
  await emptyWithin({ ms: args.graceMs, anyLeft })
  signal({ target: leads ? -pid : pid, signal: 'SIGKILL' })
  await emptyWithin({ ms: KILL_WAIT_MS, anyLeft })
}
