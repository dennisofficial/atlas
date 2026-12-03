import { randomBytes } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

import type { WriteFileOp } from '@dltech/atlas-protocol'

export const stagedPathOf = (path: string): string =>
  resolve(dirname(path), `.atlas-${randomBytes(8).toString('hex')}.tmp`)

const modeOf = (mode: number | undefined): { mode?: number } => (mode === undefined ? {} : { mode })

export type WriteFileOps = {
  writeFile(args: { path: string; bytes: Uint8Array; mode: number | undefined }): Promise<void>
  rename(args: { from: string; to: string }): Promise<void>
  remove(args: { path: string }): Promise<void>
}

const nodeOps: WriteFileOps = {
  writeFile: async (args) => await writeFile(args.path, args.bytes, modeOf(args.mode)),
  rename: async (args) => await rename(args.from, args.to),
  remove: async (args) => await rm(args.path, { force: true }),
}

export const writeFileOp = async (args: { op: WriteFileOp; ops?: WriteFileOps }): Promise<void> => {
  const { op } = args
  const ops = args.ops ?? nodeOps
  const bytes = Buffer.from(op.content, op.encoding ?? 'utf8')
  if (op.atomic !== true) {
    await writeFile(op.path, bytes, modeOf(op.mode))
    return
  }
  const staged = stagedPathOf(op.path)
  try {
    await ops.writeFile({ path: staged, bytes, mode: op.mode })
    await ops.rename({ from: staged, to: op.path })
  } finally {
    await ops.remove({ path: staged }).catch(() => undefined)
  }
}
