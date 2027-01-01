import { randomBytes } from 'node:crypto'
import { lstat, open, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { discardAside, linkIfFree, makeParent, moveAside, newAside, type Accepts } from './aside'
import { unlessMissing } from './disk'

const assertNotBlocked = async (target: string): Promise<void> => {
  const stat = await unlessMissing(() => lstat(target))
  if (stat !== null && !stat.isFile()) {
    throw new Error('a directory or a link in this sandbox has the same name')
  }
}

const writeDurably = async (args: {
  file: string
  bytes: Uint8Array
  mode: number
}): Promise<void> => {
  await writeFile(args.file, args.bytes)
  const handle = await open(args.file, 'r')
  try {
    await handle.chmod(args.mode)
    await handle.sync()
  } finally {
    await handle.close()
  }
}

export const placeFile = async (args: {
  root: string
  path: string
  bytes: Uint8Array
  mode: number
  accepts: Accepts
}): Promise<boolean> => {
  const { root, path, bytes, mode, accepts } = args
  const target = join(root, path)
  const staged = join(root, `.atlas-folder-${randomBytes(8).toString('hex')}.tmp`)
  const aside = newAside()
  await makeParent(target)
  await assertNotBlocked(target)
  try {
    await writeDurably({ file: staged, bytes, mode })
    if (!(await moveAside({ root, path, aside, accepts }))) return false
    const placed = await linkIfFree({ from: staged, to: target })
    await discardAside({ root, aside })
    return placed
  } finally {
    await rm(staged, { force: true })
  }
}

export const removeFile = async (args: {
  root: string
  path: string
  accepts: Accepts
}): Promise<void> => {
  const { root, path } = args
  const aside = newAside()
  if (!(await moveAside({ ...args, aside }))) return
  await discardAside({ root, aside })
  let parent = dirname(path)
  while (parent !== '.') {
    try {
      await rmdir(join(root, parent))
    } catch {
      return
    }
    parent = dirname(parent)
  }
}
