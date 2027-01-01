import { join } from 'node:path'

import { messageOf } from '@dltech/atlas-core'
import type { FolderProblem } from '@dltech/atlas-protocol'

import type { Baseline } from './baseline'
import { otherRunPathOf } from './conflict-name'
import { hashFile, isSafePath, placeFile, removeFile } from './disk'
import type { FolderStore, RemoteFile } from './store'

const TRANSFERS_AT_ONCE = 16

export type PassContext = { root: string; store: FolderStore; baseline: Baseline }

export const eachPath = async (args: {
  paths: readonly string[]
  run: (path: string) => Promise<void>
}): Promise<readonly FolderProblem[]> => {
  const queue = [...args.paths]
  const problems: FolderProblem[] = []
  const worker = async (): Promise<void> => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      try {
        await args.run(path)
      } catch (error) {
        problems.push({ path, reason: messageOf(error) })
      }
    }
  }
  await Promise.all(Array.from({ length: TRANSFERS_AT_ONCE }, worker))
  return problems
}

export const keepBoth = async (
  args: PassContext & { path: string; remote: RemoteFile },
): Promise<string> => {
  const { root, baseline, path, remote } = args
  for (let length = 8; length <= remote.etag.length; length += 8) {
    const other = otherRunPathOf({ path, etag: remote.etag, length })
    const existing = await hashFile({ root, path: other })
    if (existing !== null && existing.md5 !== remote.etag) continue
    if (existing === null) {
      const placed = await placeFile({
        root,
        path: other,
        bytes: remote.bytes,
        mode: remote.mode,
        accepts: (md5) => md5 === null,
      })
      if (!placed) continue
    }
    baseline.drop(other)
    baseline.set({
      path,
      etag: remote.etag,
      mode: remote.mode,
      stamp: null,
      fromElsewhere: false,
    })
    await baseline.save()
    return other
  }
  throw new Error('no free name is left for the version of the other run')
}

const verified = (args: { path: string; etag: string; remote: RemoteFile }): RemoteFile => {
  const md5 = new Bun.CryptoHasher('md5').update(args.remote.bytes).digest('hex')
  if (md5 !== args.remote.etag) throw new Error(`the download of ${args.path} was damaged`)
  return args.remote
}

const download = async (args: PassContext & { path: string }): Promise<void> => {
  const { root, store, baseline, path } = args
  if (!isSafePath(path)) throw new Error('the saved name cannot be a path on this disk')
  const answer = await store.get(path)
  if (answer === null) return
  const remote = verified({ path, etag: answer.etag, remote: answer })
  const agreed = baseline.get(path)?.etag
  const placed = await placeFile({
    root,
    path,
    bytes: remote.bytes,
    mode: remote.mode,
    accepts: (md5) => md5 === null || md5 === agreed || md5 === remote.etag,
  })
  if (!placed) {
    await keepBoth({ ...args, remote })
    return
  }
  const local = await hashFile({ root, path })
  baseline.set({
    path,
    etag: remote.etag,
    mode: remote.mode,
    stamp: local?.md5 === remote.etag ? local.stamp : null,
    fromElsewhere: true,
  })
}

const dropRemoved = async (args: PassContext & { path: string }): Promise<void> => {
  const { root, baseline, path } = args
  const agreed = baseline.get(path)?.etag
  await removeFile({ root, path, accepts: (md5) => md5 === null || md5 === agreed })
  baseline.drop(path)
}

const pullOne = async (args: PassContext & { path: string; etag: string }): Promise<void> => {
  const { root, baseline, path, etag } = args
  const agreed = baseline.get(path)
  if (etag === agreed?.etag) return
  const local = await hashFile({ root, path })
  if (local?.md5 === etag) {
    baseline.set({
      path,
      etag,
      mode: local.mode,
      stamp: local.stamp,
      fromElsewhere: agreed === undefined,
    })
    return
  }
  await download(args)
}

export const pullFolder = async (
  args: PassContext & { remote: ReadonlyMap<string, string> },
): Promise<readonly FolderProblem[]> => {
  const { remote, baseline } = args
  const removed = await eachPath({
    paths: baseline.paths().filter((path) => !remote.has(path)),
    run: (path) => dropRemoved({ ...args, path }),
  })
  const pulled = await eachPath({
    paths: [...remote.keys()],
    run: async (path) => {
      const etag = remote.get(path)
      if (etag !== undefined) await pullOne({ ...args, path, etag })
    },
  })
  await baseline.save()
  return [...removed, ...pulled]
}

export const bodyOf = (args: { root: string; path: string }): Blob =>
  Bun.file(join(args.root, args.path))
