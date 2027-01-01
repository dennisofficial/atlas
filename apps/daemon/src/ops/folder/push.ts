import type { FolderProblem } from '@dltech/atlas-protocol'

import { conflictOf } from './conflict-name'
import { hashFile, scanFolder, type HashedFile } from './disk'
import { bodyOf, eachPath, keepBoth, type PassContext } from './pull'
import { EWrite, type PutCondition } from './store'

const REFUSALS_BEFORE_GIVING_UP = 4

const agreesWith = (args: {
  entry: { etag: string; mode: number } | undefined
  local: HashedFile
}): boolean => args.entry?.etag === args.local.md5 && args.entry.mode === args.local.mode

const settleRefusal = async (
  args: PassContext & { path: string; local: HashedFile },
): Promise<void> => {
  const { root, store, baseline, path, local } = args
  const remote = await store.get(path)
  if (remote === null) {
    baseline.drop(path)
    return
  }
  if (remote.etag === local.md5) {
    baseline.set({
      path,
      etag: remote.etag,
      mode: remote.mode,
      stamp: null,
      fromElsewhere: false,
    })
    return
  }
  const copy = await keepBoth({ ...args, remote })
  await pushOne({ root, store, baseline, path: copy })
  if (baseline.get(copy) === undefined) {
    throw new Error('the version of the other run is not saved yet')
  }
}

const pushOne = async (args: PassContext & { path: string }): Promise<void> => {
  const { root, store, baseline, path } = args
  for (let round = 0; round < REFUSALS_BEFORE_GIVING_UP; round += 1) {
    const local = await hashFile({ root, path })
    if (local === null) return
    const entry = baseline.get(path)
    if (entry !== undefined && agreesWith({ entry, local })) {
      baseline.set({ path, ...entry, stamp: local.stamp })
      return
    }
    const when: PutCondition = entry === undefined ? { ifAbsent: true } : { ifMatch: entry.etag }
    const body = bodyOf({ root, path })
    const answer = await store.put({ path, body, md5: local.md5, mode: local.mode, when })
    if (answer === EWrite.Done) {
      baseline.set({
        path,
        etag: local.md5,
        mode: local.mode,
        stamp: local.stamp,
        fromElsewhere: false,
      })
      return
    }
    await settleRefusal({ ...args, local })
  }
  throw new Error('other runs keep changing this file')
}

const deleteOne = async (args: PassContext & { path: string }): Promise<void> => {
  const { root, store, baseline, path } = args
  const entry = baseline.get(path)
  if (entry === undefined || (await hashFile({ root, path })) !== null) return
  await store.remove({ path, ifMatch: entry.etag })
  baseline.drop(path)
}

export type PushOutcome = { problems: readonly FolderProblem[]; unsettled: boolean }

export const pushFolder = async (args: PassContext): Promise<PushOutcome> => {
  const { baseline } = args
  const { files } = await scanFolder(args.root)
  const known = new Set(baseline.paths())
  const added = [...files.keys()].filter((path) => !known.has(path))
  const changed = [...files].filter(
    ([path, file]) => known.has(path) && baseline.get(path)?.stamp !== file.stamp,
  )
  const gone = [...known].filter((path) => !files.has(path))
  if (added.length + changed.length + gone.length === 0) return { problems: [], unsettled: false }

  const push = (path: string): Promise<void> => pushOne({ ...args, path })
  const addedProblems = await eachPath({ paths: added, run: push })
  const waitForCopy = new Set(addedProblems.map(({ path }) => conflictOf(path)?.path))
  const changedProblems = await eachPath({
    paths: changed.map(([path]) => path).filter((path) => !waitForCopy.has(path)),
    run: push,
  })
  const goneProblems = await eachPath({
    paths: gone,
    run: (path) => deleteOne({ ...args, path }),
  })
  await baseline.save()
  const unsettled = [...added, ...changed.map(([path]) => path)].some(
    (path) => baseline.get(path)?.stamp === null,
  )
  return { problems: [...addedProblems, ...changedProblems, ...goneProblems], unsettled }
}
