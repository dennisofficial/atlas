import type { Baseline } from './baseline'
import { eachPath } from './pull'
import type { FolderStore } from './store'

export const SNAPSHOTS_KEPT = 30

export const takeSnapshot = async (args: {
  store: FolderStore
  baseline: Baseline
  snapshot: string
}): Promise<void> => {
  const { store, baseline, snapshot } = args
  if (baseline.snapshot === snapshot) return
  const live = await store.listLive()
  const problems = await eachPath({
    paths: [...live.keys()],
    run: (path) => store.copyToSnapshot({ path, snapshot }),
  })
  const first = problems[0]
  if (first !== undefined) throw new Error(first.reason)
  baseline.snapshot = snapshot
  await baseline.save()
  const names = await store.snapshots()
  for (const old of names.slice(0, -SNAPSHOTS_KEPT)) await store.removeSnapshot(old)
}
