import { link, mkdir, realpath, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  FOLDER_NOTES_FILE,
  FOLDER_NOTES_MAX_BYTES,
  type FolderCopyOp,
  type FolderCopyResult,
} from '@dltech/atlas-protocol'

import { hashFile, isSafePath, unlessMissing } from './disk'
import { eachPath } from './pull'
import { FolderStore } from './store'
import { moveDirectory, settleLeftover, swapIn, type MoveDirectory } from './swap'

type Call = { op: FolderCopyOp; signal: AbortSignal }

const isInside = async (args: { root: string; path: string }): Promise<boolean> => {
  const real = await unlessMissing(() => realpath(join(args.root, args.path)))
  return real !== null && real === join(await realpath(args.root), args.path)
}

const keptFrom = async (args: {
  root: string
  path: string
  etag: string
  to: string
}): Promise<boolean> => {
  if (!(await isInside(args))) return false
  if ((await hashFile(args))?.md5 !== args.etag) return false
  await link(join(args.root, args.path), args.to)
  return true
}

const notesOf = async (args: {
  root: string
  files: FolderCopyResult['files']
}): Promise<string | null> => {
  if (!args.files.some((file) => file.path === FOLDER_NOTES_FILE)) return null
  return await Bun.file(join(args.root, FOLDER_NOTES_FILE)).slice(0, FOLDER_NOTES_MAX_BYTES).text()
}

const mirror = async ({
  op,
  signal,
  move,
}: Call & { move: MoveDirectory }): Promise<FolderCopyResult> => {
  signal.throwIfAborted()
  const { root } = op
  await settleLeftover({ root, move })
  const store = new FolderStore(op.access)
  const live = await store.listLiveFiles(signal)
  const staged = `${root}.next`
  const files: FolderCopyResult['files'] = []
  await rm(staged, { recursive: true, force: true })
  await mkdir(staged, { recursive: true })
  try {
    const problems = await eachPath({
      paths: [...live.keys()],
      run: async (path) => {
        signal.throwIfAborted()
        const listed = live.get(path)
        if (listed === undefined) return
        if (!isSafePath(path)) throw new Error('the saved name cannot be a path on this disk')
        const to = join(staged, path)
        await mkdir(dirname(to), { recursive: true })
        const { etag, size } = listed
        const brought =
          (await keptFrom({ root, path, etag, to })) ||
          (await store.download({ path, to, size, signal }))
        if (brought) files.push({ path, size })
      },
    })
    signal.throwIfAborted()
    await swapIn({ root, staged, move })
    files.sort((a, b) => (a.path < b.path ? -1 : 1))
    return { files, problems: [...problems], notes: await notesOf({ root, files }) }
  } finally {
    await rm(staged, { recursive: true, force: true })
  }
}

export class FolderCopies {
  private readonly tails = new Map<string, Promise<unknown>>()
  private readonly move: MoveDirectory

  constructor(args: { move?: MoveDirectory | undefined } = {}) {
    this.move = args.move ?? moveDirectory
  }

  copy(call: Call): Promise<FolderCopyResult> {
    const { root } = call.op
    const result = (this.tails.get(root) ?? Promise.resolve()).then(() =>
      mirror({ ...call, move: this.move }),
    )
    const settled = result.catch(() => undefined)
    this.tails.set(root, settled)
    void settled.then(() => {
      if (this.tails.get(root) === settled) this.tails.delete(root)
    })
    return result
  }
}
