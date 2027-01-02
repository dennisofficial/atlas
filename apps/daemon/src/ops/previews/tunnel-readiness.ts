import type { KeptProcess } from '../../keeper/kept-process'
import type { ManagedExit } from '../../process/managed'

export const REGISTERED_MARKER = 'Registered tunnel connection'
const READY_POLL_MS = 100
const OUTPUT_TAIL_CHARS = 2_000

export type Readiness =
  | { kind: 'registered' }
  | { kind: 'exited'; exit: ManagedExit }
  | { kind: 'timeout' }

export const tailOf = (output: string): string =>
  output === '' ? '(cloudflared printed nothing)' : output.slice(-OUTPUT_TAIL_CHARS)

export const exitLabelOf = (exit: ManagedExit): string =>
  exit.exitCode !== null ? `code ${exit.exitCode}` : `signal ${exit.signal ?? 'unknown'}`

export const failureTextOf = (args: {
  readiness: Readiness
  output: string
  timeoutMs: number
}): string => {
  const tail = tailOf(args.output)
  if (args.readiness.kind === 'exited') {
    return `cloudflared exited with ${exitLabelOf(args.readiness.exit)} before its tunnel connected; output: ${tail}`
  }
  return `cloudflared did not register a tunnel connection within ${args.timeoutMs} ms; output: ${tail}`
}

export const killedExitMs = async (args: {
  child: Pick<KeptProcess, 'killNow' | 'exit'> | undefined
  now: () => number
}): Promise<number> => {
  const killedAt = args.now()
  if (args.child === undefined) return 0
  args.child.killNow()
  await args.child.exit().catch(() => undefined)
  return Math.max(0, args.now() - killedAt)
}

export const waitForRegistration = (args: {
  child: Pick<KeptProcess, 'exit'>
  output: () => string
  timeoutMs: number
}): Promise<Readiness> =>
  new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (readiness: Readiness): void => {
      if (timer !== undefined) clearTimeout(timer)
      resolve(readiness)
    }
    const deadline = performance.now() + args.timeoutMs
    const check = (): void => {
      if (args.output().includes(REGISTERED_MARKER)) return finish({ kind: 'registered' })
      if (performance.now() >= deadline) return finish({ kind: 'timeout' })
      timer = setTimeout(check, READY_POLL_MS)
    }
    void args.child.exit().then((exit) => finish({ kind: 'exited', exit }))
    check()
  })
