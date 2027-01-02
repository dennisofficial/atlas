import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { z } from 'zod'

export const KEEPER_PROTOCOL = 1
export const KEEPER_FLAG = '--keeper'
export const KEEPER_READY = 'keeper-ready'
export const ORPHAN_MS_ENV = 'ATLAS_KEEPER_ORPHAN_MS'

export enum ECaptureKind {
  File = 'file',
  Stream = 'stream',
}

export enum EOutputStream {
  Stdout = 'stdout',
  Stderr = 'stderr',
}

export enum EKeeperRequest {
  Spawn = 'spawn',
  Redirect = 'redirect',
  Kill = 'kill',
  Write = 'write',
  CloseInput = 'close-input',
  Ack = 'ack',
  SetMeta = 'set-meta',
  Release = 'release',
  Claim = 'claim',
  KeepEpoch = 'keep-epoch',
  Sync = 'sync',
  Shutdown = 'shutdown',
}

export enum EKeeperMessage {
  Greeting = 'greeting',
  Reply = 'reply',
  Data = 'data',
  Grew = 'grew',
  Exit = 'exit',
  Owned = 'owned',
}

const captureSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal(ECaptureKind.File),
    path: z.string(),
    limitBytes: z.number().optional(),
    tailBytes: z.number().optional(),
    killWhenFull: z.boolean().optional(),
    reservePath: z.string().optional(),
  }),
  z.object({
    kind: z.literal(ECaptureKind.Stream),
    windowBytes: z.number(),
    lossless: z.boolean(),
  }),
])

const countersSchema = z.object({
  total: z.number(),
  stored: z.number(),
  lost: z.boolean(),
  diskFullAt: z.number().optional(),
})

const exitSchema = z.object({
  exitCode: z.number().nullable(),
  signal: z.string().nullable(),
  oom: z.boolean(),
  oomKills: z.number(),
})

const windowSchema = z.object({
  data: z.string(),
  droppedLines: z.number(),
  partialHead: z.boolean(),
})

const processSchema = countersSchema.extend({
  id: z.string(),
  pid: z.number(),
  meta: z.unknown(),
  input: z.boolean(),
  inputClosed: z.boolean(),
  exit: exitSchema.nullable(),
  stdout: windowSchema.optional(),
  stderr: windowSchema.optional(),
})

const req = z.number().int()
const id = z.string()

export const keeperRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal(EKeeperRequest.Spawn),
    req,
    id,
    cmd: z.array(z.string()),
    cwd: z.string().optional(),
    env: z.record(z.string(), z.string()),
    input: z.boolean(),
    capture: captureSchema,
    meta: z.unknown(),
  }),
  z.object({
    type: z.literal(EKeeperRequest.Redirect),
    req,
    id,
    capture: captureSchema,
    meta: z.unknown(),
  }),
  z.object({ type: z.literal(EKeeperRequest.Kill), id, now: z.boolean() }),
  z.object({ type: z.literal(EKeeperRequest.Write), id, data: z.string() }),
  z.object({ type: z.literal(EKeeperRequest.CloseInput), id }),
  z.object({ type: z.literal(EKeeperRequest.Ack), id, bytes: z.number() }),
  z.object({ type: z.literal(EKeeperRequest.SetMeta), id, meta: z.unknown() }),
  z.object({ type: z.literal(EKeeperRequest.Release), id }),
  z.object({ type: z.literal(EKeeperRequest.Claim), req }),
  z.object({ type: z.literal(EKeeperRequest.KeepEpoch), req, epoch: z.number().int().min(0) }),
  z.object({ type: z.literal(EKeeperRequest.Sync), req }),
  z.object({ type: z.literal(EKeeperRequest.Shutdown), req }),
])

export const keeperMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal(EKeeperMessage.Greeting),
    protocol: z.number(),
    generation: z.string(),
  }),
  z.object({
    type: z.literal(EKeeperMessage.Reply),
    req,
    error: z.string().optional(),
    pid: z.number().optional(),
    stored: z.number().optional(),
    lost: z.boolean().optional(),
    processes: z.array(processSchema).optional(),
    adopted: z.boolean().optional(),
    epoch: z.number().optional(),
  }),
  z.object({
    type: z.literal(EKeeperMessage.Data),
    id,
    stream: z.enum(EOutputStream),
    data: z.string(),
    end: z.number(),
  }),
  countersSchema.extend({ type: z.literal(EKeeperMessage.Grew), id }),
  z.object({ type: z.literal(EKeeperMessage.Exit), id, exit: exitSchema }),
  z.object({ type: z.literal(EKeeperMessage.Owned) }),
])

export type KeeperCapture = z.infer<typeof captureSchema>
export type KeeperRequest = z.infer<typeof keeperRequestSchema>
export type KeeperMessage = z.infer<typeof keeperMessageSchema>
export type KeeperReply = Extract<KeeperMessage, { type: EKeeperMessage.Reply }>
export type KeeperProcessState = z.infer<typeof processSchema>
export type CaptureCounters = z.infer<typeof countersSchema>
export type OutputWindow = z.infer<typeof windowSchema>

export const keeperDirOf = (home: string): string => join(home, 'keeper')

const runtimePathOf = (home: string): string =>
  `/tmp/atlas-keeper-${createHash('sha256').update(home).digest('hex').slice(0, 24)}`

// these live in /tmp: a network volume under the daemon home may refuse unix sockets and file locks,
// and sun_path holds about 100 bytes
export const keeperSocketPathOf = (home: string): string => `${runtimePathOf(home)}.sock`
export const keeperLockPathOf = (home: string): string => `${runtimePathOf(home)}.lock`
export const keeperPidPathOf = (home: string): string => `${runtimePathOf(home)}.pid`
