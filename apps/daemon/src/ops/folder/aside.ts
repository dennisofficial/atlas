import { randomBytes } from 'node:crypto'
import { link, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { messageOf } from '@dltech/atlas-core'
import type { FolderProblem } from '@dltech/atlas-protocol'

import type { Baseline } from './baseline'
import { otherRunPathOf } from './conflict-name'
import { ASIDE_DIRECTORY, hasCode, hashFile, unlessMissing } from './disk'

export type Accepts = (md5: string | null) => boolean

type Displaced = { root: string; path: string; aside: string }

export const newAside = (): string => `.atlas-aside-${randomBytes(8).toString('hex')}`

export const linkIfFree = async (args: { from: string; to: string }): Promise<boolean> => {
  try {
    await link(args.from, args.to)
    return true
  } catch (error) {
    if (hasCode({ error, codes: ['EEXIST'] })) return false
    throw error
  }
}

export const makeParent = async (target: string): Promise<void> => {
  try {
    await mkdir(dirname(target), { recursive: true })
  } catch (error) {
    if (!hasCode({ error, codes: ['EEXIST', 'ENOTDIR'] })) throw error
    throw new Error('a file in this sandbox has the same name as its directory')
  }
}

export const discardAside = async (args: { root: string; aside: string }): Promise<void> => {
  await rm(join(args.root, args.aside), { recursive: true, force: true })
}

const keepUnderOtherName = async (args: Displaced & { md5: string }): Promise<void> => {
  const { root, path, aside, md5 } = args
  for (let length = 8; length <= md5.length; length += 8) {
    const other = otherRunPathOf({ path, etag: md5, length })
    const kept = await linkIfFree({ from: join(root, aside, path), to: join(root, other) })
    if (kept || (await hashFile({ root, path: other }))?.md5 === md5) return
  }
  throw new Error('no free name is left for a version that was moved aside')
}

const putBack = async (args: Displaced & { agreed: string | undefined }): Promise<void> => {
  const { root, path, aside, agreed } = args
  const target = join(root, path)
  await makeParent(target)
  if (await linkIfFree({ from: join(root, aside, path), to: target })) return
  const moved = await hashFile({ root, path: `${aside}/${path}` })
  if (moved === null || (moved.stable && moved.md5 === agreed)) return
  const current = await hashFile({ root, path })
  if (current?.md5 === moved.md5) return
  await keepUnderOtherName({ root, path, aside, md5: moved.md5 })
}

export const moveAside = async (args: Displaced & { accepts: Accepts }): Promise<boolean> => {
  const { root, path, aside, accepts } = args
  const seen = await hashFile({ root, path })
  if (!accepts(seen?.md5 ?? null)) return false
  if (seen === null) return true
  const held = join(root, aside, path)
  await mkdir(dirname(held), { recursive: true })
  await unlessMissing(() => rename(join(root, path), held))
  const moved = await hashFile({ root, path: `${aside}/${path}` })
  if (moved === null || (moved.stable && accepts(moved.md5))) return true
  await putBack({ root, path, aside, agreed: undefined })
  await discardAside({ root, aside })
  return false
}

const filesUnder = async (directory: string): Promise<readonly string[]> => {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(directory.length + 1))
}

export const recoverAsides = async (args: {
  root: string
  baseline: Baseline
}): Promise<readonly FolderProblem[]> => {
  const { root, baseline } = args
  const problems: FolderProblem[] = []
  for (const aside of (await readdir(root)).filter((name) => ASIDE_DIRECTORY.test(name))) {
    for (const path of await filesUnder(join(root, aside))) {
      try {
        await putBack({ root, path, aside, agreed: baseline.get(path)?.etag })
        await rm(join(root, aside, path), { force: true })
      } catch (error) {
        problems.push({ path, reason: messageOf(error) })
      }
    }
    if ((await filesUnder(join(root, aside))).length === 0) await discardAside({ root, aside })
  }
  return problems
}
