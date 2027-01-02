import type { CallOp, DaemonEvent, OpName, OpOf, OpValue } from '../ops'

export type DurableCall = {
  outputFile: string | undefined
  outputGrew(args?: { lost?: boolean | undefined }): Promise<number>
  afterPersist(task: () => void): void
}

export type CallContext = {
  key: string
  signal: AbortSignal
  output(bytes: Uint8Array): void
  publish(event: DaemonEvent): void
  durable?: DurableCall | undefined
}

export type RegisteredOp = {
  op: OpName
  deadlineMs?: number | undefined
  run(args: { op: CallOp; ctx: CallContext }): Promise<unknown>
  resume?: ((args: { op: CallOp; ctx: CallContext }) => Promise<unknown>) | undefined
}

const isOp = <K extends OpName>(args: {
  op: CallOp
  name: K
}): args is {
  op: OpOf<K>
  name: K
} => args.op.op === args.name

export const defineOp = <K extends OpName>(args: {
  op: K
  deadlineMs?: number | undefined
  run(args: { op: OpOf<K>; ctx: CallContext }): Promise<OpValue<K>>
  resume?: ((args: { op: OpOf<K>; ctx: CallContext }) => Promise<OpValue<K> | null>) | undefined
}): RegisteredOp => {
  const narrow = (op: CallOp): OpOf<K> => {
    const narrowed = { op, name: args.op }
    if (!isOp(narrowed)) throw new Error(`${args.op} handler received ${op.op}`)
    return narrowed.op
  }
  const { resume } = args
  return {
    op: args.op,
    deadlineMs: args.deadlineMs,
    run: async ({ op, ctx }) => await args.run({ op: narrow(op), ctx }),
    ...(resume === undefined
      ? {}
      : { resume: async ({ op, ctx }) => await resume({ op: narrow(op), ctx }) }),
  }
}

export type GroupContext = {
  publish(event: DaemonEvent): void
}

export type DaemonGroup = {
  name: string
  ops: readonly RegisteredOp[]
  onConnect?(args: { epoch: number }): void
  onDisconnect?(): void
  resumed?(): void
  detach?(): Promise<void>
  stop?(): Promise<void>
}

export type DaemonGroupFactory = (ctx: GroupContext) => DaemonGroup
