import { lstat, rename, rm } from 'node:fs/promises'

import { unlessMissing } from './disk'

export type MoveDirectory = (args: { from: string; to: string }) => Promise<void>

export const moveDirectory: MoveDirectory = ({ from, to }) => rename(from, to)

type Swap = { root: string; move: MoveDirectory }

const asideOf = (root: string): string => `${root}.old`

const exists = async (path: string): Promise<boolean> =>
  (await unlessMissing(() => lstat(path))) !== null

const discard = (path: string): Promise<void> => rm(path, { recursive: true, force: true })

export const settleLeftover = async ({ root, move }: Swap): Promise<void> => {
  const aside = asideOf(root)
  if (!(await exists(aside))) return
  if (await exists(root)) return await discard(aside)
  await move({ from: aside, to: root })
}

export const swapIn = async ({ root, staged, move }: Swap & { staged: string }): Promise<void> => {
  const aside = asideOf(root)
  const held = await exists(root)
  if (held) await move({ from: root, to: aside })
  try {
    await move({ from: staged, to: root })
  } catch (error) {
    if (held) await move({ from: aside, to: root })
    throw error
  }
  await discard(aside)
}
