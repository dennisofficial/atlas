import type { FolderProblem } from '@dltech/atlas-protocol'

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
): Promise<string | undefined> => {
  const { store, baseline, path, local } = args
  const remote = await store.get(path)
  if (remote === null) {
    baseline.drop(path)
    return undefined
  }
  if (remote.etag === local.md5) {
    baseline.set({
      path,
      etag: remote.etag,
      mode: remote.mode,
      stamp: null,
      fromElsewhere: false,
    })
    return undefined
  }
  await keepBoth({ ...args, remote })
  return remote.etag
}

const pushOne = async (args: PassContext & { path: string }): Promise<void> => {
  const { root, store, baseline, path } = args
  let keptElsewhere: string | undefined
  for (let round = 0; round < REFUSALS_BEFORE_GIVING_UP; round += 1) {
    const local = await hashFile({ root, path })
    if (local === null) return
    const entry = baseline.get(path)
    if (entry !== undefined && agreesWith({ entry, local })) {
      baseline.set({ path, ...entry, stamp: local.stamp })
      return
    }
    const replaces = keptElsewhere ?? entry?.etag
    const when: PutCondition = replaces === undefined ? { ifAbsent: true } : { ifMatch: replaces }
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
    keptElsewhere = await settleRefusal({ ...args, local })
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

export const pushFolder = async (
  args: PassContext & { awaitingRecovery: ReadonlySet<string> },
): Promise<PushOutcome> => {
  const { baseline, awaitingRecovery } = args
  const { files } = await scanFolder(args.root)
  const known = new Set(baseline.paths())
  const added = [...files.keys()].filter((path) => !known.has(path))
  const changed = [...files]
    .filter(([path, file]) => known.has(path) && baseline.get(path)?.stamp !== file.stamp)
    .map(([path]) => path)
  const gone = [...known].filter((path) => !files.has(path) && !awaitingRecovery.has(path))
  const written = [...added, ...changed]
  if (written.length + gone.length === 0) return { problems: [], unsettled: false }

  const writeProblems = await eachPath({
    paths: written,
    run: (path) => pushOne({ ...args, path }),
  })
  const goneProblems = await eachPath({
    paths: gone,
    run: (path) => deleteOne({ ...args, path }),
  })
  await baseline.save()
  return {
    problems: [...writeProblems, ...goneProblems],
    unsettled: written.some((path) => baseline.get(path)?.stamp === null),
  }
}
