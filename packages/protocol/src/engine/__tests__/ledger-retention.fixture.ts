import { EExecOutcome, type CallOp, type CallResult, type OpName } from '../../ops'
import type { CallStore } from '../call-store'
import { defineOp, type RegisteredOp } from '../group'
import { CallLedger } from '../ledger'

export const OP: CallOp = { op: 'exec', argv: ['work'] }

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export const until = async (ready: () => boolean, what: string): Promise<void> => {
  for (let waited = 0; waited < 2_000; waited += 5) {
    if (ready()) return
    await sleep(5)
  }
  throw new Error(`timed out waiting for ${what}`)
}

export const hold = (): { opened: Promise<void>; open(): void } => {
  let release = (): void => {}
  const opened = new Promise<void>((resolve) => {
    release = resolve
  })
  return { opened, open: () => release() }
}

type RunRecord = { key: string; result: CallResult }

export const ledgerOn = (args: {
  store: CallStore
  now?: (() => number) | undefined
  retention: { maxAgeMs: number; maxBytes: number }
  hold?: { key: string; gate: Promise<void> } | undefined
  output?: number | undefined
}) => {
  const started: string[] = []
  const results: RunRecord[] = []
  const exec = defineOp({
    op: 'exec',
    run: async ({ ctx }) => {
      started.push(ctx.key)
      if (args.output !== undefined) ctx.output(new Uint8Array(args.output))
      if (args.hold?.key === ctx.key) await args.hold.gate
      return { exitCode: 0, signal: null, outcome: EExecOutcome.Exited, outputBytes: 0 }
    },
  })
  const ledger = new CallLedger({
    store: args.store,
    bootId: 'boot',
    ops: new Map<OpName, RegisteredOp>([['exec', exec]]),
    publish: () => {},
    onFault: () => {},
    onRunning: () => {},
    now: args.now,
    retention: args.retention,
  })
  const run = (key: string, epoch = 0): Promise<CallResult> =>
    new Promise<CallResult>((resolve, reject) => {
      ledger
        .run({
          key,
          epoch,
          op: OP,
          owner: {},
          fromOffset: 0,
          onReply: () => {},
          sink: {
            output: () => {},
            result: ({ result }) => {
              results.push({ key, result })
              resolve(result)
            },
          },
        })
        .catch(reject)
    })
  return { ledger, run, started, results }
}

export const fresh = (): { now: () => number; advance(ms: number): void } => {
  let clock = 1_000_000
  return {
    now: () => clock,
    advance: (ms) => {
      clock += ms
    },
  }
}
