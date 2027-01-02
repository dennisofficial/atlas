import { z } from 'zod'

import {
  callOpSchema,
  callResultSchema,
  redactedBrowserAct,
  type CallOp,
  type CallResult,
} from '../ops'

export enum ECallJournalState {
  Running = 'running',
  Done = 'done',
}

export const CALL_JOURNAL_FORMAT = 1

type CallJournalFields = {
  format: typeof CALL_JOURNAL_FORMAT
  epoch: number
  op: CallOp
  outputBytes: number
}

export type CallJournal =
  | (CallJournalFields & { state: ECallJournalState.Running })
  | (CallJournalFields & { state: ECallJournalState.Done; result: CallResult })

const REDACTED = '[redacted]'

const redactedEnv = (env: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.keys(env).map((name) => [name, REDACTED]))

export const journalOp = (op: CallOp): CallOp => {
  switch (op.op) {
    case 'browser.act':
      return redactedBrowserAct(op)
    case 'previews.ensure':
      return op.tunnelToken === undefined ? op : { ...op, tunnelToken: REDACTED }
    case 'writeFile':
      return { ...op, content: REDACTED }
    case 'folder.sync':
    case 'folder.copy':
      return {
        ...op,
        access: { ...op.access, secretAccessKey: REDACTED, sessionToken: REDACTED },
      }
    case 'exec':
      return op.env === undefined ? op : { ...op, env: redactedEnv(op.env) }
    case 'mcp.spawn':
      return op.env === undefined ? op : { ...op, env: redactedEnv(op.env) }
    case 'services.start':
      return op.env === undefined ? op : { ...op, env: redactedEnv(op.env) }
    case 'shells.launch':
      return op.env === undefined ? op : { ...op, env: redactedEnv(op.env) }
    default:
      return op
  }
}

const journalFields = {
  format: z.literal(CALL_JOURNAL_FORMAT),
  epoch: z.number().int().min(0),
  op: callOpSchema,
  outputBytes: z.number().int().min(0),
}

export const callJournalSchema = z.discriminatedUnion('state', [
  z.object({ ...journalFields, state: z.literal(ECallJournalState.Running) }),
  z.object({
    ...journalFields,
    state: z.literal(ECallJournalState.Done),
    result: callResultSchema,
  }),
])

export const parseCallJournal = (value: unknown): CallJournal | undefined => {
  const parsed = callJournalSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export type CallStore = {
  prune(args?: { isLive?: ((key: string) => boolean) | undefined }): Promise<void>
  readState(args: { key: string }): Promise<CallJournal | undefined>
  writeState(args: { key: string; journal: CallJournal }): Promise<void>
  appendOutput(args: { key: string; bytes: Uint8Array }): Promise<void>
  readOutput(args: { key: string; offset: number }): Promise<Uint8Array>
  remove(args: { key: string }): Promise<void>
  listRunning?(): Promise<readonly { key: string; journal: CallJournal }[]>
  seal?(args: { key: string }): void
  outputPath?: ((key: string) => string) | undefined
}

type MemoryCall = { journal: CallJournal; output: Uint8Array[] }

const concat = (chunks: readonly Uint8Array[]): Uint8Array => {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const joined = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    joined.set(chunk, at)
    at += chunk.length
  }
  return joined
}

export class MemoryCallStore implements CallStore {
  private readonly calls = new Map<string, MemoryCall>()
  private readonly sealed = new Set<string>()

  async prune(): Promise<void> {
    return Promise.resolve()
  }

  async readState(args: { key: string }): Promise<CallJournal | undefined> {
    return this.calls.get(args.key)?.journal
  }

  async writeState(args: { key: string; journal: CallJournal }): Promise<void> {
    if (args.journal.state === ECallJournalState.Running && this.sealed.has(args.key)) return
    const existing = this.calls.get(args.key)
    this.calls.set(args.key, { journal: args.journal, output: existing?.output ?? [] })
  }

  async appendOutput(args: { key: string; bytes: Uint8Array }): Promise<void> {
    const call = this.calls.get(args.key)
    if (call === undefined) throw new Error(`no journal for ${args.key}`)
    call.output.push(new Uint8Array(args.bytes))
  }

  async readOutput(args: { key: string; offset: number }): Promise<Uint8Array> {
    const call = this.calls.get(args.key)
    if (call === undefined) return new Uint8Array()
    return concat(call.output).subarray(args.offset)
  }

  async remove(args: { key: string }): Promise<void> {
    this.calls.delete(args.key)
  }

  seal(args: { key: string }): void {
    this.sealed.add(args.key)
  }

  journalOf(key: string): CallJournal | undefined {
    return this.calls.get(key)?.journal
  }

  snapshot(): MemoryCallStore {
    const copy = new MemoryCallStore()
    for (const [key, call] of this.calls) {
      copy.calls.set(key, { journal: call.journal, output: [...call.output] })
    }
    return copy
  }
}
