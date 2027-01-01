import { readdir, readFile } from 'node:fs/promises'
import { basename } from 'node:path'

const POLL_MS = 25
const KILL_WAIT_MS = 5_000
const ZOMBIE = 'Z'

export type PodProcess = { pid: number; group: number; startTime: string; argv: readonly string[] }

const argvOf = async (pid: number): Promise<string[]> => {
  try {
    return (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').filter((arg) => arg !== '')
  } catch {
    return []
  }
}

const statOf = async (
  pid: number,
): Promise<{ state: string; group: number; startTime: string } | undefined> => {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    // fields 3, 5 and 22 of proc_pid_stat(5); the command name before them may hold spaces
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    const [state, group, startTime] = [fields[0], Number(fields[2]), fields[19]]
    return state === undefined || startTime === undefined ? undefined : { state, group, startTime }
  } catch {
    return undefined
  }
}

const processOf = async (pid: number): Promise<PodProcess | undefined> => {
  const stat = await statOf(pid)
  const argv = await argvOf(pid)
  if (stat === undefined || argv.length === 0) return undefined
  return { pid, group: stat.group, startTime: stat.startTime, argv }
}

export const listProcesses = async (): Promise<PodProcess[]> => {
  const names = await readdir('/proc').catch(() => [])
  const found = await Promise.all(
    names.filter((name) => /^\d+$/u.test(name)).map((name) => processOf(Number(name))),
  )
  return found.filter((entry) => entry !== undefined)
}

const heldBy = (args: { processes: readonly PodProcess[]; flag: string }): PodProcess[] =>
  args.processes.filter(
    (entry) => entry.argv.includes(args.flag) && !entry.argv.some((a) => a.startsWith('--type=')),
  )

export const browserHolders = (args: {
  processes: readonly PodProcess[]
  profile: string
}): PodProcess[] => heldBy({ processes: args.processes, flag: `--user-data-dir=${args.profile}` })

export const browsersOn = (args: {
  processes: readonly PodProcess[]
  profile: string
}): PodProcess[] =>
  browserHolders(args).filter((entry) => basename(entry.argv[0] ?? '') === 'chrome')

export const displayHolders = (args: {
  processes: readonly PodProcess[]
  authFile: string
}): PodProcess[] =>
  args.processes.filter((entry) => entry.argv[entry.argv.indexOf('-auth') + 1] === args.authFile)

const isSame = async (entry: PodProcess): Promise<boolean> => {
  const stat = await statOf(entry.pid)
  return stat !== undefined && stat.state !== ZOMBIE && stat.startTime === entry.startTime
}

export const signalProcess = async (args: {
  entry: PodProcess
  signal: NodeJS.Signals
}): Promise<void> => {
  if (!(await isSame(args.entry))) return
  try {
    process.kill(args.entry.pid, args.signal)
  } catch {
    return
  }
}

const stillRunning = async (entries: readonly PodProcess[]): Promise<PodProcess[]> => {
  const checked = await Promise.all(
    entries.map(async (entry) => ((await isSame(entry)) ? entry : undefined)),
  )
  return checked.filter((entry) => entry !== undefined)
}

const treeOf = (root: PodProcess): (() => Promise<PodProcess[]>) => {
  const known = new Map([[root.pid, root]])
  return async () => {
    const listed = root.group === root.pid ? await listProcesses() : []
    const alive = await stillRunning([...known.values()])
    // while a known member lives, its group id cannot be handed to a stranger
    if (alive.length === 0) return alive
    for (const entry of listed) {
      if (entry.group === root.pid && !known.has(entry.pid)) known.set(entry.pid, entry)
    }
    return stillRunning([...known.values()])
  }
}

const emptyWithin = async (args: {
  ms: number
  alive: () => Promise<PodProcess[]>
}): Promise<PodProcess[]> => {
  const deadline = Date.now() + args.ms
  let left = await args.alive()
  while (left.length > 0 && Date.now() < deadline) {
    await Bun.sleep(POLL_MS)
    left = await args.alive()
  }
  return left
}

export const terminate = async (args: {
  entry: PodProcess
  graceMs: number
  ask: () => Promise<void>
}): Promise<void> => {
  const alive = treeOf(args.entry)
  if ((await alive()).length === 0) return
  await args.ask()
  const left = await emptyWithin({ ms: args.graceMs, alive })
  if (left.length === 0) return
  for (const entry of left) await signalProcess({ entry, signal: 'SIGKILL' })
  await emptyWithin({ ms: KILL_WAIT_MS, alive })
}
